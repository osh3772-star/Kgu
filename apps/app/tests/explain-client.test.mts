import assert from "node:assert/strict";
import { test } from "node:test";

import { aiExplanationSchema, claimsEligible, explainRequestSchema, inventedParts, isUnjudged } from "@kgu/shared";

import { DEMO_EXPLAIN_AI } from "../src/content/demo-explain-ai.ts";
import { storedExplanation } from "../src/lib/demo-explain-ai.ts";
import {
  buildExplainRequestFromEvaluation,
  buildExplainRequestFromPublic,
  requestAiExplanation,
} from "../src/lib/explain-client.ts";
import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import { DEFAULT_PROFILE, evaluateScholarship, type Evaluation, type ManagerProfile } from "../src/lib/manager-engine.ts";

/** 공공데이터의 대상 칸이 비어 있는 것 */
const NO_TARGET = { schools: null, years: null, majors: null, region: null, need: null, recommend: null } as const;

test("buildExplainRequestFromEvaluation은 스키마를 통과하고 긴 텍스트를 안전하게 자른다", () => {
  const evaluation: Evaluation = {
    scholarship: {
      id: "sched_abc",
      kind: "교외",
      org: "한국장학재단",
      name: "가".repeat(150),
      amount: "100만원",
      period: "2027-01-01 ~ 2027-01-20",
      deadline: "2027-01-20",
      desc: "나".repeat(1500),
      sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
      sourceLabel: "관리자 검수 완료",
      generic: false,
      rules: {},
      docs: [{ name: "재학증명서", cats: ["school"] }],
    },
    eligible: true,
    preparable: false,
    fit: "상",
    checks: [{ tone: "pass", text: "재학 중" }],
    gaps: [],
    score: 100,
  };
  const req = buildExplainRequestFromEvaluation(evaluation);
  assert.equal(explainRequestSchema.safeParse(req).success, true);
  assert.equal(req.scholarship.name.length, 120);
  assert.equal(req.scholarship.desc.length, 1200);

  const noticeOnly = buildExplainRequestFromEvaluation(evaluation, false);
  assert.equal(explainRequestSchema.safeParse(noticeOnly).success, true);
  assert.equal(noticeOnly.eligible, true);
  assert.equal(noticeOnly.fit, null);
  assert.deepEqual(noticeOnly.checks, []);
  assert.deepEqual(noticeOnly.gaps, []);
});

test("buildExplainRequestFromPublic은 이름·학번·연락처·캠퍼스 같은 개인정보를 절대 보내지 않는다", () => {
  const profile = {
    ...DEFAULT_PROFILE,
    realName: "홍길동",
    studentId: "202312345",
    phone: "010-1234-5678",
    campus: "수원" as const,
    year: "3",
    bracket: "4",
    gpa: "3.8",
    credits: "18",
    region: "경기도",
  };
  const req = buildExplainRequestFromPublic(
    {
      name: "경기도 미래인재 장학금",
      org: "경기도청",
      orgType: "지자체",
      kind: "장학금",
      start: "2027-01-05",
      end: "2027-01-25",
      support: "200만원",
      income: "8구간 이하",
      grade: "3.0 이상",
      link: "https://www.gg.go.kr/scholarship",
      ...NO_TARGET,
    },
    profile,
  );
  assert.equal(explainRequestSchema.safeParse(req).success, true);
  const serialized = JSON.stringify(req);
  assert.equal(serialized.includes("홍길동"), false);
  assert.equal(serialized.includes("202312345"), false);
  assert.equal(serialized.includes("010-1234-5678"), false);
  assert.equal(serialized.includes("수원"), false);
  assert.equal(serialized.includes("소득 4구간"), true);
  assert.equal(serialized.includes("경기도"), true);
});

test("장애·보훈·기초·차상위를 알 수 있는 말은 AI로 보내지 않는다", () => {
  const nat1 = SCHOLARSHIP_CATALOG.find((item) => item.id === "nat1")!;
  const forDisabled = { ...nat1, name: "장애 대학생 장학금", rules: { needAny: ["disabled" as const] } };
  const base: ManagerProfile = { ...DEFAULT_PROFILE, major: "컴퓨터공학전공", year: "3", semesters: "5", gpa: "2.5", credits: "18", region: "경기" };
  const secrets = /장애|보훈|기초|차상위|한부모|0구간|70점/;
  for (const flags of [{ disabled: true }, { basic: true, bracket: "0" }, { nearPoor: true, bracket: "0" }, { veteran: true }]) {
    const profile: ManagerProfile = { ...base, ...flags };
    // 자격이 맞는 학생과 아닌 학생의 요청이 같아야 결과로도 드러나지 않는다
    assert.deepEqual(
      buildExplainRequestFromEvaluation(evaluateScholarship(forDisabled, profile)),
      buildExplainRequestFromEvaluation(evaluateScholarship(forDisabled, base)),
    );
    const mine = buildExplainRequestFromEvaluation(evaluateScholarship(nat1, profile));
    for (const line of [...mine.checks, ...mine.gaps]) assert.doesNotMatch(line.text, secrets);
    const open = buildExplainRequestFromPublic({ name: "a", org: null, orgType: null, kind: null, start: null, end: "2027-01-01", support: null, income: null, grade: null, link: null, ...NO_TARGET }, profile);
    assert.doesNotMatch(JSON.stringify(open.checks), secrets);
  }
});

test("requestAiExplanation은 Gemini 설명과 Jev 판정을 파싱하고 오류를 한국어 문구로 돌려준다", async () => {
  const payload = buildExplainRequestFromPublic({
    name: "테스트 장학금",
    org: "OO재단",
    orgType: null,
    kind: null,
    start: null,
    end: "2027-02-01",
    support: "100만원",
    income: null,
    grade: null,
    link: null,
    ...NO_TARGET,
  });

  const ok = await requestAiExplanation(
    "https://api.test",
    "jwt-token",
    payload,
    async () =>
      new Response(
        JSON.stringify({
          status: "ok",
          model: "gemini-4-hydrogen",
          cached: true,
          explanation: {
            summary: "쉬운 요약입니다.",
            steps: ["원문을 확인해요."],
            caution: "마감일을 놓치지 마세요.",
          },
          jevCheck: {
            engine: "jev",
            model: "jev-1.16.0",
            checkedAt: "2026-12-20T05:00:00Z",
            worthApplying: 0.88,
            needsExtraCheck: 0.66,
            priority: { choice: "조건확인", confidence: 0.77 },
            verdictLabel: "도전해 볼 만해요 · 원문 조건 재확인 권장",
            cautionNote: "원문을 꼭 확인하세요.",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.cached, true);
    assert.equal(ok.jevCheck?.priority?.choice, "조건확인");
    assert.equal(ok.explanation.summary, "쉬운 요약입니다.");
  }

  const unauth = await requestAiExplanation(
    "https://api.test",
    "jwt-token",
    payload,
    async () => new Response(JSON.stringify({ message: "다시 로그인해 주세요." }), { status: 401 }),
  );
  assert.equal(unauth.ok, false);
  if (!unauth.ok) assert.equal(unauth.reason, "unauthorized");

  const limited = await requestAiExplanation(
    "https://api.test",
    "jwt-token",
    payload,
    async () => new Response(JSON.stringify({}), { status: 429 }),
  );
  assert.equal(limited.ok, false);
  if (!limited.ok) assert.equal(limited.reason, "rate_limited");
});

test("데모에 받아 둔 AI 설명은 형식이 맞고, 공고에 없는 숫자나 근거 없는 '신청 가능'이 없다", () => {
  assert.ok(DEMO_EXPLAIN_AI.length > 0);
  for (const item of DEMO_EXPLAIN_AI) {
    assert.ok(explainRequestSchema.safeParse(item.request).success, item.key);
    assert.ok(aiExplanationSchema.safeParse(item.explanation).success, item.key);
    const { summary, steps, caution } = item.explanation;
    const written = [summary, ...steps, caution ?? ""].join("\n");
    assert.deepEqual(inventedParts(written, JSON.stringify(item.request)), [], item.key);
    // 앱이 판정한 공고만 둔다. 대상이 아니라고 본 공고를 신청할 수 있다고 쓰지 않는다
    assert.equal(isUnjudged(item.request), false, item.key);
    if (!item.request.eligible) assert.equal(claimsEligible(written), false, item.key);
  }
});

test("받아 둔 AI 설명은 공고나 조건이 그대로일 때만 보여 준다", () => {
  const first = DEMO_EXPLAIN_AI[0];
  assert.ok(first);
  assert.equal(storedExplanation(DEMO_EXPLAIN_AI, first.key, first.request), first);
  const changed = { ...first.request, scholarship: { ...first.request.scholarship, period: "2027-02-01까지" } };
  assert.equal(storedExplanation(DEMO_EXPLAIN_AI, first.key, changed), null);
  assert.equal(storedExplanation(DEMO_EXPLAIN_AI, "sch:other", first.request), null);
});

test("판정하지 않은 공고의 설명에서 신청할 수 있다고 단정한 말만 골라낸다", () => {
  for (const text of ["지금 신청 가능으로 나왔어요.", "신청 가능해요.", "이 학생은 신청할 수 있어요."]) assert.equal(claimsEligible(text), true, text);
  for (const text of ["신청 가능 여부를 확인해요.", "신청할 수 있는지 먼저 확인해요.", "신청 기간 안에 서류를 내요."]) assert.equal(claimsEligible(text), false, text);
});
