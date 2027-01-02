import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import { normalizeYouthPolicyRaw, youthPolicyToDbRow } from "@kgu/shared";

import { pickToday, runScheduledCrawl } from "./cron.ts";
import worker, { resetCachesForTests, resetRateLimitsForTests, type Env } from "./index.ts";
import { mask } from "./log.ts";
import { deleteOldRecords } from "./retention.ts";
import { listYouthPolicies, syncYouthPolicies } from "./youth-policy.ts";

/** 운영하면서 생기는 일: 실패한 뒤 다시 하기, 오래된 것 지우기, 저장소가 멈췄을 때 */

const BASE = "https://db.example.test";
const ORIGIN = "https://kgu-calendar.pages.dev";
const ENV: Env = { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "service-key", FIRECRAWL_API_KEY: "fc-key", ALLOWED_ORIGIN: ORIGIN };
const NOW = Date.parse("2026-12-30T22:00:00Z");
const NOTICE = "22222222-2222-4222-8222-000000000001";
const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;

type Call = { readonly method: string; readonly url: URL; readonly body: string };

/** 부른 주소를 적어 두고, 정해 둔 답을 준다 */
function fakeFetch(answer: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { method: init?.method ?? "GET", url: new URL(String(input)), body: String(init?.body ?? "") };
    calls.push(call);
    return answer(call);
  }) as typeof fetch;
  return { fetchFn, calls };
}

const realFetch = globalThis.fetch;
const realError = console.error;
beforeEach(() => {
  resetCachesForTests();
  resetRateLimitsForTests();
  console.error = () => undefined;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
});

// ── 공지 수집 ───────────────────────────────────────────────────────────────

const LIST_URL = "https://www.kosaf.go.kr/ko/list.do";
const postUrl = (seq: number): string => `https://www.kosaf.go.kr/ko/notice.do?seq=${seq}`;
const listOf = (seqs: readonly number[]): string => seqs.map((seq) => `[2027년 장학금 안내 ${seq}번 글](/ko/notice.do?seq=${seq})`).join("\n");

function board(options: { readonly seqs: readonly number[]; readonly seen: readonly number[]; readonly saveDraft: boolean }) {
  return fakeFetch(({ method, url, body }) => {
    const path = url.pathname;
    if (path.endsWith("/sources")) {
      return Response.json(method === "GET" ? [{ id: "11111111-1111-4111-8111-000000000005", name: "재단 공지", list_url: LIST_URL, kind: "notice_board", crawl_enabled: true }] : []);
    }
    if (url.host === "api.firecrawl.dev") {
      const target = (JSON.parse(body) as { url: string }).url;
      return Response.json({ data: { markdown: target === LIST_URL ? listOf(options.seqs) : `# ${target} 장학금 신청 기간: 2027.01.02 ~ 2027.01.20` } });
    }
    if (path.endsWith("/notices") && method === "GET") {
      const wanted = url.searchParams.get("url") ?? "";
      return Response.json(wanted.startsWith("in.") ? options.seen.map((seq) => ({ url: postUrl(seq) })) : []);
    }
    if (path.endsWith("/notices") && method === "POST") return Response.json([{ id: NOTICE, content_hash: "h" }], { status: 201 });
    if (path.endsWith("/schedules") && method === "POST") {
      if (!options.saveDraft) return new Response("down", { status: 503 });
      const row = JSON.parse(body) as Record<string, unknown>;
      return Response.json([{ id: NOTICE, verified_at: null, ...row }], { status: 201 });
    }
    return Response.json([]);
  });
}

const posted = (calls: readonly Call[]): string[] =>
  calls.filter((call) => call.method === "POST" && call.url.pathname.endsWith("/notices")).map((call) => (JSON.parse(call.body) as { url: string }).url);

test("고정 공지가 위를 채워도 그 아래 처음 보는 글을 읽는다", async () => {
  const { fetchFn, calls } = board({ seqs: [1, 2, 3, 4, 5, 6, 7], seen: [1, 2, 3, 4, 5], saveDraft: true });
  const result = await runScheduledCrawl(ENV, fetchFn, NOW);
  assert.equal(result.draftsCreated, 2);
  // 새 글을 다 읽었으니 목록도 본 것으로 남긴다
  assert.deepEqual(posted(calls), [postUrl(6), postUrl(7), LIST_URL]);
});

test("초안을 저장하지 못한 글은 본 글로 남기지 않아 다음 날 다시 읽는다", async () => {
  const { fetchFn, calls } = board({ seqs: [1], seen: [], saveDraft: false });
  const result = await runScheduledCrawl(ENV, fetchFn, NOW);
  assert.deepEqual([result.draftsCreated, result.failed], [0, 1]);
  assert.ok(calls.some((call) => call.method === "DELETE" && call.url.searchParams.get("id") === `eq.${NOTICE}`));
  assert.ok(!posted(calls).includes(LIST_URL), "목록을 본 것으로 남기면 내일 건너뛴다");
});

test("안 읽은 글이 많으면 날마다 다른 글부터 읽어 모두 차례가 온다", () => {
  const links = Array.from({ length: 12 }, (_, at) => ({ title: `${at}`, url: postUrl(at) }));
  const days = Array.from({ length: 12 }, (_, day) => pickToday(links, NOW + day * 86_400_000));
  assert.ok(days.every((picked) => picked.length === 5));
  assert.equal(new Set(days.flat().map((link) => link.url)).size, 12);
});

// ── 보관 기간 ───────────────────────────────────────────────────────────────

test("보관 기간이 지난 AI 사용 횟수, 답을 마친 문의, 확인을 마친 챗봇 표시만 지운다", async () => {
  const { fetchFn, calls } = fakeFetch(({ url }) => new Response(null, { status: url.pathname.endsWith("/inquiries") ? 500 : 204 }));
  const result = await deleteOldRecords(ENV, fetchFn, NOW);
  assert.deepEqual(result, { deleted: ["ai_daily_usage", "chat_flags"], failed: ["inquiries"] });
  assert.ok(calls.every((call) => call.method === "DELETE"));
  const [usage, inquiries, flags] = calls.map((call) => call.url.searchParams);
  assert.deepEqual([flags?.get("status"), flags?.get("created_at")], ["neq.new", "lt.2026-10-01"]);
  assert.equal(usage?.get("usage_date"), "lt.2026-12-16");
  assert.equal(inquiries?.get("created_at"), "lt.2025-12-30");
  assert.equal(inquiries?.get("status"), "neq.new", "아직 답하지 않은 문의는 지우지 않는다");
  assert.deepEqual(await deleteOldRecords({}, fetchFn, NOW), { deleted: [], failed: [] });
});

// ── 청년정책 ────────────────────────────────────────────────────────────────

const policy = (no: number) => ({ plcyNo: `P${no}`, plcyNm: `정책 ${no}`, lclsfNm: "주거", zipCd: "41117", aplyYmd: "20261215 ~ 20270120", aplyUrlAddr: "https://example.go.kr/1" });

test("청년정책은 사는 시·도와 전국 것을 따로 받아 합치고, 한도를 넘으면 전국 것부터 자른다", async () => {
  const at = new Date(NOW).toISOString();
  const rows = (nos: readonly number[], zipCd: string) =>
    nos.flatMap((no) => normalizeYouthPolicyRaw({ ...policy(no), zipCd }, at) ?? []).map((item) => youthPolicyToDbRow(item, at));
  const { fetchFn, calls } = fakeFetch(({ url }) => Response.json(url.searchParams.get("is_nationwide") === "is.true" ? rows([3, 4], "") : rows([1, 2], "41117")));
  const result = await listYouthPolicies(ENV, { region: "경기", limit: 3 }, fetchFn, NOW, async () => undefined);
  assert.deepEqual(result.status === "ok" && result.data.items.map((item) => [item.plcyNo, item.isNationwide]), [["P1", false], ["P2", false], ["P3", true]]);
  const filters = calls.map((call) => [call.url.searchParams.get("is_nationwide"), call.url.searchParams.get("regions")]);
  assert.deepEqual(filters, [[null, 'cs.["경기"]'], ["is.true", null]]);
});

test("청년정책이 하루치보다 많으면 날마다 다음 묶음을 받고, 며칠째 안 보인 정책만 지운다", async () => {
  const total = 4500;
  const pages: number[] = [];
  const { fetchFn, calls } = fakeFetch(({ url }) => {
    if (url.host !== "www.youthcenter.go.kr") return new Response(null, { status: 201 });
    const [page, size] = [Number(url.searchParams.get("pageNum")), Number(url.searchParams.get("pageSize"))];
    if (size > 1) pages.push(page);
    return Response.json({ result: { pagging: { totCount: total }, youthPolicyList: Array.from({ length: size }, (_, at) => policy(page * 1000 + at)) } });
  });
  const env = { ...ENV, YOUTH_POLICY_API_KEY: "key" };
  const firsts: number[] = [];
  for (const rotate of [0, 1, 2, 3]) {
    const result = await syncYouthPolicies(env, fetchFn, { rotate, maxPages: 20, nowMs: NOW, delayMs: 0, sleepFn: async () => undefined });
    firsts.push(result.startPage);
  }
  assert.deepEqual(firsts, [1, 21, 41, 1]);
  assert.equal(new Set(pages).size, 45, "세 번이면 45쪽을 모두 받는다");
  const cutoffs = calls.filter((call) => call.method === "DELETE").flatMap((call) => call.url.searchParams.get("synced_at") ?? []);
  assert.deepEqual([...new Set(cutoffs)], ["lt.2026-12-23T22:00:00.000Z"]);
});

// ── 저장소가 멈췄을 때와 예상 못 한 오류 ─────────────────────────────────────

const get = (path: string): Promise<Response> => worker.fetch(new Request(`https://api.example.test${path}`, { headers: { origin: ORIGIN } }), ENV, ctx);
const ROW = {
  id: "33333333-3333-4333-8333-000000000001",
  kind: "scholarship",
  title: "재단 장학금",
  starts_at: "2026-12-14T00:00:00+00:00",
  ends_at: "2027-01-20T14:59:00+00:00",
  target: { review: { amount: null, summary: "s", evidenceQuote: "e", confidenceNote: "" } },
  source_url: "https://example.org/notice",
  status: "verified",
  verified_at: "2026-12-20T00:00:00+00:00",
};

test("새 공고가 잘리지 않게 늦게 끝나는 것부터 받고, 목록과 캘린더 구독은 저장소를 한 번만 읽는다", async () => {
  const db = fakeFetch(() => Response.json([ROW]));
  globalThis.fetch = db.fetchFn;
  assert.equal((await get("/api/schedules")).status, 200);
  const feed = await get("/api/calendar.ics");
  assert.match(await feed.text(), /재단 장학금/);
  assert.equal(db.calls.length, 1);
  assert.equal(db.calls[0]?.url.searchParams.get("order"), "ends_at.desc.nullsfirst");
  assert.match(db.calls[0]?.url.searchParams.get("or") ?? "", /^\(ends_at\.is\.null,ends_at\.gte\.\d{4}-\d{2}-\d{2}\)$/);
});

test("저장소가 멈추면 마지막으로 받은 일정을 보여 주고, 받은 적이 없으면 오류를 알린다", async (t) => {
  globalThis.fetch = fakeFetch(() => new Response("down", { status: 503 })).fetchFn;
  assert.equal((await get("/api/schedules")).status, 502);
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  globalThis.fetch = fakeFetch(() => Response.json([ROW])).fetchFn;
  await get("/api/schedules");
  t.mock.timers.tick(10 * 60_000);
  globalThis.fetch = fakeFetch(() => new Response("down", { status: 503 })).fetchFn;
  const stale = await get("/api/schedules");
  assert.deepEqual([stale.status, stale.headers.get("x-cache")], [200, "STALE"]);
  assert.equal(((await stale.json()) as { count: number }).count, 1);
});

test("예상 못 한 오류와 없는 주소도 이 사이트가 읽을 수 있게 답한다", async () => {
  const broken = new Proxy({ ...ENV }, { get: (env, key) => (key === "SUPABASE_URL" ? (() => { throw new Error("boom 01012345678"); })() : Reflect.get(env, key)) });
  const response = await worker.fetch(new Request("https://api.example.test/api/schedules", { headers: { origin: ORIGIN } }), broken, ctx);
  assert.equal(response.status, 500);
  assert.equal(response.headers.get("access-control-allow-origin"), ORIGIN);
  assert.doesNotMatch(await response.text(), /boom/);
  assert.equal((await get("/api/none")).headers.get("access-control-allow-origin"), ORIGIN);
});

test("화면 오류 신고는 메일과 긴 숫자를 가려 로그에만 남기고, 형식이 틀리면 받지 않는다", async () => {
  const lines: string[] = [];
  console.error = (...args: unknown[]) => void lines.push(args.join(" "));
  const send = (body: unknown) => worker.fetch(new Request("https://api.example.test/api/client-error", { method: "POST", body: JSON.stringify(body) }), ENV, ctx);
  assert.equal((await send({ message: "실패 a@b.com 010-1234-5678", path: "/my", where: "screen" })).status, 204);
  assert.equal(lines.length, 1);
  assert.doesNotMatch(lines[0] ?? "", /a@b\.com|1234/);
  assert.equal((await send({ message: "x", path: "/my?code=secret", where: "screen" })).status, 400);
  assert.equal(mask("학번 202312345"), "학번 (숫자)");
});

test("가장 낮은 앱 번호를 정해 두면 공고와 함께 알려 준다", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW + 30 * 86_400_000 });
  globalThis.fetch = fakeFetch(() => Response.json([ROW])).fetchFn;
  assert.equal("minApp" in ((await (await get("/api/schedules")).json()) as object), false, "정하지 않으면 아무도 막지 않는다");
  t.mock.timers.tick(10 * 60_000);
  const response = await worker.fetch(new Request("https://api.example.test/api/schedules", { headers: { origin: ORIGIN } }), { ...ENV, MIN_APP_VERSION: "1.2.0" }, ctx);
  assert.equal(((await response.json()) as { minApp?: string }).minApp, "1.2.0");
});
