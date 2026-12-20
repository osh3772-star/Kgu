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
