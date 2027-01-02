import assert from "node:assert/strict";
import { test } from "node:test";

import { parseAiCheck } from "./ai-check.ts";
import { DEFAULT_DECISION_MODEL, guessDecisionTokens, readDecisionReply, toDecisionBody } from "./decision.ts";
import {
  buildJevRequest,
  buildStudentJevRequest,
  JEV_STATE_MAX_CHARS,
  kstDateText,
  parseStudentJevCheck,
  STUDENT_PRIORITY_CRITERIA,
  summarizeJev,
  summarizeStudentJev,
} from "./jev.ts";

const draft = {
  title: "2027 희망 장학금",
  startsAt: "2026-12-01T00:00:00+09:00",
  endsAt: "2027-01-07T18:00:00+09:00",
  amount: "100만원",
  grades: [2, 3],
  eligibility: ["직전학기 평점 3.0 이상", "소득 8구간 이하"],
};

test("kstDateText는 한국 날짜로 바꾼다", () => {
  assert.equal(kstDateText("2027-01-06T15:00:00Z"), "2027년 1월 7일");
  assert.equal(kstDateText(null), null);
  assert.equal(kstDateText("bad"), null);
});

test("buildJevRequest는 공식 형식(model·state·questions)으로 공고 여부·분류·사실마다 질문을 만든다", () => {
  const { request, facts } = buildJevRequest(draft, `  ${"가".repeat(JEV_STATE_MAX_CHARS + 50)}  `);
  assert.equal(request.model, DEFAULT_DECISION_MODEL);
  assert.equal(request.state.length, JEV_STATE_MAX_CHARS);
  assert.deepEqual(
    facts.map((fact) => fact.key),
    ["title", "startsAt", "endsAt", "amount", "grades", "eligibility_0", "eligibility_1"],
  );
  assert.equal(request.questions["notice"]?.type, "noul");
  const scope = request.questions["scope"];
  assert.ok(scope && scope.type === "choice" && "교외" in scope.criteria);
  assert.match(request.questions["fact_endsAt"]?.instructions ?? "", /2027년 1월 7일/);
  assert.equal(Object.keys(request.questions).length, 3 + facts.length);
});

test("buildJevRequest는 최소 평점과 제출 서류도 함께 확인 질문에 넣는다", () => {
  const { request, facts } = buildJevRequest(
    {
      ...draft,
      minGpa: 3.2,
      gpaScale: "4.5",
      requiredDocuments: ["성적증명서", "재학증명서"],
    },
    "본문",
  );
  assert.ok(facts.some((f) => f.key === "minGpa" && f.claim === "3.2/4.5"));
  assert.ok(facts.some((f) => f.key === "requiredDocuments" && f.claim === "성적증명서, 재학증명서"));
  assert.match(request.questions["fact_minGpa"]?.instructions ?? "", /3\.2\/4\.5/);
  assert.match(request.questions["fact_requiredDocuments"]?.instructions ?? "", /성적증명서, 재학증명서/);
});

test("buildJevRequest는 없는 값은 묻지 않는다", () => {
  const { facts } = buildJevRequest({ title: "x", startsAt: null, endsAt: null, amount: null }, "본문");
  assert.deepEqual(
    facts.map((fact) => fact.key),
    ["title"],
  );
});

function answers(overrides: Record<string, unknown> = {}) {
  return {
    model: "jev-1.16.0",
    answers: {
      notice: { type: "noul", noul: 0.97 },
      scope: { type: "choice", choice: "교외", confidence: 0.8, probabilities: { 교외: 0.8 } },
      category: { type: "choice", choice: "소득", confidence: 0.6, probabilities: { 소득: 0.6 } },
      fact_title: { type: "noul", noul: 0.95 },
      fact_startsAt: { type: "noul", noul: 0.9 },
      fact_endsAt: { type: "noul", noul: 0.92 },
      fact_amount: { type: "noul", noul: 0.88 },
      fact_grades: { type: "noul", noul: 0.7 },
      fact_eligibility_0: { type: "noul", noul: 0.81 },
      fact_eligibility_1: { type: "noul", noul: 0.77 },
      ...overrides,
    },
    usage: { input_tokens: 900, output_tokens: 20 },
  };
}

test("summarizeJev는 모두 높으면 표시하지 않고, 저장했다 읽어도 같다", () => {
  const { facts } = buildJevRequest(draft, "본문");
  const check = summarizeJev(answers(), facts, "2026-12-19T09:00:00Z");
  assert.ok(check);
  assert.equal(check.flagged, false);
  assert.equal(check.scope?.choice, "교외");
  assert.equal(check.category?.choice, "소득");
  assert.equal(check.facts.length, facts.length);
  assert.deepEqual(parseAiCheck(JSON.parse(JSON.stringify(check))), check);
});

test("summarizeJev는 공고가 아니거나 원문과 다른 값이 있으면 이유와 함께 표시한다", () => {
  const { facts } = buildJevRequest(draft, "본문");
  const check = summarizeJev(
    answers({ notice: { type: "noul", noul: 0.2 }, fact_endsAt: { type: "noul", noul: 0.1 } }),
    facts,
    "2026-12-19T09:00:00Z",
  );
  assert.ok(check);
  assert.equal(check.flagged, true);
  assert.equal(check.reasons.length, 2);
  assert.match(check.reasons[1] ?? "", /신청 마감 "2027년 1월 7일".*10%/);
});

test("summarizeJev는 형식이 틀리거나 답이 빠지면 null", () => {
  const { facts } = buildJevRequest(draft, "본문");
  assert.equal(summarizeJev({ answers: {} }, facts, "t"), null);
  assert.equal(summarizeJev(answers({ fact_amount: undefined }), facts, "t"), null);
  assert.equal(summarizeJev(answers({ notice: { type: "noul", noul: 1.4 } }), facts, "t"), null);
  const odd = summarizeJev(answers({ scope: { type: "choice", choice: "우주", confidence: 0.9 } }), facts, "t");
  assert.equal(odd?.scope, null, "모르는 보기는 버린다");
});

test("parseAiCheck는 모양이 틀리면 null이다", () => {
  assert.equal(parseAiCheck(null), null);
  assert.equal(parseAiCheck({ engine: "gemini" }), null);
  assert.equal(parseAiCheck({ engine: "jev", model: "", checkedAt: "t" }), null);
});

test("buildStudentJevRequest와 summarizeStudentJev는 학생용 판정 요약을 만들고 잘못된 응답은 null을 돌려준다", () => {
  const explainInput = {
    scholarship: {
      name: "신규 재단 장학금",
      org: "OO재단",
      kind: "교외" as const,
      amount: "200만원",
      period: "2027-01-01 ~ 2027-01-15",
      desc: "전국 대학생 대상 생활비 지원",
      sourceUrl: "https://example.org/notice",
      docs: ["재학증명서"],
    },
    eligible: true,
    fit: "중" as const,
    checks: [{ tone: "info" as const, text: "내 조건: 재학, 소득 5구간" }],
    gaps: [{ tone: "need" as const, text: "지역 제한 여부 확인 필요" }],
  };
  const req = buildStudentJevRequest(explainInput);
  assert.equal(req.model, DEFAULT_DECISION_MODEL);
  assert.match(req.state, /신규 재단 장학금/);
  assert.equal(req.questions["worth_applying"]?.type, "noul");
  assert.equal(req.questions["needs_extra_check"]?.type, "noul");
  assert.match(req.state, /규칙 판정: 걸리는 조건은 없지만 아직 확인하지 못한 조건이 있음/);
  // 판정하지 않은 공고를 신청 가능하다고 넘기지 않는다
  assert.match(buildStudentJevRequest({ ...explainInput, fit: null }).state, /규칙 판정: 앱이 대상 여부를 판정하지 못함/);
  const priorityQ = req.questions["priority"];
  assert.ok(priorityQ && priorityQ.type === "choice" && Object.keys(STUDENT_PRIORITY_CRITERIA).every((k) => k in priorityQ.criteria));

  const highCaution = summarizeStudentJev(
    {
      model: "jev-1.16.0",
      answers: {
        worth_applying: { type: "noul", noul: 0.85 },
        needs_extra_check: { type: "noul", noul: 0.72 },
        priority: { type: "choice", choice: "조건확인", confidence: 0.78 },
      },
    },
    "2026-12-20T05:00:00Z",
  );
  assert.ok(highCaution);
  assert.equal(highCaution.verdictLabel, "도전해 볼 만해요 · 원문 조건 재확인 권장");
  assert.ok(highCaution.cautionNote);
  assert.deepEqual(parseStudentJevCheck(JSON.parse(JSON.stringify(highCaution))), highCaution);

  const clearOk = summarizeStudentJev(
    {
      model: "jev-1.16.0",
      answers: {
        worth_applying: { type: "noul", noul: 0.9 },
        needs_extra_check: { type: "noul", noul: 0.2 },
        priority: { type: "choice", choice: "바로신청", confidence: 0.81 },
      },
    },
    "2026-12-20T05:00:00Z",
  );
  assert.equal(clearOk?.verdictLabel, "지금 조건으로 도전해 볼 만해요");
  assert.equal(clearOk?.cautionNote, null);

  assert.equal(summarizeStudentJev({ model: "jev-1.16.0", answers: {} }, "t"), null);
  assert.equal(parseStudentJevCheck({ engine: "gemini" }), null);
});

test("디시전 2로 보낼 모양을 만들고, 쓴 양이 없는 답은 쓰지 않는다", () => {
  const request = { model: DEFAULT_DECISION_MODEL, state: "글", questions: { q: { type: "noul", instructions: "?" } } };
  assert.deepEqual(JSON.parse(toDecisionBody(request)), { model: "gemini-decision-2", input: "글", questions: request.questions });
  assert.ok(guessDecisionTokens(request, { data: "A".repeat(1_000_000), mimeType: "image/jpeg" }) < 10_000);
  const answers = { q: { type: "noul", noul: 0.8 } };
  assert.deepEqual(readDecisionReply({ answers, usage: { total_input_tokens: 9 } }, "m"), { model: "m", answers, tokens: 9 });
  for (const odd of [null, {}, { answers }, { answers, usage: { total_input_tokens: -1 } }]) assert.equal(readDecisionReply(odd, "m"), null);
});
