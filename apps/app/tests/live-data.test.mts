import assert from "node:assert/strict";
import { test } from "node:test";

import {
  adminFailureMessage,
  approveServerDraft,
  rejectServerDraft,
  daysBetween,
  fetchLiveSchedules,
  fetchPublicScholarships,
  fetchServerDrafts,
  kstDate,
  lastCheckedDay,
  parseLiveSchedules,
  parsePublicScholarships,
  parseScheduleRow,
  publicScholarshipPhase,
  updateServerDraft,
} from "../src/lib/live-data.ts";

const API_ROW = {
  id: "e9c2f106-5862-4939-8d5b-5ed25438d881",
  kind: "national_scholarship",
  title: "국가장학금 1차 신청 (2027년 1학기)",
  startsAt: "2026-11-24T09:00:00+09:00",
  endsAt: "2027-01-07T18:00:00+09:00",
  amount: "소득구간별 등록금 지원",
  summary: "1차 신청이 필수예요.",
  evidenceQuote: "신청기간: 2026. 11. 24. ~ 2027. 1. 7.",
  sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
  sourceLabel: "관리자 검수 완료",
  status: "verified",
  target: { maxIncomeBand: 9, note: "기초·차상위~9구간 재학생", extra: "무시" },
  confidenceNote: "공식 공지 확인 완료",
  verifiedAt: "2026-12-18T20:50:08+09:00",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("서버 일정: 응답 모양을 화면용 일정으로 바꾼다", () => {
  const items = parseLiveSchedules({ schedules: [API_ROW], count: 1 });
  assert.ok(items);
  assert.equal(items.length, 1);
  const [item] = items;
  assert.equal(item?.kind, "national_scholarship");
  assert.equal(item?.startsAt, "2026-11-24T09:00:00+09:00");
  assert.deepEqual(item?.target, {
    maxIncomeBand: 9,
    note: "기초·차상위~9구간 재학생",
  });
  assert.equal(item?.confidenceNote, "공식 공지 확인 완료");
  assert.equal(item?.status, "verified");
});

test("가장 최근에 확인한 날은 일정마다 저장된 검수 시각에서 고르고 한국 날짜로 센다", () => {
  const checked = (...times: (string | null)[]) =>
    lastCheckedDay(parseLiveSchedules({ schedules: times.map((verifiedAt, id) => ({ ...API_ROW, id: `s${id}`, verifiedAt })) }) ?? []);
  assert.equal(checked("2026-12-18T20:50:08+09:00", "2026-12-23T14:43:00+09:00", "2026-12-23T14:25:00+09:00"), "2026-12-23");
  // UTC로는 23일이지만 한국은 이미 24일이다
  assert.equal(checked("2026-12-18T20:50:08+09:00", "2026-12-23T15:30:00Z"), "2026-12-24");
  assert.equal(checked(null, "2026-12-18T20:50:08+09:00"), "2026-12-18");
  assert.equal(checked(null), null);
  assert.equal(lastCheckedDay([]), null);
});

test("서버 일정: 원문 주소·종류·상태가 올바르지 않은 행은 버린다", () => {
  const items = parseLiveSchedules({
    schedules: [
      API_ROW,
      { ...API_ROW, id: "a", sourceUrl: "javascript:alert(1)" },
      { ...API_ROW, id: "b", sourceUrl: "" },
      { ...API_ROW, id: "c", kind: "toString" },
      { ...API_ROW, id: "d", kind: "unknown" },
      { ...API_ROW, id: "e", status: "draft" },
      { ...API_ROW, id: "", title: "" },
      "문자열",
      null,
    ],
  });
  assert.deepEqual(
    items?.map((item) => item.id),
    [API_ROW.id],
  );
});

test("서버 일정: 날짜가 이상하면 null로 두고 빈 문구는 기본 문구로 채운다", () => {
  const items = parseLiveSchedules({
    schedules: [
      {
        ...API_ROW,
        startsAt: "아무 말",
        endsAt: null,
        amount: "",
        summary: "",
        evidenceQuote: null,
      },
    ],
  });
  const item = items?.[0];
  assert.equal(item?.startsAt, null);
  assert.equal(item?.endsAt, null);
  assert.equal(item?.amount, null);
  assert.match(item?.summary ?? "", /공식 공지 원문/);
  assert.equal(item?.evidenceQuote, "원문 발췌 없음");
});

test("서버 일정: 목록이 아니면 null", () => {
  assert.equal(parseLiveSchedules(null), null);
  assert.equal(parseLiveSchedules([]), null);
  assert.equal(parseLiveSchedules({ schedules: "x" }), null);
  assert.deepEqual(parseLiveSchedules({ schedules: [] }), []);
});

test("서버 일정 가져오기: 주소·성공·실패·네트워크 오류", async () => {
  const urls: string[] = [];
  const caches: (string | undefined)[] = [];
  const ok: typeof fetch = async (input, init) => {
    urls.push(String(input));
    caches.push(init?.cache);
    return jsonResponse({ schedules: [API_ROW] });
  };
  assert.equal((await fetchLiveSchedules("https://api.test/", ok))?.length, 1);
  // 방금 공개한 공고가 브라우저에 저장된 옛 목록에 가려지지 않는다
  assert.deepEqual(caches, ["no-cache"]);
  assert.deepEqual(urls, ["https://api.test/api/schedules"]);

  const bad: typeof fetch = async () => jsonResponse({}, 500);
  assert.equal(await fetchLiveSchedules("https://api.test", bad), null);
  const notList: typeof fetch = async () => jsonResponse({ nope: true });
  assert.equal(await fetchLiveSchedules("https://api.test", notList), null);
  const down: typeof fetch = async () => {
    throw new TypeError("network down");
  };
  assert.equal(await fetchLiveSchedules("https://api.test", down), null);
  assert.equal(await fetchLiveSchedules(undefined, ok), null);
  assert.equal(await fetchLiveSchedules("  ", ok), null);
});

const PUBLIC_ROW = {
  name: "국가근로장학금",
  org: "(재)한국장학재단",
  orgType: "한국장학재단",
  kind: "장학금",
  start: "2026-03-01",
  end: "2027-02-28",
  support: "시급 지급",
  income: "9구간 이하",
  grade: null,
  link: "https://www.kosaf.go.kr",
};

test("공공데이터: 응답을 검사하고 이상한 값은 비운다", () => {
  const list = parsePublicScholarships({
    items: [
      PUBLIC_ROW,
      { ...PUBLIC_ROW, name: "링크 위험", link: "javascript:alert(1)" },
      { ...PUBLIC_ROW, name: "시작일 이상", start: "상시" },
      { ...PUBLIC_ROW, name: "종료일 이상", end: "상시모집" },
      { ...PUBLIC_ROW, name: "" },
      42,
    ],
    dataDate: "2026.11.10",
    truncated: true,
  });
  assert.ok(list);
  assert.deepEqual(
    list.items.map((item) => item.name),
    ["국가근로장학금", "링크 위험", "시작일 이상"],
  );
  assert.equal(list.items[1]?.link, null);
  assert.equal(list.items[2]?.start, null);
  assert.equal(list.dataDate, "2026.11.10");
  assert.equal(list.truncated, true);
  assert.equal(parsePublicScholarships({ items: "x" }), null);
  assert.equal(parsePublicScholarships(null), null);
});

test("공공데이터 가져오기: 성공·실패·주소 없음", async () => {
  const ok: typeof fetch = async () =>
    jsonResponse({ items: [PUBLIC_ROW], dataDate: "2026.11.10" });
  const list = await fetchPublicScholarships("https://relay.test/api/kosaf", ok);
  assert.equal(list?.items.length, 1);
  assert.equal(list?.truncated, false);
  const bad: typeof fetch = async () => jsonResponse({ error: "x" }, 502);
  assert.equal(await fetchPublicScholarships("https://relay.test/x", bad), null);
  const down: typeof fetch = async () => {
    throw new TypeError("network down");
  };
  assert.equal(await fetchPublicScholarships("https://relay.test/x", down), null);
  assert.equal(await fetchPublicScholarships(undefined, ok), null);
});

test("날짜 계산: 한국 시간 오늘과 남은 일 수", () => {
  assert.equal(kstDate(new Date("2026-12-18T15:30:00Z")), "2026-12-19");
  assert.equal(kstDate(new Date("2026-12-18T14:59:00Z")), "2026-12-18");
  assert.equal(daysBetween("2026-12-18", "2026-12-31"), 13);
  assert.equal(daysBetween("2026-12-31", "2026-12-18"), -13);
});

test("공공데이터 상태 문구: 모집 중·오늘 마감·예정·마감", () => {
  const today = "2026-12-18";
  assert.deepEqual(
    publicScholarshipPhase({ start: "2026-03-01", end: "2026-12-31" }, today),
    { label: "신청 중 · 13일 남음", open: true },
  );
  assert.deepEqual(
    publicScholarshipPhase({ start: null, end: "2026-12-18" }, today),
    { label: "신청 중 · 오늘 마감", open: true },
  );
  assert.deepEqual(
    publicScholarshipPhase({ start: "2027-03-01", end: "2027-03-15" }, today),
    { label: "예정 · 73일 뒤 시작", open: false },
  );
  assert.deepEqual(
    publicScholarshipPhase({ start: "2026-01-01", end: "2026-12-17" }, today),
    { label: "마감", open: false },
  );
});

const DRAFT_ROW = { ...API_ROW, status: "draft", sourceLabel: "AI 추출 초안", verifiedAt: null };

test("서버 초안: draft 행만 받고 공개 시각은 비운다", () => {
  const draft = parseScheduleRow({ ...DRAFT_ROW, verifiedAt: "2026-12-18T20:50:08+09:00" }, "draft");
  assert.equal(draft?.status, "draft");
  assert.equal(draft?.verifiedAt, null);
  assert.equal(parseScheduleRow(DRAFT_ROW, "verified"), null);
  assert.equal(parseScheduleRow(API_ROW, "draft"), null);
  assert.equal(parseScheduleRow({ ...DRAFT_ROW, sourceUrl: "ftp://x" }, "draft"), null);
  const unlabeled = parseScheduleRow({ ...DRAFT_ROW, sourceLabel: "" }, "draft");
  assert.equal(unlabeled?.sourceLabel, "AI 추출 초안");
});

test("서버 초안 불러오기: 관리자 키는 헤더로만 보내고 초안만 받는다", async () => {
  const calls: { url: string; method: string | undefined; auth: string | null }[] = [];
  const ok: typeof fetch = async (input, init) => {
    calls.push({
      url: String(input),
      method: init?.method,
      auth: new Headers(init?.headers).get("authorization"),
    });
    return jsonResponse({ drafts: [DRAFT_ROW, { ...DRAFT_ROW, id: "x", status: "verified" }, "문자열"], count: 3 });
  };
  const result = await fetchServerDrafts("https://api.test/", "  secret-key  ", ok);
  assert.equal(result.ok, true);
  assert.deepEqual(result.ok ? result.value.map((item) => item.id) : [], [DRAFT_ROW.id]);
  assert.deepEqual(calls, [
    { url: "https://api.test/api/admin/drafts", method: "GET", auth: "Bearer secret-key" },
  ]);
  assert.ok(!calls[0]?.url.includes("secret-key"));
});

test("서버 초안 불러오기: 키가 없거나 헤더에 못 넣는 글자면 부르지 않고, 실패 이유를 나눈다", async () => {
  let called = 0;
  const spy: typeof fetch = async () => {
    called += 1;
    return jsonResponse({ drafts: [] });
  };
  assert.deepEqual(await fetchServerDrafts("https://api.test", "   ", spy), {
    ok: false,
    reason: "unauthorized",
  });
  assert.deepEqual(await fetchServerDrafts("https://api.test", "비밀 키", spy), {
    ok: false,
    reason: "unauthorized",
  });
  assert.deepEqual(await fetchServerDrafts(undefined, "k", spy), { ok: false, reason: "unavailable" });
  assert.equal(called, 0);

  const statusOf = (status: number): typeof fetch => async () => jsonResponse({}, status);
  const reason = async (status: number) => {
    const result = await fetchServerDrafts("https://api.test", "k", statusOf(status));
    return result.ok ? "ok" : result.reason;
  };
  assert.equal(await reason(401), "unauthorized");
  assert.equal(await reason(403), "forbidden");
  assert.equal(await reason(503), "not_configured");
  assert.equal(await reason(404), "not_found");
  assert.equal(await reason(422), "rejected");
  assert.equal(await reason(502), "unavailable");

  const notList: typeof fetch = async () => jsonResponse({ nope: true });
  assert.deepEqual(await fetchServerDrafts("https://api.test", "k", notList), { ok: false, reason: "unavailable" });
  const down: typeof fetch = async () => {
    throw new TypeError("network down");
  };
  assert.deepEqual(await fetchServerDrafts("https://api.test", "k", down), { ok: false, reason: "unavailable" });
});

test("초안 승인: POST로 보내고 검수 완료 일정을 돌려받는다", async () => {
  const calls: { url: string; method: string | undefined; auth: string | null }[] = [];
  const ok: typeof fetch = async (input, init) => {
    calls.push({
      url: String(input),
      method: init?.method,
      auth: new Headers(init?.headers).get("authorization"),
    });
    return jsonResponse({ schedule: API_ROW });
  };
  const result = await approveServerDraft("https://api.test", "secret-key", "a/b c", ok);
  assert.equal(result.ok, true);
  assert.equal(result.ok ? result.value.status : null, "verified");
  assert.deepEqual(calls, [
    {
      url: "https://api.test/api/admin/drafts/a%2Fb%20c/approve",
      method: "POST",
      auth: "Bearer secret-key",
    },
  ]);

  const stillDraft: typeof fetch = async () => jsonResponse({ schedule: DRAFT_ROW });
  assert.deepEqual(await approveServerDraft("https://api.test", "k", "id", stillDraft), {
    ok: false,
    reason: "unavailable",
  });
  const denied: typeof fetch = async () => jsonResponse({ error: "unauthorized" }, 401);
  assert.deepEqual(await approveServerDraft("https://api.test", "k", "id", denied), {
    ok: false,
    reason: "unauthorized",
  });
  const missing: typeof fetch = async () => jsonResponse({ error: "not_found" }, 404);
  assert.deepEqual(await approveServerDraft("https://api.test", "k", "id", missing), {
    ok: false,
    reason: "not_found",
  });
});

test("초안 반려: 사유를 본문으로 보내고, 사유가 없으면 부르지 않는다", async () => {
  const calls: { url: string; method: string | undefined; body: unknown }[] = [];
  const ok: typeof fetch = async (input, init) => {
    calls.push({
      url: String(input),
      method: init?.method,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
    });
    return jsonResponse({ schedule: DRAFT_ROW });
  };
  assert.deepEqual(await rejectServerDraft("https://api.test", "k", "id", "   ", ok), {
    ok: false,
    reason: "reason_required",
  });
  assert.equal(calls.length, 0);
  assert.deepEqual(await rejectServerDraft("https://api.test", "k", "a/b", " 마감일이 달라요 ", ok), {
    ok: true,
    value: true,
  });
  assert.deepEqual(calls, [
    { url: "https://api.test/api/admin/drafts/a%2Fb/reject", method: "POST", body: { reason: "마감일이 달라요" } },
  ]);
  const bad: typeof fetch = async () => jsonResponse({ error: "reason_required" }, 400);
  assert.deepEqual(await rejectServerDraft("https://api.test", "k", "id", "사유", bad), {
    ok: false,
    reason: "reason_required",
  });
});

test("관리자 실패 문구: 이유마다 다른 한국어 안내", () => {
  const reasons = ["unauthorized", "forbidden", "not_configured", "not_found", "rejected", "unavailable"] as const;
  const messages = reasons.map((reason) => adminFailureMessage(reason));
  assert.equal(new Set(messages).size, reasons.length);
  for (const message of messages) {
    assert.match(message, /[가-힣]/);
  }
});

test("초안 수정·학과/계열 target·stale 플래그를 올바르게 처리한다", async () => {
  const parsed = parseScheduleRow(
    { ...DRAFT_ROW, target: { majors: ["컴퓨터"], fields: ["이공·자연"] } },
    "draft",
  );
  assert.deepEqual(parsed?.target.majors, ["컴퓨터"]);
  assert.deepEqual(parsed?.target.fields, ["이공·자연"]);

  const staleList = parsePublicScholarships({ items: [PUBLIC_ROW], dataDate: "2026.11.10", stale: true });
  assert.equal(staleList?.stale, true);

  let method = "";
  let body: unknown = null;
  const res = await updateServerDraft(
    "https://api.test",
    "jwt-token",
    "d/1",
    { title: "수정된 제목", amount: "200만원" },
    async (_input, init) => {
      method = init?.method ?? "";
      body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
      return jsonResponse({ schedule: { ...DRAFT_ROW, title: "수정된 제목", amount: "200만원" } });
    },
  );
  assert.equal(method, "PATCH");
  assert.deepEqual(body, { title: "수정된 제목", amount: "200만원" });
  assert.equal(res.ok && res.value.title, "수정된 제목");
});

test("parseScheduleRow는 판정 AI(Jev) 결과를 읽고, 모양이 틀리면 버린다", () => {
  const base = {
    id: "d1",
    kind: "scholarship",
    title: "희망 장학금",
    startsAt: null,
    endsAt: "2027-01-07T18:00:00+09:00",
    sourceUrl: "https://example.test",
    status: "draft",
  };
  const aiCheck = {
    engine: "jev",
    model: "jev-1.16.0",
    checkedAt: "2026-12-19T09:00:00Z",
    notice: 0.95,
    scope: { choice: "교외", confidence: 0.8 },
    category: null,
    facts: [{ key: "endsAt", label: "신청 마감", claim: "2027년 1월 7일", yes: 0.2 }],
    flagged: true,
    reasons: ["신청 마감이 원문과 다를 수 있어요"],
  };
  assert.equal(parseScheduleRow({ ...base, aiCheck }, "draft")?.aiCheck?.flagged, true);
  assert.equal(parseScheduleRow({ ...base, aiCheck: { engine: "x" } }, "draft")?.aiCheck, undefined);
  assert.equal(parseScheduleRow(base, "draft")?.aiCheck, undefined);
});

test("parseScheduleRow는 확장 target 필드와 제출 서류·자격 요약·신청 방법을 읽는다", () => {
  const parsed = parseScheduleRow(
    {
      ...DRAFT_ROW,
      target: {
        minGpa: 3.5,
        gpaScale: "4.3",
        minCredits: 15,
        regions: ["경기", "경기", "수원시"],
        needAny: ["basic", "invalid", "singleParent"],
      },
      requiredDocuments: ["성적증명서", " ", "재학증명서"],
      eligibility: ["직전학기 15학점 이상"],
      howToApply: "이메일 제출",
    },
    "draft",
  );
  assert.deepEqual(parsed?.target, {
    minGpa: 3.5,
    gpaScale: "4.3",
    minCredits: 15,
    regions: ["경기", "수원시"],
    needAny: ["basic", "singleParent"],
  });
  assert.deepEqual(parsed?.requiredDocuments, ["성적증명서", "재학증명서"]);
  assert.deepEqual(parsed?.eligibility, ["직전학기 15학점 이상"]);
  assert.equal(parsed?.howToApply, "이메일 제출");
});
