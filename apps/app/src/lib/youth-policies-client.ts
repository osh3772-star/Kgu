import { youthPolicyListResponseSchema, type YouthPolicyListResponse } from "@kgu/shared";

import { withPolicyDetail } from "./source-link.ts";

/** Workers API(/api/youth-policies)에서 온통청년 청년정책 목록을 가져와 검증한다. */
export async function fetchYouthPolicies(
  apiBase: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<YouthPolicyListResponse | null> {
  const base = apiBase?.trim().replace(/\/+$/, "");
  if (!base) return null;
  try {
    const response = await fetchImpl(`${base}/api/youth-policies?limit=600`, {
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
