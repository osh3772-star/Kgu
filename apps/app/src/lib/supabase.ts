import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cached: SupabaseClient | null | undefined;

/**
 * Supabase 클라이언트. 공개(anon) 키만 쓴다. 주소나 키가 없으면 null이고,
 * 이때 앱은 데모 로그인으로 돌아간다. 웹 전용이라 세션은 브라우저 저장소에 둔다.
 */
export function getSupabase(): SupabaseClient | null {
  if (cached !== undefined) {
    return cached;
  }
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    cached = null;
    return cached;
  }
  cached = createClient(url, anonKey, {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cached;
}
