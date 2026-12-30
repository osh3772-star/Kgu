import { youthPolicyListResponseSchema, type YouthPolicyListResponse } from "@kgu/shared";

import { withPolicyDetail } from "./source-link.ts";

/** Workers API(/api/youth-policies)에서 온통청년 청년정책 목록을 가져와 검증한다. region이 있으면 그 시·도와 전국 정책만 받는다. */
export async function fetchYouthPolicies(
  apiBase: string | undefined,
  region: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<YouthPolicyListResponse | null> {
  const base = apiBase?.trim().replace(/\/+$/, "");
  if (!base) return null;
  try {
    const query = new URLSearchParams({ limit: "600", ...(region ? { region } : {}) });
    const response = await fetchImpl(`${base}/api/youth-policies?${query.toString()}`, {
      headers: { accept: "application/json" },
    });
    if (!response.ok) return null;
    const raw: unknown = await response.json().catch(() => null);
    const parsed = youthPolicyListResponseSchema.safeParse(raw);
    return parsed.success ? { ...parsed.data, items: parsed.data.items.map(withPolicyDetail) } : null;
  } catch {
    return null;
  }
}
