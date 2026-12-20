import { z } from "zod";

import { isValidKstIso } from "./ai-extraction.ts";
import {
  scheduleKindSchema,
  scheduleStatusSchema,
  sourceKindSchema,
} from "./enums.ts";
import { scheduleTargetSchema } from "./matching.ts";

/**
 * 공통 zod 스키마 자리.
 *
 * 지금은 마이그레이션 테이블과 같은 모양의 최소 스키마만 둔다.
 * 다음 단계에서 기능별 입력 스키마(추출 결과 파싱, 졸업요건 계산 입력 등)를 더한다.
 * DB 행 타입 자체는 `pnpm gen:types`로 만든 `database.types.ts`를 쓴다.
 */

const uuidSchema = z.uuid();
const isoDateTimeSchema = z.iso.datetime({ offset: true });
const httpUrlSchema = z
  .string()
  .regex(/^https?:\/\/[^\s]+$/i, "http(s) 주소여야 합니다.");
const jsonObjectSchema = z.record(z.string(), z.unknown());
const nonEmptyTextSchema = z
  .string()
  .min(1)
  .refine((value) => value.trim().length > 0, {
    message: "공백만 있는 값은 쓸 수 없습니다.",
  });
const optionalNonEmptyTextSchema = nonEmptyTextSchema.nullable();

export const adminSchema = z.object({
  user_id: uuidSchema,
  created_at: isoDateTimeSchema,
});

export const sourceSchema = z
  .object({
    id: uuidSchema,
    school: nonEmptyTextSchema,
    name: nonEmptyTextSchema,
    list_url: httpUrlSchema.nullable(),
    kind: sourceKindSchema,
    crawl_enabled: z.boolean(),
    last_checked_at: isoDateTimeSchema.nullable(),
    created_at: isoDateTimeSchema,
    updated_at: isoDateTimeSchema,
  })
  .refine(
    (value) => value.kind === "instagram" || value.list_url !== null,
    {
      message: "인스타그램이 아니면 목록 주소가 필요합니다.",
      path: ["list_url"],
    },
  );

export const noticeSchema = z.object({
  id: uuidSchema,
  source_id: uuidSchema,
  url: httpUrlSchema,
  title: nonEmptyTextSchema,
  posted_at: isoDateTimeSchema.nullable(),
  content_hash: nonEmptyTextSchema,
  raw_markdown: z.string().nullable(),
  fetched_at: isoDateTimeSchema,
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
});

export const scholarshipRuleSchema = z.object({
  id: uuidSchema,
  school: nonEmptyTextSchema,
  program: nonEmptyTextSchema,
  title: nonEmptyTextSchema,
  body_md: z.string(),
  conditions: jsonObjectSchema,
  source_url: httpUrlSchema,
  verified_at: isoDateTimeSchema.nullable(),
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
});

function isOrderedRange(value: {
  starts_at: string | null;
  ends_at: string | null;
}): boolean {
  if (value.starts_at === null || value.ends_at === null) {
    return true;
  }
  return Date.parse(value.ends_at) >= Date.parse(value.starts_at);
}

export const scheduleSchema = z
  .object({
    id: uuidSchema,
    notice_id: uuidSchema.nullable(),
    rule_id: uuidSchema.nullable(),
    kind: scheduleKindSchema,
    title: nonEmptyTextSchema,
    starts_at: isoDateTimeSchema.nullable(),
    ends_at: isoDateTimeSchema.nullable(),
    target: jsonObjectSchema,
    source_url: httpUrlSchema,
    status: scheduleStatusSchema,
    verified_by: uuidSchema.nullable(),
    verified_at: isoDateTimeSchema.nullable(),
    // 20261219010000_schedule_review.sql: 반려 사유(1~500자)·반려 시각·원문 해시(sha256 16진수)
    reject_reason: z.string().trim().min(1).max(500).nullable(),
    rejected_at: isoDateTimeSchema.nullable(),
    extract_hash: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
    created_at: isoDateTimeSchema,
    updated_at: isoDateTimeSchema,
  })
  .refine(isOrderedRange, {
    message: "종료 시각은 시작 시각보다 빠를 수 없습니다.",
    path: ["ends_at"],
  });

export const profileSchema = z.object({
  user_id: uuidSchema,
  school: nonEmptyTextSchema,
  grade: z.number().int().min(1).max(6).nullable(),
  semester_count: z.number().int().min(0).max(20).nullable(),
  major: optionalNonEmptyTextSchema,
  has_parttime_job: z.boolean().nullable(),
  income_band: z.number().int().min(0).max(10).nullable(),
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
});

export const interestSchema = z
  .object({
    id: uuidSchema,
    user_id: uuidSchema,
    kind: scheduleKindSchema.nullable(),
    rule_id: uuidSchema.nullable(),
    notify_days_before: z.number().int().min(0).max(60),
    created_at: isoDateTimeSchema,
  })
  .refine(
    (value) => (value.kind === null) !== (value.rule_id === null),
    {
      message: "kind 또는 rule_id 중 하나만 있어야 합니다.",
      path: ["kind"],
    },
  );

export const notificationSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  schedule_id: uuidSchema,
  send_at: isoDateTimeSchema,
  sent_at: isoDateTimeSchema.nullable(),
  created_at: isoDateTimeSchema,
});

export const graduationRequirementSchema = z.object({
  id: uuidSchema,
  school: nonEmptyTextSchema,
  major: nonEmptyTextSchema,
  admission_year: z.number().int().min(2000).max(2100),
  area: nonEmptyTextSchema,
  min_credits: z.number().min(0),
  required_courses: z.array(z.unknown()),
  source_url: httpUrlSchema,
  verified_at: isoDateTimeSchema.nullable(),
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
});

export const graduationCheckSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  major: nonEmptyTextSchema,
  admission_year: z.number().int().min(2000).max(2100),
  requirement_version: nonEmptyTextSchema,
  result: jsonObjectSchema,
  created_at: isoDateTimeSchema,
});

export type Admin = z.infer<typeof adminSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Notice = z.infer<typeof noticeSchema>;
export type ScholarshipRule = z.infer<typeof scholarshipRuleSchema>;
export type Schedule = z.infer<typeof scheduleSchema>;
export type Profile = z.infer<typeof profileSchema>;
export type Interest = z.infer<typeof interestSchema>;
export type Notification = z.infer<typeof notificationSchema>;
export type GraduationRequirement = z.infer<typeof graduationRequirementSchema>;
export type GraduationCheck = z.infer<typeof graduationCheckSchema>;

/** Workers API 관리자·크론·초안 수정용 공유 zod 스키마. */
export const adminRowsSchema = z.array(z.object({ user_id: uuidSchema }));

export const crawlSourceRowsSchema = z.array(
  z.object({
    id: uuidSchema,
    name: nonEmptyTextSchema,
    list_url: z.string().nullable(),
    kind: sourceKindSchema,
    crawl_enabled: z.boolean(),
  }),
);

export const noticeHashRowsSchema = z.array(
  z.object({
    id: uuidSchema,
    content_hash: z.string(),
  }),
);

const kstIsoPatchSchema = z
  .string()
  .refine(isValidKstIso, { message: "한국 시간 ISO 형식이어야 합니다." })
  .nullable()
  .optional();

export const draftPatchSchema = z
  .object({
    kind: scheduleKindSchema.optional(),
    title: z.string().trim().min(1).max(200).optional(),
    startsAt: kstIsoPatchSchema,
    endsAt: kstIsoPatchSchema,
    amount: z.string().trim().max(200).nullable().optional(),
    summary: z.string().trim().max(1000).optional(),
    evidenceQuote: z.string().trim().max(1000).optional(),
    sourceUrl: httpUrlSchema.max(500).optional(),
    target: scheduleTargetSchema.optional(),
  })
  .strict();

export type DraftPatchInput = z.infer<typeof draftPatchSchema>;
