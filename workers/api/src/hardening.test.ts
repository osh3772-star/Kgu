import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { runScheduledCrawl } from "./cron.ts";
import { checkRateLimit, corsHeadersFor, isSafePublicHttpUrl } from "./guard.ts";
import worker, {
  resetCachesForTests,
  resetDemoStoreForTests,
  resetRateLimitsForTests,
  type Env,
} from "./index.ts";
import { fetchKosaf } from "./kosaf.ts";

const ctx = { waitUntil: () => undefined } as unknown as ExecutionContext;
const realFetch = globalThis.fetch;
const ADMIN_UUID = "11111111-1111-4111-8111-111111111111";
const STUDENT_UUID = "22222222-2222-4222-8222-222222222222";
const DRAFT_UUID = "3f2b8c1e-5d4a-4b6f-9a7e-1c2d3e4f5a6b";
const SUPABASE_URL = "https://proj.supabase.test";
const SERVICE_KEY = "service-key-test";

afterEach(() => {
  globalThis.fetch = realFetch;
  resetCachesForTests();
  resetRateLimitsForTests();
  resetDemoStoreForTests();
});

test("Supabase 미설정 및 ALLOW_DEMO_STORE 미허용 시 무음 폴백 대신 503 store_not_configured", async () => {
  const res = await worker.fetch(new Request("https://api.test/api/schedules"), {}, ctx);
  assert.equal(res.status, 503);
  const body = (await res.json()) as { error: string };
  assert.equal(body.error, "store_not_configured");
});

test("CORS 화이트리스트는 허용 출처와 로컬 개발만 통과시키고 와일드카드를 쓰지 않는다", () => {
  const env = { ALLOWED_ORIGIN: "https://team03-app.team03click.workers.dev,https://kgu-calendar.pages.dev" };
  const ok = corsHeadersFor(
    new Request("https://api.test/api/schedules", { headers: { origin: "https://kgu-calendar.pages.dev" } }),
    env,
  );
  assert.equal(ok["access-control-allow-origin"], "https://kgu-calendar.pages.dev");
  assert.equal(ok["vary"], "Origin");
  assert.match(ok["access-control-allow-methods"] ?? "", /PATCH/);

  const local = corsHeadersFor(
    new Request("https://api.test/api/schedules", { headers: { origin: "http://127.0.0.1:4173" } }),
    env,
  );
  assert.equal(local["access-control-allow-origin"], "http://127.0.0.1:4173");

  const denied = corsHeadersFor(
    new Request("https://api.test/api/schedules", { headers: { origin: "https://evil.example" } }),
    env,
  );
  assert.equal(denied["access-control-allow-origin"], undefined);
});

test("SSRF 방어: 사설 IP·루프백·내부 도메인을 차단하고 외부 https는 허용한다", () => {
  assert.equal(isSafePublicHttpUrl("https://www.kosaf.go.kr/ko/notice.do"), true);
  assert.equal(isSafePublicHttpUrl("http://127.0.0.1:8787/health"), false);
  assert.equal(isSafePublicHttpUrl("http://localhost:3000"), false);
  assert.equal(isSafePublicHttpUrl("http://169.254.169.254/latest/meta-data"), false);
  assert.equal(isSafePublicHttpUrl("http://10.0.0.1/secret"), false);
  assert.equal(isSafePublicHttpUrl("http://192.168.1.5"), false);
  assert.equal(isSafePublicHttpUrl("http://172.16.0.1"), false);
  assert.equal(isSafePublicHttpUrl("http://[::1]/"), false);
  assert.equal(isSafePublicHttpUrl("http://metadata.internal/"), false);
  assert.equal(isSafePublicHttpUrl("ftp://example.com/file"), false);
});

test("레이트 리밋은 한도 초과 시 429와 Retry-After를 반환한다", async () => {
  assert.equal(checkRateLimit("k", 2, 10_000, 1000).ok, true);
  assert.equal(checkRateLimit("k", 2, 10_000, 1500).ok, true);
  const blocked = checkRateLimit("k", 2, 10_000, 2000);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.ok(blocked.retryAfterSec >= 1);

  const env: Env = { ALLOW_DEMO_STORE: "true" };
  let lastStatus = 200;
  let retryAfter: string | null = null;
  for (let i = 0; i < 61; i += 1) {
    const res = await worker.fetch(
      new Request("https://api.test/api/schedules", { headers: { "cf-connecting-ip": "203.0.113.10" } }),
      env,
      ctx,
    );
    lastStatus = res.status;
    retryAfter = res.headers.get("retry-after");
  }
  assert.equal(lastStatus, 429);
  assert.ok(retryAfter !== null);
});

test("관리자 인증은 Supabase JWT + public.admins를 확인하고 승인 시 verified_by를 기록한다", async () => {
  const seenPatches: Record<string, unknown>[] = [];
  const env: Env = { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY };

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get("authorization") ?? "";
    if (url.endsWith("/auth/v1/user")) {
      if (auth === "Bearer admin-jwt") return Response.json({ id: ADMIN_UUID });
      if (auth === "Bearer student-jwt") return Response.json({ id: STUDENT_UUID });
      return new Response("unauthorized", { status: 401 });
    }
    if (url.includes("/rest/v1/admins")) {
      return Response.json(url.includes(ADMIN_UUID) ? [{ user_id: ADMIN_UUID, role: "owner", label: "웹 총괄" }] : []);
    }
    if (url.includes("/rest/v1/schedules") && init?.method === "PATCH") {
      seenPatches.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return Response.json([
        {
          id: DRAFT_UUID,
          kind: "scholarship",
          title: "수정된 장학금",
          starts_at: "2026-12-22T00:00:00+00:00",
          ends_at: "2027-01-05T08:00:00+00:00",
          target: { review: { amount: "100만원", summary: "요약", evidenceQuote: "근거", confidenceNote: "" } },
          source_url: "https://www.kosaf.go.kr/ko/notice.do",
          status: url.includes("approve") ? "verified" : "verified",
          verified_at: "2026-12-20T03:00:00+00:00",
        },
      ]);
    }
    return Response.json([]);
  }) as typeof fetch;

  const nonAdmin = await worker.fetch(
    new Request("https://api.test/api/admin/drafts", { headers: { authorization: "Bearer student-jwt" } }),
    env,
    ctx,
  );
  assert.equal(nonAdmin.status, 403);

  const badJwt = await worker.fetch(
    new Request("https://api.test/api/admin/drafts", { headers: { authorization: "Bearer bad" } }),
    env,
    ctx,
  );
  assert.equal(badJwt.status, 401);

  const okDrafts = await worker.fetch(
    new Request("https://api.test/api/admin/drafts", { headers: { authorization: "Bearer admin-jwt" } }),
    env,
    ctx,
  );
  assert.equal(okDrafts.status, 200);

  const approveRes = await worker.fetch(
    new Request(`https://api.test/api/admin/drafts/${DRAFT_UUID}/approve`, {
      method: "POST",
      headers: { authorization: "Bearer admin-jwt" },
    }),
    env,
    ctx,
  );
  assert.equal(approveRes.status, 200);
  assert.equal(seenPatches[0]?.["verified_by"], ADMIN_UUID);
});

test("PATCH /api/admin/drafts/:id로 초안을 수정하고 GET /api/schedules 캐시를 무효화한다", async () => {
  const env: Env = { ADMIN_API_TOKEN: "tok", ALLOW_DEMO_STORE: "true" };
  const auth = { authorization: "Bearer tok", "content-type": "application/json" };

  // 캐시 워밍업
  const first = await worker.fetch(new Request("https://api.test/api/schedules"), env, ctx);
  assert.equal(first.headers.get("x-cache"), "MISS");
  const hit = await worker.fetch(new Request("https://api.test/api/schedules"), env, ctx);
  assert.equal(hit.headers.get("x-cache"), "HIT");

  const extractRes = await worker.fetch(
    new Request("https://api.test/api/extract", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        title: "초안",
        sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
        rawText: "신청 기간: 2026.12.22 09:00 ~ 2027.01.05 17:00 지급 안내",
      }),
    }),
    env,
    ctx,
  );
  const { draft } = (await extractRes.json()) as { draft: { id: string } };

  const patched = await worker.fetch(
    new Request(`https://api.test/api/admin/drafts/${draft.id}`, {
      method: "PATCH",
      headers: auth,
      body: JSON.stringify({ title: "검수 전 수정 제목", amount: "200만원" }),
    }),
    env,
    ctx,
  );
  assert.equal(patched.status, 200);
  const patchedData = (await patched.json()) as { schedule: { title: string; amount: string } };
  assert.equal(patchedData.schedule.title, "검수 전 수정 제목");
  assert.equal(patchedData.schedule.amount, "200만원");

  const approved = await worker.fetch(
    new Request(`https://api.test/api/admin/drafts/${draft.id}/approve`, {
      method: "POST",
      headers: auth,
    }),
    env,
    ctx,
  );
  assert.equal(approved.status, 200);

  // 승인 후에는 캐시가 무효화되어 MISS로 다시 읽고 새 일정이 포함된다.
  const refreshed = await worker.fetch(new Request("https://api.test/api/schedules"), env, ctx);
  assert.equal(refreshed.headers.get("x-cache"), "MISS");
  const list = (await refreshed.json()) as { schedules: { title: string }[] };
  assert.ok(list.schedules.some((item) => item.title === "검수 전 수정 제목"));
  // 누구나 보는 목록에는 검수한 관리자의 계정 번호가 없어야 한다
  assert.ok(list.schedules.every((item) => !("verifiedBy" in item) && !("updatedBy" in item)));
});

test("POST /api/explain은 같은 요청을 24시간 캐시해 Gemini를 한 번만 부른다", async () => {
  const env: Env = {
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    AI_API_KEY: "fake-key",
  };
  let geminiCalls = 0;
  let budgetCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) {
      return Response.json({ id: STUDENT_UUID });
    }
    if (url.endsWith("/rest/v1/rpc/consume_ai_daily_budget")) {
      budgetCalls += 1;
      return Response.json([{ allowed: true, reason: "ok", user_count: budgetCalls, global_count: budgetCalls }]);
    }
    geminiCalls += 1;
    return Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  summary: "요약입니다.",
                  steps: ["원문을 확인해요"],
                  caution: null,
                }),
              },
            ],
          },
        },
      ],
    });
  }) as typeof fetch;

  const payload = {
    scholarship: {
      name: "국가장학금",
      org: "한국장학재단",
      kind: "교외",
      amount: "소득구간별",
      period: "2027-01-07까지",
      desc: "지원 안내",
      sourceUrl: "https://www.kosaf.go.kr",
      docs: ["재학증명서"],
    },
    eligible: true,
    fit: "상",
    checks: [{ tone: "pass", text: "재학 중" }],
    gaps: [],
  };

  const r1 = await worker.fetch(
    new Request("https://api.test/api/explain", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer s-jwt" },
      body: JSON.stringify(payload),
    }),
    env,
    ctx,
  );
  const r2 = await worker.fetch(
    new Request("https://api.test/api/explain", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer s-jwt" },
      body: JSON.stringify(payload),
    }),
    env,
    ctx,
  );
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(((await r2.json()) as { cached?: boolean }).cached, true);
  assert.equal(geminiCalls, 1);
  assert.equal(budgetCalls, 1);
});

test("fetchKosaf는 장애 시 마지막 정상 스냅샷을 stale: true로 돌려준다", async () => {
  const spec = {
    paths: {
      "/15028252/v1/uddi:aaaa-1111": { get: { summary: "한국장학재단_학자금지원정보(대학생)_20261201" } },
    },
  };
  const data = {
    matchCount: 1,
    data: [{ 상품명: "희망 장학금", 모집종료일: "2027-02-01" }],
  };
  const okFetch: typeof fetch = async (input) =>
    Response.json(String(input).includes("oas/docs") ? spec : data);
  const first = await fetchKosaf("key", okFetch, Date.parse("2026-12-20T00:00:00Z"));
  assert.equal(first.status, "ok");

  const downFetch: typeof fetch = async () => new Response("down", { status: 503 });
  const fallback = await fetchKosaf("key", downFetch, Date.parse("2026-12-20T01:00:00Z"));
  assert.equal(fallback.status, "ok");
  if (fallback.status === "ok") {
    assert.equal(fallback.list.stale, true);
    assert.equal(fallback.list.items[0]?.name, "희망 장학금");
  }
});

test("scheduled() 크론은 경기대/사설 IP/인스타를 건너뛰고 개별 실패를 격리한다", async () => {
  const env: Env = {
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    FIRECRAWL_API_KEY: "fc-key",
  };
  const scrapedUrls: string[] = [];
  const fetchMock: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("/rest/v1/sources") && (!init?.method || init.method === "GET")) {
      return Response.json([
        { id: "11111111-1111-4111-8111-000000000001", name: "경기대 공지", list_url: "https://www.kyonggi.ac.kr/notice", kind: "notice_board", crawl_enabled: true },
        { id: "11111111-1111-4111-8111-000000000002", name: "내부 SSRF", list_url: "http://127.0.0.1:9999/internal", kind: "notice_board", crawl_enabled: true },
        { id: "11111111-1111-4111-8111-000000000003", name: "학생회 인스타", list_url: null, kind: "instagram", crawl_enabled: true },
        { id: "11111111-1111-4111-8111-000000000004", name: "실패하는 국세청", list_url: "https://www.nts.go.kr/fail", kind: "tax_authority", crawl_enabled: true },
        { id: "11111111-1111-4111-8111-000000000005", name: "한국장학재단 공지", list_url: "https://www.kosaf.go.kr/ko/notice.do", kind: "notice_board", crawl_enabled: true },
      ]);
    }
    if (url === "https://api.firecrawl.dev/v1/scrape") {
      const payload = JSON.parse(String(init?.body)) as { url: string };
      scrapedUrls.push(payload.url);
      if (payload.url.includes("nts.go.kr/fail")) return new Response("err", { status: 500 });
      return Response.json({
        data: { markdown: "# 2027 국가장학금 1차 안내\n신청 기간: 2026.12.22 09:00 ~ 2027.01.07 18:00" },
      });
    }
    if (url.includes("/rest/v1/notices") && init?.method === "POST") {
      return Response.json([{ id: "22222222-2222-4222-8222-000000000001", content_hash: "h" }], { status: 201 });
    }
    if (url.includes("/rest/v1/schedules") && init?.method === "POST") {
      return Response.json([
        {
          id: DRAFT_UUID,
          kind: "national_scholarship",
          title: "한국장학재단 공지",
          starts_at: "2026-12-22T00:00:00+00:00",
          ends_at: "2027-01-07T09:00:00+00:00",
          target: { review: { amount: null, summary: "s", evidenceQuote: "e", confidenceNote: "" } },
          source_url: "https://www.kosaf.go.kr/ko/notice.do",
          status: "draft",
          verified_at: null,
        },
      ], { status: 201 });
    }
    return Response.json([]);
  };

  const summary = await runScheduledCrawl(env, fetchMock, Date.parse("2026-12-20T00:00:00Z"));
  assert.deepEqual(scrapedUrls, ["https://www.nts.go.kr/fail", "https://www.kosaf.go.kr/ko/notice.do"]);
  assert.equal(summary.skipped, 3);
  assert.equal(summary.failed, 1);
  assert.equal(summary.checked, 1);
  assert.equal(summary.draftsCreated, 1);
});
