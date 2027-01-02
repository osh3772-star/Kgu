import assert from "node:assert/strict";
import { test } from "node:test";

import { SERVER_KEYS, type FeedStatus, type OwnerOverview } from "@kgu/shared";

import { createDevApi } from "../src/lib/dev-api.ts";
import { buildDevTodos, crawlSummaryText, feedLine } from "../src/lib/dev-status.ts";

const RECEIVED = "2026-12-22T22:00:00.000Z"; // 한국 시간 12-23 07:00

const calm: OwnerOverview = {
  counts: { draft: 0, verified: 2, hidden: 0, expiredVerified: 0, pendingReports: 0 },
  admins: [],
  sources: [],
  recentAudit: [],
  newInquiries: 0,
  jobs: { draft: 0, verified: 0 },
  aiUsage: { limit: 300, today: 17, explain: 5, jobs: 10, timetable: 2, notice: 0, refunded: 0, days: [{ date: "2026-12-23", count: 17 }] },
  configuredKeys: [...SERVER_KEYS],
};

const feeds: readonly FeedStatus[] = [
  { id: "youth", state: "ok", count: 603, updatedAt: RECEIVED },
  { id: "alio", state: "ok", count: 300, updatedAt: RECEIVED },
  { id: "kosaf", state: "ok", count: 11, updatedAt: "2026-11-10" },
  { id: "saramin", state: "off", count: 0, updatedAt: null },
  { id: "notices", state: "off", count: 0, updatedAt: null },
];

const withFeed = (changed: FeedStatus) => feeds.map((feed) => (feed.id === changed.id ? changed : feed));
const ids = (overview: OwnerOverview | null, list: readonly FeedStatus[] | null) =>
  buildDevTodos(overview, list, NOW).map((todo) => `${todo.tone}:${todo.id}`);

const NOW = Date.parse("2026-12-30T12:00:00+09:00");

test("다 잘 돌아가면 확인할 것이 없다. 쓰지 않는 자료와 선택 키는 문제로 보지 않는다", () => {
  assert.deepEqual(ids(calm, feeds), []);
  const optional = calm.configuredKeys.filter((name) => name !== "SARAMIN_API_KEY" && name !== "FIRECRAWL_API_KEY");
  assert.deepEqual(ids({ ...calm, configuredKeys: optional }, feeds), []);
  assert.deepEqual(ids(null, null), []);
});

test("학생이 못 쓰는 것을 먼저, 사람이 처리할 것을 그다음에 보여 준다", () => {
  const busy: OwnerOverview = {
    ...calm,
    counts: { ...calm.counts, draft: 1, pendingReports: 3 },
    newInquiries: 2,
    newChatFlags: 3,
    jobs: { draft: 4, verified: 0 },
    aiUsage: { ...calm.aiUsage!, today: 300 },
    configuredKeys: calm.configuredKeys.filter((name) => name !== "RESEND_API_KEY"),
  };
  const list = withFeed({ id: "alio", state: "failed", count: 0, updatedAt: null });
  assert.deepEqual(ids(busy, list), [
    "no:alio",
    "no:ai",
    "warn:inquiries",
    "warn:chat-flags",
    "warn:reports",
    "warn:drafts",
    "warn:jobs",
    "warn:RESEND_API_KEY",
  ]);
  const go = Object.fromEntries(buildDevTodos(busy, list, NOW).map((todo) => [todo.id, todo.go]));
  assert.deepEqual([go["inquiries"], go["chat-flags"], go["reports"], go["drafts"], go["jobs"]], ["inquiries", "chat", "admin", "admin", "admin"]);
});

test("AI 사용량은 한도의 80%부터 알리고, 다 쓰면 멈춤으로 바꾼다", () => {
  const at = (today: number) => ids({ ...calm, aiUsage: { ...calm.aiUsage!, today } }, feeds);
  assert.deepEqual([at(239), at(240), at(299), at(300)], [[], ["warn:ai"], ["warn:ai"], ["no:ai"]]);
});

test("읽지 못한 현황은 0건으로 보이지 않게 따로 알린다", () => {
  const [todo] = buildDevTodos({ ...calm, newInquiries: null, aiUsage: null }, feeds, NOW);
  assert.equal(todo?.tone, "no");
  assert.match(todo?.detail ?? "", /문의함, AI 사용량/);
  assert.match(buildDevTodos({ ...calm, newChatFlags: null }, feeds, NOW)[0]?.detail ?? "", /챗봇 표시/);
  // 이 칸이 없던 서버의 답은 문제로 보지 않는다
  assert.ok(!buildDevTodos(calm, feeds, NOW).some((one) => one.id === "db" || one.id === "chat-flags"));
});

test("늦은 자료는 학생에게 언제 것이 보이는지 알려 준다", () => {
  const [late] = buildDevTodos(calm, withFeed({ id: "youth", state: "late", count: 603, updatedAt: RECEIVED }), NOW);
  assert.equal(late?.tone, "warn");
  assert.match(late?.detail ?? "", /603건 · 12월 23일 07:00에 받음/);
});

test("키가 없어서 학생이 못 쓰면 멈춤이고, 공지 수집 키는 읽을 출처를 켜 두었을 때만 알린다", () => {
  const without = (name: string, sources: OwnerOverview["sources"] = []) =>
    ids({ ...calm, sources, configuredKeys: calm.configuredKeys.filter((key) => key !== name) }, feeds);
  assert.deepEqual(without("AI_API_KEY"), ["no:AI_API_KEY"]);
  assert.deepEqual(without("RESEND_API_KEY"), ["warn:RESEND_API_KEY"]);

  const source = (kind: "notice_board" | "public_data", crawlEnabled: boolean) => [
    { id: "s", school: "경기대학교", name: "공지", listUrl: null, kind, crawlEnabled, lastCheckedAt: null },
  ];
  assert.deepEqual(without("FIRECRAWL_API_KEY", source("notice_board", true)), ["warn:FIRECRAWL_API_KEY"]);
  assert.deepEqual(without("FIRECRAWL_API_KEY", source("notice_board", false)), []);
  assert.deepEqual(without("FIRECRAWL_API_KEY", source("public_data", true)), []);
});

test("자료 줄은 건수와 받은 때를 한국 시간으로 보여 주고, 한국장학재단은 자료 기준일을 보여 준다", () => {
  assert.deepEqual(feeds.map(feedLine), [
    "603건 · 12월 23일 07:00에 받음",
    "300건 · 12월 23일 07:00에 받음",
    "11건 · 11월 10일 기준 자료",
    "키가 없어서 쓰지 않아요",
    "등록한 출처가 없어요",
  ]);
  assert.equal(feedLine({ id: "notices", state: "late", count: 2, updatedAt: null }), "출처 2곳 · 한 번도 읽지 못한 출처가 있음");
  assert.equal(feedLine({ id: "notices", state: "ok", count: 1, updatedAt: null }), "출처 1곳 · 첫 수집을 기다리는 출처가 있음");
  assert.equal(
    crawlSummaryText({ checked: 2, draftsCreated: 1, skipped: 1, failed: 0 }),
    "출처 2곳을 읽어 초안 1건을 만들었어요. 1곳은 키나 주소가 없어 건너뛰었어요.",
  );
});

// ── API 연결 ─────────────────────────────────────────────────────────────────

function apiWith(reply: (url: string, init: RequestInit) => unknown, status = 200) {
  const calls: string[] = [];
  const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
    calls.push(`${init.method} ${String(input)} ${new Headers(init.headers).get("authorization")} ${init.body ?? ""}`.trim());
    return Response.json(reply(String(input), init), { status });
  }) as typeof fetch;
  return { api: createDevApi("https://api.test", async () => "jwt", fetchImpl), calls };
}

test("청년정책 다시 받기는 남은 쪽이 있으면 이어서 부르고, 쪽이 늘지 않으면 멈춘다", async () => {
  const pages = apiWith((_url, init) => {
    const { startPage } = JSON.parse(String(init.body)) as { startPage: number };
    return { nextPage: startPage === 1 ? 23 : null, activeUpserted: startPage === 1 ? 300 : 303, failedPages: [] };
  });
  const progress: number[] = [];
  assert.deepEqual(await pages.api.refreshYouth((page) => progress.push(page)), { ok: true, value: 603 });
  assert.deepEqual([pages.calls.length, progress], [2, [23]]);

  const stuck = apiWith(() => ({ nextPage: 1, activeUpserted: 5, failedPages: [] }));
  assert.deepEqual(await stuck.api.refreshYouth(), { ok: true, value: 5 });
  assert.equal(stuck.calls.length, 1);
});

test("개발자 API는 토큰을 헤더로만 보내고, 모양이 다른 응답과 서버 거절을 실패로 돌려준다", async () => {
  const good = apiWith(() => ({ inquiries: [] }));
  assert.deepEqual(await good.api.inquiries("new"), { ok: true, value: [] });
  assert.deepEqual(good.calls, ["GET https://api.test/api/owner/inquiries?status=new Bearer jwt"]);

  assert.deepEqual(await apiWith(() => ({ inquiries: [{ id: 1 }] })).api.inquiries("new"), { ok: false, reason: "unavailable" });
  assert.deepEqual(await apiWith(() => null).api.overview(), { ok: false, reason: "unavailable" });
  assert.deepEqual(await apiWith(() => ({ error: "owner_required" }), 403).api.feeds(), { ok: false, reason: "owner_required" });
});

test("손으로 적은 학사일정이 한 달 안에 끝나면 새 학기 일정을 넣으라고 알린다", () => {
  const ids = (day: string) => buildDevTodos(null, null, Date.parse(`${day}T12:00:00+09:00`)).map((todo) => todo.id);
  assert.deepEqual(ids("2026-12-30"), []);
  assert.deepEqual(ids("2027-02-20"), ["academic"]);
  assert.deepEqual(ids("2027-09-01"), ["academic"]);
});
