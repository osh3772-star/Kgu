import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { feedStatusListSchema, KOSAF_SPEC_URL, ownerOverviewSchema, type FeedStatus } from "@kgu/shared";

import worker, { resetCachesForTests, resetRateLimitsForTests, type Env } from "./index.ts";
import { getFeedStatuses, getSystemStatus } from "./owner-ops.ts";

const realFetch = globalThis.fetch;
const HOUR_MS = 3_600_000;
/** 한국 시간 2026-12-23 10:00 */
const NOW = Date.parse("2026-12-23T01:00:00Z");
const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const STAFF_ID = "44444444-4444-4444-8444-444444444444";
const INQUIRY_ID = "33333333-3333-4333-8333-333333333333";
const env: Env = { SUPABASE_URL: "https://proj.supabase.test", SUPABASE_SERVICE_ROLE_KEY: "service-key-test" };

const later: Promise<unknown>[] = [];
const runLater = (task: Promise<unknown>) => void later.push(task);
const ctx = { waitUntil: runLater } as unknown as ExecutionContext;

afterEach(async () => {
  await Promise.all(later.splice(0));
  globalThis.fetch = realFetch;
  resetCachesForTests();
  resetRateLimitsForTests();
});

type Reply = (url: URL, init?: RequestInit) => Response;
const broken: Reply = () => new Response("error", { status: 500 });

/** 바깥 서버 흉내. 주소에 들어 있는 글자로 고르고, 없는 주소는 404다. 부른 주소는 calls에 남긴다. */
function upstream(routes: Readonly<Record<string, Reply>>, calls: string[] = []): typeof fetch {
  const all: Readonly<Record<string, Reply>> = {
    "/auth/v1/user": (_url, init) => {
      const token = new Headers(init?.headers).get("authorization");
      return Response.json({ id: token === "Bearer owner-jwt" ? OWNER_ID : STAFF_ID });
    },
    "/rest/v1/admins?select=user_id,role,label&": (url) => {
      const owner = url.search.includes(OWNER_ID);
      return Response.json([{ user_id: owner ? OWNER_ID : STAFF_ID, role: owner ? "owner" : "staff", label: null }]);
    },
    ...routes,
  };
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const address = String(input);
    calls.push(`${init?.method ?? "GET"} ${address}`);
    const route = Object.keys(all).find((part) => address.includes(part));
    return route ? all[route]!(new URL(address), init) : new Response("not found", { status: 404 });
  }) as typeof fetch;
}

function call(path: string, method = "GET", body?: unknown, token = "owner-jwt"): Promise<Response> {
  return worker.fetch(
    new Request(`https://api.test${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    env,
    ctx,
  );
}

test("장학팀(staff)은 개발자 API를 하나도 부를 수 없고, 막힐 때 다른 표도 읽지 않는다", async () => {
  for (const [method, path, body] of [
    ["GET", "/api/owner/overview"],
    ["GET", "/api/owner/feeds"],
    ["GET", "/api/owner/inquiries"],
    ["PATCH", `/api/owner/inquiries/${INQUIRY_ID}`, { status: "closed" }],
    ["POST", "/api/owner/crawl", {}],
    ["POST", "/api/admin/youth-policies/sync", {}],
  ] as const) {
    const calls: string[] = [];
    globalThis.fetch = upstream({}, calls);
    const response = await call(path, method, body, "staff-jwt");
    assert.equal(response.status, 403, path);
    assert.equal(((await response.json()) as { error: string }).error, "owner_required", path);
    assert.equal(calls.length, 2, `${path}: 로그인 확인과 관리자 확인만 해야 한다`);
  }
});

const inquiryRow = (status: string) => ({
  id: INQUIRY_ID,
  message: "마감일이 공지와 달라요",
  reply_email: "student@example.com",
  page: "/recommend",
  status,
  notified: false,
  created_at: "2026-12-22T05:00:00+00:00",
});

test("문의함은 새 문의부터 보여 주고, 누가 보냈는지는 읽지 않으며, 처리 상태를 바꾼다", async () => {
  const calls: string[] = [];
  let sent: unknown = null;
  globalThis.fetch = upstream(
    {
      "/rest/v1/inquiries": (url, init) => {
        if (init?.method !== "PATCH") return Response.json([inquiryRow("new")]);
        sent = JSON.parse(String(init.body));
        return Response.json(url.search.includes(INQUIRY_ID) ? [inquiryRow("answered")] : []);
      },
    },
    calls,
  );

  const list = (await (await call("/api/owner/inquiries")).json()) as { inquiries: unknown[] };
  assert.deepEqual(list.inquiries, [
    {
      id: INQUIRY_ID,
      message: "마감일이 공지와 달라요",
      replyEmail: "student@example.com",
      page: "/recommend",
      status: "new",
      notified: false,
      createdAt: "2026-12-22T05:00:00+00:00",
    },
  ]);
  const onlyNew = calls.find((line) => line.includes("/rest/v1/inquiries"))!;
  assert.match(onlyNew, /status=eq\.new/);
  assert.doesNotMatch(onlyNew, /user_id/);

  calls.length = 0;
  await call("/api/owner/inquiries?status=all");
  assert.doesNotMatch(calls.find((line) => line.includes("/rest/v1/inquiries"))!, /status=eq/);

  const patched = await call(`/api/owner/inquiries/${INQUIRY_ID}`, "PATCH", { status: "answered" });
  assert.equal(((await patched.json()) as { inquiry: { status: string } }).inquiry.status, "answered");
  assert.deepEqual(sent, { status: "answered" });

  sent = null;
  assert.equal((await call(`/api/owner/inquiries/${INQUIRY_ID}`, "PATCH", { status: "deleted" })).status, 400);
  assert.equal((await call("/api/owner/inquiries/not-a-uuid", "PATCH", { status: "closed" })).status, 404);
  assert.equal(sent, null, "형식이 틀리면 DB에 쓰지 않는다");
  const unknown = "55555555-5555-4555-8555-555555555555";
  assert.equal((await call(`/api/owner/inquiries/${unknown}`, "PATCH", { status: "closed" })).status, 404);
});

test("AI 사용량은 기능별 합계와 돌려준 횟수만 내보내고, 누가 썼는지는 내보내지 않는다", async () => {
  const usage = (usage_date: string, scope: string, bucket_key: string, count: number) => ({
    usage_date,
    scope,
    bucket_key,
    count,
  });
  const system = await getSystemStatus(
    env,
    upstream({
      "&scope=eq.global": () =>
        Response.json([usage("2026-12-23", "global", "all", 12), usage("2026-12-21", "global", "all", 5)]),
      "&scope=neq.global": () =>
        Response.json([
          usage("2026-12-23", "user:explain", "secret-user-a", 3),
          usage("2026-12-23", "user:explain", "timetable:guest:secret-b", 4),
          usage("2026-12-23", "user:explain", "notice:secret-staff", 1),
          usage("2026-12-23", "user:jobs_recommend", "secret-user-a", 2),
          usage("2026-12-23", "user:chat", "secret-user-a", 6),
          usage("2026-12-23", "global:chat", "all", 7),
        ]),
    }),
    NOW,
  );
  assert.deepEqual(system.aiUsage, {
    limit: 300,
    today: 12,
    explain: 3,
    jobs: 2,
    timetable: 4,
    notice: 1,
    refunded: 2,
    days: [
      { date: "2026-12-23", count: 12 },
      { date: "2026-12-22", count: 0 },
      { date: "2026-12-21", count: 5 },
      { date: "2026-12-20", count: 0 },
      { date: "2026-12-19", count: 0 },
      { date: "2026-12-18", count: 0 },
      { date: "2026-12-17", count: 0 },
    ],
    // 챗봇은 따로 센다. 위의 숫자에 섞이지 않는다
    chat: { today: 7, limit: 500 },
  });
  assert.doesNotMatch(JSON.stringify(system), /secret/);
});

test("새 문의 수는 문의 내용을 읽지 않고 센다", async () => {
  const count = async (rows: unknown[], range: string) => {
    const calls: string[] = [];
    const inquiries: Reply = () => Response.json(rows, { headers: { "content-range": range } });
    const system = await getSystemStatus(env, upstream({ "/rest/v1/inquiries": inquiries }, calls), NOW);
    assert.match(calls.find((line) => line.includes("/inquiries"))!, /select=id&status=eq\.new/);
    return system.newInquiries;
  };
  assert.equal(await count([{ id: INQUIRY_ID }], "0-0/137"), 137);
  assert.equal(await count([], "*/0"), 0);
});

test("챗봇의 틀렸어요도 내용을 읽지 않고 세고, 읽지 못하면 0이라고 하지 않는다", async () => {
  const count = async (flags: Reply) => (await getSystemStatus(env, upstream({ "/rest/v1/chat_flags": flags }, []), NOW)).newChatFlags;
  assert.equal(await count(() => Response.json([{ id: INQUIRY_ID }], { headers: { "content-range": "0-0/3" } })), 3);
  assert.equal(await count(() => Response.json([], { headers: { "content-range": "*/0" } })), 0);
  assert.equal(await count(broken), null);
});

test("현황은 표 하나를 읽지 못해도 나머지를 보여 주고, 서버 키는 이름만 알려 준다", async () => {
  globalThis.fetch = upstream({
    "/rest/v1/inquiries": broken,
    "/rest/v1/ai_daily_usage": broken,
    "/rest/v1/job_postings": broken,
    "/rest/v1/": () => Response.json([]),
  });
  const response = await worker.fetch(
    new Request("https://api.test/api/owner/overview", { headers: { authorization: "Bearer owner-jwt" } }),
    { ...env, AI_API_KEY: "ai-secret-value", RESEND_API_KEY: "   " },
    ctx,
  );
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.doesNotMatch(text, /ai-secret-value|service-key-test/);
  const overview = ownerOverviewSchema.parse(JSON.parse(text));
  assert.deepEqual(
    [overview.newInquiries, overview.aiUsage, overview.jobs, overview.counts.verified],
    [null, null, null, 0],
  );
  assert.deepEqual(overview.configuredKeys, ["AI_API_KEY"], "빈칸만 든 키는 없는 것으로 본다");
});

// ── 자동 수집 상태 ───────────────────────────────────────────────────────────

const feedEnv: Env = { ...env, YOUTH_POLICY_API_KEY: "y", DATA_GO_KR_KEY: "d" };

async function readFeeds(routes: Readonly<Record<string, Reply>>, nowMs = NOW, use: Env = feedEnv) {
  const feeds = await getFeedStatuses(use, runLater, upstream(routes), nowMs);
  return Object.fromEntries(feeds.map(({ id, ...rest }) => [id, rest])) as Record<FeedStatus["id"], Omit<FeedStatus, "id">>;
}

const youthRow =
  (syncedAt: string): Reply =>
  () =>
    Response.json([{ synced_at: syncedAt }], { status: 206, headers: { "content-range": "0-0/603" } });

test("청년정책은 매일 아침 받는 시각에서 26시간이 넘으면 늦음으로 바뀐다", async () => {
  const synced = "2026-12-22T22:00:00.000Z";
  const at = async (hours: number) =>
    (await readFeeds({ "/rest/v1/youth_policies": youthRow(synced) }, Date.parse(synced) + hours * HOUR_MS)).youth;
  assert.deepEqual(await at(25), { state: "ok", count: 603, updatedAt: synced });
  assert.deepEqual(await at(27), { state: "late", count: 603, updatedAt: synced });

  assert.equal((await readFeeds({ "/rest/v1/youth_policies": broken })).youth.state, "failed");
  assert.equal((await readFeeds({ "/rest/v1/youth_policies": () => Response.json([]) })).youth.state, "failed");
  assert.equal((await readFeeds({}, NOW, env)).youth.state, "off");
});

const alioPage: Reply = (url) =>
  Response.json({
    resultCode: 200,
    resultMsg: "성공했습니다.",
    totalCount: 3,
    result: [
      {
        recrutPblntSn: Number(url.searchParams.get("pageNo")),
        instNm: "테스트공단",
        recrutPbancTtl: "전산직 채용",
        pbancBgngYmd: "20261215",
        pbancEndYmd: "20991231",
        hireTypeNmLst: "정규직",
        ncsCdNmLst: "정보통신",
        workRgnNmLst: "서울",
        ongoingYn: "Y",
      },
    ],
  });

test("채용 자료는 새로 받는 데 실패했을 때만 늦음이고, 지난 자료도 없으면 안 됨이다", async () => {
  const alio = "/1051000/recruitment/list";
  const fetchedAt = new Date(NOW).toISOString();
  assert.equal((await readFeeds({ [alio]: broken })).alio.state, "failed");
  assert.deepEqual((await readFeeds({ [alio]: alioPage })).alio, { state: "ok", count: 3, updatedAt: fetchedAt });

  // 아무도 화면을 열지 않아 5시간 지난 목록은 정상이다. 뒤에서 새로 받는다
  assert.equal((await readFeeds({ [alio]: broken }, NOW + 5 * HOUR_MS)).alio.state, "ok");
  // 6시간이 넘으면 여기서 새로 받아 본다
  assert.deepEqual((await readFeeds({ [alio]: broken }, NOW + 7 * HOUR_MS)).alio, {
    state: "late",
    count: 3,
    updatedAt: fetchedAt,
  });
  assert.equal((await readFeeds({ [alio]: alioPage }, NOW + 7 * HOUR_MS)).alio.state, "ok");
  assert.equal((await readFeeds({}, NOW, env)).alio.state, "off");
});

test("한 쪽만 못 받아도 채용 자료를 정상이라고 하지 않는다", async () => {
  const partial: Reply = (url) => (url.searchParams.get("pageNo") === "2" ? broken(url) : alioPage(url));
  const { alio } = await readFeeds({ "/1051000/recruitment/list": partial });
  assert.deepEqual([alio.state, alio.count], ["late", 2]);
});

test("한국장학재단 자료는 새로 받지 못하면 지난 자료와 그 기준일을 보여 준다", async () => {
  const specPath = new URL(KOSAF_SPEC_URL).pathname;
  const good: Readonly<Record<string, Reply>> = {
    [specPath]: () =>
      Response.json({
        paths: { "/15028252/v1/uddi:aaaa": { get: { summary: "한국장학재단_학자금지원정보(대학생)_20261110" } } },
      }),
    "uddi:aaaa": () => Response.json({ matchCount: 1, data: [{ 상품명: "장학금", 모집종료일: "2027-01-07" }] }),
  };
  assert.deepEqual((await readFeeds(good)).kosaf, { state: "ok", count: 1, updatedAt: "2026-11-10" });
  assert.deepEqual((await readFeeds({}, NOW + 2 * HOUR_MS)).kosaf, { state: "late", count: 1, updatedAt: "2026-11-10" });
  // 잘 받고 있어도 자료가 너무 오래됐으면 새 달 것을 놓친 것이다
  assert.equal((await readFeeds(good, Date.parse("2027-01-05T12:00:00+09:00"))).kosaf.state, "late");
  resetCachesForTests();
  assert.equal((await readFeeds({})).kosaf.state, "failed");
});

test("공지 자동 수집은 출처가 없으면 안 씀, 한 곳이라도 못 읽고 있으면 늦음이다. 막 등록한 출처는 기다린다", async () => {
  const today = "2026-12-22T22:00:00.000Z";
  const old = "2026-12-20T22:00:00.000Z";
  const notices = async (...sources: { last: string | null; added?: string }[]) => {
    const rows = sources.map(({ last, added = old }) => ({ last_checked_at: last, created_at: added }));
    return (await readFeeds({ "/rest/v1/sources": () => Response.json(rows) })).notices;
  };

  assert.deepEqual(await notices(), { state: "off", count: 0, updatedAt: null });
  assert.deepEqual(await notices({ last: today }, { last: today }), { state: "ok", count: 2, updatedAt: today });
  assert.deepEqual(await notices({ last: today }, { last: old }), { state: "late", count: 2, updatedAt: old });
  assert.deepEqual(await notices({ last: today }, { last: null }), { state: "late", count: 2, updatedAt: null });
  assert.deepEqual(await notices({ last: null, added: today }), { state: "ok", count: 1, updatedAt: null });
  assert.equal((await readFeeds({ "/rest/v1/sources": broken })).notices.state, "failed");
});

test("GET /api/owner/feeds는 다섯 가지 자료의 상태를 한 번에 돌려준다", async () => {
  globalThis.fetch = upstream({ "/rest/v1/sources": () => Response.json([]) });
  const response = await call("/api/owner/feeds");
  assert.equal(response.status, 200);
  const { feeds } = feedStatusListSchema.parse(await response.json());
  assert.deepEqual(
    feeds.map((feed) => `${feed.id}:${feed.state}`),
    ["youth:off", "alio:off", "kosaf:off", "saramin:off", "notices:off"],
  );
});

test("지금 수집하기는 결과 건수를 돌려주고, 10분에 세 번까지만 돈다", async () => {
  globalThis.fetch = upstream({ "/rest/v1/sources": () => Response.json([]) });
  for (let run = 0; run < 3; run += 1) {
    const response = await call("/api/owner/crawl", "POST", {});
    assert.deepEqual(await response.json(), { checked: 0, draftsCreated: 0, skipped: 0, failed: 0 });
  }
  assert.equal((await call("/api/owner/crawl", "POST", {})).status, 429);
});
