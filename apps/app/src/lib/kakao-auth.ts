import { buildAuthRedirectUrl } from "@/lib/auth-user";
import { GOOGLE_CALENDAR_EVENTS_SCOPE } from "@/lib/google-calendar";
import { getSupabase } from "@/lib/supabase";

export type OAuthSignInResult =
  | { readonly status: "redirecting" }
  | { readonly status: "unavailable" }
  | { readonly status: "error"; readonly message: string };

type OAuthProvider = "kakao" | "google";

const START_FAILED_MESSAGE: Record<OAuthProvider, string> = {
  kakao: "카카오 로그인을 시작하지 못했어요. 잠시 뒤 다시 해 주세요.",
  google: "구글 로그인을 시작하지 못했어요. 잠시 뒤 다시 해 주세요.",
};

type OAuthStartOptions = {
  readonly scopes?: string;
  readonly queryParams?: Record<string, string>;
};

/**
 * 소셜 로그인(웹). 성공하면 제공자 로그인 화면으로 페이지가 넘어가고,
 * 끝나면 /calendar?code=...로 돌아온다(PKCE). 세션은 AppStoreProvider가 받아 간다.
 * authorize 주소를 직접 열면 implicit(#access_token) 방식으로 돌아와
 * PKCE 클라이언트가 세션을 못 읽으므로 반드시 signInWithOAuth를 쓴다.
 * Supabase 설정이 없거나 웹이 아니면 unavailable을 돌려준다(데모 로그인으로 처리).
 */
async function signInWithProvider(
  provider: OAuthProvider,
  extra?: OAuthStartOptions,
): Promise<OAuthSignInResult> {
  const supabase = getSupabase();
  if (!supabase || typeof window === "undefined") {
    return { status: "unavailable" };
  }
  // 카카오 scope는 Supabase가 정한다(account_email profile_image profile_nickname).
  // 카카오 앱에서 이 동의항목들이 모두 켜져 있어야 KOE205가 나지 않는다. docs/kakao-login.md 참고.
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: buildAuthRedirectUrl(window.location.origin),
      ...(extra?.scopes ? { scopes: extra.scopes } : {}),
      ...(extra?.queryParams ? { queryParams: extra.queryParams } : {}),
    },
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
export const GOOGLE_CALENDAR_PENDING_KEY = "kgu-gcal-connect-pending";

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
    window.sessionStorage.removeItem(GOOGLE_CALENDAR_PENDING_KEY);
  } catch {
    // 무시
  }
}

export function consumeGoogleCalendarPending(): boolean {
  if (typeof window === "undefined" || !window.sessionStorage) return false;
  try {
    const pending = window.sessionStorage.getItem(GOOGLE_CALENDAR_PENDING_KEY) === "1";
    if (pending) window.sessionStorage.removeItem(GOOGLE_CALENDAR_PENDING_KEY);
    return pending;
  } catch {
    return false;
  }
}

/**
 * 구글 캘린더 직접 연동(증분 권한 요청).
 * 일반 구글 로그인에는 민감 스코프를 붙이지 않고, 사용자가 캘린더 연동을 눌렀을 때만
 * `calendar.events` 권한을 요청해 provider_token을 받는다.
 */
export async function connectGoogleCalendar(): Promise<OAuthSignInResult> {
  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(GOOGLE_CALENDAR_PENDING_KEY, "1");
    } catch {
      // 무시
    }
  }
  const result = await signInWithProvider("google", {
    scopes: GOOGLE_CALENDAR_EVENTS_SCOPE,
    queryParams: {
      include_granted_scopes: "true",
      prompt: "consent",
    },
  });
  if (result.status !== "redirecting") {
    consumeGoogleCalendarPending();
  }
  return result;
}
