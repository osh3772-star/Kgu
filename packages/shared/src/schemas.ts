import { z } from "zod";

import { isValidKstIso } from "./ai-extraction.ts";
import {
  adminRoleSchema,
  jobDeadlineTypeSchema,
  jobEmploymentTypeSchema,
  jobStatusSchema,
  reportKindSchema,
  reportReasonSchema,
  reportStatusSchema,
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

const catalogKeySchema = z.string().regex(/^[a-z0-9_-]{1,64}$/);

export const adminSchema = z.object({
  user_id: uuidSchema,
  created_at: isoDateTimeSchema,
  role: adminRoleSchema,
  label: optionalNonEmptyTextSchema,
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
    catalog_key: catalogKeySchema.nullable(),
    updated_by: uuidSchema.nullable(),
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

export const scheduleReportSchema = z.object({
  id: uuidSchema,
  kind: reportKindSchema,
  schedule_id: uuidSchema.nullable(),
  catalog_key: catalogKeySchema.nullable(),
  target_title: z.string().trim().min(1).max(200).nullable(),
  reason_code: reportReasonSchema,
  source_url: httpUrlSchema.nullable(),
  message: z.string().trim().min(5).max(2000),
  reporter_user_id: uuidSchema,
  status: reportStatusSchema,
  resolved_by: uuidSchema.nullable(),
  resolved_note: z.string().trim().min(1).max(500).nullable(),
  converted_schedule_id: uuidSchema.nullable(),
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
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
export type ScheduleReport = z.infer<typeof scheduleReportSchema>;

/** Workers API 관리자·크론·초안 수정용 공유 zod 스키마. */
export const adminRowsSchema = z.array(
  z.object({
    user_id: uuidSchema,
    role: adminRoleSchema.optional(),
    label: z.string().nullable().optional(),
    created_at: isoDateTimeSchema.optional(),
  }),
);

export const crawlSourceRowsSchema = z.array(
  z.object({
    id: uuidSchema,
    name: nonEmptyTextSchema,
    list_url: z.string().nullable(),
    kind: sourceKindSchema,
    crawl_enabled: z.boolean(),
  }),
);

/** 이미 읽은 글의 주소만 */
export const noticeUrlRowsSchema = z.array(z.object({ url: z.string() }));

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
    requiredDocuments: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
    eligibility: z.array(z.string().trim().min(1).max(300)).max(30).optional(),
    howToApply: z.string().trim().max(500).nullable().optional(),
    catalogKey: catalogKeySchema.nullable().optional(),
  })
  .strict();

export const schedulePatchSchema = draftPatchSchema;

export const manualScheduleCreateSchema = z
  .object({
    kind: scheduleKindSchema,
    title: z.string().trim().min(1).max(200),
    startsAt: kstIsoPatchSchema.transform((value) => value ?? null),
    endsAt: kstIsoPatchSchema.transform((value) => value ?? null),
    amount: z.string().trim().max(200).nullable().optional(),
    summary: z.string().trim().max(1000).default(""),
    evidenceQuote: z.string().trim().max(1000).default(""),
    sourceUrl: httpUrlSchema.max(500),
    target: scheduleTargetSchema.default({}),
    requiredDocuments: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
    eligibility: z.array(z.string().trim().min(1).max(300)).max(30).optional(),
    howToApply: z.string().trim().max(500).nullable().optional(),
    catalogKey: catalogKeySchema.nullable().optional(),
    publishImmediately: z.boolean().default(false),
  })
  .strict()
  .refine(
    (value) =>
      value.startsAt === null ||
      value.endsAt === null ||
      Date.parse(value.endsAt) >= Date.parse(value.startsAt),
    {
      message: "마감 시각은 시작 시각보다 빠를 수 없어요.",
      path: ["endsAt"],
    },
  );

export const scheduleStatusPatchSchema = z
  .object({
    status: scheduleStatusSchema,
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const createReportRequestSchema = z
  .object({
    kind: reportKindSchema,
    scheduleId: uuidSchema.nullable().optional(),
    catalogKey: catalogKeySchema.nullable().optional(),
    targetTitle: z.string().trim().min(1).max(200).nullable().optional(),
    reasonCode: reportReasonSchema,
    sourceUrl: httpUrlSchema.max(500).nullable().optional(),
    message: z
      .string()
      .trim()
      .min(5)
      .max(2000)
      .refine((value) => value.replace(/[\s\u200B-\u200D\uFEFF]/g, "").length >= 5, {
        message: "보이는 글자를 5자 이상 적어 주세요.",
      }),
  })
  .strict();

/**
 * 사이트 문의(로그인 없이도 보낼 수 있다). website는 사람에게 보이지 않는 칸이라 채워져 있으면 봇으로 본다.
 * 답장 받을 메일은 선택이고, 문의에 답하는 데만 쓴다.
 */
export const createInquiryRequestSchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(5)
      .max(2000)
      .refine((value) => value.replace(/[\s\u200B-\u200D\uFEFF]/g, "").length >= 5, {
        message: "보이는 글자를 5자 이상 적어 주세요.",
      }),
    replyEmail: z.union([z.literal(""), z.string().trim().email().max(200)]).optional(),
    page: z.string().trim().max(200).optional(),
    website: z.string().max(200).optional(),
  })
  .strict();

/** Supabase에 문의를 넣은 뒤 돌아오는 행 */
export const inquiryInsertedRowsSchema = z.array(z.object({ id: z.string().uuid() })).min(1);
/** Resend(메일 보내기) 성공 응답 */
export const resendEmailResponseSchema = z.object({ id: z.string().min(1) });

export const resolveReportSchema = z
  .object({
    status: z.enum(["resolved", "dismissed"]),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export const ownerAddAdminSchema = z
  .object({
    email: z.email().max(254),
    label: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

export const ownerSourceCreateSchema = z
  .object({
    school: z.string().trim().min(1).max(80).default("경기대학교"),
    name: z.string().trim().min(1).max(120),
    listUrl: httpUrlSchema.max(500).nullable().optional(),
    kind: sourceKindSchema,
    crawlEnabled: z.boolean().default(true),
  })
  .strict()
  .refine(
    (value) => value.kind === "instagram" || (value.listUrl !== null && value.listUrl !== undefined),
    {
      message: "인스타그램이 아니면 목록 주소가 필요해요.",
      path: ["listUrl"],
    },
  );

export const ownerSourcePatchSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    listUrl: httpUrlSchema.max(500).nullable().optional(),
    crawlEnabled: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.name !== undefined ||
      value.listUrl !== undefined ||
      value.crawlEnabled !== undefined,
    { message: "바꿀 항목이 하나 이상 필요해요." },
  );

export type DraftPatchInput = z.infer<typeof draftPatchSchema>;
export type ManualScheduleCreateInput = z.infer<typeof manualScheduleCreateSchema>;
export type ScheduleStatusPatchInput = z.infer<typeof scheduleStatusPatchSchema>;
export type CreateReportRequestInput = z.infer<typeof createReportRequestSchema>;
export type CreateInquiryRequestInput = z.infer<typeof createInquiryRequestSchema>;
export type ResolveReportInput = z.infer<typeof resolveReportSchema>;
export type OwnerAddAdminInput = z.infer<typeof ownerAddAdminSchema>;
export type OwnerSourceCreateInput = z.infer<typeof ownerSourceCreateSchema>;
export type OwnerSourcePatchInput = z.infer<typeof ownerSourcePatchSchema>;

/** Workers API PostgREST 응답 검증용 스키마(익명 제보 응답에는 reporter_user_id 미포함). */
export const reportPublicRowSchema = z.object({
  id: z.string(),
  kind: reportKindSchema,
  schedule_id: z.string().nullable(),
  catalog_key: z.string().nullable(),
  target_title: z.string().nullable(),
  reason_code: reportReasonSchema,
  source_url: z.string().nullable(),
  message: z.string(),
  status: reportStatusSchema,
  resolved_note: z.string().nullable(),
  converted_schedule_id: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export const reportPublicRowsSchema = z.array(reportPublicRowSchema);
export const idRowsSchema = z.array(z.object({ id: z.string() }));

export const ownerAdminRowsSchema = z.array(
  z.object({
    user_id: z.string(),
    role: adminRoleSchema,
    label: z.string().nullable(),
    created_at: z.string().nullable().optional(),
  }),
);

export const ownerSourceRowsSchema = z.array(
  z.object({
    id: z.string(),
    school: z.string(),
    name: z.string(),
    list_url: z.string().nullable(),
    kind: sourceKindSchema,
    crawl_enabled: z.boolean(),
    last_checked_at: z.string().nullable(),
  }),
);

export const authUsersListSchema = z.object({
  users: z.array(
    z.object({
      id: z.string(),
      email: z.string().nullable().optional(),
    }),
  ),
});

export type ReportPublicRow = z.infer<typeof reportPublicRowSchema>;

/** SQL 테이블 `public.job_postings` 행 스키마 (checkSchemaRow 1:1 컬럼 검증용). */
export const jobPostingRowSchema = z
  .object({
    id: uuidSchema,
    source: z.enum(["curated_db", "job_alio", "saramin"]),
    company: nonEmptyTextSchema.max(120),
    title: nonEmptyTextSchema.max(200),
    employment_type: jobEmploymentTypeSchema,
    job_categories: z.array(z.string()),
    majors: z.array(z.string()),
    fields: z.array(z.string()),
    regions: z.array(z.string()),
    target_grades: z.array(z.number().int().min(1).max(6)),
    allowed_statuses: z.array(z.string()),
    min_gpa: z.number().min(0).max(4.5).nullable(),
    required_specs: z.array(z.string()),
    preferred_skills: z.array(z.string()),
    required_certs: z.array(z.string()),
    required_lang: z.string().nullable(),
    starts_at: isoDateTimeSchema.nullable(),
    ends_at: isoDateTimeSchema.nullable(),
    deadline_type: jobDeadlineTypeSchema,
    compensation: z.string().nullable(),
    summary: z.string(),
    requirements: z.array(z.string()),
    preferred: z.array(z.string()),
    evidence_quote: z.string(),
    source_url: httpUrlSchema,
    extract_hash: z.string().nullable(),
    status: jobStatusSchema,
    reject_reason: z.string().nullable(),
    verified_by: uuidSchema.nullable(),
    verified_at: isoDateTimeSchema.nullable(),
    updated_by: uuidSchema.nullable(),
    created_at: isoDateTimeSchema,
    updated_at: isoDateTimeSchema,
  })
  .refine(isOrderedRange, {
    message: "ends_at이 starts_at보다 빠를 수 없습니다.",
    path: ["ends_at"],
  });

export type JobPostingRow = z.infer<typeof jobPostingRowSchema>;
