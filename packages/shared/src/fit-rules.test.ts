import assert from "node:assert/strict";
import { test } from "node:test";

import {
  documentCategoriesOf,
  fitRuleSetSchema,
  judgeFit,
  judgeFitFromRow,
  type FitProfile,
  type FitRuleSet,
} from "./fit-rules.ts";

// 가상의 장학금 규칙(데모용). 실제 경기대 장학금 조건이 아니다.
const SAMPLE_RULES: FitRuleSet = {
  required: [
    { type: "gpa_min", value: 3.5 },
    { type: "income_band_max", value: 8 },
  ],
  preferred: [
    { type: "volunteer_hours_min", value: 20, label: "봉사" },
    { type: "certificate_count_min", value: 1 },
    { type: "has_document", category: "self_intro" },
  ],
  levels: { high: 2, mid: 1 },
};

const BASE_PROFILE: FitProfile = {
  gpa: 3.8,
  incomeBand: 4,
  grade: 3,
  semesterCount: 5,
  hasParttimeJob: false,
  volunteerHours: 30,
  kguPlusPoints: null,
  certificateCount: 2,
  documentCategories: ["self_intro"],
};

test("샘플 규칙은 스키마를 통과한다", () => {
  assert.equal(fitRuleSetSchema.safeParse(SAMPLE_RULES).success, true);
});

test("우대 조건을 다 채우면 상이고 근거가 붙는다", () => {
  const result = judgeFit(SAMPLE_RULES, BASE_PROFILE, 3);
  assert.equal(result.eligible, true);
  assert.equal(result.level, "상");
  assert.equal(result.preferredMet, 3);
  assert.equal(result.ruleVersion, 3);
  assert.ok(result.met.includes("학점 3.80 (3.50 이상)"));
  assert.ok(result.met.includes("봉사: 봉사 30시간 (20시간 이상)"));
  assert.deepEqual(result.shortfalls, []);
});

test("같은 규칙과 같은 입력이면 결과가 항상 같다", () => {
  const first = judgeFit(SAMPLE_RULES, BASE_PROFILE, 1);
  for (let index = 0; index < 20; index += 1) {
    assert.deepEqual(judgeFit(SAMPLE_RULES, structuredClone(BASE_PROFILE), 1), first);
  }
});

test("우대 조건 개수에 따라 상·중·하가 나뉜다", () => {
  const mid = judgeFit(
    SAMPLE_RULES,
    { ...BASE_PROFILE, volunteerHours: 5, documentCategories: [] },
    1,
  );
  assert.equal(mid.level, "중");
  assert.ok(mid.shortfalls.includes("봉사: 봉사 15시간 모자람"));
  assert.ok(mid.shortfalls.includes("자기소개서 서류 없음 (보관함에 올려 주세요)"));

  const low = judgeFit(
    SAMPLE_RULES,
    { ...BASE_PROFILE, volunteerHours: 0, certificateCount: 0, documentCategories: [] },
    1,
  );
  assert.equal(low.level, "하");
  assert.equal(low.preferredMet, 0);
});

test("필수 조건이 확인된 값으로 안 맞으면 제외하고 모자란 만큼 알려 준다", () => {
  const result = judgeFit(SAMPLE_RULES, { ...BASE_PROFILE, gpa: 3.3 }, 1);
  assert.equal(result.eligible, false);
  assert.equal(result.level, null);
  assert.ok(result.shortfalls.includes("학점 0.20 모자람"));
});

test("소득분위 초과는 제외, 0구간은 기초·차상위로 표시한다", () => {
  const over = judgeFit(SAMPLE_RULES, { ...BASE_PROFILE, incomeBand: 9 }, 1);
  assert.equal(over.eligible, false);
  assert.ok(over.shortfalls.includes("소득분위 8구간 이하만 대상 (지금 9구간)"));

  const zero = judgeFit(SAMPLE_RULES, { ...BASE_PROFILE, incomeBand: 0 }, 1);
  assert.ok(zero.met.includes("소득분위 기초·차상위 (8구간 이하)"));
});

test("필수 조건 값을 안 넣었으면 제외하지 않고 확인 필요로 둔다", () => {
  const result = judgeFit(SAMPLE_RULES, { ...BASE_PROFILE, incomeBand: null }, 1);
  assert.equal(result.eligible, true);
  assert.equal(result.needsCheck, true);
  assert.equal(result.level, "상");
  assert.ok(result.unknown.includes("소득분위 입력 필요 (8구간 이하)"));
  assert.match(result.summary, /확인이 필요/);
});

test("학년·학기·근로 조건을 판정한다", () => {
  const rules: FitRuleSet = {
    required: [
      { type: "grade_in", values: [4, 2, 3] },
      { type: "semester_max", value: 8 },
      { type: "parttime_job", value: true },
    ],
    preferred: [],
    levels: { high: 0, mid: 0 },
  };
  const ok = judgeFit(rules, { ...BASE_PROFILE, hasParttimeJob: true }, 1);
  assert.equal(ok.level, "상");
  assert.ok(ok.met.includes("3학년 (2·3·4학년 대상)"));
  assert.equal(ok.summary, "필수 조건만 있는 장학금이에요.");

  const bad = judgeFit(rules, { ...BASE_PROFILE, grade: 1, semesterCount: 10 }, 1);
  assert.equal(bad.eligible, false);
  assert.ok(bad.shortfalls.includes("2·3·4학년만 대상 (지금 1학년)"));
  assert.ok(bad.shortfalls.includes("이수 학기 2학기 초과"));
  assert.ok(bad.shortfalls.includes("근로·아르바이트 중인 학생만 대상"));
});

test("잘못된 규칙은 스키마에서 막는다", () => {
  assert.equal(
    fitRuleSetSchema.safeParse({ ...SAMPLE_RULES, levels: { high: 1, mid: 2 } }).success,
    false,
  );
  assert.equal(
    fitRuleSetSchema.safeParse({ ...SAMPLE_RULES, levels: { high: 4, mid: 1 } }).success,
    false,
  );
  assert.equal(
    fitRuleSetSchema.safeParse({
      ...SAMPLE_RULES,
      required: [{ type: "gpa_min", value: 5 }],
    }).success,
    false,
  );
  assert.equal(
    fitRuleSetSchema.safeParse({
      ...SAMPLE_RULES,
      required: [{ type: "unknown_rule", value: 1 }],
    }).success,
    false,
  );
});

test("DB 행으로 판정하면 버전이 결과에 남고, 모양이 틀리면 판정하지 않는다", () => {
  const ok = judgeFitFromRow({ rules: SAMPLE_RULES, version: 7 }, BASE_PROFILE);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.result.ruleVersion, 7);
  }
  const bad = judgeFitFromRow({ rules: { required: "x" }, version: 2 }, BASE_PROFILE);
  assert.equal(bad.ok, false);
});

test("보관함 서류 카테고리를 중복 없이 모은다", () => {
  assert.deepEqual(
    documentCategoriesOf([
      { category: "certificate" },
      { category: "self_intro" },
      { category: "certificate" },
    ]),
    ["certificate", "self_intro"],
  );
});
