import { z } from "zod";

/** SQL enum `public.source_kind`과 1:1로 맞춘다. */
export const sourceKindSchema = z.enum([
  "notice_board",
  "public_data",
  "tax_authority",
  "instagram",
]);

export type SourceKind = z.infer<typeof sourceKindSchema>;

/** SQL enum `public.schedule_kind`과 1:1로 맞춘다. */
export const scheduleKindSchema = z.enum([
  "scholarship",
  "extracurricular",
  "national_scholarship",
  "tax",
]);

export type ScheduleKind = z.infer<typeof scheduleKindSchema>;

/** SQL enum `public.schedule_status`과 1:1로 맞춘다. 학생에게는 verified만 보인다. */
export const scheduleStatusSchema = z.enum(["draft", "verified", "hidden"]);

export type ScheduleStatus = z.infer<typeof scheduleStatusSchema>;

/** 관리자 역할: owner(웹 총괄 관리자) / staff(학교 장학팀 공고 관리자). */
export const ADMIN_ROLES = ["owner", "staff"] as const;
export const adminRoleSchema = z.enum(ADMIN_ROLES);
export type AdminRole = z.infer<typeof adminRoleSchema>;

/** SQL enum `public.report_kind`과 1:1로 맞춘다. */
export const REPORT_KINDS = ["error_report", "missing_notice"] as const;
export const reportKindSchema = z.enum(REPORT_KINDS);
export type ReportKind = z.infer<typeof reportKindSchema>;

/** 학생 오류신고 · 빠진 공고 제보 사유 코드. */
export const REPORT_REASONS = [
  "deadline_changed",
  "eligibility_wrong",
  "amount_wrong",
  "broken_link",
  "missing_notice",
  "other",
] as const;
export const reportReasonSchema = z.enum(REPORT_REASONS);
export type ReportReason = z.infer<typeof reportReasonSchema>;

/** SQL enum `public.report_status`과 1:1로 맞춘다. */
export const REPORT_STATUSES = [
  "pending",
  "converted",
  "resolved",
  "dismissed",
] as const;
export const reportStatusSchema = z.enum(REPORT_STATUSES);
export type ReportStatus = z.infer<typeof reportStatusSchema>;

/** SQL enum `public.job_employment_type`과 1:1로 맞춘다. */
export const JOB_EMPLOYMENT_TYPES = [
  "intern_exp",
  "intern_hire",
  "field_practice",
  "entry_fulltime",
  "contract",
] as const;
export const jobEmploymentTypeSchema = z.enum(JOB_EMPLOYMENT_TYPES);
export type JobEmploymentType = z.infer<typeof jobEmploymentTypeSchema>;

/** SQL enum `public.job_posting_status`와 1:1로 맞춘다. 학생에게는 verified만 보인다. */
export const JOB_STATUSES = ["draft", "verified", "hidden"] as const;
export const jobStatusSchema = z.enum(JOB_STATUSES);
export type JobStatus = z.infer<typeof jobStatusSchema>;

/** 공고 출처 구분. */
export const JOB_SOURCES = ["curated_db", "job_alio", "saramin", "demo"] as const;
export const jobSourceSchema = z.enum(JOB_SOURCES);
export type JobSource = z.infer<typeof jobSourceSchema>;

/**
 * 희망/채용 직무군. NCS(국가직무능력표준) 대분류 24개를 대학생 취업에 맞게 묶었다.
 * 출처: https://www.ncs.go.kr/unity/th03/ncsSearchMain.do (분야별검색 > 대분류). 대응표는 apps/app/src/content/job-catalog.ts.
 * 열쇠는 저장된 값과 맞아야 하므로 바꾸지 말고 뒤에 더한다.
 */
export const JOB_CATEGORIES = [
  "it_dev",
  "data_ai",
  "product_pm",
  "marketing",
  "design_ux",
  "business_finance",
  "sales_bd",
  "public_admin",
  "engineering",
  "education_research",
  "health_medical",
  "social_welfare",
  "media_arts",
  "hospitality_tourism",
  "logistics",
  "other",
] as const;
export const jobCategorySchema = z.enum(JOB_CATEGORIES);
export type JobCategory = z.infer<typeof jobCategorySchema>;

/** 공고 마감 유형. */
export const JOB_DEADLINE_TYPES = ["fixed", "rolling", "until_filled"] as const;
export const jobDeadlineTypeSchema = z.enum(JOB_DEADLINE_TYPES);
export type JobDeadlineType = z.infer<typeof jobDeadlineTypeSchema>;

/** 커리어 공고 매칭에 쓰는 스펙 키 (알바는 장려금 전용이라 제외). */
export const CAREER_SPEC_KEYS = ["cert", "lang", "folio", "award", "intern"] as const;
export const careerSpecKeySchema = z.enum(CAREER_SPEC_KEYS);
export type CareerSpecKey = z.infer<typeof careerSpecKeySchema>;

/** 학생 근무 가능 시기. */
export const CAREER_AVAILABILITIES = [
  "vacation",
  "semester",
  "leave",
  "graduating",
] as const;
export const careerAvailabilitySchema = z.enum(CAREER_AVAILABILITIES);
export type CareerAvailability = z.infer<typeof careerAvailabilitySchema>;

/** 희망/공고 근무 지역 구분. */
export const JOB_REGIONS = [
  "seoul",
  "gyeonggi_incheon",
  "metro_any",
  "nationwide",
  "remote_hybrid",
  "other_local",
] as const;
export const jobRegionSchema = z.enum(JOB_REGIONS);
export type JobRegion = z.infer<typeof jobRegionSchema>;
