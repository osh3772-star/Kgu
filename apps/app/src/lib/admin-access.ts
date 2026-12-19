import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * 관리자(검수자) 화면을 보여 줄지 정한다.
 * - 판단 기준은 supabase/migrations/20261217000000_init.sql의 public.admins 목록이다.
 *   RLS(admins_select_self_or_admin)가 본인 줄만 읽게 하므로, 줄이 보이면 관리자다.
 * - 화면을 숨기는 것일 뿐이고, 검수 API는 서버가 관리자 키(ADMIN_API_TOKEN)로 따로 막는다.
 */
export type AdminAccess = "checking" | "admin" | "denied" | "signed-out";

type AdminLookup = Pick<SupabaseClient, "from">;

export async function lookupAdmin(client: AdminLookup, userId: string): Promise<boolean> {
  const { data, error } = await client.from("admins").select("user_id").eq("user_id", userId).maybeSingle();
  if (error || !data) {
    return false;
  }
  const row: unknown = data;
  return typeof row === "object" && row !== null && (row as { user_id?: unknown }).user_id === userId;
}
