import { z } from "zod";

/**
 * 학교 한 곳의 교내장학금 자료. 경기대에서 시작하고 다른 학교도 같은 모양으로 채운다(docs/school-data-design.md).
 *
 * - 장학금 하나에 이름, 유형, 칸 16개, 출처의 주소와 기준 학년도를 채운다. 모두 20칸이다.
 * - 빈칸을 그냥 두지 않는다. 칸마다 상태가 있고, 못 찾았으면 까닭을 적는다.
 * - 원문에서 본 값은 근거 문장을 함께 둔다. 그래야 값과 근거가 다른지 코드가 볼 수 있다.
 * - 신청 기간은 글로도 적고 날짜로도 담는다. 날짜는 요일까지 근거 문장과 맞춰 본다.
 */

const text = z.string().trim().min(1);

/** 칸 이름. 순서는 확인표에 보이는 순서다 */
export const SCHOLARSHIP_FIELDS = {
  office: "주는 부서",
  target: "대상",
  gpa: "성적 기준",
  credits: "이수학점",
  income: "소득구간",
  special: "특별한 조건",
  amount: "금액",
  pay: "주는 방법",
  duration: "받는 횟수와 기간",
  keep: "계속 받으려면",
  overlap: "함께 받기",
  apply: "신청하나, 학교가 뽑나",
  where: "신청하는 곳",
  when: "신청 시기",
  docs: "서류",
  contact: "문의처",
} as const;
export type ScholarshipField = keyof typeof SCHOLARSHIP_FIELDS;
export const SCHOLARSHIP_FIELD_KEYS = Object.keys(SCHOLARSHIP_FIELDS) as [ScholarshipField, ...ScholarshipField[]];

export const FIELD_STATES = {
  original: "원문에서 봄",
  search: "검색으로만 봄",
  conflict: "출처가 서로 다름",
  none: "없다고 적혀 있음",
  not_stated: "조건이 적혀 있지 않음",
  not_applicable: "해당 없음",
  unknown: "못 찾음",
} as const;
export type FieldState = keyof typeof FIELD_STATES;

/**
 * 읽은 방법.
 * original: 원문을 직접 읽었다 · archive: 웹 아카이브에 저장된 원문을 읽었다(저장한 날이 아니라 개정일을 기준으로 본다)
 * record: 전에 원문을 열어 보고 적어 둔 기록 · search: 검색 결과 · article: 학교신문 기사
 */
export const schoolSourceSchema = z.object({
  title: text,
  url: z.string().regex(/^https?:\/\/[^\s]+$/i, "http(s) 주소여야 합니다."),
  /** 무엇을 기준으로 한 글인지. 예: "2023학년도 지급 기준". 적혀 있지 않으면 null */
  basis: text.nullable(),
  how: z.enum(["original", "archive", "record", "search", "article"]),
  checked_on: z.iso.date(),
});
export type SchoolSource = z.infer<typeof schoolSourceSchema>;

const sourceIds = z.array(text).min(1);
const note = text.nullable();
const quote = text.nullable();

export const scholarshipValueSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("original"), value: text, sources: sourceIds, quote: text, note }),
  z.object({ state: z.literal("search"), value: text, sources: sourceIds, quote, note }),
  z.object({ state: z.literal("conflict"), value: text, sources: sourceIds, quote, note: text }),
  z.object({ state: z.literal("none"), value: text, sources: sourceIds, quote: text, note }),
  z.object({ state: z.literal("not_stated"), value: z.null(), sources: sourceIds, quote: z.null(), note }),
  z.object({ state: z.literal("not_applicable"), value: z.null(), sources: z.array(text).length(0), quote: z.null(), note }),
  z.object({ state: z.literal("unknown"), value: z.null(), sources: z.array(text).length(0), quote: z.null(), note: text }),
]);
export type ScholarshipValue = z.infer<typeof scholarshipValueSchema>;

/** 등급이나 유형마다 조건과 금액이 다른 장학금 */
export const scholarshipTierSchema = z.object({
  name: text,
  condition: text,
  amount: text.nullable(),
  duration: text.nullable(),
});
export type ScholarshipTier = z.infer<typeof scholarshipTierSchema>;

/** 원문에서 본 신청 기간. 시작일이 적혀 있지 않으면 null이다 */
export const applicationPeriodSchema = z
  .object({ label: text, starts_on: z.iso.date().nullable(), ends_on: z.iso.date(), source: text })
  .refine(({ starts_on, ends_on }) => starts_on === null || starts_on <= ends_on, "시작일이 마감일보다 늦습니다.");
export type ApplicationPeriod = z.infer<typeof applicationPeriodSchema>;

/** 앱이 판정에 쓸 숫자. 여기 있는 숫자는 모두 위 칸의 글에도 있어야 한다(테스트가 본다) */
export const scholarshipNumbersSchema = z.strictObject({
  minGpa: z.number().min(0).max(4.5).optional(),
  minCredits: z.number().int().positive().optional(),
  minCreditsYear4: z.number().int().positive().optional(),
  minPercentile: z.number().int().min(0).max(100).optional(),
  maxBracket: z.number().int().min(0).max(10).optional(),
  minSemesters: z.number().int().positive().optional(),
  minVolunteerHours: z.number().int().positive().optional(),
  keepGpa: z.number().min(0).max(4.5).optional(),
});
export type ScholarshipNumbers = z.infer<typeof scholarshipNumbersSchema>;

export const SCHOLARSHIP_KINDS = [
  "성적",
  "형편",
  "가족",
  "봉사·공로",
  "수상",
  "근로",
  "자격·시험",
  "역량 포인트",
  "학과 추천",
  "배려",
  "보훈",
  "교직원",
  "신입생",
  "체육",
  "국제교류",
  "외국인",
  "협약",
  "부서",
] as const;

export const schoolScholarshipSchema = z.object({
  id: z.string().regex(/^[a-z]+(?:-[a-z0-9]+)+$/),
  /** 앱 장학금 목록(scholarship-catalog)의 id. 아직 없으면 null */
  catalogId: text.nullable(),
  /** enrolled: 재학생 · freshman: 신입생 모집요강 · past: 지난 요강에만 있음 · office: 부서나 대상이 따로 있음 */
  group: z.enum(["enrolled", "freshman", "past", "office"]),
  name: text,
  kind: z.enum(SCHOLARSHIP_KINDS),
  tiers: z.array(scholarshipTierSchema),
  periods: z.array(applicationPeriodSchema),
  fields: z.record(z.enum(SCHOLARSHIP_FIELD_KEYS), scholarshipValueSchema),
  numbers: scholarshipNumbersSchema,
});
export type SchoolScholarship = z.infer<typeof schoolScholarshipSchema>;

export const schoolScholarshipSetSchema = z
  .object({
    school: text,
    /** 사람이 검수하기 전에는 draft다. draft는 학생 화면에 쓰지 않는다(AGENTS.md 4장 2번) */
    status: z.enum(["draft", "verified"]),
    collected_on: z.iso.date(),
    sources: z.record(text, schoolSourceSchema),
    /** 모든 교내장학금에 걸리는 규칙 */
    common: z.array(scholarshipValueSchema).min(1),
    /** 있는 줄 알지만 세지 않은 것과 까닭 */
    not_counted: z.array(text),
    scholarships: z.array(schoolScholarshipSchema).min(1),
  })
  .superRefine((set, ctx) => {
    const direct = (id: string) => ["original", "archive", "record"].includes(set.sources[id]?.how ?? "");
    const check = (value: ScholarshipValue, path: (string | number)[]) => {
      for (const id of value.sources) {
        if (!set.sources[id]) ctx.addIssue({ code: "custom", path, message: `없는 출처: ${id}` });
      }
      if (value.state === "original" && !value.sources.some(direct)) {
        ctx.addIssue({ code: "custom", path, message: "원문을 본 출처가 하나도 없습니다." });
      }
      if (value.state === "search" && value.sources.some(direct)) {
        ctx.addIssue({ code: "custom", path, message: "원문을 본 출처가 있으면 original로 적습니다." });
      }
    };
    set.common.forEach((value, at) => check(value, ["common", at]));
    set.scholarships.forEach((item, at) => {
      for (const key of SCHOLARSHIP_FIELD_KEYS) check(item.fields[key], ["scholarships", at, "fields", key]);
      item.periods.forEach((period, order) => {
        if (!direct(period.source)) ctx.addIssue({ code: "custom", path: ["scholarships", at, "periods", order], message: "신청 기간은 원문에서 본 것만 적습니다." });
      });
    });
  });
export type SchoolScholarshipSet = z.infer<typeof schoolScholarshipSetSchema>;

/** 글에 든 숫자. "1,203,600원"은 1203600, "3.0"은 3, "70만원"과 "700,000원"은 같은 700000으로 센다 */
export function numbersIn(value: string): Set<number> {
  const plain = value
    .replace(/(?<=\d),(?=\d{3})/g, "")
    // "2026.10.31."과 "12.11.(금)"의 점은 소수점이 아니다
    .replace(/(20\d{2})\.(\d{1,2})\.(\d{1,2})?/g, "$1 $2 $3 ")
    .replace(/(?<![\d.])(\d{1,2})\.(\d{1,2})\.(?=\([월화수목금토일]\))/g, "$1 $2 ");
  const found = plain.matchAll(/(\d+(?:\.\d+)?)(\s?만)?/g);
  return new Set([...found].map(([, digits, man]) => Number(digits) * (man ? 10_000 : 1)));
}

/** 값에는 있는데 근거 문장에는 없는 숫자. 비어 있어야 한다 */
export function numbersWithoutQuote({ value, quote: evidence }: Pick<ScholarshipValue, "value" | "quote">): number[] {
  const seen = numbersIn(evidence ?? "");
  return [...numbersIn(value ?? "")].filter((found) => !seen.has(found));
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/**
 * 근거 문장에 그 날짜가 같은 요일과 함께 적혀 있나.
 * 그림 공지의 숫자를 잘못 읽었거나 학교가 해를 잘못 적었으면 요일이 어긋난다.
 */
export function weekdayMatches(evidence: string, date: string): boolean {
  const day = new Date(`${date}T00:00:00Z`);
  return new RegExp(`(?<!\\d)0?${day.getUTCDate()}\\s*일?\\s*[.(]\\s*\\(?${WEEKDAYS[day.getUTCDay()]}`).test(evidence);
}

export function countStates(items: readonly SchoolScholarship[]): Record<FieldState, number> {
  const count: Record<FieldState, number> = {
    original: 0,
    search: 0,
    conflict: 0,
    none: 0,
    not_stated: 0,
    not_applicable: 0,
    unknown: 0,
  };
  for (const item of items) for (const key of SCHOLARSHIP_FIELD_KEYS) count[item.fields[key].state] += 1;
  return count;
}
