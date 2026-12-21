import { z } from "zod";

import { scheduleKindSchema } from "./enums.ts";
import { targetGpaScaleSchema, targetNeedKeySchema } from "./matching.ts";

/**
 * AI 모델(Gemini)이 공지 원문에서 뽑아 돌려주는 초안의 형식.
 *
 * - 모델에는 아래 `AI_NOTICE_DRAFT_JSON_SCHEMA`를 구조화 출력 스키마로 넘기고,
 *   돌아온 JSON은 이 zod 스키마로 한 번 더 검사한다(디코더가 무시하는 제약까지 확인).
 * - 원문에 없는 값은 null 또는 빈 배열이다. 추측 금지(AGENTS.md 4-5).
 * - 원문 링크(sourceUrl)는 모델에게 받지 않고 코드가 항상 붙인다.
 */

/** 한국 시간 오프셋이 붙은 ISO 시각. 예: 2027-01-07T18:00:00+09:00 */
const KST_ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?\+09:00$/;

export function isValidKstIso(value: string): boolean {
  const match = KST_ISO_PATTERN.exec(value);
  if (!match) {
    return false;
  }
  const [, y, mo, d, h, mi, s] = match;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  const second = s === undefined ? 0 : Number(s);
  if (hour > 23 || minute > 59 || second > 59) {
    return false;
  }
  // 2월 30일처럼 달력에 없는 날짜를 거른다.
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

const kstIsoOrNullSchema = z
  .string()
  .refine(isValidKstIso, {
    message: "시각은 2027-01-07T18:00:00+09:00 같은 한국 시간 ISO 형식이어야 합니다.",
  })
  .nullable();

const trimmedTextSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "빈 문자열은 쓸 수 없습니다. 모르면 null을 쓰세요.",
  });

export const aiNoticeTargetSchema = z.object({
  grades: z.array(z.number().int().min(1).max(6)),
  minSemester: z.number().int().min(0).max(20).nullable(),
  maxSemester: z.number().int().min(0).max(20).nullable(),
  majors: z.array(trimmedTextSchema),
  fields: z.array(trimmedTextSchema),
  requiresParttimeJob: z.boolean().nullable(),
  maxIncomeBand: z.number().int().min(0).max(10).nullable(),
  minGpa: z.number().min(0).max(4.5).nullable(),
  gpaScale: targetGpaScaleSchema.nullable(),
  minCredits: z.number().int().min(0).max(30).nullable(),
  regions: z.array(trimmedTextSchema),
  needAny: z.array(targetNeedKeySchema),
  note: trimmedTextSchema.nullable(),
});

export type AiNoticeTarget = z.infer<typeof aiNoticeTargetSchema>;

export const aiNoticeDraftSchema = z
  .object({
    kind: scheduleKindSchema,
    title: trimmedTextSchema,
    startsAt: kstIsoOrNullSchema,
    endsAt: kstIsoOrNullSchema,
    amount: trimmedTextSchema.nullable(),
    eligibility: z.array(trimmedTextSchema),
    requiredDocuments: z.array(trimmedTextSchema),
    howToApply: trimmedTextSchema.nullable(),
    summary: trimmedTextSchema,
    evidenceQuote: trimmedTextSchema,
    target: aiNoticeTargetSchema,
  })
  .refine(
    (value) =>
      value.startsAt === null ||
      value.endsAt === null ||
      Date.parse(value.endsAt) >= Date.parse(value.startsAt),
    { message: "마감(endsAt)이 시작(startsAt)보다 빠를 수 없습니다.", path: ["endsAt"] },
  )
  .refine(
    (value) =>
      value.target.minSemester === null ||
      value.target.maxSemester === null ||
      value.target.maxSemester >= value.target.minSemester,
    { message: "maxSemester가 minSemester보다 작을 수 없습니다.", path: ["target", "maxSemester"] },
  );

export type AiNoticeDraft = z.infer<typeof aiNoticeDraftSchema>;

const nullableString = { type: ["string", "null"] } as const;
const nullableInteger = (minimum: number, maximum: number) =>
  ({ type: ["integer", "null"], minimum, maximum }) as const;

/**
 * Gemini 구조화 출력에 넘기는 JSON Schema.
 * Gemini가 지원하는 키워드(type, properties, required, items, enum, minimum, maximum,
 * description)만 쓴다. 필드 목록은 `aiNoticeDraftSchema`와 같아야 한다(테스트로 확인).
 */
export const AI_NOTICE_DRAFT_JSON_SCHEMA = {
  type: "object",
  properties: {
    kind: {
      type: "string",
      enum: [...scheduleKindSchema.options],
      description:
        "scholarship(교내 장학), extracurricular(비교과), national_scholarship(국가장학금), tax(근로장려금·종합소득세 등)",
    },
    title: { type: "string", description: "공지 제목. 짧게." },
    startsAt: {
      ...nullableString,
      description: "신청 시작 시각. 한국 시간 ISO, 예: 2026-12-22T09:00:00+09:00. 원문에 없으면 null.",
    },
    endsAt: {
      ...nullableString,
      description: "신청 마감 시각. 한국 시간 ISO, 예: 2027-01-05T17:00:00+09:00. 원문에 없으면 null.",
    },
    amount: { ...nullableString, description: "지원 금액 원문 표기. 없으면 null." },
    eligibility: {
      type: "array",
      items: { type: "string" },
      description: "자격 조건을 원문 표현에 가깝게 한 줄씩. 없으면 빈 배열.",
    },
    requiredDocuments: {
      type: "array",
      items: { type: "string" },
      description: "제출 서류 이름을 한 줄씩. 없으면 빈 배열.",
    },
    howToApply: { ...nullableString, description: "신청 방법(장소·사이트). 없으면 null." },
    summary: { type: "string", description: "학생이 바로 이해할 쉬운 한국어 2문장." },
    evidenceQuote: {
      type: "string",
      description: "마감일이나 대상이 적힌 원문 문장을 글자 그대로 한 줄 복사.",
    },
    target: {
      type: "object",
      properties: {
        grades: {
          type: "array",
          items: { type: "integer", minimum: 1, maximum: 6 },
          description: "대상 학년. 학년 제한이 없거나 모르면 빈 배열.",
        },
        minSemester: { ...nullableInteger(0, 20), description: "최소 이수 학기. 없으면 null." },
        maxSemester: { ...nullableInteger(0, 20), description: "최대 이수 학기. 없으면 null." },
        majors: {
          type: "array",
          items: { type: "string" },
          description: "대상 학과·전공. 제한 없거나 모르면 빈 배열.",
        },
        fields: {
          type: "array",
          items: { type: "string" },
          description: "대상 계열(인문·사회, 이공·자연, 의약·보건, 예체능, 교육, 기타). 제한 없거나 모르면 빈 배열.",
        },
        requiresParttimeJob: {
          type: ["boolean", "null"],
          description: "근로소득(아르바이트)이 있어야 하면 true. 언급 없으면 null.",
        },
        maxIncomeBand: {
          ...nullableInteger(0, 10),
          description: "학자금 지원구간(소득분위) 상한. 기초·차상위는 0. 없으면 null.",
        },
        minGpa: {
          type: ["number", "null"],
          minimum: 0,
          maximum: 4.5,
          description: "최소 직전학기 평점(숫자). 없으면 null.",
        },
        gpaScale: {
          ...nullableString,
          description: '평점 만점 기준("4.5", "4.3", "4.0" 중 하나). 원문에 만점 표기가 없으면 null.',
        },
        minCredits: {
          ...nullableInteger(0, 30),
          description: "직전학기 최소 이수학점. 없으면 null.",
        },
        regions: {
          type: "array",
          items: { type: "string" },
          description: "거주지 제한 지역명(예: 경기, 수원, 서울). 제한 없거나 모르면 빈 배열.",
        },
        needAny: {
          type: "array",
          items: {
            type: "string",
            enum: [...targetNeedKeySchema.options],
          },
          description: "필수 자격 키(basic=기초수급, nearPoor=차상위, disabled=장애, veteran=보훈, singleParent=한부모, sibling=형제자매 재학). 해당 없으면 빈 배열.",
        },
        note: { ...nullableString, description: "위 칸에 못 넣은 대상 조건 한 줄. 없으면 null." },
      },
      required: [
        "grades",
        "minSemester",
        "maxSemester",
        "majors",
        "fields",
        "requiresParttimeJob",
        "maxIncomeBand",
        "minGpa",
        "gpaScale",
        "minCredits",
        "regions",
        "needAny",
        "note",
      ],
    },
  },
  required: [
    "kind",
    "title",
    "startsAt",
    "endsAt",
    "amount",
    "eligibility",
    "requiredDocuments",
    "howToApply",
    "summary",
    "evidenceQuote",
    "target",
  ],
} as const;

/**
 * Gemini generateContent 응답에서 우리가 읽는 부분만 검사한다.
 * 생각(thought) 파트는 건너뛰고 text 파트만 이어 붙인다.
 */
export const geminiGenerateContentResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z
              .array(
                z.object({
                  text: z.string().optional(),
                  thought: z.boolean().optional(),
                }),
              )
              .optional(),
          })
          .optional(),
        finishReason: z.string().optional(),
      }),
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
});

export type GeminiGenerateContentResponse = z.infer<
  typeof geminiGenerateContentResponseSchema
>;

/** 응답에서 답 텍스트를 꺼낸다. 없으면 null. */
export function readGeminiAnswerText(
  response: GeminiGenerateContentResponse,
): string | null {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .filter((part) => part.thought !== true && typeof part.text === "string")
    .map((part) => part.text ?? "")
    .join("")
    .trim();
  return text.length > 0 ? text : null;
}

/** Upstage Solar(OpenAI 호환) Chat Completions 응답에서 우리가 읽는 부분만 검사한다. */
export const upstageChatCompletionResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z
          .object({
            content: z.string().nullable().optional(),
            reasoning: z.string().nullable().optional(),
          })
          .optional(),
        finish_reason: z.string().nullable().optional(),
      }),
    )
    .optional(),
});

export type UpstageChatCompletionResponse = z.infer<
  typeof upstageChatCompletionResponseSchema
>;

/** Upstage Solar 응답에서 최종 답(content) 텍스트를 꺼낸다. 없으면 null. */
export function readUpstageAnswerText(
  response: UpstageChatCompletionResponse,
): string | null {
  const raw = response.choices?.[0]?.message?.content;
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  return text.length > 0 ? text : null;
}

/** 공백·줄바꿈 차이를 무시하고 원문에 그 문장이 그대로 있는지 본다. */
export function quoteAppearsInSource(quote: string, sourceText: string): boolean {
  const squash = (value: string) => value.replace(/\s+/g, "");
  const needle = squash(quote);
  return needle.length > 0 && squash(sourceText).includes(needle);
}
