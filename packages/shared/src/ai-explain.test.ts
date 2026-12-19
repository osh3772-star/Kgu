import assert from "node:assert/strict";
import { test } from "node:test";

import {
  AI_EXPLANATION_JSON_SCHEMA,
  aiExplanationSchema,
  explainRequestSchema,
} from "./ai-explain.ts";

const request = {
  scholarship: {
    name: "미래잡끼 유형Ⅱ",
    org: "경기대학교",
    kind: "교내",
    amount: "최대 100만원",
    period: "2026-12-22 ~ 2027-01-05",
    desc: "자격증 취득 장학금",
    sourceUrl: "https://www.kyonggi.ac.kr/www/selectBbsNttView.do?nttNo=1",
    docs: ["재학증명서", "자격증 사본"],
  },
  eligible: true,
  fit: "상",
  checks: [{ tone: "pass", text: "재학 중이에요" }],
  gaps: [{ tone: "need", text: "자격증 사본을 준비해야 해요" }],
};

test("설명 JSON Schema 필드 목록이 zod 스키마와 같다", () => {
  assert.deepEqual(
    [...AI_EXPLANATION_JSON_SCHEMA.required].sort(),
    Object.keys(aiExplanationSchema.shape).sort(),
  );
  assert.deepEqual(
    Object.keys(AI_EXPLANATION_JSON_SCHEMA.properties).sort(),
    Object.keys(aiExplanationSchema.shape).sort(),
  );
});

test("설명 요청: 정상 요청은 통과하고, 원문 링크는 http(s)만 받는다", () => {
  assert.equal(explainRequestSchema.safeParse(request).success, true);
  assert.equal(
    explainRequestSchema.safeParse({ ...request, scholarship: { ...request.scholarship, sourceUrl: null } }).success,
    true,
  );
  assert.equal(
    explainRequestSchema.safeParse({
      ...request,
      scholarship: { ...request.scholarship, sourceUrl: "javascript:alert(1)" },
    }).success,
    false,
  );
});

test("설명 요청: 너무 길거나 모르는 값은 막는다", () => {
  assert.equal(
    explainRequestSchema.safeParse({ ...request, scholarship: { ...request.scholarship, name: "" } }).success,
    false,
  );
  assert.equal(
    explainRequestSchema.safeParse({ ...request, scholarship: { ...request.scholarship, desc: "가".repeat(1201) } })
      .success,
    false,
  );
  assert.equal(explainRequestSchema.safeParse({ ...request, fit: "최상" }).success, false);
  assert.equal(
    explainRequestSchema.safeParse({ ...request, checks: Array.from({ length: 25 }, () => request.checks[0]) })
      .success,
    false,
  );
});

test("설명 응답: 할 일이 비었거나 빈 문장이면 다시 시킨다", () => {
  assert.equal(
    aiExplanationSchema.safeParse({ summary: "신청할 수 있어요.", steps: ["서류 준비"], caution: null }).success,
    true,
  );
  assert.equal(aiExplanationSchema.safeParse({ summary: "요약", steps: [], caution: null }).success, false);
  assert.equal(aiExplanationSchema.safeParse({ summary: "  ", steps: ["a"], caution: null }).success, false);
  assert.equal(aiExplanationSchema.safeParse({ summary: "요약", steps: ["a"], caution: "" }).success, false);
});
