import { eventRange, normalizeReminderDays, type ExportEvent } from "@kgu/shared/ics";

import { objectParticle } from "./particle.ts";

/**
 * Google Calendar API 최소 권한 스코프(Sensitive scope, 유료 CASA 보안 감사 불필요).
 * 전체 캘린더 설정을 읽고 바꾸는 `calendar` 대신 일정 생성·수정·삭제만 다루는 `calendar.events`를 쓴다.
 */
export const GOOGLE_CALENDAR_EVENTS_SCOPE =
  "https://www.googleapis.com/auth/calendar.events";

export const GOOGLE_CALENDAR_EVENTS_ENDPOINT =
  "https://www.googleapis.com/calendar/v3/calendars/primary/events";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export type GoogleCalendarReminderOverride = {
  readonly method: "popup";
  readonly minutes: number;
};

export type GoogleCalendarEventBody = {
  readonly summary: string;
  readonly description?: string;
  readonly start: { readonly date: string };
  readonly end: { readonly date: string };
  readonly extendedProperties: {
    readonly private: {
      readonly jangakUid: string;
    };
  };
  readonly reminders?: {
    readonly useDefault: false;
    readonly overrides: readonly GoogleCalendarReminderOverride[];
  };
};

export type GoogleCalendarInsertResult =
  | { readonly status: "created"; readonly id: string; readonly htmlLink: string | null }
  | { readonly status: "auth_required"; readonly message: string }
  | { readonly status: "error"; readonly message: string };

export type GoogleCalendarUpsertResult =
  | { readonly status: "created" | "updated"; readonly id: string; readonly htmlLink: string | null }
  | { readonly status: "auth_required"; readonly message: string }
  | { readonly status: "error"; readonly message: string };

export type GoogleCalendarDeleteResult =
  | { readonly status: "deleted" | "not_found" }
  | { readonly status: "auth_required"; readonly message: string }
  | { readonly status: "error"; readonly message: string };

export type GoogleCalendarBatchResult = {
  readonly created: number;
  readonly failed: number;
  readonly authRequired: boolean;
};

export type SyncEntryInput = {
  readonly id: string;
  readonly event: ExportEvent;
  readonly googleEventId?: string | null;
  readonly deleted?: boolean;
};

export type GoogleCalendarSyncResult = {
  readonly created: number;
  readonly updated: number;
  readonly deleted: number;
  readonly failed: number;
  readonly authRequired: boolean;
  readonly syncedIds: Readonly<Record<string, string>>;
  readonly removedIds: readonly string[];
  readonly failedIds: readonly string[];
};

/** YYYY-MM-DD 하루 다음 날(Google Calendar 종일 일정 end.date는 exclusive). */
export function nextDayIso(ymd: string): string | null {
  if (!DATE_PATTERN.test(ymd)) {
    return null;
  }
  const parsed = Date.parse(`${ymd}T00:00:00Z`);
  if (Number.isNaN(parsed)) {
    return null;
  }
  if (new Date(parsed).toISOString().slice(0, 10) !== ymd) {
    return null;
  }
  return new Date(parsed + DAY_MS).toISOString().slice(0, 10);
}

/** 알림 일수(0~60)를 Google Calendar 팝업 알림(분)으로 바꾼다(0일=당일 60분 전). */
function toReminderOverrides(days: readonly number[] | undefined): GoogleCalendarReminderOverride[] {
  if (days === undefined) return [];
  return normalizeReminderDays(days)
    .slice(0, 5)
    .map((day) => ({
      method: "popup" as const,
      minutes: day === 0 ? 60 : day * 1440,
    }));
}

/** ExportEvent를 Google Calendar API v3 종일 일정 요청 본문으로 바꾼다. 날짜가 잘못되면 null. */
export function toGoogleCalendarEventBody(
  event: ExportEvent,
): GoogleCalendarEventBody | null {
  const range = eventRange(event.start, event.end);
  if (!range) {
    return null;
  }
  const endExclusive = nextDayIso(range.end);
  if (!endExclusive) {
    return null;
  }
  const summary = event.title.trim() || "대학생zip 일정";
  const endTimeNote =
    event.endTimeKst && /^\d{2}:\d{2}$/.test(event.endTimeKst.trim())
      ? `마감 시각: ${event.endTimeKst.trim()} (한국 시간)`
      : "";
  const descriptionParts = [
    endTimeNote,
    event.description.trim(),
    event.url ? `원문: ${event.url}` : "",
  ].filter(Boolean);
  const description = descriptionParts.join("\n\n");
  const overrides = toReminderOverrides(event.reminderDays);

  return {
    summary,
    // 빈 글이라도 보낸다. 빼고 보내면 고칠 때 구글에 옛 메모가 남는다
    description,
    start: { date: range.start },
    end: { date: endExclusive },
    extendedProperties: {
      private: {
        jangakUid: event.uid,
      },
    },
    // 알림을 모두 끈 것도 뜻이 있다. 정하지 않은 일정만 구글의 기본 알림을 쓴다
    ...(event.reminderDays !== undefined
      ? {
          reminders: {
            useDefault: false,
            overrides,
          },
        }
      : {}),
  };
}

function readCreatedFields(payload: unknown): {
  readonly id: string;
  readonly htmlLink: string | null;
} | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const record = payload as Record<string, unknown>;
  const id = typeof record["id"] === "string" && record["id"].trim() ? record["id"] : null;
  if (!id) {
    return null;
  }
  const htmlLink =
    typeof record["htmlLink"] === "string" && record["htmlLink"].trim()
      ? record["htmlLink"]
      : null;
  return { id, htmlLink };
}

/** granted: 권한 있음 · denied: 권한이 없거나 만료 · unreachable: 지금은 확인하지 못함 */
export type GoogleCalendarAccess = "granted" | "denied" | "unreachable";

/** 구글이 요청이 많아 잠시 막은 403의 이유(권한 문제가 아니다). 공식 오류 문서의 usageLimits 항목. */
const RATE_LIMIT_REASONS: ReadonlySet<string> = new Set(["rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded"]);

/** 401·403이 권한 문제인지. 403이라도 요청 한도 때문이면 연결을 풀지 않는다. */
async function isAuthFailure(response: Response): Promise<boolean> {
  if (response.status === 401) return true;
  if (response.status !== 403) return false;
  const payload: unknown = await response.json().catch(() => null);
  const errors = (payload as { error?: { errors?: unknown } } | null)?.error?.errors;
  if (!Array.isArray(errors)) return true;
  return !errors.some((item: unknown) => {
    const reason = (item as { reason?: unknown } | null)?.reason;
    return typeof reason === "string" && RATE_LIMIT_REASONS.has(reason);
  });
}

/** 토큰에 일정 권한이 있는지 확인한다. 응답 종류(kind)만 받아 사용자의 일정 내용은 읽지 않는다. */
export async function checkGoogleCalendarAccess(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleCalendarAccess> {
  const token = accessToken.trim();
  if (!token) return "denied";
  try {
    const response = await fetchImpl(`${GOOGLE_CALENDAR_EVENTS_ENDPOINT}?maxResults=1&fields=kind`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.ok) return "granted";
    return (await isAuthFailure(response)) ? "denied" : "unreachable";
  } catch {
    return "unreachable";
  }
}

/** jangakUid 확장 속성으로 기존 구글 캘린더 일정을 찾는다. 취소된 일정은 제외. */
export async function findGoogleEventByJangakUid(
  accessToken: string,
  uid: string,
  fetchImpl: typeof fetch = fetch,
): Promise<
  | { readonly status: "found"; readonly id: string }
  | { readonly status: "none" }
  | { readonly status: "auth_required"; readonly message: string }
  | { readonly status: "error"; readonly message: string }
> {
  const token = accessToken.trim();
  if (!token) {
    return { status: "auth_required", message: "구글 캘린더 권한이 필요해요. 먼저 구글 캘린더를 연결해 주세요." };
  }
  const prop = encodeURIComponent(`jangakUid=${uid}`);
  let response: Response;
  try {
    response = await fetchImpl(
      `${GOOGLE_CALENDAR_EVENTS_ENDPOINT}?privateExtendedProperty=${prop}&maxResults=5&showDeleted=false`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
  } catch {
    return { status: "error", message: "구글 캘린더 서버에 연결하지 못했어요." };
  }
  if (await isAuthFailure(response)) {
    return { status: "auth_required", message: "구글 캘린더 권한이 만료되었거나 허용되지 않았어요. 다시 연결해 주세요." };
  }
  if (!response.ok) {
    return { status: "error", message: `구글 캘린더 조회에 실패했어요(HTTP ${response.status}).` };
  }
  const payload: unknown = await response.json().catch(() => null);
  if (typeof payload !== "object" || payload === null) {
    return { status: "none" };
  }
  const items = (payload as { items?: unknown }).items;
  if (!Array.isArray(items)) return { status: "none" };
  for (const raw of items) {
    if (typeof raw !== "object" || raw === null) continue;
    const item = raw as { id?: unknown; status?: unknown };
    if (item.status === "cancelled") continue;
    if (typeof item.id === "string" && item.id.trim()) {
      return { status: "found", id: item.id };
    }
  }
  return { status: "none" };
}

/** 지금 저장 중인 일정(uid별) */
const saving = new Map<string, Promise<unknown>>();

/**
 * 사용자의 기본 구글 캘린더에 일정 1건을 Idempotent하게 추가/갱신(PATCH/POST)한다.
 * 같은 일정을 동시에 두 번 보내면 둘 다 "아직 없음"으로 보고 새로 만들어 겹친다. 그래서 앞선 저장이 끝난 뒤에 이어서 한다.
 */
export async function upsertGoogleCalendarEvent(
  accessToken: string,
  event: ExportEvent,
  existingEventId?: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleCalendarUpsertResult> {
  const run = () => upsertOne(accessToken, event, existingEventId, fetchImpl);
  const current = (saving.get(event.uid) ?? Promise.resolve()).then(run, run);
  saving.set(event.uid, current);
  try {
    return await current;
  } finally {
    if (saving.get(event.uid) === current) saving.delete(event.uid);
  }
}

async function upsertOne(
  accessToken: string,
  event: ExportEvent,
  existingEventId: string | null | undefined,
  fetchImpl: typeof fetch,
): Promise<GoogleCalendarUpsertResult> {
  const token = accessToken.trim();
  if (!token) {
    return {
      status: "auth_required",
      message: "구글 캘린더 권한이 필요해요. 먼저 구글 캘린더를 연결해 주세요.",
    };
  }
  const body = toGoogleCalendarEventBody(event);
  if (!body) {
    return {
      status: "error",
      message: "일정 날짜 형식이 올바르지 않아 보내지 못했어요.",
    };
  }

  let targetId = existingEventId?.trim() || null;

  if (targetId) {
    try {
      const patchRes = await fetchImpl(`${GOOGLE_CALENDAR_EVENTS_ENDPOINT}/${encodeURIComponent(targetId)}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      if (await isAuthFailure(patchRes)) {
        return {
          status: "auth_required",
          message: "구글 캘린더 권한이 만료되었거나 허용되지 않았어요. 다시 연결해 주세요.",
        };
      }
      if (patchRes.ok) {
        const updated = readCreatedFields(await patchRes.json().catch(() => null));
        if (updated) return { status: "updated", id: updated.id, htmlLink: updated.htmlLink };
        return { status: "updated", id: targetId, htmlLink: null };
      }
      if (patchRes.status === 404 || patchRes.status === 410) {
        targetId = null;
      } else {
        return { status: "error", message: `구글 캘린더 수정에 실패했어요(HTTP ${patchRes.status}).` };
      }
    } catch {
      return { status: "error", message: "구글 캘린더 서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요." };
    }
  }

  const found = await findGoogleEventByJangakUid(token, event.uid, fetchImpl);
  if (found.status === "auth_required") return found;
  if (found.status === "found") {
    try {
      const patchRes = await fetchImpl(`${GOOGLE_CALENDAR_EVENTS_ENDPOINT}/${encodeURIComponent(found.id)}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      if (await isAuthFailure(patchRes)) {
        return {
          status: "auth_required",
          message: "구글 캘린더 권한이 만료되었거나 허용되지 않았어요. 다시 연결해 주세요.",
        };
      }
      if (patchRes.ok) {
        const updated = readCreatedFields(await patchRes.json().catch(() => null));
        return { status: "updated", id: updated?.id ?? found.id, htmlLink: updated?.htmlLink ?? null };
      }
      if (patchRes.status !== 404 && patchRes.status !== 410) {
        return { status: "error", message: `구글 캘린더 수정에 실패했어요(HTTP ${patchRes.status}).` };
      }
    } catch {
      return { status: "error", message: "구글 캘린더 서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요." };
    }
  }

  const inserted = await insertGoogleCalendarEvent(token, event, fetchImpl);
  return inserted;
}

/** 사용자의 기본 구글 캘린더에서 일정 1건을 지운다(404/410은 이미 삭제된 것으로 처리). */
export async function deleteGoogleCalendarEvent(
  accessToken: string,
  eventId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleCalendarDeleteResult> {
  const token = accessToken.trim();
  if (!token) {
    return {
      status: "auth_required",
      message: "구글 캘린더 권한이 필요해요. 먼저 구글 캘린더를 연결해 주세요.",
    };
  }
  const id = eventId.trim();
  if (!id) return { status: "not_found" };

  let response: Response;
  try {
    response = await fetchImpl(`${GOOGLE_CALENDAR_EVENTS_ENDPOINT}/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    return { status: "error", message: "구글 캘린더 서버에 연결하지 못했어요." };
  }
  if (await isAuthFailure(response)) {
    return {
      status: "auth_required",
      message: "구글 캘린더 권한이 만료되었거나 허용되지 않았어요. 다시 연결해 주세요.",
    };
  }
  if (response.status === 404 || response.status === 410) {
    return { status: "not_found" };
  }
  if (!response.ok) {
    return { status: "error", message: `구글 캘린더 삭제에 실패했어요(HTTP ${response.status}).` };
  }
  return { status: "deleted" };
}

/** 사용자의 기본(primary) 구글 캘린더에 일정 1건을 추가한다. */
export async function insertGoogleCalendarEvent(
  accessToken: string,
  event: ExportEvent,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleCalendarInsertResult> {
  const token = accessToken.trim();
  if (!token) {
    return {
      status: "auth_required",
      message: "구글 캘린더 권한이 필요해요. 먼저 구글 캘린더를 연결해 주세요.",
    };
  }
  const body = toGoogleCalendarEventBody(event);
  if (!body) {
    return {
      status: "error",
      message: "일정 날짜 형식이 올바르지 않아 보내지 못했어요.",
    };
  }

  let response: Response;
  try {
    response = await fetchImpl(GOOGLE_CALENDAR_EVENTS_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch {
    return {
      status: "error",
      message: "구글 캘린더 서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.",
    };
  }

  if (await isAuthFailure(response)) {
    return {
      status: "auth_required",
      message: "구글 캘린더 권한이 만료되었거나 허용되지 않았어요. 다시 연결해 주세요.",
    };
  }
  if (!response.ok) {
    return {
      status: "error",
      message: `구글 캘린더 저장에 실패했어요(HTTP ${response.status}).`,
    };
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return {
      status: "error",
      message: "구글 캘린더의 답을 읽지 못했어요. 잠시 뒤 다시 해 주세요.",
    };
  }
  const created = readCreatedFields(payload);
  if (!created) {
    return {
      status: "error",
      message: "구글 캘린더에 저장됐는지 확인하지 못했어요.",
    };
  }
  return { status: "created", id: created.id, htmlLink: created.htmlLink };
}

/** 여러 일정을 순서대로 구글 캘린더에 추가한다. 권한 만료(401/403)가 나면 즉시 멈춘다. */
export async function insertGoogleCalendarEvents(
  accessToken: string,
  events: readonly ExportEvent[],
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleCalendarBatchResult> {
  let created = 0;
  let failed = 0;

  for (const event of events) {
    const result = await insertGoogleCalendarEvent(accessToken, event, fetchImpl);
    if (result.status === "auth_required") {
      return { created, failed, authRequired: true };
    }
    if (result.status === "created") {
      created += 1;
    } else {
      failed += 1;
    }
  }

  return { created, failed, authRequired: false };
}

/** 활성 일정 Upsert + 삭제 대기 일정 Delete를 일괄 동기화한다. 권한 만료 시 즉시 중단. */
export async function syncGoogleCalendarEntries(
  accessToken: string,
  entries: readonly SyncEntryInput[],
  fetchImpl: typeof fetch = fetch,
  /** 보내기 바로 전의 내용. 앞의 것을 보내는 동안 학생이 고치거나 지울 수 있다. 지웠으면 null */
  latest: (item: SyncEntryInput) => SyncEntryInput | null = (item) => item,
): Promise<GoogleCalendarSyncResult> {
  let created = 0;
  let updated = 0;
  let deleted = 0;
  let failed = 0;
  const syncedIds: Record<string, string> = {};
  const removedIds: string[] = [];
  const failedIds: string[] = [];

  for (const listed of entries) {
    const item = latest(listed);
    if (!item) continue;
    if (item.deleted) {
      if (!item.googleEventId) {
        removedIds.push(item.id);
        continue;
      }
      const del = await deleteGoogleCalendarEvent(accessToken, item.googleEventId, fetchImpl);
      if (del.status === "auth_required") {
        return { created, updated, deleted, failed, authRequired: true, syncedIds, removedIds, failedIds };
      }
      if (del.status === "deleted" || del.status === "not_found") {
        deleted += 1;
        removedIds.push(item.id);
      } else {
        failed += 1;
        failedIds.push(item.id);
      }
      continue;
    }

    const res = await upsertGoogleCalendarEvent(accessToken, item.event, item.googleEventId, fetchImpl);
    if (res.status === "auth_required") {
      return { created, updated, deleted, failed, authRequired: true, syncedIds, removedIds, failedIds };
    }
    if (res.status === "created") {
      created += 1;
      syncedIds[item.id] = res.id;
    } else if (res.status === "updated") {
      updated += 1;
      syncedIds[item.id] = res.id;
    } else {
      failed += 1;
      failedIds.push(item.id);
    }
  }

  return { created, updated, deleted, failed, authRequired: false, syncedIds, removedIds, failedIds };
}

/** 동기화 결과를 알리는 문장. justConnected는 구글 연결을 막 마치고 자동으로 보낸 경우 */
export function googleSyncMessage(result: GoogleCalendarSyncResult, justConnected: boolean): string {
  if (result.authRequired) return "구글 캘린더 권한이 만료됐어요. 다시 연결해 주세요.";
  const sent = result.created + result.updated;
  const parts = [
    sent > 0 ? `일정 ${sent}개를 구글 캘린더에 넣었어요.` : "",
    result.deleted > 0 ? `지운 일정 ${result.deleted}개는 구글에서도 지웠어요.` : "",
    result.failed > 0 ? `${result.failed}개는 맞추지 못했어요. 잠시 뒤 다시 보내 주세요.` : "",
  ].filter(Boolean);
  if (parts.length === 0) parts.push("이미 모두 맞춰져 있어요.");
  return [justConnected ? "연결했어요." : "", ...parts].filter(Boolean).join(" ");
}

/** 목록의 "구글 캘린더" 버튼으로 바로 저장한 결과를 화면에 어떻게 알릴지 정한다. */
export type GoogleSaveOutcome = {
  /** 구글에 저장됐는지 */
  readonly saved: boolean;
  /** 저장된 구글 일정 id(내 일정이면 동기화 표시에 쓴다) */
  readonly googleEventId: string | null;
  /** 토큰이 만료·거부되어 연결을 풀고 다시 연결하게 해야 하는지 */
  readonly clearToken: boolean;
  /** 저장에 실패해 새 탭 링크로 대신 넣게 해야 하는지. 연결이 풀린 때는 다시 연결하면 되므로 아니다 */
  readonly fallbackToLink: boolean;
  readonly message: string;
};

export function googleSaveOutcome(result: GoogleCalendarUpsertResult, title: string): GoogleSaveOutcome {
  const name = title.trim() || "일정";
  if (result.status === "created" || result.status === "updated") {
    return {
      saved: true,
      googleEventId: result.id,
      clearToken: false,
      fallbackToLink: false,
      message:
        result.status === "updated"
          ? `구글 캘린더에 이미 있던 "${name}"${objectParticle(name)} 최신 내용으로 고쳤어요`
          : `"${name}"${objectParticle(name)} 구글 캘린더에 바로 넣었어요`,
    };
  }
  if (result.status === "auth_required") {
    return {
      saved: false,
      googleEventId: null,
      clearToken: true,
      fallbackToLink: false,
      message: "구글 캘린더 연결이 풀렸어요. 다시 연결하면 바로 넣어 드려요",
    };
  }
  const reason = "message" in result ? result.message : "구글 캘린더에 넣지 못했어요.";
  return {
    saved: false,
    googleEventId: null,
    clearToken: false,
    fallbackToLink: true,
    message: `${reason} 옆의 "새 탭에서 넣기"로 넣을 수 있어요`,
  };
}
