import {
  findLatestKosafPath,
  KOSAF_SPEC_URL,
  kosafDataUrl,
  toKosafList,
  type KosafList,
} from "@kgu/shared";

import { readEdgeCache, writeEdgeCache } from "./guard.ts";

/**
 * GET /api/kosaf: 한국장학재단 공공데이터(대학생 학자금지원정보) 중계.
 * 공공데이터포털 키(DATA_GO_KR_KEY)는 Workers 시크릿에만 두고, 응답에는 키를 넣지 않는다.
 * 장애 시에는 마지막 정상 스냅샷(최대 72시간)을 stale: true로 돌려준다.
 */

const KST_MS = 9 * 60 * 60 * 1000;
const KOSAF_TIMEOUT_MS = 8_000;
const KOSAF_SNAPSHOT_KEY = "https://cache.jangak.internal/kosaf-last-good";
const KOSAF_SNAPSHOT_TTL_SEC = 72 * 60 * 60;

export type KosafOutcome =
  | { readonly status: "ok"; readonly list: KosafList }
  | { readonly status: "not_configured" }
  | { readonly status: "failed" };

export function todayKst(nowMs: number): string {
  return new Date(nowMs + KST_MS).toISOString().slice(0, 10);
}

async function readSnapshot(nowMs: number): Promise<KosafList | null> {
  const hit = await readEdgeCache(KOSAF_SNAPSHOT_KEY, nowMs);
  if (!hit) return null;
  try {
    const parsed: unknown = JSON.parse(hit.body);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "items" in parsed &&
      Array.isArray((parsed as { items?: unknown }).items)
    ) {
      return parsed as KosafList;
    }
    return null;
  } catch {
    return null;
  }
}

async function fallbackOrFail(nowMs: number): Promise<KosafOutcome> {
  const snapshot = await readSnapshot(nowMs);
  if (snapshot) {
    return { status: "ok", list: { ...snapshot, stale: true } };
  }
  return { status: "failed" };
}

export async function fetchKosaf(
  serviceKey: string | undefined,
  fetchFn: typeof fetch,
  nowMs: number,
): Promise<KosafOutcome> {
  const key = serviceKey?.trim();
  if (!key) return { status: "not_configured" };
  try {
    // 명세서는 하루, 자료는 한 시간 동안 Cloudflare 캐시를 쓴다(공공데이터 호출 수 아끼기).
    const specResponse = await fetchFn(KOSAF_SPEC_URL, {
      cf: { cacheTtl: 86400, cacheEverything: true },
      signal: AbortSignal.timeout(KOSAF_TIMEOUT_MS),
    });
    if (!specResponse.ok) return fallbackOrFail(nowMs);
    const latest = findLatestKosafPath(await specResponse.json());
    if (!latest) return fallbackOrFail(nowMs);
    const dataResponse = await fetchFn(kosafDataUrl(latest.path, key, todayKst(nowMs)), {
      cf: { cacheTtl: 3600, cacheEverything: true },
      signal: AbortSignal.timeout(KOSAF_TIMEOUT_MS),
    });
    if (!dataResponse.ok) return fallbackOrFail(nowMs);
    const list = toKosafList(await dataResponse.json(), latest.date);
    if (!list) return fallbackOrFail(nowMs);
    await writeEdgeCache(KOSAF_SNAPSHOT_KEY, JSON.stringify(list), KOSAF_SNAPSHOT_TTL_SEC, "application/json; charset=utf-8", nowMs);
    return { status: "ok", list };
  } catch {
    return fallbackOrFail(nowMs);
  }
}
