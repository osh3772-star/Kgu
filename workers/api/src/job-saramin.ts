import { parseSaraminResponse, type JobPosting } from "@kgu/shared";

import { classifyJobsWithJev, type JevConfig } from "./jev.ts";

import { readEdgeCache, writeEdgeCache } from "./guard.ts";

/**
 * 선택 확장 어댑터: 사람인 Open API (SARAMIN_API_KEY가 있을 때만 동작).
 * 키가 없으면 즉시 not_configured를 돌려주며 전체 공고 피드에 영향을 주지 않는다.
 */

const SARAMIN_API_URL = "https://oapi.saramin.co.kr/job-search";
const SARAMIN_CACHE_KEY = "https://cache.jangak.internal/saramin-jobs-cache";
const SARAMIN_CACHE_TTL_SEC = 60 * 60;
const SARAMIN_TIMEOUT_MS = 8_000;

export type SaraminOutcome =
  | { readonly status: "ok"; readonly items: readonly JobPosting[] }
  | { readonly status: "not_configured" }
  | { readonly status: "unavailable" };

export async function fetchSaraminJobs(
  apiKey: string | undefined,
  fetchFn: typeof fetch = fetch,
  nowMs: number = Date.now(),
  jev: JevConfig | null = null,
): Promise<SaraminOutcome> {
  const key = apiKey?.trim();
  if (!key) return { status: "not_configured" };

  const cached = await readEdgeCache(SARAMIN_CACHE_KEY, nowMs);
  if (cached) {
    try {
      const parsed: unknown = JSON.parse(cached.body);
      if (Array.isArray(parsed)) return { status: "ok", items: parsed as JobPosting[] };
    } catch {
      // 손상된 캐시 무시
    }
  }

  try {
    const url = `${SARAMIN_API_URL}?access-key=${encodeURIComponent(key)}&job_type=4,1&count=40&sort=rc`;
    const response = await fetchFn(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(SARAMIN_TIMEOUT_MS),
    });
    if (!response.ok) return { status: "unavailable" };
    const parsedItems = parseSaraminResponse(await response.json().catch(() => null));
    if (!parsedItems) return { status: "unavailable" };
    const items = await classifyJobsWithJev(parsedItems, jev, fetchFn);
    await writeEdgeCache(
      SARAMIN_CACHE_KEY,
      JSON.stringify(items),
      SARAMIN_CACHE_TTL_SEC,
      "application/json; charset=utf-8",
      nowMs,
    );
    return { status: "ok", items };
  } catch {
    return { status: "unavailable" };
  }
}
