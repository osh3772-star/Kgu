import type { ExportEvent } from "@kgu/shared/ics";

import { buildAuthRedirectUrl } from "@/lib/auth-user";
import { GOOGLE_CALENDAR_EVENTS_SCOPE } from "@/lib/google-calendar";
import { buildCalendarConnectUrl, isEmbeddedBrowser, parseWantedEvent } from "@/lib/google-calendar-connect";
import { getCalendarConnectClient, getSupabase } from "@/lib/supabase";

export type OAuthSignInResult =
  | { readonly status: "redirecting" }
  | { readonly status: "unavailable" }
  | { readonly status: "error"; readonly message: string };

type OAuthProvider = "kakao" | "google";

const START_FAILED_MESSAGE: Record<OAuthProvider, string> = {
  kakao: "카카오 로그인을 시작하지 못했어요. 잠시 뒤 다시 해 주세요.",
  google: "구글 로그인을 시작하지 못했어요. 잠시 뒤 다시 해 주세요.",
};

/**
 * 소셜 로그인(웹). 성공하면 제공자 로그인 화면으로 페이지가 넘어가고,
 * 끝나면 /calendar?code=...로 돌아온다(PKCE). 세션은 AppStoreProvider가 받아 간다.
 * authorize 주소를 직접 열면 implicit(#access_token) 방식으로 돌아와
 * PKCE 클라이언트가 세션을 못 읽으므로 반드시 signInWithOAuth를 쓴다.
 * Supabase 설정이 없거나 웹이 아니면 unavailable을 돌려준다(데모 로그인으로 처리).
 */
async function signInWithProvider(provider: OAuthProvider): Promise<OAuthSignInResult> {
  const supabase = getSupabase();
  if (!supabase || typeof window === "undefined") {
    return { status: "unavailable" };
  }
  // 그대로 보내면 구글의 "액세스 차단됨" 화면에 갇힌다
  if (provider === "google" && isEmbeddedBrowser(window.navigator.userAgent)) {
    return { status: "error", message: "카카오톡 같은 앱 안에서는 구글 로그인이 막혀요. 메뉴에서 '다른 브라우저로 열기'를 눌러 주세요." };
  }
  // 카카오 scope는 Supabase가 정한다(account_email profile_image profile_nickname).
  // 카카오 앱에서 이 동의항목들이 모두 켜져 있어야 KOE205가 나지 않는다. docs/kakao-login.md 참고.
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: buildAuthRedirectUrl(window.location.origin) },
  });
  if (error) {
    return { status: "error", message: START_FAILED_MESSAGE[provider] };
  }
  return { status: "redirecting" };
}

export function signInWithKakao(): Promise<OAuthSignInResult> {
  return signInWithProvider("kakao");
}

export function signInWithGoogle(): Promise<OAuthSignInResult> {
  return signInWithProvider("google");
}

export const GOOGLE_CALENDAR_TOKEN_STORAGE_KEY = "kgu-gcal-token";

export function readSessionGoogleToken(): string | null {
  if (typeof window === "undefined" || !window.sessionStorage) return null;
  try {
    const token = window.sessionStorage.getItem(GOOGLE_CALENDAR_TOKEN_STORAGE_KEY)?.trim();
    return token ? token : null;
  } catch {
    return null;
  }
}

export function writeSessionGoogleToken(token: string): void {
  if (typeof window === "undefined" || !window.sessionStorage) return;
  try {
    const trimmed = token.trim();
    if (trimmed) window.sessionStorage.setItem(GOOGLE_CALENDAR_TOKEN_STORAGE_KEY, trimmed);
  } catch {
    // sessionStorage 차단 시 메모리 상태만 유지한다.
  }
}

export function clearSessionGoogleToken(): void {
  if (typeof window === "undefined" || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(GOOGLE_CALENDAR_TOKEN_STORAGE_KEY);
  } catch {
    // 무시
  }
}

const WANTED_EVENT_KEY = "kgu-gcal-wanted";

/**
 * 연결되면 바로 넣을 공식 일정을 적어 둔다(null이면 지운다). 구글 화면으로 떠나면 화면 상태가 사라져서 이 탭에만 잠깐 둔다.
 * 공개된 일정만 적는다. 학생이 쓴 일정·메모는 내 목록에 이미 있어 적지 않는다.
 */
export function keepWantedEvent(event: ExportEvent | null): void {
  try {
    if (event) window.sessionStorage.setItem(WANTED_EVENT_KEY, JSON.stringify(event));
    else window.sessionStorage.removeItem(WANTED_EVENT_KEY);
  } catch {
    // 저장소가 막혀 있으면 연결한 뒤 그 일정을 한 번 더 누르면 된다.
  }
}

/** 적어 둔 일정을 꺼내면서 지운다. */
export function takeWantedEvent(): ExportEvent | null {
  try {
    const raw = window.sessionStorage.getItem(WANTED_EVENT_KEY);
    window.sessionStorage.removeItem(WANTED_EVENT_KEY);
    return parseWantedEvent(raw);
  } catch {
    return null;
  }
}

/**
 * 구글 캘린더 연결을 시작한다. 로그인과 별개라 지금 로그인한 계정(카카오 포함)은 그대로다.
 * 일반 구글 로그인에는 민감 스코프를 붙이지 않고, 사용자가 연결을 눌렀을 때만 `calendar.events`를 요청한다.
 * 계정만 고르게 하고(select_account) 동의 화면을 매번 강제하지 않아, 한 번 허용한 뒤 다시 연결할 때는 금방 끝난다.
 */
export async function connectGoogleCalendar(): Promise<OAuthSignInResult> {
  const client = getCalendarConnectClient();
  if (!client) return { status: "unavailable" };
  if (isEmbeddedBrowser(window.navigator.userAgent)) {
    return {
      status: "error",
      message: "카카오톡 같은 앱 안에서는 구글이 연결을 막아요. 메뉴에서 '다른 브라우저로 열기'를 누른 뒤 연결해 주세요.",
    };
  }
  const { error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: buildCalendarConnectUrl(window.location.origin),
      scopes: GOOGLE_CALENDAR_EVENTS_SCOPE,
      queryParams: { include_granted_scopes: "true", prompt: "select_account" },
    },
  });
  return error
    ? { status: "error", message: "구글 캘린더 연결을 시작하지 못했어요. 잠시 뒤 다시 해 주세요." }
    : { status: "redirecting" };
}

/** 연결하고 돌아올 때 받은 코드를 캘린더 토큰으로 바꾼다. 같이 만들어진 로그인 세션은 쓰지 않고 바로 끝낸다. */
export async function exchangeCalendarCode(code: string): Promise<string | null> {
  const client = getCalendarConnectClient();
  if (!client) return null;
  const { data, error } = await client.auth.exchangeCodeForSession(code);
  void client.auth.signOut({ scope: "local" }).catch(() => undefined);
  return error ? null : (data.session?.provider_token?.trim() || null);
}
