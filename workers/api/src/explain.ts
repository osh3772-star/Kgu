import { adminRowsSchema, supabaseAuthUserSchema } from "@kgu/shared";

import { constantTimeEqual } from "./guard.ts";

/**
 * 로그인한 학생(AI 설명) 및 관리자(public.admins 조회 또는 CLI용 ADMIN_API_TOKEN) 인증.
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

export type AdminRole = "owner" | "staff";

export type AdminAuthCheck =
  | {
      readonly ok: true;
      readonly userId: string | null;
      readonly role: AdminRole;
      readonly via: "token" | "supabase";
    }
  | {
      readonly ok: false;
      readonly status: 401 | 403 | 502 | 503;
      readonly error:
        | "unauthorized"
        | "forbidden"
        | "auth_unavailable"
        | "admin_auth_not_configured";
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

/**
 * 관리자 API 인증을 통합 확인한다.
 * 1) ADMIN_API_TOKEN이 설정돼 있고 일치하면 CLI/배치 관리자로 통과.
 * 2) Supabase 설정이 있으면 Bearer JWT를 검증하고 public.admins에 등록된 계정인지 확인.
 * 3) 둘 다 설정되지 않았으면 503으로 막는다.
 */
export async function verifyAdminRequest(
  request: Request,
  env: {
    ADMIN_API_TOKEN?: string;
    SUPABASE_URL?: string;
    SUPABASE_SERVICE_ROLE_KEY?: string;
  },
  fetchFn: typeof fetch = fetch,
): Promise<AdminAuthCheck> {
  const expectedToken = env.ADMIN_API_TOKEN?.trim() ?? "";
  const base = env.SUPABASE_URL?.trim().replace(/\/+$/, "") ?? "";
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";

  if (!expectedToken && (!base || !serviceKey)) {
    return {
      ok: false,
      status: 503,
      error: "admin_auth_not_configured",
      message: "관리자 인증 설정이 아직 없어 관리자 API를 쓸 수 없어요.",
    };
  }

  const header = request.headers.get("authorization") ?? "";
  const provided = header.match(/^Bearer\s+(\S+)$/i)?.[1]?.trim() ?? "";
  if (!provided) {
    return {
      ok: false,
      status: 401,
      error: "unauthorized",
      message: "관리자 로그인 또는 관리자 키가 필요해요.",
    };
  }

  if (expectedToken && (await constantTimeEqual(provided, expectedToken))) {
    return { ok: true, userId: null, role: "owner", via: "token" };
  }

  if (!base || !serviceKey) {
    return {
      ok: false,
      status: 401,
      error: "unauthorized",
      message: "관리자 키가 맞지 않아요.",
    };
  }

  const user = await verifySupabaseUser(request, env, fetchFn);
  if (!user.ok) {
    if (user.status === 401) {
      return {
        ok: false,
        status: 401,
        error: "unauthorized",
        message: "관리자 로그인이 만료되었거나 올바르지 않아요.",
      };
    }
    return {
      ok: false,
      status: user.status === 503 ? 503 : 502,
      error: user.status === 503 ? "admin_auth_not_configured" : "auth_unavailable",
      message: user.message,
    };
  }

  let response: Response;
  try {
    response = await fetchFn(
      `${base}/rest/v1/admins?select=user_id,role,label&user_id=eq.${encodeURIComponent(user.userId)}&limit=1`,
      {
        headers: {
          apikey: serviceKey,
          authorization: `Bearer ${serviceKey}`,
          accept: "application/json",
        },
        signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
      },
    );
  } catch {
    return {
      ok: false,
      status: 502,
      error: "auth_unavailable",
      message: "관리자 목록을 확인하지 못했어요. 잠시 뒤 다시 해 주세요.",
    };
  }
  if (!response.ok) {
    return {
      ok: false,
      status: 502,
      error: "auth_unavailable",
      message: "관리자 목록을 확인하지 못했어요. 잠시 뒤 다시 해 주세요.",
    };
  }
  const rows = adminRowsSchema.safeParse(await response.json().catch(() => null));
  if (!rows.success) {
    return {
      ok: false,
      status: 502,
      error: "auth_unavailable",
      message: "관리자 목록 응답을 읽지 못했어요.",
    };
  }
  const row = rows.data[0];
  if (!row) {
    return {
      ok: false,
      status: 403,
      error: "forbidden",
      message: "관리자 권한이 없는 계정이에요.",
    };
  }
  const role: AdminRole = row.role === "owner" ? "owner" : "staff";
  return { ok: true, userId: user.userId, role, via: "supabase" };
}
