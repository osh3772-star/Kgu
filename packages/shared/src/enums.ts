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
