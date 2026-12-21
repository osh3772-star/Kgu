import { jobAlioUrl, parseJobAlioResponse, type JobPosting } from "@kgu/shared";

import { classifyJobsWithJev, type JevConfig } from "./jev.ts";

import { readEdgeCache, writeEdgeCache } from "./guard.ts";
import { todayKst } from "./kosaf.ts";

/**
 * 기획재정부 공공기관 채용정보 조회서비스(잡알리오) 중계.
 * - 기존 DATA_GO_KR_KEY 시크릿을 재사용한다.
 * - 키가 없거나 API 활용신청 전이면 전체 /api/jobs를 깨지 않고 격리된 상태를 돌려준다.
 */

const JOB_ALIO_TIMEOUT_MS = 8_000;
const JOB_ALIO_CACHE_KEY = "https://cache.jangak.internal/job-alio-last-good";
const JOB_ALIO_CACHE_TTL_SEC = 60 * 60;
const JOB_ALIO_SNAPSHOT_KEY = "https://cache.jangak.internal/job-alio-snapshot";
const JOB_ALIO_SNAPSHOT_TTL_SEC = 72 * 60 * 60;

export type JobAlioOutcome =
  | { readonly status: "ok"; readonly items: readonly JobPosting[]; readonly stale?: boolean }
  | { readonly status: "not_configured" }
  | { readonly status: "unavailable" };

async function readCachedList(key: string, nowMs: number): Promise<JobPosting[] | null> {
  const hit = await readEdgeCache(key, nowMs);
  if (!hit) return null;
  try {
    const parsed: unknown = JSON.parse(hit.body);
    return Array.isArray(parsed) ? (parsed as JobPosting[]) : null;
  } catch {
    return null;
  }
}

async function fallbackOrUnavailable(nowMs: number): Promise<JobAlioOutcome> {
  const snapshot = await readCachedList(JOB_ALIO_SNAPSHOT_KEY, nowMs);
  if (snapshot) {
    return { status: "ok", items: snapshot, stale: true };
  }
  return { status: "unavailable" };
}

export async function fetchJobAlio(
  serviceKey: string | undefined,
  fetchFn: typeof fetch = fetch,
  nowMs: number = Date.now(),
  jev: JevConfig | null = null,
): Promise<JobAlioOutcome> {
  const key = serviceKey?.trim();
  if (!key) return { status: "not_configured" };

  const cached = await readCachedList(JOB_ALIO_CACHE_KEY, nowMs);
  if (cached) {
    return { status: "ok", items: cached };
  }

  try {
    const response = await fetchFn(jobAlioUrl(key, 1, 100), {
      cf: { cacheTtl: JOB_ALIO_CACHE_TTL_SEC, cacheEverything: true },
      signal: AbortSignal.timeout(JOB_ALIO_TIMEOUT_MS),
    });
    if (!response.ok) return fallbackOrUnavailable(nowMs);
    const json: unknown = await response.json().catch(() => null);
    const parsedItems = parseJobAlioResponse(json, todayKst(nowMs));
    if (!parsedItems) return fallbackOrUnavailable(nowMs);
    // 새로 받은 공고만 Jev가 직무를 고른다(캐시에 같이 넣으니 화면을 열 때마다 묻지 않는다)
    const items = await classifyJobsWithJev(parsedItems, jev, fetchFn);
    const serialized = JSON.stringify(items);
    await Promise.all([
      writeEdgeCache(JOB_ALIO_CACHE_KEY, serialized, JOB_ALIO_CACHE_TTL_SEC, "application/json; charset=utf-8", nowMs),
      writeEdgeCache(JOB_ALIO_SNAPSHOT_KEY, serialized, JOB_ALIO_SNAPSHOT_TTL_SEC, "application/json; charset=utf-8", nowMs),
    ]);
    return { status: "ok", items };
  } catch {
    return fallbackOrUnavailable(nowMs);
  }
}
