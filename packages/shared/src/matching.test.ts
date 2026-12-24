import assert from "node:assert/strict";
import { test } from "node:test";

import {
  extractDraftHeuristically,
  noticeExtractDraftSchema,
} from "./extraction.ts";
import {
  computeSchedulePhase,
  evaluateScheduleMatch,
  sortSchedulesForStudent,
  type StudentProfileInput,
} from "./matching.ts";
import {
  SAMPLE_NOTICE_PRESETS,
  SEED_VERIFIED_SCHEDULES,
} from "./seed-schedules.ts";

const NOW = "2026-12-18T14:50:00+09:00";

test("시드 일정 5건은 모두 verified 상태와 공식 https 원문 링크를 가진다", () => {
  assert.equal(SEED_VERIFIED_SCHEDULES.length, 5);
  for (const item of SEED_VERIFIED_SCHEDULES) {
    assert.equal(item.status, "verified");
    assert.match(item.sourceUrl, /^https:\/\//);
    assert.ok(item.evidenceQuote.trim().length > 0);
  }
});

test("진행 상태와 D-Day가 KST 기준으로 정확히 계산된다", () => {
  const national = SEED_VERIFIED_SCHEDULES[0];
  assert.ok(national);
  const openPhase = computeSchedulePhase(national, NOW);
  assert.equal(openPhase.phase, "open");
  assert.equal(openPhase.phaseLabel, "신청 중");
  assert.equal(openPhase.dDayLabel, "마감 D-20");

  const mirae2 = SEED_VERIFIED_SCHEDULES.find(
    (s) => s.id === "kgu-miraejobkki-2-2026-2",
  );
  assert.ok(mirae2);
  const closedPhase = computeSchedulePhase(mirae2, NOW);
  assert.equal(closedPhase.phase, "closed");
  assert.equal(closedPhase.phaseLabel, "마감");
});

test("아르바이트 + 기초·차상위(0구간) 프로필은 국가장학금과 근로장려금 모두 match 된다", () => {
  const profile: StudentProfileInput = {
    grade: 3,
    semesterCount: 5,
    major: "컴퓨터공학부",
    hasParttimeJob: true,
    incomeBand: 0,
  };

  const national = SEED_VERIFIED_SCHEDULES[0];
  const eitc = SEED_VERIFIED_SCHEDULES.find(
    (s) => s.id === "nts-eitc-half-2027",
  );
  assert.ok(national && eitc);

  const natEval = evaluateScheduleMatch(national, profile, NOW);
  assert.equal(natEval.eligibility, "match");
  assert.ok(natEval.reasons.some((r) => r.includes("기초·차상위")));

  const eitcEval = evaluateScheduleMatch(eitc, profile, NOW);
  assert.equal(eitcEval.eligibility, "match");
});

test("소득분위를 비워 둔 학생은 제외되지 않고 확인 필요(check)로 표시된다", () => {
  const profile: StudentProfileInput = {
    grade: 2,
    semesterCount: 3,
    major: null,
    hasParttimeJob: false,
    incomeBand: null,
  };

  const national = SEED_VERIFIED_SCHEDULES[0];
  const eitc = SEED_VERIFIED_SCHEDULES.find(
    (s) => s.id === "nts-eitc-half-2027",
  );
  assert.ok(national && eitc);

  assert.equal(evaluateScheduleMatch(national, profile, NOW).eligibility, "check");
  assert.equal(evaluateScheduleMatch(eitc, profile, NOW).eligibility, "mismatch");
});

test("학과(majors)·계열(fields) 조건도 미입력은 check, 일치/불일치는 정확히 판정한다", () => {
  const base = SEED_VERIFIED_SCHEDULES[0];
  assert.ok(base);
  const majorItem = {
    ...base,
    target: { majors: ["컴퓨터공학"], fields: ["이공·자연"] },
  };
  assert.equal(
    evaluateScheduleMatch(
      majorItem,
      { grade: 3, semesterCount: 5, major: null, field: null, hasParttimeJob: null, incomeBand: null },
      NOW,
    ).eligibility,
    "check",
  );
  assert.equal(
    evaluateScheduleMatch(
      majorItem,
      { grade: 3, semesterCount: 5, major: "컴퓨터공학부", field: "이공·자연", hasParttimeJob: null, incomeBand: null },
      NOW,
    ).eligibility,
    "match",
  );
  assert.equal(
    evaluateScheduleMatch(
      majorItem,
      { grade: 3, semesterCount: 5, major: "경영학부", field: "인문·사회", hasParttimeJob: null, incomeBand: null },
      NOW,
    ).eligibility,
    "mismatch",
  );
});

test("학생용 정렬은 신청 중인 일정을 마감 일정보다 앞에 둔다", () => {
  const profile: StudentProfileInput = {
    grade: 3,
    semesterCount: 5,
    major: null,
    hasParttimeJob: true,
    incomeBand: 4,
  };
  const sorted = sortSchedulesForStudent(SEED_VERIFIED_SCHEDULES, profile, NOW);
  assert.equal(sorted[0]?.evaluation.phase, "open");
  assert.equal(sorted.at(-1)?.evaluation.phase, "closed");
});

test("결정론적 추출기가 샘플 공지에서 날짜·금액·대상·근거 문장을 정확히 뽑는다", () => {
  const preset = SAMPLE_NOTICE_PRESETS[0];
  assert.ok(preset);
  const draft = extractDraftHeuristically({
    title: preset.title,
    sourceUrl: preset.sourceUrl,
    rawText: preset.rawText,
  });

  const validated = noticeExtractDraftSchema.safeParse(draft);
  assert.equal(validated.success, true);
  assert.equal(draft.kind, "scholarship");
  assert.equal(draft.startsAt, "2026-12-22T09:00:00+09:00");
  assert.equal(draft.endsAt, "2027-01-05T17:00:00+09:00");
  assert.equal(draft.amount, "최대 100만원 지급");
  assert.deepEqual(draft.target.grades, [2, 3, 4]);
  assert.equal(draft.target.maxIncomeBand, 8);
  assert.ok(preset.rawText.includes(draft.evidenceQuote));
});
