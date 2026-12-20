/**
 * 로그인한 학생 본인의 계정 및 저장 데이터 영구 삭제(DELETE /api/me) 클라이언트.
 */

export type DeleteMyAccountResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function deleteMyAccount(
  apiBase: string | undefined,
  userJwt: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DeleteMyAccountResult> {
  const base = apiBase?.trim().replace(/\/+$/, "");
  if (!base) {
    return {
      ok: false,
      message: "API 서버 주소가 설정되지 않아 지금 탈퇴할 수 없어요.",
    };
  }
  const token = userJwt.trim();
  if (!token) {
    return {
      ok: false,
      message: "로그인 확인 정보가 없어요. 다시 로그인한 뒤 시도해 주세요.",
    };
  }
  try {
    const response = await fetchImpl(`${base}/api/me`, {
      method: "DELETE",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${token}`,
      },
    });
    const raw: unknown = await response.json().catch(() => null);
    if (response.ok && isRecord(raw) && raw["status"] === "ok") {
      return { ok: true };
    }
    const serverMsg =
      isRecord(raw) && typeof raw["message"] === "string" && raw["message"].trim()
        ? raw["message"].trim()
        : "";
    return {
      ok: false,
      message: serverMsg || "계정을 삭제하지 못했어요. 잠시 뒤 다시 시도하거나 문의처로 알려 주세요.",
    };
  } catch {
    return {
      ok: false,
      message: "네트워크 오류로 탈퇴 요청을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.",
    };
  }
}
