import {
  jobPostingSchema,
  type CreateReportRequestInput,
  type DraftPatchInput,
  type JobPatchInput,
  type JobPosting,
  type JobStatus,
  type ManualJobCreateInput,
  type ManualScheduleCreateInput,
  type ReportKind,
  type ReportReason,
  type ReportStatus,
  type ScheduleKind,
  type ScheduleStatus,
} from "@kgu/shared";

import type { NoticeCopy } from "@kgu/shared/notice-assist";

import type { CalendarScheduleItem } from "./calendar-engine.ts";
import { adminRequest, parseScheduleRow, type AdminResult } from "./live-data.ts";

/**
 * 공고 관리(/admin)와 학생 익명 제보함 API 클라이언트. 개발자(owner)와 장학팀(staff)이 같이 쓴다.
 * 개발자만 쓰는 API는 dev-api.ts에 있다. 인증 토큰(Supabase JWT)은 헤더로만 보낸다.
 */

export type AdminScheduleCounts = {
  readonly all: number;
  readonly draft: number;
  readonly verified: number;
  readonly hidden: number;
  readonly expiredVerified: number;
};

export type AnonymousReportItem = {
  readonly id: string;
  readonly kind: ReportKind;
  readonly scheduleId: string | null;
  readonly catalogKey: string | null;
  readonly targetTitle: string | null;
  readonly reasonCode: ReportReason;
  readonly sourceUrl: string | null;
  readonly message: string;
  readonly status: ReportStatus;
  readonly resolvedNote: string | null;
  readonly convertedScheduleId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export const REPORT_REASON_LABELS: Readonly<Record<ReportReason, string>> = {
  deadline_changed: "마감일 변경·연장",
  eligibility_wrong: "지원 대상·조건 다름",
  amount_wrong: "지원 금액 다름",
  broken_link: "공고 링크 깨짐",
  missing_notice: "빠진 공고 제보",
  other: "기타 오류",
};

export const REPORT_STATUS_LABELS: Readonly<Record<ReportStatus, string>> = {
  pending: "처리 대기",
  converted: "초안으로 전환",
  resolved: "반영 완료",
  dismissed: "무시·종결",
};

export const SCHEDULE_KIND_OPTIONS: readonly { readonly value: ScheduleKind; readonly label: string }[] = [
  { value: "scholarship", label: "학교·재단 장학" },
  { value: "national_scholarship", label: "국가장학금" },
  { value: "extracurricular", label: "비교과·KGU+" },
  { value: "tax", label: "세금·장려금" },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asStringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function asNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** ISO 시각을 한국 시간(KST) 날짜(`YYYY-MM-DD`)와 시간(`HH:MM`)으로 나눈다. */
export function kstIsoToParts(iso: string | null | undefined): {
  readonly date: string;
  readonly time: string;
} {
  if (!iso) return { date: "", time: "" };
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return { date: "", time: "" };
  const shifted = new Date(ms + 9 * 60 * 60 * 1000).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

/** 한국 시간 날짜·시간 입력값을 `+09:00` ISO 문자열로 합친다. 날짜가 비면 null. */
export function partsToKstIso(
  date: string,
  time: string,
  defaultTime: "09:00" | "18:00" | "23:59" = "09:00",
): string | null {
  const cleanDate = date.trim();
  if (!cleanDate) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return null;
  const cleanTime = time.trim() || defaultTime;
  if (!/^\d{2}:\d{2}$/.test(cleanTime)) return null;
  const iso = `${cleanDate}T${cleanTime}:00+09:00`;
  if (Number.isNaN(Date.parse(iso))) return null;
  return iso;
}

/** KST 표시용 짧은 날짜·시각 문자열. */
export function formatKstShort(iso: string | null | undefined): string {
  if (!iso) return "-";
  const { date, time } = kstIsoToParts(iso);
  return date ? `${date} ${time}` : "-";
}

function parseReport(raw: unknown): AnonymousReportItem | null {
  if (!isRecord(raw)) return null;
  const id = asStringOrNull(raw["id"]);
  const kind = raw["kind"];
  const reasonCode = raw["reasonCode"];
  const message = asStringOrNull(raw["message"]);
  const status = raw["status"];
  const createdAt = asStringOrNull(raw["createdAt"]);
  const updatedAt = asStringOrNull(raw["updatedAt"]);
  if (
    !id ||
    (kind !== "error_report" && kind !== "missing_notice") ||
    typeof reasonCode !== "string" ||
    !(reasonCode in REPORT_REASON_LABELS) ||
    !message ||
    typeof status !== "string" ||
    !(status in REPORT_STATUS_LABELS) ||
    !createdAt ||
    !updatedAt
  ) {
    return null;
  }
  return {
    id,
    kind,
    scheduleId: asStringOrNull(raw["scheduleId"]),
    catalogKey: asStringOrNull(raw["catalogKey"]),
    targetTitle: asStringOrNull(raw["targetTitle"]),
    reasonCode: reasonCode as ReportReason,
    sourceUrl: asStringOrNull(raw["sourceUrl"]),
    message,
    status: status as ReportStatus,
    resolvedNote: asStringOrNull(raw["resolvedNote"]),
    convertedScheduleId: asStringOrNull(raw["convertedScheduleId"]),
    createdAt,
    updatedAt,
  };
}

export async function fetchAdminSchedules(
  baseUrl: string | undefined,
  token: string,
  status: ScheduleStatus | "all" = "all",
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<{ readonly schedules: CalendarScheduleItem[]; readonly counts: AdminScheduleCounts }>> {
  const result = await adminRequest(
    baseUrl,
    token,
    `/api/admin/schedules?status=${encodeURIComponent(status)}`,
    "GET",
    fetchImpl,
  );
  if (!result.ok) return result;
  const data = result.value;
  if (!isRecord(data) || !Array.isArray(data["schedules"])) {
    return { ok: false, reason: "unavailable" };
  }
  const schedules: CalendarScheduleItem[] = [];
  for (const row of data["schedules"] as unknown[]) {
    const parsed = parseScheduleRow(row, "any");
    if (parsed) schedules.push(parsed);
  }
  const rawCounts = isRecord(data["counts"]) ? data["counts"] : {};
  const counts: AdminScheduleCounts = {
    all: asNumber(rawCounts["all"]),
    draft: asNumber(rawCounts["draft"]),
    verified: asNumber(rawCounts["verified"]),
    hidden: asNumber(rawCounts["hidden"]),
    expiredVerified: asNumber(rawCounts["expiredVerified"]),
  };
  return { ok: true, value: { schedules, counts } };
}

export async function createManualSchedule(
  baseUrl: string | undefined,
  token: string,
  input: ManualScheduleCreateInput,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<CalendarScheduleItem>> {
  const result = await adminRequest(baseUrl, token, "/api/admin/schedules", "POST", fetchImpl, input);
  if (!result.ok) return result;
  const schedule = isRecord(result.value) ? parseScheduleRow(result.value["schedule"], "any") : null;
  return schedule ? { ok: true, value: schedule } : { ok: false, reason: "unavailable" };
}

export async function updateAdminSchedule(
  baseUrl: string | undefined,
  token: string,
  id: string,
  patch: DraftPatchInput,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<CalendarScheduleItem>> {
  const result = await adminRequest(
    baseUrl,
    token,
    `/api/admin/schedules/${encodeURIComponent(id)}`,
    "PATCH",
    fetchImpl,
    patch,
  );
  if (!result.ok) return result;
  const schedule = isRecord(result.value) ? parseScheduleRow(result.value["schedule"], "any") : null;
  return schedule ? { ok: true, value: schedule } : { ok: false, reason: "unavailable" };
}

export async function setAdminScheduleStatus(
  baseUrl: string | undefined,
  token: string,
  id: string,
  status: ScheduleStatus,
  reason?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<CalendarScheduleItem>> {
  const result = await adminRequest(
    baseUrl,
    token,
    `/api/admin/schedules/${encodeURIComponent(id)}/status`,
    "POST",
    fetchImpl,
    { status, ...(reason && reason.trim() ? { reason: reason.trim() } : {}) },
  );
  if (!result.ok) return result;
  const schedule = isRecord(result.value) ? parseScheduleRow(result.value["schedule"], "any") : null;
  return schedule ? { ok: true, value: schedule } : { ok: false, reason: "unavailable" };
}

export async function submitStudentReport(
  baseUrl: string | undefined,
  userJwt: string,
  input: CreateReportRequestInput,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<{ readonly id: string }>> {
  const result = await adminRequest(baseUrl, userJwt, "/api/reports", "POST", fetchImpl, input);
  if (!result.ok) return result;
  const id = isRecord(result.value) ? asStringOrNull(result.value["id"]) : null;
  return id ? { ok: true, value: { id } } : { ok: false, reason: "unavailable" };
}

export async function fetchAdminReports(
  baseUrl: string | undefined,
  token: string,
  status: "pending" | "all" = "pending",
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<AnonymousReportItem[]>> {
  const result = await adminRequest(
    baseUrl,
    token,
    `/api/admin/reports?status=${status}`,
    "GET",
    fetchImpl,
  );
  if (!result.ok) return result;
  if (!isRecord(result.value) || !Array.isArray(result.value["reports"])) {
    return { ok: false, reason: "unavailable" };
  }
  const items: AnonymousReportItem[] = [];
  for (const row of result.value["reports"] as unknown[]) {
    const parsed = parseReport(row);
    if (parsed) items.push(parsed);
  }
  return { ok: true, value: items };
}

export async function convertAdminReport(
  baseUrl: string | undefined,
  token: string,
  reportId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<{ readonly draft: CalendarScheduleItem; readonly report: AnonymousReportItem }>> {
  const result = await adminRequest(
    baseUrl,
    token,
    `/api/admin/reports/${encodeURIComponent(reportId)}/convert`,
    "POST",
    fetchImpl,
  );
  if (!result.ok) return result;
  if (!isRecord(result.value)) return { ok: false, reason: "unavailable" };
  const draft = parseScheduleRow(result.value["draft"], "draft");
  const report = parseReport(result.value["report"]);
  return draft && report
    ? { ok: true, value: { draft, report } }
    : { ok: false, reason: "unavailable" };
}

export async function resolveAdminReport(
  baseUrl: string | undefined,
  token: string,
  reportId: string,
  status: "resolved" | "dismissed",
  note?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<AnonymousReportItem>> {
  const result = await adminRequest(
    baseUrl,
    token,
    `/api/admin/reports/${encodeURIComponent(reportId)}/resolve`,
    "POST",
    fetchImpl,
    { status, ...(note && note.trim() ? { note: note.trim() } : {}) },
  );
  if (!result.ok) return result;
  const report = isRecord(result.value) ? parseReport(result.value["report"]) : null;
  return report ? { ok: true, value: report } : { ok: false, reason: "unavailable" };
}

// ── 장학팀 안내 글 ──────────────────────────────────────────

export type NoticeCopyResult = { readonly engine: "ai" | "rules"; readonly model: string | null; readonly copy: NoticeCopy };

/** 공지로 학생 안내 글과 질문 답을 쓴다. 서버가 AI를 못 쓰면 규칙으로 쓴 글이 온다. */
export async function requestNoticeCopy(
  baseUrl: string | undefined,
  token: string,
  input: { readonly title: string; readonly text: string; readonly sourceUrl?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<NoticeCopyResult>> {
  const result = await adminRequest(baseUrl, token, "/api/admin/notices/copy", "POST", fetchImpl, input);
  if (!result.ok) return result;
  const raw = isRecord(result.value) ? result.value : {};
  const copy = isRecord(raw["copy"]) ? raw["copy"] : {};
  const faqs = Array.isArray(copy["faqs"]) ? copy["faqs"] : null;
  if (typeof copy["message"] !== "string" || !faqs || (raw["engine"] !== "ai" && raw["engine"] !== "rules")) {
    return { ok: false, reason: "unavailable" };
  }
  return {
    ok: true,
    value: {
      engine: raw["engine"],
      model: typeof raw["model"] === "string" ? raw["model"] : null,
      copy: {
        message: copy["message"],
        faqs: faqs.flatMap((faq) =>
          isRecord(faq) && typeof faq["question"] === "string" && typeof faq["answer"] === "string"
            ? [{ question: faq["question"], answer: faq["answer"] }]
            : [],
        ),
      },
    },
  };
}

// ── 인턴·취업 공고 관리자 API ─────────────────────────────────────────────────

export type AdminJobCounts = {
  readonly all: number;
  readonly draft: number;
  readonly verified: number;
  readonly hidden: number;
  readonly expiredVerified: number;
};

function parseJobList(raw: unknown): JobPosting[] {
  if (!Array.isArray(raw)) return [];
  const out: JobPosting[] = [];
  for (const item of raw) {
    const parsed = jobPostingSchema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

function parseJobCounts(raw: unknown): AdminJobCounts {
  if (!isRecord(raw)) return { all: 0, draft: 0, verified: 0, hidden: 0, expiredVerified: 0 };
  const num = (key: string) => (typeof raw[key] === "number" ? (raw[key] as number) : 0);
  return {
    all: num("all"),
    draft: num("draft"),
    verified: num("verified"),
    hidden: num("hidden"),
    expiredVerified: num("expiredVerified"),
  };
}

export async function fetchAdminJobs(
  baseUrl: string | undefined,
  token: string,
  status: JobStatus | "all" = "all",
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<{ readonly jobs: JobPosting[]; readonly counts: AdminJobCounts }>> {
  const result = await adminRequest(
    baseUrl,
    token,
    `/api/admin/jobs?status=${encodeURIComponent(status)}`,
    "GET",
    fetchImpl,
  );
  if (!result.ok) return result;
  if (!isRecord(result.value)) return { ok: false, reason: "unavailable" };
  return {
    ok: true,
    value: {
      jobs: parseJobList(result.value["jobs"]),
      counts: parseJobCounts(result.value["counts"]),
    },
  };
}

export async function extractAdminJob(
  baseUrl: string | undefined,
  token: string,
  input: { readonly sourceUrl: string; readonly title?: string; readonly rawText?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<{ readonly job: JobPosting; readonly duplicate: boolean }>> {
  const result = await adminRequest(
    baseUrl,
    token,
    "/api/admin/jobs/extract",
    "POST",
    fetchImpl,
    input,
  );
  if (!result.ok) return result;
  if (!isRecord(result.value)) return { ok: false, reason: "unavailable" };
  const parsed = jobPostingSchema.safeParse(result.value["job"]);
  if (!parsed.success) return { ok: false, reason: "unavailable" };
  return {
    ok: true,
    value: {
      job: parsed.data,
      duplicate: result.value["duplicate"] === true,
    },
  };
}

export async function createManualAdminJob(
  baseUrl: string | undefined,
  token: string,
  input: ManualJobCreateInput,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<JobPosting>> {
  const result = await adminRequest(baseUrl, token, "/api/admin/jobs", "POST", fetchImpl, input);
  if (!result.ok) return result;
  const parsed = isRecord(result.value) ? jobPostingSchema.safeParse(result.value["job"]) : null;
  return parsed && parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, reason: "unavailable" };
}

export async function updateAdminJob(
  baseUrl: string | undefined,
  token: string,
  id: string,
  patch: JobPatchInput,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<JobPosting>> {
  const result = await adminRequest(
    baseUrl,
    token,
    `/api/admin/jobs/${encodeURIComponent(id)}`,
    "PATCH",
    fetchImpl,
    patch,
  );
  if (!result.ok) return result;
  const parsed = isRecord(result.value) ? jobPostingSchema.safeParse(result.value["job"]) : null;
  return parsed && parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, reason: "unavailable" };
}

export async function setAdminJobStatus(
  baseUrl: string | undefined,
  token: string,
  id: string,
  status: JobStatus,
  reason?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<JobPosting>> {
  const result = await adminRequest(
    baseUrl,
    token,
    `/api/admin/jobs/${encodeURIComponent(id)}/status`,
    "PATCH",
    fetchImpl,
    { status, ...(reason?.trim() ? { reason: reason.trim() } : {}) },
  );
  if (!result.ok) return result;
  const parsed = isRecord(result.value) ? jobPostingSchema.safeParse(result.value["job"]) : null;
  return parsed && parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, reason: "unavailable" };
}

export async function deleteAdminJob(
  baseUrl: string | undefined,
  token: string,
  id: string,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<true>> {
  const result = await adminRequest(
    baseUrl,
    token,
    `/api/admin/jobs/${encodeURIComponent(id)}`,
    "DELETE",
    fetchImpl,
  );
  return result.ok ? { ok: true, value: true } : result;
}
