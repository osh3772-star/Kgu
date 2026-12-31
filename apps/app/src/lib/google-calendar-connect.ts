import type { ExportEvent } from "@kgu/shared/ics";

import type { GoogleCalendarAccess } from "./google-calendar.ts";

/**
 * 구글 캘린더 연결(로그인과 별개)의 순수 함수들.
 *
 * 예전에는 "연결"이 곧 구글 로그인이라, 카카오로 로그인한 학생은 구글 계정으로 바뀌어 담아 둔 일정이 사라져 보였고
 * 데모로 둘러보던 학생은 데모 정보가 지워졌다. 그래서 돌아올 주소에 표시(?gcal=1)를 붙여
 * 로그인용 클라이언트가 이 응답을 건드리지 않게 하고, 따로 만든 클라이언트로 캘린더 토큰만 받는다.
 */

const RETURN_PARAM = "gcal";
/** 주소창에서 지울 값: 우리 표시와 로그인 서버(Supabase)가 붙여 주는 값 */
const PARAMS_TO_CLEAN = [RETURN_PARAM, "code", "error", "error_code", "error_description"] as const;

export type CalendarReturn =
  /** 구글 캘린더 연결에서 돌아온 게 아니다 */
  | { readonly kind: "none" }
  | { readonly kind: "code"; readonly code: string; readonly cleanUrl: string }
  | { readonly kind: "failed"; readonly message: string; readonly cleanUrl: string };

export type CalendarConnectResult =
  | { readonly status: "connected"; readonly token: string }
  | { readonly status: "failed"; readonly message: string };

/** 구글에서 권한을 받고 돌아올 주소. 로그인(/calendar)과 구별되게 표시를 붙인다. */
export function buildCalendarConnectUrl(origin: string): string {
  return `${origin.replace(/\/$/, "")}/calendar?${RETURN_PARAM}=1`;
}

/** 지금 주소가 구글 캘린더 연결에서 돌아온 주소인지. 로그인용 클라이언트가 이 주소를 로그인으로 읽지 않게 한다. */
export function isCalendarReturn(href: string): boolean {
  return readCalendarReturn(href).kind !== "none";
}

/** 돌아온 주소에서 코드나 실패 이유를 읽는다. 주소에 적힌 오류 문장은 누구나 바꿀 수 있어 화면에 그대로 쓰지 않는다. */
export function readCalendarReturn(href: string): CalendarReturn {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { kind: "none" };
  }
  if (url.searchParams.get(RETURN_PARAM) !== "1") return { kind: "none" };
  const fragment = new URLSearchParams(url.hash.slice(1));
  const code = url.searchParams.get("code")?.trim() ?? "";
  const error = url.searchParams.get("error") ?? fragment.get("error");
  for (const name of PARAMS_TO_CLEAN) url.searchParams.delete(name);
  if (fragment.has("error")) url.hash = "";
  const cleanUrl = `${url.pathname}${url.search}${url.hash}`;
  if (error) {
    return {
      kind: "failed",
      cleanUrl,
      message:
        error === "access_denied"
          ? "구글 화면에서 취소해서 연결하지 않았어요."
          : "구글에서 연결을 끝내지 못했어요. 잠시 뒤 다시 연결해 주세요.",
    };
  }
  return code ? { kind: "code", code, cleanUrl } : { kind: "none" };
}

/** 구글에 다녀오는 동안 이 탭에 적어 둔 일정(연결되면 바로 넣을 것)을 읽는다. 모양이 다르면 null */
export function parseWantedEvent(raw: string | null): ExportEvent | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { uid, title, start, end, description, url, reminderDays, endTimeKst } = value as Record<string, unknown>;
  if (typeof uid !== "string" || typeof title !== "string" || typeof start !== "string") return null;
  if (typeof description !== "string") return null;
  return {
    uid,
    title,
    start,
    end: typeof end === "string" ? end : null,
    description,
    url: typeof url === "string" ? url : null,
    ...(Array.isArray(reminderDays) ? { reminderDays: reminderDays.filter((day) => typeof day === "number") } : {}),
    ...(typeof endTimeKst === "string" ? { endTimeKst } : {}),
  };
}

/** 받은 코드를 토큰으로 바꾸고, 캘린더 권한이 정말 있는지 확인한다. */
export async function finishCalendarConnect(
  code: string,
  exchange: (code: string) => Promise<string | null>,
  checkAccess: (token: string) => Promise<GoogleCalendarAccess>,
): Promise<CalendarConnectResult> {
  const token = await exchange(code).catch(() => null);
  if (!token) {
    return { status: "failed", message: "구글 연결을 끝내지 못했어요. 한 번 더 연결해 주세요." };
  }
  const access = await checkAccess(token);
  if (access === "granted") return { status: "connected", token };
  return {
    status: "failed",
    message:
      access === "denied"
        ? "캘린더 권한이 빠져서 연결하지 못했어요. 다시 연결하면서 구글 화면의 캘린더 권한 칸을 체크해 주세요."
        : "구글 캘린더 서버에 연결하지 못했어요. 잠시 뒤 다시 연결해 주세요.",
  };
}

/**
 * 다른 앱 안에 들어 있는 브라우저(카카오톡·인스타그램 등)인지. 구글은 이런 화면에서 권한 요청을 막는다(disallowed_useragent).
 * 안드로이드 웹뷰는 "; wv)"가 붙는다. 아이폰은 홈 화면에 추가한 우리 사이트까지 막지 않도록 앱 이름이 있을 때만 본다.
 */
export function isEmbeddedBrowser(userAgent: string): boolean {
  return /; wv\)|KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(inapp/.test(userAgent);
}

/** 카카오톡 안에서 연 화면을 휴대폰의 기본 브라우저로 다시 여는 주소. 공식 문서에는 없지만 널리 쓰인다. 다른 앱에는 이런 주소가 없어 null */
export function kakaoOutsideUrl(userAgent: string, url: string): string | null {
  return /KAKAOTALK/.test(userAgent) ? `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}` : null;
}

/** 애플 기기(아이폰·아이패드·맥)인지. webcal:// 구독 주소는 여기서만 애플 캘린더가 연다. */
export function isAppleDevice(userAgent: string): boolean {
  return /iPhone|iPad|iPod|Macintosh/.test(userAgent);
}
