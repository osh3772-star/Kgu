import assert from "node:assert/strict";
import { test } from "node:test";

import {
  evaluateSchedule,
  extractNoticeDraftLocally,
  parseTargetGrades,
  type CalendarScheduleItem,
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

test("일정 평가: 학기·학과·계열 조건을 확인하고 미입력 시 check로 남긴다", () => {
  const item: CalendarScheduleItem = {
    id: "s1",
    kind: "scholarship",
    title: "이공계 전공 장학",
    startsAt: "2026-12-01T09:00:00+09:00",
    endsAt: "2026-12-30T18:00:00+09:00",
    amount: "100만원",
    summary: "테스트",
    evidenceQuote: "발췌",
    sourceUrl: "https://example.test",
    sourceLabel: "테스트",
    status: "verified",
    target: { minSemester: 3, maxSemester: 6, majors: ["컴퓨터"], fields: ["이공·자연"] },
    verifiedAt: null,
  };
  assert.equal(
    evaluateSchedule(item, { grade: 2, semesterCount: 4, major: "컴퓨터공학부", field: "이공·자연", hasParttimeJob: false, incomeBand: 5 }).eligibility,
    "match",
  );
  assert.equal(
    evaluateSchedule(item, { grade: 4, semesterCount: 7, major: "컴퓨터공학부", field: "이공·자연", hasParttimeJob: false, incomeBand: 5 }).eligibility,
    "mismatch",
  );
  assert.equal(
    evaluateSchedule(item, { grade: 2, semesterCount: null, major: "", field: "", hasParttimeJob: null, incomeBand: null }).eligibility,
    "check",
  );
  assert.equal(
    evaluateSchedule(item, { grade: 2, semesterCount: 4, major: "경영학과", field: "인문·사회", hasParttimeJob: false, incomeBand: 5 }).eligibility,
    "mismatch",
  );
});
