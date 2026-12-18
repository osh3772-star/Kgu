import { buildAuthRedirectUrl } from "@/lib/auth-user";
import { getSupabase } from "@/lib/supabase";

export type KakaoSignInResult =
  | { readonly status: "redirecting" }
  | { readonly status: "unavailable" }
  | { readonly status: "error"; readonly message: string };

/**
 * 카카오 로그인(웹). 성공하면 카카오 로그인 화면으로 페이지가 넘어가고,
 * 끝나면 /calendar로 돌아온다. 세션은 AppStoreProvider가 받아 간다.
 * Supabase 설정이 없거나 웹이 아니면 unavailable을 돌려준다(데모 로그인으로 처리).
 */
export async function signInWithKakao(): Promise<KakaoSignInResult> {
  const supabase = getSupabase();
  if (!supabase || typeof window === "undefined") {
    return { status: "unavailable" };
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "kakao",
    options: {
      redirectTo: buildAuthRedirectUrl(window.location.origin),
      // TODO(확인 필요): 이메일 동의항목은 비즈 앱에서만 쓸 수 있어 닉네임만 요청한다.
      // Supabase가 기본 scope에 account_email을 붙이는지 실제 로그인으로 확인한다.
      scopes: "profile_nickname",
    },
  });
  if (error) {
    return {
      status: "error",
      message: "카카오 로그인을 시작하지 못했어요. 잠시 뒤 다시 해 주세요.",
    };
  }
  return { status: "redirecting" };
}
