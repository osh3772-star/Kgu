import assert from "node:assert/strict";
import { test } from "node:test";

import {
  extractNoticeDraftLocally,
  parseTargetGrades,
} from "../src/lib/calendar-engine.ts";

test("앱 내장 추출: 학년 범위·나열·이상 표기를 모두 읽는다", () => {
  assert.deepEqual(parseTargetGrades("대상: 1~4학년 재학생"), [1, 2, 3, 4]);
  assert.deepEqual(parseTargetGrades("대상: 1·2학년"), [1, 2]);
  assert.deepEqual(parseTargetGrades("3학년 이상"), [3, 4]);
  assert.equal(parseTargetGrades("2024학년도 2학기"), undefined);
});

test("앱 내장 추출: '1~4학년' 공지 초안의 대상 학년이 1~4다", () => {
  const draft = extractNoticeDraftLocally({
    title: "2024학년도 장학금",
    sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
    rawText: "대상: 1~4학년 재학생\n신청기간 2027.1.5 ~ 1.9",
  });
  assert.deepEqual(draft.target.grades, [1, 2, 3, 4]);
});
