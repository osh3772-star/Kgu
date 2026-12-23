import { NOTICE_COPY_BUCKET_PREFIX, TIMETABLE_BUCKET_PREFIX } from "./ai-budget.ts";

/**
 * 셀프 회원 탈퇴 (DELETE /api/me).
 *
 * 처리 순서:
 *   1. 총괄 관리자(public.admins.role = 'owner') 계정은 서비스 잠김 방지를 위해 차단(409).
 *   2. 서류함 비공개 버킷(vault)에서 본인 폴더({userId}/...) 객체를 DB 목록 + Storage 목록 양쪽으로 모아 삭제.
 *      Storage 삭제 실패 시 Auth 계정은 지우지 않고 502로 중단한다(고아 파일 방지).
 *   3. ai_daily_usage의 본인 행 정리(best-effort).
 *   4. Supabase Auth Admin API로 사용자 삭제(profiles·interests·notifications·graduation_checks·
 *      manager_states·vault_files·admins·schedule_reports는 FK on delete cascade로 자동 삭제).
 */

export type AccountDeleteEnv = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
};

export type AccountDeleteResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly status: 409 | 502 | 503;
      readonly error:
        | "auth_not_configured"
        | "owner_cannot_self_delete"
        | "admin_check_failed"
        | "storage_delete_failed"
        | "account_delete_failed";
      readonly message: string;
    };

const DELETE_TIMEOUT_MS = 10_000;
const STORAGE_DELETE_CHUNK = 100;

function serviceHeaders(serviceKey: string, json = false): Record<string, string> {
  return {
    apikey: serviceKey,
    authorization: `Bearer ${serviceKey}`,
    ...(json ? { "content-type": "application/json" } : {}),
  };
}

function isObjectArray(raw: unknown): raw is Record<string, unknown>[] {
  return Array.isArray(raw) && raw.every((item) => typeof item === "object" && item !== null && !Array.isArray(item));
}

async function checkIsOwner(
  base: string,
  serviceKey: string,
  userId: string,
  fetchFn: typeof fetch,
): Promise<{ readonly ok: true; readonly isOwner: boolean } | { readonly ok: false }> {
  try {
    const res = await fetchFn(
      `${base}/rest/v1/admins?select=role&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
      {
        headers: serviceHeaders(serviceKey),
        signal: AbortSignal.timeout(DELETE_TIMEOUT_MS),
      },
    );
    if (!res.ok) return { ok: false };
    const raw: unknown = await res.json().catch(() => null);
    if (!isObjectArray(raw)) return { ok: false };
    const role = raw[0]?.["role"];
    return { ok: true, isOwner: role === "owner" };
  } catch {
    return { ok: false };
  }
}

async function collectVaultPaths(
  base: string,
  serviceKey: string,
  userId: string,
  fetchFn: typeof fetch,
): Promise<{ readonly ok: true; readonly paths: string[] } | { readonly ok: false }> {
  const prefix = `${userId}/`;
  const collected = new Set<string>();

  try {
    const dbRes = await fetchFn(
      `${base}/rest/v1/vault_files?select=storage_path&user_id=eq.${encodeURIComponent(userId)}`,
      {
        headers: serviceHeaders(serviceKey),
        signal: AbortSignal.timeout(DELETE_TIMEOUT_MS),
      },
    );
    if (!dbRes.ok) return { ok: false };
    const dbRows: unknown = await dbRes.json().catch(() => null);
    if (isObjectArray(dbRows)) {
      for (const row of dbRows) {
        const path = row["storage_path"];
        if (typeof path === "string" && path.startsWith(prefix)) {
          collected.add(path);
        }
      }
    }
  } catch {
    return { ok: false };
  }

  try {
    const listRes = await fetchFn(`${base}/storage/v1/object/list/vault`, {
      method: "POST",
      headers: serviceHeaders(serviceKey, true),
      body: JSON.stringify({ prefix: userId, limit: 1000, offset: 0 }),
      signal: AbortSignal.timeout(DELETE_TIMEOUT_MS),
    });
    if (listRes.status !== 404) {
      if (!listRes.ok) return { ok: false };
      const items: unknown = await listRes.json().catch(() => null);
      if (isObjectArray(items)) {
        for (const item of items) {
          const name = item["name"];
          if (typeof name === "string" && name.trim() !== "" && !name.includes("..")) {
            const path = `${userId}/${name}`;
            if (path.startsWith(prefix)) {
              collected.add(path);
            }
          }
        }
      }
    }
  } catch {
    return { ok: false };
  }

  return { ok: true, paths: [...collected] };
}

async function deleteStoragePaths(
  base: string,
  serviceKey: string,
  paths: readonly string[],
  fetchFn: typeof fetch,
): Promise<boolean> {
  for (let i = 0; i < paths.length; i += STORAGE_DELETE_CHUNK) {
    const chunk = paths.slice(i, i + STORAGE_DELETE_CHUNK);
    try {
      const res = await fetchFn(`${base}/storage/v1/object/vault`, {
        method: "DELETE",
        headers: serviceHeaders(serviceKey, true),
        body: JSON.stringify({ prefixes: chunk }),
        signal: AbortSignal.timeout(DELETE_TIMEOUT_MS),
      });
      if (!res.ok && res.status !== 404) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

export async function deleteUserAccount(
  userId: string,
  env: AccountDeleteEnv,
  fetchFn: typeof fetch = fetch,
): Promise<AccountDeleteResult> {
  const base = env.SUPABASE_URL?.trim().replace(/\/+$/, "") ?? "";
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (!base || !serviceKey) {
    return {
      ok: false,
      status: 503,
      error: "auth_not_configured",
      message: "계정 삭제 설정이 아직 없어요.",
    };
  }

  const ownerCheck = await checkIsOwner(base, serviceKey, userId, fetchFn);
  if (!ownerCheck.ok) {
    return {
      ok: false,
      status: 502,
      error: "admin_check_failed",
      message: "계정 권한을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
    };
  }
  if (ownerCheck.isOwner) {
    return {
      ok: false,
      status: 409,
      error: "owner_cannot_self_delete",
      message: "개발자(owner) 계정은 바로 탈퇴할 수 없어요. 먼저 다른 계정에 개발자 권한을 넘긴 뒤 진행해 주세요.",
    };
  }

  const vault = await collectVaultPaths(base, serviceKey, userId, fetchFn);
  if (!vault.ok) {
    return {
      ok: false,
      status: 502,
      error: "storage_delete_failed",
      message: "서류함 파일을 지우지 못해 탈퇴를 중단했어요. 잠시 뒤 다시 시도해 주세요.",
    };
  }
  if (vault.paths.length > 0) {
    const deletedStorage = await deleteStoragePaths(base, serviceKey, vault.paths, fetchFn);
    if (!deletedStorage) {
      return {
        ok: false,
        status: 502,
        error: "storage_delete_failed",
        message: "서류함 파일을 지우지 못해 탈퇴를 중단했어요. 잠시 뒤 다시 시도해 주세요.",
      };
    }
  }

  // 일일 AI 사용량 행은 best-effort로 정리한다(실패해도 탈퇴를 막지 않는다).
  try {
    await fetchFn(
      `${base}/rest/v1/ai_daily_usage?bucket_key=in.(${encodeURIComponent(`"${userId}","${TIMETABLE_BUCKET_PREFIX}${userId}","${NOTICE_COPY_BUCKET_PREFIX}${userId}"`)})`,
      {
        method: "DELETE",
        headers: serviceHeaders(serviceKey),
        signal: AbortSignal.timeout(DELETE_TIMEOUT_MS),
      },
    );
  } catch {
    // 무시
  }

  let authRes: Response;
  try {
    authRes = await fetchFn(
      `${base}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
      {
        method: "DELETE",
        headers: serviceHeaders(serviceKey),
        signal: AbortSignal.timeout(DELETE_TIMEOUT_MS),
      },
    );
  } catch {
    return {
      ok: false,
      status: 502,
      error: "account_delete_failed",
      message: "계정을 지우지 못했어요. 잠시 뒤 다시 시도하거나 문의처로 알려 주세요.",
    };
  }
  if (!authRes.ok) {
    return {
      ok: false,
      status: 502,
      error: "account_delete_failed",
      message: "계정을 지우지 못했어요. 잠시 뒤 다시 시도하거나 문의처로 알려 주세요.",
    };
  }

  return { ok: true };
}
