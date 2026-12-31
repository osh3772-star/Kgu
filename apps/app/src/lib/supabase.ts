import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { isCalendarReturn } from "@/lib/google-calendar-connect";

let cached: SupabaseClient | null | undefined;
let connectClient: SupabaseClient | undefined;
/** 앱 안에 넣은 웹 화면인지, 그렇다면 앱에서 로그인했는지. 웹사이트에서는 null */
let appSession: { readonly signedIn: boolean } | null = null;

/** 앱(apps/mobile)만 부른다. 웹 화면에는 로그인 열쇠를 주지 않고, 앱이 요청을 대신 보낼 때 붙인다 */
export function setAppSession(signedIn: boolean): void {
  appSession = { signedIn };
}

function readConfig(): { readonly url: string; readonly anonKey: string } | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  return url && anonKey ? { url, anonKey } : null;
}

/**
 * Supabase 클라이언트. 공개(anon) 키만 쓴다. 주소나 키가 없으면 null이고,
 * 이때 앱은 데모 로그인으로 돌아간다. 웹 전용이라 세션은 브라우저 저장소에 둔다.
 */
export function getSupabase(): SupabaseClient | null {
  if (appSession) return null;
  if (cached !== undefined) {
    return cached;
  }
  const config = readConfig();
  if (!config) {
    cached = null;
    return cached;
  }
  cached = createClient(config.url, config.anonKey, {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      // 구글 캘린더 연결에서 돌아온 주소는 로그인이 아니다. 여기서 읽으면 지금 로그인한 계정이 바뀔 수 있다.
      detectSessionInUrl: typeof window === "undefined" || !isCalendarReturn(window.location.href),
    },
  });
  return cached;
}

/** 지금 로그인한 계정의 접속 토큰. 우리 API를 부를 때 헤더에만 넣는다. 로그인하지 않았으면 빈 문자열. */
export async function readAccessToken(): Promise<string> {
  // 진짜 열쇠가 아니라 "로그인했다"는 표시다. 앱이 보낼 때 바꿔 넣는다
  if (appSession) return appSession.signedIn ? "app" : "";
  const session = (await getSupabase()?.auth.getSession().catch(() => null))?.data.session;
  return session?.access_token.trim() ?? "";
}

/**
 * 구글 캘린더 권한만 받을 때 쓰는 클라이언트. 저장 이름과 저장소(이 탭의 sessionStorage)가 달라서
 * 카카오·구글로 로그인한 세션이나 로그인하지 않은 상태를 건드리지 않는다.
 */
export function getCalendarConnectClient(): SupabaseClient | null {
  if (connectClient) return connectClient;
  const config = readConfig();
  if (!config || typeof window === "undefined") return null;
  let storage: Storage;
  try {
    storage = window.sessionStorage;
  } catch {
    return null; // 브라우저가 저장소를 막아 두면 구글에 다녀온 뒤 이어서 할 수 없다
  }
  connectClient = createClient(config.url, config.anonKey, {
    auth: {
      flowType: "pkce",
      storageKey: "kgu-gcal-connect",
      storage,
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return connectClient;
}
