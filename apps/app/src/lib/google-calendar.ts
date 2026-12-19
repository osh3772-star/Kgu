import { eventRange, type ExportEvent } from "@kgu/shared/ics";

/**
 * Google Calendar API 최소 권한 스코프(Sensitive scope, 유료 CASA 보안 감사 불필요).
 * 전체 캘린더 설정을 읽고 바꾸는 `calendar` 대신 일정 생성·수정만 다루는 `calendar.events`를 쓴다.
 */
export const GOOGLE_CALENDAR_EVENTS_SCOPE =
  "https://www.googleapis.com/auth/calendar.events";

export const GOOGLE_CALENDAR_EVENTS_ENDPOINT =
  "https://www.googleapis.com/calendar/v3/calendars/primary/events";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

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
};

export type GoogleCalendarInsertResult =
  | { readonly status: "created"; readonly id: string; readonly htmlLink: string | null }
  | { readonly status: "auth_required"; readonly message: string }
  | { readonly status: "error"; readonly message: string };

export type GoogleCalendarBatchResult = {
  readonly created: number;
  readonly failed: number;
  readonly authRequired: boolean;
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
  // 2026-02-30처럼 달력에 없는 날짜를 Date.parse가 넘겨 버리는 경우를 막는다.
  if (new Date(parsed).toISOString().slice(0, 10) !== ymd) {
    return null;
  }
  return new Date(parsed + DAY_MS).toISOString().slice(0, 10);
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
  const summary = event.title.trim() || "장학닷컴 일정";
  const descriptionParts = [
    event.description.trim(),
    event.url ? `원문: ${event.url}` : "",
  ].filter(Boolean);
  const description = descriptionParts.join("\n\n");

  return {
    summary,
    ...(description ? { description } : {}),
    start: { date: range.start },
    end: { date: endExclusive },
    extendedProperties: {
      private: {
        jangakUid: event.uid,
      },
    },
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

  if (response.status === 401 || response.status === 403) {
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
      message: "구글 캘린더 응답을 읽지 못했어요.",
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
