import { z } from "zod";

import {
  DOCUMENT_CATEGORY_LABELS,
  documentCategorySchema,
  type DocumentCategory,
} from "./enums.ts";

/**
 * 장학금 적합도(상·중·하) 판정 규칙.
 *
 * 규칙은 DB `fit_rule_sets.rules`에 JSON으로 저장하고 버전을 매긴다.
 * 판정은 AI가 아니라 이 파일의 judgeFit()이 한다. 같은 규칙과 같은 입력이면 항상 같은 결과가 나온다.
 *
 * 1. 필수 조건(required)을 먼저 본다. 확인된 값이 하나라도 안 맞으면 "제외"다.
 *    값을 아직 안 넣었으면 제외하지 않고 "확인 필요"로 남긴다.
 * 2. 남은 장학금은 우대 조건(preferred)을 몇 개 채웠는지 세서 상·중·하로 나눈다.
 *    levels.high개 이상이면 상, levels.mid개 이상이면 중, 그보다 적으면 하.
 * 3. 왜 그 결과인지 근거(채운 조건, 부족한 점, 확인 필요)를 같이 돌려준다.
 */

const labelSchema = z.string().trim().min(1).max(60).optional();

export const fitConditionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("gpa_min"), value: z.number().min(0).max(4.5), label: labelSchema }),
  z.object({
    type: z.literal("income_band_max"),
    value: z.number().int().min(0).max(10),
    label: labelSchema,
  }),
  z.object({
    type: z.literal("grade_in"),
    values: z.array(z.number().int().min(1).max(6)).min(1),
    label: labelSchema,
  }),
  z.object({
    type: z.literal("semester_min"),
    value: z.number().int().min(0).max(20),
    label: labelSchema,
  }),
  z.object({
    type: z.literal("semester_max"),
    value: z.number().int().min(0).max(20),
    label: labelSchema,
  }),
  z.object({ type: z.literal("parttime_job"), value: z.boolean(), label: labelSchema }),
  z.object({
    type: z.literal("volunteer_hours_min"),
    value: z.number().min(0).max(10000),
    label: labelSchema,
  }),
  z.object({
    type: z.literal("kgu_plus_points_min"),
    value: z.number().min(0).max(100000),
    label: labelSchema,
  }),
  z.object({
    type: z.literal("certificate_count_min"),
    value: z.number().int().min(1).max(50),
    label: labelSchema,
  }),
  z.object({
    type: z.literal("has_document"),
    category: documentCategorySchema,
    label: labelSchema,
  }),
]);

export type FitCondition = z.infer<typeof fitConditionSchema>;

export const fitRuleSetSchema = z
  .object({
    required: z.array(fitConditionSchema),
    preferred: z.array(fitConditionSchema),
    levels: z.object({
      high: z.number().int().min(0),
      mid: z.number().int().min(0),
    }),
  })
  .refine((value) => value.levels.high >= value.levels.mid, {
    message: "상 기준(high)은 중 기준(mid)보다 작을 수 없어요.",
    path: ["levels", "high"],
  })
  .refine((value) => value.levels.high <= value.preferred.length, {
    message: "상 기준(high)이 우대 조건 개수보다 많으면 아무도 상을 받을 수 없어요.",
    path: ["levels", "high"],
  });

export type FitRuleSet = z.infer<typeof fitRuleSetSchema>;

/** 판정에 쓰는 학생 정보. 모르는 값은 null로 둔다(그 조건은 "확인 필요"가 된다). */
export const fitProfileSchema = z.object({
  gpa: z.number().min(0).max(4.5).nullable(),
  incomeBand: z.number().int().min(0).max(10).nullable(),
  grade: z.number().int().min(1).max(6).nullable(),
  semesterCount: z.number().int().min(0).max(20).nullable(),
  hasParttimeJob: z.boolean().nullable(),
  volunteerHours: z.number().min(0).nullable(),
  kguPlusPoints: z.number().min(0).nullable(),
  certificateCount: z.number().int().min(0).nullable(),
  /** 서류 보관함에 들어 있는 카테고리. 보관함을 안 쓰면 빈 배열. */
  documentCategories: z.array(documentCategorySchema),
});

export type FitProfile = z.infer<typeof fitProfileSchema>;

export type FitLevel = "상" | "중" | "하";

export type FitResult = {
  /** false면 필수 조건을 못 채워 목록에서 뺀다. */
  readonly eligible: boolean;
  /** eligible이 false면 null. */
  readonly level: FitLevel | null;
  /** 필수 조건 중 아직 값을 안 넣은 것이 있으면 true. */
  readonly needsCheck: boolean;
  readonly preferredMet: number;
  readonly preferredTotal: number;
  /** 채운 조건 설명. 예: "학점 3.80 (3.50 이상)" */
  readonly met: readonly string[];
  /** 못 채운 조건과 모자란 만큼. 예: "학점 0.20 모자람" */
  readonly shortfalls: readonly string[];
  /** 값이 없어 판단하지 못한 조건. */
  readonly unknown: readonly string[];
  /** 상·중·하가 나온 이유 한 줄. */
  readonly summary: string;
  /** 판정에 쓴 규칙 버전. 결과를 다시 만들 때 같은 버전을 쓴다. */
  readonly ruleVersion: number;
};

type ConditionCheck =
  | { readonly state: "met"; readonly text: string }
  | { readonly state: "unmet"; readonly text: string }
  | { readonly state: "unknown"; readonly text: string };

/** 부동소수 오차 없이 소수 둘째 자리로 맞춘다. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function fixed2(value: number): string {
  return round2(value).toFixed(2);
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(round2(value));
}

function incomeLabel(band: number): string {
  return band === 0 ? "기초·차상위" : `${band}구간`;
}

function minCheck(
  name: string,
  unit: string,
  actual: number | null,
  required: number,
  format: (value: number) => string = formatNumber,
): ConditionCheck {
  if (actual === null) {
    return { state: "unknown", text: `${name} 입력 필요 (${format(required)}${unit} 이상)` };
  }
  if (round2(actual) >= round2(required)) {
    return {
      state: "met",
      text: `${name} ${format(actual)}${unit} (${format(required)}${unit} 이상)`,
    };
  }
  return {
    state: "unmet",
    text: `${name} ${format(round2(required - actual))}${unit} 모자람`,
  };
}

function checkCondition(condition: FitCondition, profile: FitProfile): ConditionCheck {
  switch (condition.type) {
    case "gpa_min":
      return minCheck("학점", "", profile.gpa, condition.value, fixed2);
    case "income_band_max": {
      if (profile.incomeBand === null) {
        return {
          state: "unknown",
          text: `소득분위 입력 필요 (${incomeLabel(condition.value)} 이하)`,
        };
      }
      return profile.incomeBand <= condition.value
        ? {
            state: "met",
            text: `소득분위 ${incomeLabel(profile.incomeBand)} (${incomeLabel(condition.value)} 이하)`,
          }
        : {
            state: "unmet",
            text: `소득분위 ${incomeLabel(condition.value)} 이하만 대상 (지금 ${incomeLabel(profile.incomeBand)})`,
          };
    }
    case "grade_in": {
      const allowed = [...condition.values].sort((a, b) => a - b).join("·");
      if (profile.grade === null) {
        return { state: "unknown", text: `학년 입력 필요 (${allowed}학년 대상)` };
      }
      return condition.values.includes(profile.grade)
        ? { state: "met", text: `${profile.grade}학년 (${allowed}학년 대상)` }
        : { state: "unmet", text: `${allowed}학년만 대상 (지금 ${profile.grade}학년)` };
    }
    case "semester_min":
      return minCheck("이수 학기", "학기", profile.semesterCount, condition.value);
    case "semester_max": {
      if (profile.semesterCount === null) {
        return {
          state: "unknown",
          text: `이수 학기 입력 필요 (${condition.value}학기 이하)`,
        };
      }
      return profile.semesterCount <= condition.value
        ? {
            state: "met",
            text: `이수 학기 ${profile.semesterCount}학기 (${condition.value}학기 이하)`,
          }
        : {
            state: "unmet",
            text: `이수 학기 ${profile.semesterCount - condition.value}학기 초과`,
          };
    }
    case "parttime_job": {
      const want = condition.value ? "근로·아르바이트 중" : "근로·아르바이트 안 함";
      if (profile.hasParttimeJob === null) {
        return { state: "unknown", text: `근로 여부 입력 필요 (${want} 대상)` };
      }
      return profile.hasParttimeJob === condition.value
        ? { state: "met", text: `${want} 대상 일치` }
        : { state: "unmet", text: `${want}인 학생만 대상` };
    }
    case "volunteer_hours_min":
      return minCheck("봉사", "시간", profile.volunteerHours, condition.value);
    case "kgu_plus_points_min":
      return minCheck("KGU+ 포인트", "점", profile.kguPlusPoints, condition.value);
    case "certificate_count_min":
      return minCheck("자격증", "개", profile.certificateCount, condition.value);
    case "has_document": {
      const name = DOCUMENT_CATEGORY_LABELS[condition.category];
      return profile.documentCategories.includes(condition.category)
        ? { state: "met", text: `${name} 서류 있음` }
        : { state: "unmet", text: `${name} 서류 없음 (보관함에 올려 주세요)` };
    }
  }
}

function describe(condition: FitCondition, check: ConditionCheck): string {
  return condition.label ? `${condition.label}: ${check.text}` : check.text;
}

function levelFor(met: number, levels: FitRuleSet["levels"]): FitLevel {
  if (met >= levels.high) {
    return "상";
  }
  if (met >= levels.mid) {
    return "중";
  }
  return "하";
}

/**
 * 규칙 JSON과 학생 정보로 상·중·하를 판정한다. 순수 함수다.
 * 규칙은 fitRuleSetSchema로, 학생 정보는 fitProfileSchema로 미리 검증한 값을 넣는다.
 */
export function judgeFit(
  rules: FitRuleSet,
  profile: FitProfile,
  ruleVersion: number,
): FitResult {
  const met: string[] = [];
  const shortfalls: string[] = [];
  const unknown: string[] = [];
  let requiredFailed = false;
  let requiredUnknown = false;

  for (const condition of rules.required) {
    const check = checkCondition(condition, profile);
    const text = describe(condition, check);
    if (check.state === "met") {
      met.push(text);
    } else if (check.state === "unmet") {
      requiredFailed = true;
      shortfalls.push(text);
    } else {
      requiredUnknown = true;
      unknown.push(text);
    }
  }

  let preferredMet = 0;
  for (const condition of rules.preferred) {
    const check = checkCondition(condition, profile);
    const text = describe(condition, check);
    if (check.state === "met") {
      preferredMet += 1;
      met.push(text);
    } else if (check.state === "unmet") {
      shortfalls.push(text);
    } else {
      unknown.push(text);
    }
  }

  const preferredTotal = rules.preferred.length;

  if (requiredFailed) {
    return {
      eligible: false,
      level: null,
      needsCheck: requiredUnknown,
      preferredMet,
      preferredTotal,
      met,
      shortfalls,
      unknown,
      summary: "필수 조건을 채우지 못해 대상이 아니에요.",
      ruleVersion,
    };
  }

  const level = levelFor(preferredMet, rules.levels);
  const counted =
    preferredTotal === 0
      ? "필수 조건만 있는 장학금이에요."
      : `우대 조건 ${preferredTotal}개 중 ${preferredMet}개를 채웠어요.`;
  const checkNote = requiredUnknown ? " 입력하지 않은 필수 조건은 확인이 필요해요." : "";

  return {
    eligible: true,
    level,
    needsCheck: requiredUnknown,
    preferredMet,
    preferredTotal,
    met,
    shortfalls,
    unknown,
    summary: `${counted}${checkNote}`,
    ruleVersion,
  };
}

/**
 * DB 행(fit_rule_sets)의 rules를 검증하고 판정한다.
 * 규칙 모양이 틀리면 판정하지 않고 오류를 돌려준다(추측해서 판정하지 않는다).
 */
export function judgeFitFromRow(
  row: { readonly rules: unknown; readonly version: number },
  profile: FitProfile,
): { ok: true; result: FitResult } | { ok: false; error: string } {
  const parsed = fitRuleSetSchema.safeParse(row.rules);
  if (!parsed.success) {
    return {
      ok: false,
      error: `판정 규칙 ${row.version}번 버전의 모양이 올바르지 않아요.`,
    };
  }
  return { ok: true, result: judgeFit(parsed.data, profile, row.version) };
}

/** 학생이 보관함에 가진 카테고리 목록을 판정 입력으로 바꾼다(중복 제거, 정렬). */
export function documentCategoriesOf(
  documents: readonly { readonly category: DocumentCategory }[],
): DocumentCategory[] {
  return [...new Set(documents.map((item) => item.category))].sort();
}
