import assert from "node:assert/strict";
import { test } from "node:test";

import { extractDraftHeuristically, parseTargetGrades } from "./extraction.ts";

test("parseTargetGrades는 범위 표기를 전체 학년으로 읽는다", () => {
  assert.deepEqual(parseTargetGrades("대상: 1~4학년 재학생"), [1, 2, 3, 4]);
  assert.deepEqual(parseTargetGrades("1학년~3학년"), [1, 2, 3]);
  assert.deepEqual(parseTargetGrades("2-3학년"), [2, 3]);
});

test("parseTargetGrades는 나열 표기를 모두 읽는다", () => {
  assert.deepEqual(parseTargetGrades("대상: 1·2학년"), [1, 2]);
  assert.deepEqual(parseTargetGrades("1, 2, 3학년"), [1, 2, 3]);
  assert.deepEqual(parseTargetGrades("2학년, 3학년 재학생"), [2, 3]);
});

test("parseTargetGrades는 'N학년 이상'을 4학년까지로 읽는다", () => {
  assert.deepEqual(parseTargetGrades("3학년 이상"), [3, 4]);
});

test("parseTargetGrades는 연도 표기(학년도)를 학년으로 보지 않는다", () => {
  assert.equal(parseTargetGrades("2024학년도 2학기 장학금"), undefined);
  assert.equal(parseTargetGrades("재학생 전체"), undefined);
});

test("extractDraftHeuristically는 '1~4학년' 공지의 대상 학년을 1~4로 잡는다", () => {
  const draft = extractDraftHeuristically({
    sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
    rawText: "2024학년도 장학금\n대상: 1~4학년 재학생\n신청기간 2027.1.5 ~ 1.9",
  });
  assert.deepEqual(draft.target.grades, [1, 2, 3, 4]);
});
