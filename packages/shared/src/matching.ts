import { z } from "zod";

import { scheduleKindSchema, scheduleStatusSchema } from "./enums.ts";

/**
 * 일정 대상 조건(schedules.target JSONB) 구조화 스키마.
 * 공지에 없는 조건은 생략하거나 null로 두고 추측하지 않는다.
 */
export const targetNeedKeySchema = z.enum([
  "basic",
  "nearPoor",
  "disabled",
  "veteran",
  "singleParent",
  "sibling",
]);
export type TargetNeedKey = z.infer<typeof targetNeedKeySchema>;

export const targetGpaScaleSchema = z.enum(["4.5", "4.3", "4.0"]);
export type TargetGpaScale = z.infer<typeof targetGpaScaleSchema>;

export const scheduleTargetSchema = z.object({
  grades: z.array(z.number().int().min(1).max(6)).optional(),
  minSemester: z.number().int().min(0).max(20).optional(),
  maxSemester: z.number().int().min(0).max(20).optional(),
  majors: z.array(z.string().min(1)).optional(),
  fields: z.array(z.string().min(1)).optional(),
  requiresParttimeJob: z.boolean().optional(),
  maxIncomeBand: z.number().int().min(0).max(10).optional(),
  minGpa: z.number().min(0).max(4.5).optional(),
  gpaScale: targetGpaScaleSchema.optional(),
  minCredits: z.number().int().min(0).max(30).optional(),
  regions: z.array(z.string().min(1)).optional(),
  needAny: z.array(targetNeedKeySchema).optional(),
  note: z.string().optional(),
});

export type ScheduleTarget = z.infer<typeof scheduleTargetSchema>;

export const studentProfileInputSchema = z.object({
  grade: z.number().int().min(1).max(6).nullable(),
  semesterCount: z.number().int().min(0).max(20).nullable(),
  major: z.string().nullable(),
  field: z.string().nullable().optional(),
  hasParttimeJob: z.boolean().nullable(),
  incomeBand: z.number().int().min(0).max(10).nullable(),
});

export type StudentProfileInput = z.infer<typeof studentProfileInputSchema>;

export const calendarScheduleItemSchema = z.object({
  id: z.string().min(1),
  kind: scheduleKindSchema,
  title: z.string().min(1),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  amount: z.string().nullable(),
  summary: z.string().min(1),
  evidenceQuote: z.string().min(1),
  sourceUrl: z.string().regex(/^https?:\/\/[^\s]+$/i),
  sourceLabel: z.string().min(1),
  status: scheduleStatusSchema,
  target: scheduleTargetSchema,
  verifiedAt: z.string().nullable(),
  recurringLabel: z.string().nullable().optional(),
  requiredDocuments: z.array(z.string().min(1)).optional(),
  eligibility: z.array(z.string().min(1)).optional(),
  howToApply: z.string().nullable().optional(),
});

export type CalendarScheduleItem = z.infer<typeof calendarScheduleItemSchema>;

export type MatchEligibility = "match" | "check" | "mismatch";
export type SchedulePhase = "open" | "upcoming" | "closed" | "recurring";

export type ScheduleEvaluation = {
  readonly eligibility: MatchEligibility;
  readonly reasons: readonly string[];
  readonly phase: SchedulePhase;
  readonly phaseLabel: string;
  readonly dDayLabel: string | null;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toKstDateStartMs(iso: string): number {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) {
    return Number.NaN;
  }
  const kstOffsetMs = 9 * 60 * 60 * 1000;
  const shifted = new Date(parsed + kstOffsetMs);
  return Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
}

/** 기준 시각(nowIso) 대비 일정 진행 상태와 D-Day 표기를 계산한다. */
export function computeSchedulePhase(
  item: Pick<CalendarScheduleItem, "startsAt" | "endsAt" | "recurringLabel">,
  nowIso: string,
): { phase: SchedulePhase; phaseLabel: string; dDayLabel: string | null } {
  const nowMs = Date.parse(nowIso);
  const startMs = item.startsAt ? Date.parse(item.startsAt) : Number.NaN;
  const endMs = item.endsAt ? Date.parse(item.endsAt) : Number.NaN;

  if (Number.isNaN(startMs) && Number.isNaN(endMs)) {
    return {
      phase: "recurring",
      phaseLabel: item.recurringLabel ?? "매년 반복",
      dDayLabel: null,
    };
  }

  const nowDay = toKstDateStartMs(nowIso);

  if (!Number.isNaN(endMs) && nowMs > endMs) {
    return {
      phase: "closed",
      phaseLabel: "마감",
      dDayLabel: "마감됨",
    };
  }

  if (!Number.isNaN(startMs) && nowMs < startMs) {
    const startDay = toKstDateStartMs(item.startsAt ?? nowIso);
    const diffDays = Math.max(0, Math.round((startDay - nowDay) / MS_PER_DAY));
    return {
      phase: "upcoming",
      phaseLabel: "예정",
      dDayLabel: diffDays === 0 ? "오늘 시작" : `시작 D-${diffDays}`,
    };
  }

  if (!Number.isNaN(endMs)) {
    const endDay = toKstDateStartMs(item.endsAt ?? nowIso);
    const diffDays = Math.max(0, Math.round((endDay - nowDay) / MS_PER_DAY));
    return {
      phase: "open",
      phaseLabel: "신청 중",
      dDayLabel: diffDays === 0 ? "오늘 마감" : `마감 D-${diffDays}`,
    };
  }

  return {
    phase: "open",
    phaseLabel: "진행 중",
    dDayLabel: null,
  };
}

/**
 * 학생 프로필과 일정 대상 조건을 비교해 매칭 결과와 근거 사유를 돌려준다.
 * 선택 입력(소득분위 등)이 비어 있으면 무조건 제외하지 않고 "check"로 안내한다.
 */
export function evaluateScheduleMatch(
  item: CalendarScheduleItem,
  profile: StudentProfileInput,
  nowIso: string,
): ScheduleEvaluation {
  const { phase, phaseLabel, dDayLabel } = computeSchedulePhase(item, nowIso);
  const reasons: string[] = [];
  let hasMismatch = false;
  let needsCheck = false;

  const { target } = item;

  if (target.grades && target.grades.length > 0) {
    if (profile.grade === null) {
      needsCheck = true;
      reasons.push(`대상 학년(${target.grades.join("·")}학년) 확인 필요`);
    } else if (target.grades.includes(profile.grade)) {
      reasons.push(`${profile.grade}학년 대상 일치`);
    } else {
      hasMismatch = true;
      reasons.push(`대상 학년(${target.grades.join("·")}학년)과 다름`);
    }
  }

  if (target.minSemester !== undefined || target.maxSemester !== undefined) {
    if (profile.semesterCount === null) {
      needsCheck = true;
      reasons.push("이수 학기 수 조건 확인 필요");
    } else {
      const aboveMin =
        target.minSemester === undefined ||
        profile.semesterCount >= target.minSemester;
      const belowMax =
        target.maxSemester === undefined ||
        profile.semesterCount <= target.maxSemester;
      if (aboveMin && belowMax) {
        reasons.push(`${profile.semesterCount}학기 기준 충족`);
      } else {
        hasMismatch = true;
        reasons.push("이수 학기 수 조건과 다름");
      }
    }
  }

  if (target.requiresParttimeJob === true) {
    if (profile.hasParttimeJob === null) {
      needsCheck = true;
      reasons.push("아르바이트·근로 소득 여부 확인 필요");
    } else if (profile.hasParttimeJob) {
      reasons.push("아르바이트·근로 학생 대상 일치");
    } else {
      hasMismatch = true;
      reasons.push("근로·아르바이트 소득자 대상");
    }
  }

  if (target.majors && target.majors.length > 0) {
    const major = profile.major?.trim() ?? "";
    if (!major) {
      needsCheck = true;
      reasons.push(`대상 학과(${target.majors.join("·")}) 확인 필요`);
    } else if (
      target.majors.some((item) => {
        const needle = item.trim().toLowerCase();
        const actual = major.toLowerCase();
        return needle.length > 0 && (actual.includes(needle) || needle.includes(actual));
      })
    ) {
      reasons.push(`학과(${major}) 대상 일치`);
    } else {
      hasMismatch = true;
      reasons.push(`대상 학과(${target.majors.join("·")})와 다름`);
    }
  }

  if (target.fields && target.fields.length > 0) {
    const field = profile.field?.trim() ?? "";
    if (!field) {
      needsCheck = true;
      reasons.push(`대상 계열(${target.fields.join("·")}) 확인 필요`);
    } else if (target.fields.includes(field)) {
      reasons.push(`계열(${field}) 대상 일치`);
    } else {
      hasMismatch = true;
      reasons.push(`대상 계열(${target.fields.join("·")})과 다름`);
    }
  }

  if (target.maxIncomeBand !== undefined) {
    if (profile.incomeBand === null) {
      needsCheck = true;
      reasons.push(`소득분위 ${target.maxIncomeBand}구간 이하 대상(미입력 시 확인 필요)`);
    } else if (profile.incomeBand <= target.maxIncomeBand) {
      const label =
        profile.incomeBand === 0 ? "기초·차상위" : `${profile.incomeBand}구간`;
      reasons.push(`소득분위 ${label} 조건 충족`);
    } else {
      hasMismatch = true;
      reasons.push(`소득분위 ${target.maxIncomeBand}구간 이하 대상`);
    }
  }

  if (reasons.length === 0) {
    reasons.push(target.note ?? "경기대 재학생 전체 확인 권장");
  }

  const eligibility: MatchEligibility = hasMismatch
    ? "mismatch"
    : needsCheck
      ? "check"
      : "match";

  return {
    eligibility,
    reasons,
    phase,
    phaseLabel,
    dDayLabel,
  };
}

const PHASE_WEIGHT: Record<SchedulePhase, number> = {
  open: 0,
  upcoming: 1,
  recurring: 2,
  closed: 3,
};

const ELIGIBILITY_WEIGHT: Record<MatchEligibility, number> = {
  match: 0,
  check: 1,
  mismatch: 2,
};

export type EvaluatedSchedule = {
  readonly item: CalendarScheduleItem;
  readonly evaluation: ScheduleEvaluation;
};

/**
 * 학생 화면용 정렬:
 * 1) 신청 중·예정 우선 (마감은 뒤로)
 * 2) 내 조건 일치 > 확인 필요 > 대상 외
 * 3) 마감일이 빠른 일정 우선
 */
export function sortSchedulesForStudent(
  items: readonly CalendarScheduleItem[],
  profile: StudentProfileInput,
  nowIso: string,
): EvaluatedSchedule[] {
  return items
    .map((item) => ({
      item,
      evaluation: evaluateScheduleMatch(item, profile, nowIso),
    }))
    .sort((a, b) => {
      const phaseDiff =
        PHASE_WEIGHT[a.evaluation.phase] - PHASE_WEIGHT[b.evaluation.phase];
      if (phaseDiff !== 0) {
        return phaseDiff;
      }

      const eligDiff =
        ELIGIBILITY_WEIGHT[a.evaluation.eligibility] -
        ELIGIBILITY_WEIGHT[b.evaluation.eligibility];
      if (eligDiff !== 0) {
        return eligDiff;
      }

      const aEnd = a.item.endsAt ? Date.parse(a.item.endsAt) : Number.MAX_SAFE_INTEGER;
      const bEnd = b.item.endsAt ? Date.parse(b.item.endsAt) : Number.MAX_SAFE_INTEGER;
      return aEnd - bEnd;
    });
}
