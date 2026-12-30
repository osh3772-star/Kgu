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

test("GET /api/kosaf는 키가 없으면 503, POST는 405", async () => {
  resetRateLimitsForTests();
  const ctx = { waitUntil: () => undefined } as unknown as ExecutionContext;
  const missing = await worker.fetch(new Request("https://api.test/api/kosaf"), {}, ctx);
  assert.equal(missing.status, 503);
  assert.equal(((await missing.json()) as { error: string }).error, "kosaf_not_configured");
  const post = await worker.fetch(new Request("https://api.test/api/kosaf", { method: "POST" }), {}, ctx);
  assert.equal(post.status, 405);
});
