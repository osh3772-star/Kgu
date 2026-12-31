import assert from "node:assert/strict";
import { test } from "node:test";

import { checkNotice, inventedParts, koreanDate, omittedFacts, parseTargetGrades, periodText, readNoticeFacts, writeNoticeCopy, type NoticeItemKey } from "./notice-assist.ts";
import { AI_NOTICE_COPY_JSON_SCHEMA, aiNoticeCopySchema } from "./notice-copy.ts";

const FULL = `[가상 공지] 2027학년도 1학기 도약 장학금
1. 신청 기간: 2027. 1. 11.(월) 09:00 ~ 1. 22.(금) 17:00
2. 신청 대상: 2~4학년 재학생 중 학자금 지원구간 8구간 이하
3. 성적 기준: 직전 학기 평점 3.0/4.5 이상, 12학점 이상 이수
4. 지원 금액: 1인당 100만 원
5. 신청 방법: 학과 사무실에 신청서 제출
6. 제출 서류: 신청서 1부, 성적증명서 1부, 통장 사본
7. 중복 수혜: 국가장학금과 함께 받을 수 있음
8. 결과 발표: 2027. 2. 5.(금)
9. 문의: 장학팀 031-000-0000`;

const states = (text: string) => Object.fromEntries(checkNotice(text).map((item) => [item.key, item.state])) as Record<NoticeItemKey, string>;

test("다 적힌 공지는 열 가지가 모두 있고 값도 그대로 읽는다", () => {
  assert.deepEqual([...new Set(Object.values(states(FULL)))], ["ok"]);
  assert.deepEqual(readNoticeFacts(FULL), {
    startDate: "2027-01-11",
    startTime: "09:00",
    endDate: "2027-01-22",
    endTime: "17:00",
    grades: [2, 3, 4],
    maxIncomeBand: 8,
    minGpa: 3,
    gpaScale: "4.5",
    minCredits: 12,
    amount: "1인당 100만 원",
    docs: ["신청서", "성적증명서", "통장 사본"],
    howToApply: "학과 사무실에 신청서 제출",
    overlap: "국가장학금과 함께 받을 수 있음",
    result: "2027. 2. 5.(금)",
    contact: "장학팀 031-000-0000",
  });
});

test("공문에 흔한 날짜 표기를 읽는다", () => {
  const cases: readonly (readonly [string, string, string, string | null])[] = [
    ["신청기간: 2026. 11. 24.(화) 09:00 ~ 2027. 1. 7.(목) 18:00", "2026-11-24", "2027-01-07", "18:00"],
    ["접수 기간 : 2026.12.09(수) 10:00~12.11(금) 23:59", "2026-12-09", "2026-12-11", "23:59"],
    ["신청 기간: 2027년 3월 2일 ~ 3월 12일 오후 6시까지", "2027-03-02", "2027-03-12", "18:00"],
    ["신청 기간: 2026-12-22 09:00 ~ 2027-01-05 24:00", "2026-12-22", "2027-01-05", "23:59"],
    ["신청 기간: 2026. 12. 28. ~ 1. 8.", "2026-12-28", "2027-01-08", null],
    ["2027학년도 1학기 안내\n신청 기간: 3. 2.(화)부터 3. 5.(금) 17시까지", "2027-03-02", "2027-03-05", "17:00"],
  ];
  for (const [text, start, end, time] of cases) {
    const facts = readNoticeFacts(text);
    assert.deepEqual([facts.startDate, facts.endDate, facts.endTime], [start, end, time], text);
  }
});

// 아래 문장들은 2026-12-23 경기대 통합 공지에 올라온 장학 공지와 재단 안내문의 표기를 옮긴 것이다
test("마감일만 적힌 공지를 읽는다", () => {
  for (const [text, end, time] of [
    ["신청 접수: ~ 2027. 1. 15.(금)", "2027-01-15", null],
    ["신청 기간 : ~ 2026. 01.03(일) 23시59분까지", "2026-01-03", "23:59"],
    ["2027 신규 장학생 모집 ( ~ 2027.01.15.(금))", "2027-01-15", null],
    ["접수 기한: 2027년 1월 4일(월) 18:00까지", "2027-01-04", "18:00"],
  ] as const) {
    const facts = readNoticeFacts(text);
    assert.deepEqual([facts.startDate, facts.endDate, facts.endTime], [null, end, time], text);
  }
  assert.equal(readNoticeFacts("신청 기간: ~ 1. 15.").endDate, null);
  assert.equal(readNoticeFacts("결과 발표: 2027. 2. 5.까지").endDate, null);
  const copy = writeNoticeCopy({ title: "장학생 모집", text: "신청 접수: ~ 2027. 1. 15.(금)" });
  assert.match(copy.message, /신청: 1월 15일\(금\)까지/);
  assert.equal(copy.faqs[0]?.answer, "1월 15일(금)까지 신청할 수 있어요.");
});

test("날짜와 요일이 달력과 안 맞으면 맞는 연도까지 알려 준다", () => {
  const dates = (text: string) => checkNotice(text).find((item) => item.key === "dates");
  assert.equal(dates("신청 기간 : ~ 2026. 01.03(일) 23시59분까지")?.tip, "2026년 1월 3일은 토요일이에요. 일요일인 해는 2027년이에요. 연도나 요일을 확인해 주세요.");
  assert.equal(dates("신청 기간: 2027. 2. 30.(화)까지")?.tip, "2027년 2월 30일은 없는 날짜예요.");
  assert.equal(dates(FULL), undefined);
  assert.equal(dates("접수기간: 2026년 12월 14일(월) ~ 2027년 1월 20일(수) 자정까지"), undefined);
});

test("재단 안내문에 흔한 표기를 틀리게 읽지 않는다", () => {
  const item = (text: string, key: NoticeItemKey) => checkNotice(text).find((entry) => entry.key === key);
  assert.match(item("접수기간: 2026년 12월 14일(월) ~ 2027년 1월 20일(수) 자정까지", "closeTime")?.tip ?? "", /자정/);
  assert.equal(readNoticeFacts("지원 금액: 매 학기 등록금 전액과 학업장려금 250만 원").amount, "매 학기 등록금 전액과 학업장려금 250만 원");
  assert.equal(readNoticeFacts("* 이번 학기 등록금 실 납입 금액이 50만 원 이하인 경우 수혜 불가합니다.").amount, null);
  assert.deepEqual(readNoticeFacts("제출 서류: 지원서, 개인정보 수집·이용 동의서").docs, ["지원서", "개인정보 수집·이용 동의서"]);
  assert.deepEqual(readNoticeFacts("제출 서류: 지원서·성적증명서").docs, ["지원서", "성적증명서"]);
  assert.equal(item("성적 기준: 직전 학기 백분위 70점, 12학점 이상 이수", "grade")?.state, "ok");
});

test("없는 날짜나 신청 기간이 아닌 기간은 신청 기간으로 읽지 않는다", () => {
  for (const text of [
    "신청 기간: 2027. 2. 30. ~ 2. 31.",
    "근무 기간: 2027. 3. 2. ~ 6. 18.",
    "결과 발표 기간: 2027. 2. 1. ~ 2. 5.",
    "신청 기간: 3. 2. ~ 3. 5.",
    "신청 기간: 추후 공지",
  ]) {
    assert.equal(readNoticeFacts(text).endDate, null, text);
    assert.equal(states(text).period, "missing", text);
  }
});

test("마감 시각은 기간 줄에 없으면 따로 적은 줄에서 읽는다", () => {
  const text = "신청 기간: 2027. 1. 11. ~ 1. 22.\n마감 시각: 오후 5시까지\n결과 발표: 2월 5일 10:00";
  assert.equal(readNoticeFacts(text).endTime, "17:00");
  // 발표 시각을 마감 시각으로 읽으면 안 된다
  assert.equal(readNoticeFacts("신청 기간: 2027. 1. 11. ~ 1. 22.\n결과 발표: 2월 5일 10:00까지").endTime, null);
});

test("모자란 내용은 unclear, 없는 내용은 missing이고 까닭과 문장 틀이 있다", () => {
  const items = checkNotice("신청 기간: 2027. 1. 11. ~ 1. 22.\n신청 대상: 우수 학생\n성적 기준: 평점 3.0 이상\n결과 발표: 추후 공지\n문의: 장학팀");
  const state = Object.fromEntries(items.map((item) => [item.key, item.state]));
  assert.deepEqual(state, {
    period: "ok",
    closeTime: "missing",
    target: "unclear",
    grade: "unclear",
    amount: "missing",
    docs: "missing",
    apply: "missing",
    overlap: "missing",
    result: "unclear",
    contact: "unclear",
  });
  for (const item of items) {
    assert.equal(item.tip === null, item.state === "ok", item.key);
    assert.ok(item.ask.endsWith("?"));
  }
  assert.match(items.find((item) => item.key === "grade")?.tip ?? "", /4\.5 만점인지 4\.3 만점인지/);
});

test("모자란 줄 뒤에 제대로 적은 줄을 덧붙이면 채운 것으로 본다", () => {
  const poor = "신청 대상: 우수 학생\n성적 기준: 평점 3.0 이상\n결과 발표: 추후 공지\n문의: 장학팀";
  const state = states(`${poor}\n신청 대상: 3학년 재학생\n성적 기준: 평점 3.0/4.5 이상\n결과 발표: 2월 5일\n문의: 장학팀 031-000-0000`);
  assert.deepEqual([state.target, state.grade, state.result, state.contact], ["ok", "ok", "ok", "ok"]);
});

test("빈칸이 남은 문장 틀을 넣어도 채운 것으로 세지 않는다", () => {
  const filled = checkNotice("장학금 안내").map((item) => item.template).join("\n");
  const state = states(`장학금 안내\n${filled}`);
  for (const key of ["period", "closeTime", "contact", "result", "amount", "grade"] as const) {
    assert.notEqual(state[key], "ok", key);
  }
});

test("성적 제한이나 서류가 없다고 적은 것도 적은 것으로 본다", () => {
  const state = states("성적 기준: 성적 제한 없음\n제출 서류: 없음");
  assert.equal(state.grade, "ok");
  assert.equal(state.docs, "ok");
});

test("규칙으로 쓴 안내 글에는 공지에 있는 것만 들어간다", () => {
  const copy = writeNoticeCopy({ title: "도약 장학금", text: FULL, sourceUrl: "https://example.ac.kr/1" });
  assert.match(copy.message, /^도약 장학금\n\n신청: 1월 11일\(월\) 09:00 ~ 1월 22일\(금\) 17:00\n대상: 2~4학년, 소득 8구간 이하, 평점 3\.0\/4\.5 이상, 12학점 이상 이수\n/);
  assert.match(copy.message, /원문: https:\/\/example\.ac\.kr\/1$/);
  assert.equal(copy.faqs.length, 10);
  assert.deepEqual(inventedParts(`${copy.message.split("원문:")[0]} ${copy.faqs.map((faq) => faq.answer).join(" ")}`, FULL), []);

  const short = writeNoticeCopy({ title: "도약 장학금", text: "신청 기간: 2027. 1. 11. ~ 1. 22." });
  assert.equal(short.message, "도약 장학금\n\n신청: 1월 11일(월) ~ 1월 22일(금)");
  assert.deepEqual(short.faqs.map((faq) => faq.question), ["언제부터 언제까지 신청하나요?"]);
});

test("AI가 지어낸 숫자와 틀린 요일을 잡고, 표기만 다른 것은 넘긴다", () => {
  assert.deepEqual(inventedParts("1월 22일(금) 오후 5시까지, 1,000,000원", FULL), []);
  assert.deepEqual(inventedParts("1월 25일까지 200만 원", FULL), ["25", "200"]);
  assert.deepEqual(inventedParts("1월 22일(목)까지", FULL), ["1월 22일(목)"]);
  assert.deepEqual(inventedParts("문의 031-123-0000", FULL), ["123"]);
  assert.equal(koreanDate("2027-02-05"), "2월 5일(금)");
  const facts = readNoticeFacts(FULL);
  assert.equal(periodText({ ...facts, startDate: null }), "1월 22일(금) 17:00까지");
  assert.equal(periodText({ ...facts, startDate: null, endDate: null }), null);
});

test("AI가 마감·조건·금액·문의처를 빠뜨리면 잡고, 표기만 다른 것은 넘긴다", () => {
  const full = "1월 22일 오후 5시까지. 2~4학년, 소득 8분위 이하, 평점 3.0/4.5 이상, 12학점 이상. 1,000,000원. 문의 031-000-0000";
  assert.deepEqual(omittedFacts({ message: full, faqs: [] }, FULL), []);
  assert.deepEqual(omittedFacts(writeNoticeCopy({ title: "도약", text: FULL }), FULL), []);
  assert.deepEqual(omittedFacts({ message: "3학년도 받는 도약 장학금", faqs: [] }, FULL), [
    "대상 2~4학년", "소득 8구간 이하", "평점 3.0 이상", "12학점 이상", "마감일 1월 22일(금)", "마감 시각 17:00", "금액 1인당 100만 원", "문의처 031-000-0000",
  ]);
  // 2026-12-23 운영 AI가 실제로 쓴 답: 성적 조건을 빼고 "신청할 수 있어요"라고 했다
  const answer = "2~4학년 재학생 중 학자금 지원구간 8구간 이하인 학생이 신청할 수 있어요.";
  assert.deepEqual(omittedFacts({ message: full, faqs: [{ question: "누가 신청할 수 있나요?", answer }] }, FULL), [
    "'누가 신청할 수 있나요?'의 답에 평점 3.0 이상", "'누가 신청할 수 있나요?'의 답에 12학점 이상",
  ]);
  assert.deepEqual(omittedFacts({ message: "아무 말", faqs: [] }, "장학금 안내"), []);
});

test("AI 답 형식(zod)과 모델에 넘기는 형식이 같다", () => {
  assert.deepEqual(Object.keys(aiNoticeCopySchema.shape).sort(), [...AI_NOTICE_COPY_JSON_SCHEMA.required].sort());
  assert.deepEqual(Object.keys(aiNoticeCopySchema.shape.faqs.element.shape).sort(), [...AI_NOTICE_COPY_JSON_SCHEMA.properties.faqs.items.required].sort());
});

test("줄여 쓴 기간, 학년도와 다른 해, 이하와 제외를 바르게 읽는다", () => {
  const period = (text: string) => { const { startDate, endDate, endTime } = readNoticeFacts(text); return [startDate, endDate, endTime]; };
  assert.deepEqual(period("신청 기간: 2027년 1월 4일 ~ 15일"), ["2027-01-04", "2027-01-15", null]);
  assert.deepEqual(period("신청 기간: 2027. 1. 4.(월) ~ 15.(금) 오후 5시"), ["2027-01-04", "2027-01-15", "17:00"]);
  assert.deepEqual(period("2027학년도 1학기 장학생 모집\n신청 기간: 12. 21. ~ 1. 8."), ["2026-12-21", "2027-01-08", null]);
  assert.deepEqual(period("2026학년도 2학기 장학생 모집\n신청 기간: 12. 1. ~ 12. 4."), ["2026-12-01", "2026-12-04", null]);
  for (const name of ["2026학년도 도약 장학금", "2026학년도 제2학기 장학금", "2026학년도(2학기) 장학금", "2026학년도 동계 근로"]) {
    assert.deepEqual(period(`${name}\n신청 기간: 12. 1. ~ 12. 4.`), ["2026-12-01", "2026-12-04", null], name);
  }
  assert.deepEqual(period("2027학년도 제1학기 장학금\n신청 기간: 12. 1. ~ 12. 4."), ["2026-12-01", "2026-12-04", null]);
  assert.deepEqual(parseTargetGrades("3학년 이하"), [1, 2, 3]);
  assert.deepEqual(parseTargetGrades("재학생(4학년 제외)"), [1, 2, 3]);
  assert.deepEqual(parseTargetGrades("1~4학년 (1학년 제외)"), [2, 3, 4]);
  assert.equal(readNoticeFacts("직전학기 3.5학점 이상").minCredits, null);
});
