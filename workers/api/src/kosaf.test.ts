import assert from "node:assert/strict";
import { test } from "node:test";

import { clipKosafText, findLatestKosafPath, toKosafList } from "@kgu/shared";

import worker, { resetCachesForTests, resetRateLimitsForTests } from "./index.ts";
import { fetchKosaf, todayKst } from "./kosaf.ts";

const SPEC = {
  paths: {
    "/15028252/v1/uddi:aaaa-1111": { get: { summary: "한국장학재단_학자금지원정보(대학생)_20261101" } },
    "/15028252/v1/uddi:bbbb-2222": { get: { summary: "한국장학재단_학자금지원정보(대학생)_20261201" } },
    "/15028252/v1/uddi:cccc-3333": { get: { summary: "한국장학재단_학자금지원정보(고등학생)_20261215" } },
    "/other/v1/uddi:dddd": { get: { summary: "한국장학재단_학자금지원정보(대학생)_20271231" } },
  },
};

const DATA = {
  matchCount: 120,
  data: [
    {
      상품명: " 나중 장학금 ",
      운영기관명: "재단",
      모집시작일: "2026-12-01",
      모집종료일: "2027-02-01",
      "지원내역 상세내용": "○ 등록금 ○ 생활비",
      "소득기준 상세내용": "해당없음",
      "홈페이지 주소": "javascript:alert(1)",
    },
    { 상품명: "먼저 장학금", 모집종료일: "2027-01-07", "홈페이지 주소": "https://example.org/a" },
    { 상품명: "날짜 없음", 모집종료일: "미정" },
  ],
};

test("명세서에서 가장 최근 대학생 자료 경로만 고른다", () => {
  assert.deepEqual(findLatestKosafPath(SPEC), { path: "/15028252/v1/uddi:bbbb-2222", date: "20261201" });
  assert.equal(findLatestKosafPath({ paths: "x" }), null);
  assert.equal(findLatestKosafPath(null), null);
});

test("자료를 화면용으로 줄이고 마감순으로 정렬한다", () => {
  const list = toKosafList(DATA, "20261201");
  assert.ok(list);
  assert.equal(list.dataDate, "2026.12.01");
  assert.equal(list.truncated, true);
  assert.deepEqual(
    list.items.map((item) => item.name),
    ["먼저 장학금", "나중 장학금"],
  );
  const later = list.items[1];
  assert.equal(later?.support, "등록금 · 생활비");
  assert.equal(later?.income, null);
  assert.equal(later?.link, null);
  assert.equal(list.items[0]?.link, "https://example.org/a");
  assert.equal(toKosafList({ data: "x" }, "20261201"), null);
  assert.equal(clipKosafText("가".repeat(10), 5), "가가가가…");
  assert.equal(clipKosafText("○ 200만원 ※ 자세한 사항은 첨부파일 또는 홈페이지 참고", 99), "200만원");
  assert.equal(clipKosafText("※자세한 사항은 첨부파일 또는 홈페이지 참고", 99), null);
  // 누가 받을 수 있는지 적힌 칸을 버리면 화물차 운전자 유가족 전용을 모두에게 보여 주게 된다
  const target = toKosafList({ data: [{ 상품명: "생계지원금", 모집종료일: "2027-01-07", 대학구분: "4년제(5~6년제포함)", 학년구분: "대학2학기대학3학기", 학과구분: "제한없음", "특정자격 상세내용": "○ 화물자동차 운전자의 유가족", "지역거주여부 상세내용": "해당없음", "추천필요여부 상세내용": "읍면장 추천" }] }, "20261215")?.items[0];
  assert.deepEqual([target?.schools, target?.years, target?.majors, target?.need, target?.region, target?.recommend], ["4년제(5~6년제포함)", "대학2학기대학3학기", "제한없음", "화물자동차 운전자의 유가족", null, "읍면장 추천"]);
});

test("키가 없으면 부르지 않고, 성공하면 키를 주소에만 넣는다", async () => {
  const seen: string[] = [];
  const fetchFn = (async (input: string | URL | Request) => {
    const url = String(input);
    seen.push(url);
    return Response.json(url.includes("oas/docs") ? SPEC : DATA);
  }) as typeof fetch;

  assert.deepEqual(await fetchKosaf(undefined, fetchFn, 0), { status: "not_configured" });
  assert.equal(seen.length, 0);

  const now = Date.parse("2026-12-19T16:00:00Z");
  assert.equal(todayKst(now), "2026-12-20");
  const outcome = await fetchKosaf("k+y/=", fetchFn, now);
  assert.equal(outcome.status, "ok");
  assert.equal(seen.length, 2);
  assert.ok(seen[1]?.includes("serviceKey=k%2By%2F%3D"));
  assert.ok(seen[1]?.includes(`${encodeURIComponent("cond[모집종료일::GTE]")}=2026-12-20`));
  if (outcome.status === "ok") assert.ok(!JSON.stringify(outcome.list).includes("k+y"));
});

test("새 자료가 올라오면 한 시간 안에 바뀌고, 못 받는 동안만 지난 목록을 지난 것이라고 알린다", async () => {
  resetCachesForTests();
  const HOUR = 3_600_000;
  const start = Date.parse("2026-12-22T10:00:00+09:00");
  let date = "20261110";
  let down = false;
  let calls = 0;
  const portal = (async (input: string | URL | Request) => {
    calls += 1;
    if (down) return new Response("x", { status: 502 });
    return Response.json(String(input).includes("oas/docs") ? { paths: { "/15028252/v1/uddi:aaaa": { get: { summary: `학자금지원정보(대학생)_${date}` } } } } : DATA);
  }) as typeof fetch;
  const read = async (at: number) => {
    const outcome = await fetchKosaf("key", portal, at);
    assert.ok(outcome.status === "ok");
    return [outcome.list.dataDate, outcome.list.stale ?? false, outcome.late];
  };

  assert.deepEqual(await read(start), ["2026.11.10", false, false]);
  date = "20261215";
  assert.deepEqual(await read(start + HOUR / 2), ["2026.11.10", false, false]);
  assert.equal(calls, 2, "한 시간 안에는 다시 묻지 않는다");
  assert.deepEqual(await read(start + HOUR), ["2026.12.15", false, false]);

  down = true;
  assert.deepEqual(await read(start + 3 * HOUR), ["2026.12.15", true, false]);
  assert.deepEqual(await read(start + 30 * HOUR), ["2026.12.15", true, true], "하루 넘게 못 받으면 운영자가 봐야 한다");

  // 잘 받고 있어도 자료 자체가 오래됐으면 새 달 것을 놓친 것이다
  down = false;
  assert.deepEqual(await read(Date.parse("2027-02-01T10:00:00+09:00")), ["2026.12.15", false, false]);
  assert.deepEqual(await read(Date.parse("2027-02-10T10:00:00+09:00")), ["2026.12.15", false, true]);
});

test("응답 형식이 다르거나 실패하면 failed", async () => {
  resetCachesForTests();
  const bad = (async () => Response.json({ nope: true })) as typeof fetch;
  assert.deepEqual(await fetchKosaf("key", bad, 0), { status: "failed" });
  const down = (async () => new Response("x", { status: 500 })) as typeof fetch;
  assert.deepEqual(await fetchKosaf("key", down, 0), { status: "failed" });
  const thrown = (async () => {
    throw new Error("network");
  }) as typeof fetch;
  assert.deepEqual(await fetchKosaf("key", thrown, 0), { status: "failed" });
});

test("자료가 너무 오래됐으면 학생에게는 그대로 보여 주고 운영자에게 알린다", async (t) => {
  resetCachesForTests();
  resetRateLimitsForTests();
  const told: string[] = [];
  const real = globalThis.fetch;
  t.after(() => void (globalThis.fetch = real));
  globalThis.fetch = (async (input: string | URL | Request) =>
    Response.json(String(input).includes("oas/docs") ? { paths: { "/15028252/v1/uddi:aaaa": { get: { summary: "학자금지원정보(대학생)_20200101" } } } } : DATA)) as typeof fetch;
  const KV = { get: async () => null, put: async (key: string) => void told.push(key) } as unknown as KVNamespace;
  const later: Promise<unknown>[] = [];
  const ctx = { waitUntil: (task: Promise<unknown>) => void later.push(task) } as unknown as ExecutionContext;
  const response = await worker.fetch(new Request("https://api.test/api/kosaf"), { DATA_GO_KR_KEY: "k", KV }, ctx);
  await Promise.all(later);
  assert.equal(response.status, 200);
  assert.equal(((await response.json()) as { items: unknown[] }).items.length, 2);
  assert.deepEqual([...new Set(told)], ["alert/data/한국장학재단 장학금 목록"]);
});

test("GET /api/kosaf는 키가 없으면 503, POST는 405", async () => {
  resetRateLimitsForTests();
  const ctx = { waitUntil: () => undefined } as unknown as ExecutionContext;
  const missing = await worker.fetch(new Request("https://api.test/api/kosaf"), {}, ctx);
  assert.equal(missing.status, 503);
  assert.equal(((await missing.json()) as { error: string }).error, "kosaf_not_configured");
  const post = await worker.fetch(new Request("https://api.test/api/kosaf", { method: "POST" }), {}, ctx);
  assert.equal(post.status, 405);
});
