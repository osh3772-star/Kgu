import { z } from "zod";

/**
 * 공식 공지·첨부 PDF에서 손으로 옮긴 장학금 기준 데이터의 모양.
 *
 * 원칙(AGENTS.md): 추측 금지. 표에 적힌 글자를 그대로 옮기고,
 * 오타로 보이거나 글자가 흐린 칸은 고치지 않고 `needs_check: true`와 이유를 남긴다.
 */

const nonEmptyText = z
  .string()
  .min(1)
  .refine((value) => value.trim().length > 0, {
    message: "공백만 있는 값은 쓸 수 없습니다.",
  });
const httpUrl = z.string().regex(/^https?:\/\/[^\s]+$/i, "http(s) 주소여야 합니다.");
const isoDateTime = z.iso.datetime({ offset: true });
const isoDate = z.iso.date();

/** 데이터 한 묶음이 어디서 왔는지. 학생에게 보이는 행은 반드시 출처가 있다. */
export const dataSourceSchema = z.object({
  /** 공지 또는 안내 페이지 주소 */
  url: httpUrl,
  /** 공지 제목(사이트 표기 그대로) */
  title: nonEmptyText,
  /** 공지 작성 시각(KST). 작성 시각이 없는 안내 페이지는 null */
  posted_at: isoDateTime.nullable(),
  /** 첨부 파일 이름. 공지 본문에서 옮겼으면 null */
  attachment: nonEmptyText.nullable(),
  /** 사람이 원문을 보고 옮긴 날 */
  checked_on: isoDate,
  /** 읽은 방법과 한계 */
  how_read: nonEmptyText,
});
export type DataSource = z.infer<typeof dataSourceSchema>;

export const letterGradeSchema = z.enum(["A", "B", "C"]);
export type LetterGrade = z.infer<typeof letterGradeSchema>;

/** 확인이 필요한 칸 표시. needs_check가 true면 이유가 반드시 있다. */
const checkFlag = {
  needs_check: z.boolean(),
  check_reason: nonEmptyText.nullable(),
};
function flagIsConsistent(value: { needs_check: boolean; check_reason: string | null }): boolean {
  return value.needs_check === (value.check_reason !== null);
}
const flagMessage = {
  message: "needs_check가 true일 때만 check_reason을 적습니다.",
  path: ["check_reason"],
};

// ── 미래잡끼 유형Ⅰ 자격증 ───────────────────────────────────────────────────

export const certificateCategorySchema = z.enum([
  "기사",
  "산업기사",
  "외국자격/국제자격",
  "국가자격 및 민간자격",
  "OA통합자격",
]);
export type CertificateCategory = z.infer<typeof certificateCategorySchema>;

export const certificateEntrySchema = z
  .object({
    /** PDF 표기 그대로(괄호 속 조건 포함). 오타로 보여도 고치지 않는다. */
    name: nonEmptyText,
    category: certificateCategorySchema,
    grade: letterGradeSchema,
    /** PDF에 따로 보이는 표시(예: 빨간 글씨, '신규') */
    note: nonEmptyText.nullable(),
    ...checkFlag,
  })
  .refine(flagIsConsistent, flagMessage);
export type CertificateEntry = z.infer<typeof certificateEntrySchema>;

export const gradeAmountsSchema = z.object({
  A: z.number().int().positive(),
  B: z.number().int().positive(),
  C: z.number().int().positive(),
});
export type GradeAmounts = z.infer<typeof gradeAmountsSchema>;

export const certificateListSchema = z.object({
  title: nonEmptyText,
  source: dataSourceSchema,
  /** 등급별 장학금(원, 등록금 범위 내) */
  amount_krw: gradeAmountsSchema,
  entries: z.array(certificateEntrySchema).min(1),
});
export type CertificateList = z.infer<typeof certificateListSchema>;

// ── 미래잡끼 유형Ⅰ 어학 ─────────────────────────────────────────────────────

/** 어학 표의 열. 표 머리글 순서와 같다. */
export const languageTestKeySchema = z.enum([
  "toeic",
  "teps",
  "new_teps",
  "toefl_ibt",
  "toeic_speaking_before_2022_06_04",
  "toeic_speaking_after_2022_06_04",
  "opic",
  "jpt",
  "jlpt",
  "hsk",
  "tsc",
  "delf",
  "torfl",
  "zd_goethe",
  "test_daf",
  "hanja",
]);
export type LanguageTestKey = z.infer<typeof languageTestKeySchema>;

/** 칸 값. 표의 글자 그대로. "/"(해당 등급 없음)와 그 열이 없는 쪽은 null. */
const scoreCell = nonEmptyText.nullable();

export const languageScoresSchema = z.object({
  toeic: scoreCell,
  teps: scoreCell,
  new_teps: scoreCell,
  toefl_ibt: scoreCell,
  toeic_speaking_before_2022_06_04: scoreCell,
  toeic_speaking_after_2022_06_04: scoreCell,
  opic: scoreCell,
  jpt: scoreCell,
  jlpt: scoreCell,
  hsk: scoreCell,
  tsc: scoreCell,
  delf: scoreCell,
  torfl: scoreCell,
  zd_goethe: scoreCell,
  test_daf: scoreCell,
  hanja: scoreCell,
});
export type LanguageScores = z.infer<typeof languageScoresSchema>;

export const languageGradeRowSchema = z
  .object({
    grade: letterGradeSchema,
    amount_krw: z.number().int().positive(),
    scores: languageScoresSchema,
    ...checkFlag,
  })
  .refine(flagIsConsistent, flagMessage);
export type LanguageGradeRow = z.infer<typeof languageGradeRowSchema>;

export const languageGroupSchema = z.object({
  /** 표의 그룹 번호. 번호가 없는 쪽(~2017학번)은 null */
  group: z.number().int().min(1).max(3).nullable(),
  /** 표의 계열 칸 그대로(각주 번호 포함) */
  departments: z.array(nonEmptyText).min(1),
  rows: z.array(languageGradeRowSchema).length(3),
});
export type LanguageGroup = z.infer<typeof languageGroupSchema>;

export const languageTableSchema = z.object({
  /** 표 제목의 학번 표기 그대로 */
  cohort_label: nonEmptyText,
  /** 적용 입학년도 범위. 시작이 없으면 null */
  admission_year_from: z.number().int().min(2000).max(2100).nullable(),
  admission_year_to: z.number().int().min(2000).max(2100),
  /** PDF 쪽 번호 */
  page: z.number().int().min(1),
  title: nonEmptyText,
  /** 이 쪽에 Test-DaF 열이 있는지 */
  has_test_daf_column: z.boolean(),
  groups: z.array(languageGroupSchema).length(3),
  notes: z.array(nonEmptyText),
});
export type LanguageTable = z.infer<typeof languageTableSchema>;

export const languageListSchema = z.object({
  title: nonEmptyText,
  source: dataSourceSchema,
  amount_krw: gradeAmountsSchema,
  tables: z.array(languageTableSchema).min(1),
});
export type LanguageList = z.infer<typeof languageListSchema>;

// ── KGU+ 포인트, 미래잡끼 유형Ⅱ, 국가장학금 ─────────────────────────────────

export const kguPlusPointRulesSchema = z.object({
  title: nonEmptyText,
  source: dataSourceSchema,
  application_period: z.object({ starts_at: isoDateTime, ends_at: isoDateTime }),
  /** 유형Ⅰ 자격증 목록표 등급별 포인트 */
  certificate_points: gradeAmountsSchema,
  /** 대·내외 공모전 수상 1건당 포인트(상훈 관계없이 일괄) */
  contest_award_points: z.number().int().positive(),
  language_scores_eligible: z.literal(false),
  notes: z.array(nonEmptyText),
});
export type KguPlusPointRules = z.infer<typeof kguPlusPointRulesSchema>;

export const kguPlusScholarshipTierSchema = z.object({
  grade: letterGradeSchema,
  min_points: z.number().int().positive(),
  amount_krw: z.number().int().positive(),
});

export const kguPlusScholarshipSchema = z.object({
  title: nonEmptyText,
  sources: z.array(dataSourceSchema).min(1),
  tiers: z.array(kguPlusScholarshipTierSchema).length(3),
  eligibility: z.array(nonEmptyText).min(1),
  notes: z.array(nonEmptyText),
});
export type KguPlusScholarship = z.infer<typeof kguPlusScholarshipSchema>;

export const nationalScholarshipBandSchema = z
  .object({
    /** 사이트 표기 그대로 */
    band: nonEmptyText,
    /** 학기별 최대 지원금액(원). '전액'이면 null */
    per_semester_max_krw: z.number().int().positive().nullable(),
    per_year_max_krw: z.number().int().positive().nullable(),
    /** 금액 칸의 글자 그대로 */
    raw_text: nonEmptyText,
  })
  .refine(
    (value) => (value.per_semester_max_krw === null) === (value.per_year_max_krw === null),
    { message: "학기·연간 금액은 둘 다 있거나 둘 다 없어야 합니다.", path: ["per_year_max_krw"] },
  );

export const nationalScholarshipSchema = z
  .object({
    title: nonEmptyText,
    source: dataSourceSchema,
    basis: nonEmptyText,
    bands: z.array(nationalScholarshipBandSchema).min(1),
    notes: z.array(nonEmptyText),
    ...checkFlag,
  })
  .refine(flagIsConsistent, flagMessage);
export type NationalScholarship = z.infer<typeof nationalScholarshipSchema>;

// ── 미래잡끼 유형Ⅰ 신청 안내(받는 법) ─────────────────────────────────────────

export const applicationWindowSchema = z.object({
  /** 대상 표기(공지 그대로 줄여 씀) */
  who: nonEmptyText,
  starts_at: isoDateTime,
  ends_at: isoDateTime,
});

export const type1GuideSchema = z.object({
  title: nonEmptyText,
  source: dataSourceSchema,
  /** 학기 표기, 예: 2026-2 */
  term: z.string().regex(/^\d{4}-[12]$/),
  windows: z.array(applicationWindowSchema).min(1),
  /** 신청 순서. 공지에 적힌 단계만 */
  steps: z.array(nonEmptyText).min(1),
  eligibility: z.array(nonEmptyText).min(1),
  /** 금액·중복 관련 규칙 */
  rules: z.array(nonEmptyText).min(1),
  documents: z.array(nonEmptyText).min(1),
  payment: nonEmptyText,
  contact: nonEmptyText,
  /** 공지에서 찾지 못해 원문 확인이 필요한 것 */
  unknowns: z.array(nonEmptyText),
});
export type Type1Guide = z.infer<typeof type1GuideSchema>;

/** 받는 법 안내의 공통 모양(유형Ⅰ과 같은 칸). */
export const scholarshipGuideSchema = type1GuideSchema;
export type ScholarshipGuide = Type1Guide;
