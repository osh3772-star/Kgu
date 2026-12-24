import { parseAiCheck } from "@kgu/shared/ai-check";
import { scheduleSourceUrl } from "@kgu/shared/ics";
import type { TargetGpaScale, TargetNeedKey } from "@kgu/shared";
import type {
  CalendarScheduleItem,
  ScheduleKind,
  ScheduleTarget,
} from "./calendar-engine.ts";
import { repairKosafUrl } from "./source-link.ts";

/**
 * 서버에서 받은 일정·공공데이터를 화면에 쓰기 전에 검사한다.
 * 모르는 모양이거나 원문 주소(http/https)가 없는 항목은 버린다.
 */

const KIND_SET: Readonly<Record<ScheduleKind, true>> = {
  scholarship: true,
  extracurricular: true,
  national_scholarship: true,
  tax: true,
};

function isKind(value: unknown): value is ScheduleKind {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(KIND_SET, value)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function httpUrl(value: unknown): string | null {
  const candidate = text(value)?.trim();
  return candidate && /^https?:\/\/\S+$/i.test(candidate) ? candidate : null;
}

function isoOrNull(value: unknown): string | null {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? value
    : null;
}

function dateOnly(value: unknown): string | null {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : null;
}

function trimBase(base: string | undefined): string | null {
  const candidate = base?.trim();
  return candidate ? candidate.replace(/\/+$/, "") : null;
}

const VALID_NEED_KEYS: ReadonlySet<string> = new Set([
  "basic",
  "nearPoor",
  "disabled",
  "veteran",
  "singleParent",
  "sibling",
]);

const VALID_GPA_SCALES: ReadonlySet<string> = new Set(["4.5", "4.3", "4.0"]);

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function parseTarget(value: unknown): ScheduleTarget {
  const target: ScheduleTarget = {};
  if (!isRecord(value)) {
    return target;
  }
  const grades = value["grades"];
  if (Array.isArray(grades)) {
    const list = grades.filter(
      (grade): grade is number =>
        typeof grade === "number" && Number.isInteger(grade),
    );
    if (list.length > 0) {
      target.grades = list;
    }
  }
  const minSemester = value["minSemester"];
  if (typeof minSemester === "number") {
    target.minSemester = minSemester;
  }
  const maxSemester = value["maxSemester"];
  if (typeof maxSemester === "number") {
    target.maxSemester = maxSemester;
  }
  const majors = value["majors"];
  if (Array.isArray(majors)) {
    const list = majors.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
    if (list.length > 0) target.majors = list;
  }
  const fields = value["fields"];
  if (Array.isArray(fields)) {
    const list = fields.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
    if (list.length > 0) target.fields = list;
  }
  const requiresParttimeJob = value["requiresParttimeJob"];
  if (typeof requiresParttimeJob === "boolean") {
    target.requiresParttimeJob = requiresParttimeJob;
  }
  const maxIncomeBand = value["maxIncomeBand"];
  if (typeof maxIncomeBand === "number") {
    target.maxIncomeBand = maxIncomeBand;
  }
  const minGpa = value["minGpa"];
  if (typeof minGpa === "number" && Number.isFinite(minGpa) && minGpa >= 0 && minGpa <= 4.5) {
    target.minGpa = minGpa;
  }
  const gpaScale = value["gpaScale"];
  if (typeof gpaScale === "string" && VALID_GPA_SCALES.has(gpaScale)) {
    target.gpaScale = gpaScale as TargetGpaScale;
  }
  const minCredits = value["minCredits"];
  if (typeof minCredits === "number" && Number.isInteger(minCredits) && minCredits >= 0 && minCredits <= 30) {
    target.minCredits = minCredits;
  }
  const regions = stringList(value["regions"]);
  if (regions.length > 0) {
    target.regions = regions;
  }
  const needAny = stringList(value["needAny"]).filter((key): key is TargetNeedKey =>
    VALID_NEED_KEYS.has(key),
  );
  if (needAny.length > 0) {
    target.needAny = needAny;
  }
  const note = text(value["note"]);
  if (note) {
    target.note = note;
  }
  return target;
}

/**
 * 서버 일정 한 줄을 화면용 일정으로 바꾼다.
 * 원문 주소(http/https)·종류·상태가 올바르지 않으면 null.
 */
export function parseScheduleRow(
  raw: unknown,
  status: "verified" | "draft" | "hidden" | "any",
): CalendarScheduleItem | null {
  if (!isRecord(raw)) {
    return null;
  }
  const id = text(raw["id"]);
  const title = text(raw["title"]);
  const listedUrl = httpUrl(raw["sourceUrl"]);
  const sourceUrl = title && listedUrl ? scheduleSourceUrl(title, listedUrl) : listedUrl;
  const kind = raw["kind"];
  const rawStatus = raw["status"];
  const validStatus =
    rawStatus === "verified" || rawStatus === "draft" || rawStatus === "hidden";
  if (
    !id ||
    !title ||
    !sourceUrl ||
    !isKind(kind) ||
    !validStatus ||
    (status !== "any" && rawStatus !== status)
  ) {
    return null;
  }
  const item: CalendarScheduleItem = {
    id,
    kind,
    title,
    startsAt: isoOrNull(raw["startsAt"]),
    endsAt: isoOrNull(raw["endsAt"]),
    amount: text(raw["amount"]),
    summary:
      text(raw["summary"]) ?? "자세한 내용은 공식 공지 원문에서 확인해 주세요.",
    evidenceQuote: text(raw["evidenceQuote"]) ?? "원문 발췌 없음",
    sourceUrl,
    sourceLabel:
      text(raw["sourceLabel"]) ??
      (rawStatus === "verified"
        ? "관리자 검수 완료"
        : rawStatus === "hidden"
          ? "숨김·반려"
          : "AI 추출 초안"),
    status: rawStatus,
    target: parseTarget(raw["target"]),
    verifiedAt: rawStatus === "verified" ? isoOrNull(raw["verifiedAt"]) : null,
  };
  const confidenceNote = text(raw["confidenceNote"]);
  if (confidenceNote) {
    item.confidenceNote = confidenceNote;
  }
  const recurringLabel = text(raw["recurringLabel"]);
  if (recurringLabel) {
    item.recurringLabel = recurringLabel;
  }
  const aiCheck = parseAiCheck(raw["aiCheck"]);
  if (aiCheck) {
    item.aiCheck = aiCheck;
  }
  if (raw["catalogKey"] !== undefined) {
    item.catalogKey = text(raw["catalogKey"]);
  }
  const requiredDocuments = stringList(raw["requiredDocuments"]);
  if (requiredDocuments.length > 0) {
    item.requiredDocuments = requiredDocuments;
  }
  const eligibility = stringList(raw["eligibility"]);
  if (eligibility.length > 0) {
    item.eligibility = eligibility;
  }
  if (raw["howToApply"] !== undefined) {
    item.howToApply = text(raw["howToApply"]);
  }
  if (raw["rejectReason"] !== undefined) {
    item.rejectReason = text(raw["rejectReason"]);
  }
  if (raw["rejectedAt"] !== undefined) {
    item.rejectedAt = isoOrNull(raw["rejectedAt"]);
  }
  if (raw["updatedAt"] !== undefined) {
    item.updatedAt = isoOrNull(raw["updatedAt"]);
  }
  if (raw["verifiedBy"] !== undefined) {
    item.verifiedBy = text(raw["verifiedBy"]);
  }
  if (raw["updatedBy"] !== undefined) {
    item.updatedBy = text(raw["updatedBy"]);
  }
  return item;
}

/** GET {API}/api/schedules 응답을 화면용 일정 목록으로 바꾼다. 형식이 다르면 null. */
export function parseLiveSchedules(
  data: unknown,
): CalendarScheduleItem[] | null {
  if (!isRecord(data) || !Array.isArray(data["schedules"])) {
    return null;
  }
  const items: CalendarScheduleItem[] = [];
  for (const raw of data["schedules"] as unknown[]) {
    const item = parseScheduleRow(raw, "verified");
    if (item) {
      items.push(item);
    }
  }
  return items;
}

/** Workers API의 검수 완료 일정을 가져온다. 주소가 없거나 실패하면 null(호출한 쪽이 예시 일정으로 돌아간다). */
export async function fetchLiveSchedules(
  baseUrl: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<CalendarScheduleItem[] | null> {
  const base = trimBase(baseUrl);
  if (!base) {
    return null;
  }
  try {
    const response = await fetchImpl(`${base}/api/schedules`, {
      headers: { accept: "application/json" },
      // 브라우저가 저장해 둔 옛 목록을 쓰면 방금 공개하거나 숨긴 공고가 몇 분 동안 그대로 보인다. 서버가 1분 저장해 두므로 부담은 없다
      cache: "no-cache",
    });
    if (!response.ok) {
      return null;
    }
    return parseLiveSchedules(await response.json());
  } catch {
    return null;
  }
}

export type AdminFailure =
  | "unauthorized"
  | "forbidden"
  | "owner_required"
  | "not_configured"
  | "not_found"
  | "conflict"
  | "rate_limited"
  | "rejected"
  | "reason_required"
  | "invalid_request"
  | "unavailable";

export type AdminResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: AdminFailure; readonly message?: string };

function adminFailureFromResponse(status: number, errorCode?: string): AdminFailure {
  if (status === 401) return "unauthorized";
  if (status === 403) return errorCode === "owner_required" ? "owner_required" : "forbidden";
  if (status === 503) return "not_configured";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 429) return "rate_limited";
  if (status === 422) return "rejected";
  if (status === 400) {
    return errorCode === "reason_required" ? "reason_required" : "invalid_request";
  }
  return "unavailable";
}

/** 관리자 API 실패 이유를 화면에 보일 짧은 문장으로 바꾼다(서버 문구가 있으면 우선). */
export function adminFailureMessage(reason: AdminFailure, serverMessage?: string): string {
  if (serverMessage && serverMessage.trim().length > 0) {
    return serverMessage.trim();
  }
  switch (reason) {
    case "unauthorized":
      return "관리자 로그인이나 키가 맞지 않아요. 다시 확인해 주세요.";
    case "forbidden":
      return "관리자 권한이 없는 계정이에요.";
    case "owner_required":
      return "개발자 계정만 쓸 수 있는 기능이에요.";
    case "not_configured":
      return "서버에 관리자 인증이 설정되지 않아 관리자 기능을 쓸 수 없어요.";
    case "not_found":
      return "서버에서 해당 항목을 찾지 못했어요. 목록을 다시 불러와 주세요.";
    case "conflict":
      return "이미 등록되어 있거나 사용 중인 항목이에요.";
    case "rate_limited":
      return "요청이 많았어요. 잠시 뒤 다시 시도해 주세요.";
    case "rejected":
      return "DB가 이 일정을 받아들이지 않았어요. 날짜 순서와 원문 주소를 확인해 주세요.";
    case "reason_required":
      return "반려 사유를 1~500자로 적어 주세요.";
    case "invalid_request":
      return "입력값 형식을 다시 확인해 주세요. (날짜·시간·URL)";
    case "unavailable":
      return "서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
  }
}

/** 관리자 API를 부른다. 키 또는 Supabase JWT는 헤더로만 보내고 어디에도 저장하지 않는다. */
export async function adminRequest(
  baseUrl: string | undefined,
  adminToken: string,
  path: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  fetchImpl: typeof fetch,
  body?: unknown,
): Promise<AdminResult<unknown>> {
  const base = trimBase(baseUrl);
  if (!base) {
    return { ok: false, reason: "unavailable" };
  }
  const key = adminToken.trim();
  // HTTP 헤더에는 보이는 ASCII 글자만 넣을 수 있다. 아니면 서버에 보내지 않고 "키가 맞지 않음"으로 본다.
  if (!/^[\x21-\x7E]+$/.test(key)) {
    return { ok: false, reason: "unauthorized" };
  }
  try {
    const response = await fetchImpl(`${base}${path}`, {
      method,
      headers: {
        accept: "application/json",
        authorization: `Bearer ${key}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const errBody: unknown = await response.json().catch(() => null);
      const errorCode = isRecord(errBody) && typeof errBody["error"] === "string"
        ? errBody["error"]
        : undefined;
      const serverMessage = isRecord(errBody) && typeof errBody["message"] === "string"
        ? errBody["message"].trim()
        : "";
      const reason = adminFailureFromResponse(response.status, errorCode);
      return serverMessage
        ? { ok: false, reason, message: serverMessage }
        : { ok: false, reason };
    }
    return { ok: true, value: await response.json() };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** 서버(DB)에 저장된 검수 대기 초안 목록. 관리자 키가 필요하다. */
export async function fetchServerDrafts(
  baseUrl: string | undefined,
  adminToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<CalendarScheduleItem[]>> {
  const result = await adminRequest(
    baseUrl,
    adminToken,
    "/api/admin/drafts",
    "GET",
    fetchImpl,
  );
  if (!result.ok) {
    return result;
  }
  const data = result.value;
  if (!isRecord(data) || !Array.isArray(data["drafts"])) {
    return { ok: false, reason: "unavailable" };
  }
  const drafts: CalendarScheduleItem[] = [];
  for (const raw of data["drafts"] as unknown[]) {
    const draft = parseScheduleRow(raw, "draft");
    if (draft) {
      drafts.push(draft);
    }
  }
  return { ok: true, value: drafts };
}

/** 서버(DB)의 초안을 승인 전 수정한다. */
export type DraftPatchPayload = {
  readonly title?: string;
  readonly startsAt?: string | null;
  readonly endsAt?: string | null;
  readonly amount?: string | null;
  readonly summary?: string;
};

export async function updateServerDraft(
  baseUrl: string | undefined,
  adminToken: string,
  draftId: string,
  patch: DraftPatchPayload,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<CalendarScheduleItem>> {
  const result = await adminRequest(
    baseUrl,
    adminToken,
    `/api/admin/drafts/${encodeURIComponent(draftId)}`,
    "PATCH",
    fetchImpl,
    patch,
  );
  if (!result.ok) {
    return result;
  }
  const data = result.value;
  const schedule = isRecord(data) ? parseScheduleRow(data["schedule"], "draft") : null;
  return schedule ? { ok: true, value: schedule } : { ok: false, reason: "unavailable" };
}

/** 서버(DB)의 초안을 승인해 학생에게 공개한다. 관리자 키가 필요하고, 성공하면 검수 완료 일정을 돌려준다. */
export async function approveServerDraft(
  baseUrl: string | undefined,
  adminToken: string,
  draftId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<CalendarScheduleItem>> {
  const result = await adminRequest(
    baseUrl,
    adminToken,
    `/api/admin/drafts/${encodeURIComponent(draftId)}/approve`,
    "POST",
    fetchImpl,
  );
  if (!result.ok) {
    return result;
  }
  const data = result.value;
  const schedule = isRecord(data)
    ? parseScheduleRow(data["schedule"], "verified")
    : null;
  return schedule
    ? { ok: true, value: schedule }
    : { ok: false, reason: "unavailable" };
}

/** 서버(DB)의 초안을 반려한다(사유 필수). 반려된 초안은 학생에게 보이지 않고 검수 목록에서도 빠진다. */
export async function rejectServerDraft(
  baseUrl: string | undefined,
  adminToken: string,
  draftId: string,
  reason: string,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<true>> {
  const text = reason.trim();
  if (!text || text.length > 500) {
    return { ok: false, reason: "reason_required" };
  }
  const result = await adminRequest(
    baseUrl,
    adminToken,
    `/api/admin/drafts/${encodeURIComponent(draftId)}/reject`,
    "POST",
    fetchImpl,
    { reason: text },
  );
  return result.ok ? { ok: true, value: true } : result;
}

export type PublicScholarship = {
  readonly name: string;
  readonly org: string | null;
  readonly orgType: string | null;
  readonly kind: string | null;
  /** YYYY-MM-DD (모르면 null) */
  readonly start: string | null;
  /** YYYY-MM-DD */
  readonly end: string;
  readonly support: string | null;
  readonly income: string | null;
  readonly grade: string | null;
  readonly link: string | null;
};

export type PublicScholarshipList = {
  readonly items: readonly PublicScholarship[];
  readonly dataDate: string | null;
  readonly truncated: boolean;
  readonly stale?: boolean;
};

/** 한국장학재단 공공데이터 중계 응답({ items, dataDate, truncated })을 검사한다. */
export function parsePublicScholarships(
  data: unknown,
): PublicScholarshipList | null {
  if (!isRecord(data) || !Array.isArray(data["items"])) {
    return null;
  }
  const items: PublicScholarship[] = [];
  for (const raw of data["items"] as unknown[]) {
    if (!isRecord(raw)) {
      continue;
    }
    const name = text(raw["name"]);
    const end = dateOnly(raw["end"]);
    if (!name || !end) {
      continue;
    }
    const link = httpUrl(raw["link"]);
    items.push({
      name,
      org: text(raw["org"]),
      orgType: text(raw["orgType"]),
      kind: text(raw["kind"]),
      start: dateOnly(raw["start"]),
      end,
      support: text(raw["support"]),
      income: text(raw["income"]),
      grade: text(raw["grade"]),
      link: link ? repairKosafUrl(link) : null,
    });
  }
  return {
    items,
    dataDate: text(data["dataDate"]),
    truncated: data["truncated"] === true,
    ...(data["stale"] === true ? { stale: true } : {}),
  };
}

export async function fetchPublicScholarships(
  url: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<PublicScholarshipList | null> {
  const target = url?.trim();
  if (!target) {
    return null;
  }
  try {
    const response = await fetchImpl(target, {
      headers: { accept: "application/json" },
    });
    if (!response.ok) {
      return null;
    }
    return parsePublicScholarships(await response.json());
  } catch {
    return null;
  }
}

/** 한국 시간 기준 오늘 날짜(YYYY-MM-DD). */
export function kstDate(now: Date): string {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

/** 사람이 가장 최근에 확인한 날(YYYY-MM-DD, KST). 손으로 적지 않고 일정마다 저장된 검수 시각에서 고른다. 모르면 null */
export function lastCheckedDay(items: readonly CalendarScheduleItem[]): string | null {
  const times = items.flatMap((item) => (item.verifiedAt ? [Date.parse(item.verifiedAt)] : []));
  return times.length > 0 ? kstDate(new Date(Math.max(...times))) : null;
}

/** 두 날짜(YYYY-MM-DD) 사이의 일 수. to가 뒤면 양수. */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      (24 * 60 * 60 * 1000),
  );
}

/** 공공데이터 항목의 상태 문구. 일정 카드의 "신청 중 · 마감 D-n"과 같은 모양이다. */
export function publicScholarshipPhase(
  item: Pick<PublicScholarship, "start" | "end">,
  today: string,
): { readonly label: string; readonly open: boolean } {
  if (item.end < today) {
    return { label: "마감", open: false };
  }
  if (item.start !== null && item.start > today) {
    return {
      label: `예정 · ${daysBetween(today, item.start)}일 뒤 시작`,
      open: false,
    };
  }
  const left = daysBetween(today, item.end);
  return {
    label: left === 0 ? "신청 중 · 오늘 마감" : `신청 중 · ${left}일 남음`,
    open: true,
  };
}
