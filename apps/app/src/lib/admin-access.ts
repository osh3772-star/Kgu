import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * 관리자 화면을 보여 줄지 정한다. 장학팀(staff)은 /admin만, 개발자(owner)는 /admin과 /dev를 본다.
 * - 판단 기준은 public.admins의 role('owner' | 'staff') 컬럼이다.
 * - RLS(admins_select_self_or_owner)가 staff에게는 본인 행만, owner에게는 전체 행을 보여 준다.
 * - 화면을 숨기는 것일 뿐이고, 모든 API는 서버가 JWT + role 또는 ADMIN_API_TOKEN으로 따로 막는다.
 */
export type AdminRole = "owner" | "staff";
export type AdminAccess = "checking" | AdminRole | "denied" | "signed-out";

export function isAdminAccess(access: AdminAccess): access is AdminRole {
  return access === "owner" || access === "staff";
}

type AdminLookup = Pick<SupabaseClient, "from">;

export async function lookupAdminRole(
  client: AdminLookup,
  userId: string,
): Promise<AdminRole | null> {
  const { data, error } = await client
    .from("admins")
    .select("user_id, role")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) {
    return null;
  }
  const row: unknown = data;
  if (
    typeof row !== "object" ||
    row === null ||
    (row as { user_id?: unknown }).user_id !== userId
  ) {
    return null;
  }
  return (row as { role?: unknown }).role === "owner" ? "owner" : "staff";
}

export async function lookupAdmin(client: AdminLookup, userId: string): Promise<boolean> {
  return (await lookupAdminRole(client, userId)) !== null;
}
