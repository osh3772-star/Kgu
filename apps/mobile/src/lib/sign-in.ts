import type { SupabaseClient } from "@supabase/supabase-js";

import type { Provider } from "~/lib/account-saved.ts";

export type SignInResult = "done" | "canceled" | "failed";
type Browser = (url: string, returnTo: string) => Promise<{ readonly type: string; readonly url?: string }>;

/** 로그인하고 앱으로 돌아오는 주소인지. 스토어 앱은 daehaksaengzip://auth, Expo Go는 exp://…/--/auth */
export const isReturn = (url: string): boolean => /(^|\/)auth\/?([?#]|$)/.test(url);

/** 돌아온 주소의 값. 앱 주소를 URL로 읽으면 휴대폰마다 다르게 나뉘어서 ?와 # 뒤만 본다 */
function readReturn(url: string): URLSearchParams {
  const [head = "", hash = ""] = url.split("#");
  return new URLSearchParams([head.split("?")[1] ?? "", hash].filter(Boolean).join("&"));
}

/** 코드를 로그인으로 바꾼다. 안드로이드에서는 같은 주소가 두 길로 올 수 있어 코드마다 한 번만 한다 */
export function createReturn(client: SupabaseClient): (url: string) => Promise<SignInResult> {
  const seen = new Map<string, Promise<SignInResult>>();
  return (url) => {
    const values = readReturn(url);
    const code = values.get("code");
    if (!code) return Promise.resolve(values.get("error") === "access_denied" ? "canceled" : "failed");
    const again = seen.get(code);
    if (again) return again;
    const result = client.auth.exchangeCodeForSession(code).then(({ error }): SignInResult => (error ? "failed" : "done"), (): SignInResult => "failed");
    seen.set(code, result);
    return result;
  };
}

/** 카카오·구글 화면을 앱 안의 브라우저로 열고, 돌아오면 마무리한다 */
export async function signInWith(client: SupabaseClient, provider: Provider, returnTo: string, open: Browser, finish: (url: string) => Promise<SignInResult>): Promise<SignInResult> {
  const { data, error } = await client.auth.signInWithOAuth({ provider, options: { redirectTo: returnTo, skipBrowserRedirect: true } });
  if (error || !data.url) return "failed";
  const result = await open(data.url, returnTo);
  return result.type === "success" && result.url ? finish(result.url) : "canceled";
}
