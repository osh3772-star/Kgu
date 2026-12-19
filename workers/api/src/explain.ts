import { supabaseAuthUserSchema } from "@kgu/shared";

/**
 * 로그인한 학생만 AI 설명을 쓰게 한다.
 * 앱이 보낸 Supabase 로그인 토큰(Authorization: Bearer)을 Supabase Auth `GET /auth/v1/user`로 확인한다.
 * 토큰 값은 기록하지 않는다.
 */

export type AuthCheck =
  | { readonly ok: true; readonly userId: string }
  | {
      readonly ok: false;
      readonly status: 401 | 502 | 503;
      readonly error: "login_required" | "auth_unavailable" | "auth_not_configured";
      readonly message: string;
    };

const AUTH_TIMEOUT_MS = 8_000;

export async function verifySupabaseUser(
  request: Request,
  env: { SUPABASE_URL?: string; SUPABASE_SERVICE_ROLE_KEY?: string },
  fetchFn: typeof fetch = fetch,
): Promise<AuthCheck> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.match(/^Bearer\s+([A-Za-z0-9._-]+)$/)?.[1] ?? "";
  if (!token) {
    return { ok: false, status: 401, error: "login_required", message: "로그인하면 AI 설명을 볼 수 있어요." };
  }
  const base = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const apiKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!base || !apiKey) {
    return {
      ok: false,
      status: 503,
      error: "auth_not_configured",
      message: "로그인 확인 설정이 아직 없어요.",
    };
  }

  let response: Response;
  try {
    response = await fetchFn(`${base}/auth/v1/user`, {
      headers: { apikey: apiKey, authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, status: 502, error: "auth_unavailable", message: "로그인을 확인하지 못했어요. 잠시 뒤 다시 해 주세요." };
  }
  if (response.status === 401 || response.status === 403) {
    return { ok: false, status: 401, error: "login_required", message: "로그인이 끝났어요. 다시 로그인해 주세요." };
  }
  if (!response.ok) {
    return { ok: false, status: 502, error: "auth_unavailable", message: "로그인을 확인하지 못했어요. 잠시 뒤 다시 해 주세요." };
  }
  const parsed = supabaseAuthUserSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    return { ok: false, status: 502, error: "auth_unavailable", message: "로그인을 확인하지 못했어요. 잠시 뒤 다시 해 주세요." };
  }
  return { ok: true, userId: parsed.data.id };
}
