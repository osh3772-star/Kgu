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

/** SQL enum `public.document_category`과 1:1로 맞춘다. 서류 보관함 카테고리. */
export const documentCategorySchema = z.enum([
  "self_intro",
  "transcript",
  "certificate",
  "language",
  "other",
]);

export type DocumentCategory = z.infer<typeof documentCategorySchema>;

/** 서류 카테고리의 화면 표시 이름. */
export const DOCUMENT_CATEGORY_LABELS: Readonly<Record<DocumentCategory, string>> = {
  self_intro: "자기소개서",
  transcript: "성적증명서",
  certificate: "자격증",
  language: "어학 성적",
  other: "기타",
};

/** SQL enum `public.extraction_status`과 1:1로 맞춘다. 학생에게는 approved로 만들어진 일정만 보인다. */
export const extractionStatusSchema = z.enum([
  "pending_review",
  "approved",
  "rejected",
]);

export type ExtractionStatus = z.infer<typeof extractionStatusSchema>;
