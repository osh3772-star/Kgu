/** node --test docs/school-data-conditions.test.mts */
import assert from "node:assert/strict";
import { test } from "node:test";

import { conditionsFrom, type ScholarshipFields } from "./school-data-conditions.mts";

const seen = (fields: Record<string, string>): ScholarshipFields =>
  Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { state: "seen", value }]));
const rules = (fields: Record<string, string>, needAny: string[] = []) => conditionsFrom(seen(fields), needAny).conditions;

test("학점이 학년마다 다르면 학년별로 담는다", () => {
  assert.deepEqual(rules({ credits: "직전학기 17학점(4학년은 11학점) 이상" }).minCreditsByGrade, { 1: 17, 2: 17, 3: 17, 4: 11, 5: 11, 6: 11 });
  assert.equal(rules({ credits: "직전 학기 최소 6학점 이상 이수" }).minCredits, 6);
});

test("학기가 적혀 있어도 기준이 아니면 쓰지 않는다", () => {
  const made = rules({ target: "재학생. 7학기에 조기 복학한 학생과 졸업하는 8학기 학생은 받을 수 없다", duration: "한 학기" });
  assert.equal(made.minSemesters, undefined);
  assert.equal(rules({ target: "정규학기 7학기 이상 재학생" }).minSemesters, 7);
});

test("기준이 여럿이면 가장 낮은 것만 쓰고 글을 보여 준다", () => {
  const { conditions, asks } = conditionsFrom(seen({ gpa: "A유형은 직전학기 평점 3.0 이상, B·C유형은 2.5 이상" }));
  assert.equal(conditions.minGpa, 2.5);
  assert.ok(asks.some((line) => line.includes("3.0 이상")));
});

test("빼 주는 사람이 함께 적히면 숫자로 막지 않는다", () => {
  const { conditions, asks } = conditionsFrom(seen({ gpa: "자녀는 평점평균 1.88 이상. 본인과 배우자는 성적 제한 없음" }));
  assert.equal(conditions.minGpa, undefined);
  assert.ok(asks.some((line) => line.includes("1.88")));
});

test("안 된다고 적힌 학적만 막고, 말이 없으면 묻는다", () => {
  assert.deepEqual(rules({ target: "재학생. 휴학생과 초과학기생은 안 된다" }), { status: ["재학"], askStatus: ["졸업예정"], regularTermsOnly: true });
  assert.deepEqual(rules({ target: "정규학기 재학생. 휴학생, 수료생은 안 된다" }).askStatus, ["졸업예정"]);
  assert.deepEqual(rules({ target: "재학생" }).askStatus, ["휴학", "졸업예정"]);
});

test("백분위는 평점으로 읽지 않는다", () => {
  const made = rules({ gpa: "직전학기 백분위 80점 이상(기초·차상위는 70점)" });
  assert.deepEqual(made.minPercentile, { base: 80, lowIncome: 70 });
  assert.equal(made.minGpa, undefined);
});

test("대상 칸에 없는 낱말은 꼭 필요한 조건으로 쓰지 않는다", () => {
  assert.deepEqual(rules({ target: "장애 정도가 심한 학생" }, ["disabled"]).needAny, ["disabled"]);
  assert.equal(rules({ target: "재학생", gpa: "3.0 이상" }, ["disabled"]).needAny, undefined);
});

test("검색으로만 봤거나 출처가 다른 칸은 판정에 쓰지 않는다", () => {
  const { conditions, asks } = conditionsFrom({ credits: { state: "conflict", value: "직전학기 12학점 이상" } });
  assert.equal(conditions.minCredits, undefined);
  assert.deepEqual(asks, ["직전학기 12학점 이상"]);
});
