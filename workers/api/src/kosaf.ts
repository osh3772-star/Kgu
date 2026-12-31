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
 *
 * 받은 때를 직접 적어 둔다. 예전에는 Cloudflare의 캐시(cf.cacheTtl)에 맡겼는데, 원본에 못 닿으면 옛 사본을 오류 없이 계속 내줘서
 * 새 자료가 나온 지 9일이 지나도록 지난달 것(11건, 실제로는 58건)을 보여 줬다(2026-12-31 발견).
 */

const KST_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;
const KOSAF_TIMEOUT_MS = 8_000;
const KOSAF_KEY = "https://cache.jangak.internal/kosaf-v2";
/** 받은 지 1시간 안이면 그대로 쓴다. 날이 바뀌면 끝난 모집을 빼야 하니 새로 받는다 */
const KOSAF_FRESH_MS = 60 * 60 * 1000;
/** 새로 받지 못하는 동안 지난 목록을 stale: true로 보여 주는 기간 */
const KOSAF_KEEP_SEC = 72 * 60 * 60;
/** 포털은 달마다 새 자료를 올린다. 기준일이 이보다 오래됐으면 새 자료를 놓치고 있는 것이다 */
const KOSAF_OLD_DAYS = 50;

/** late: 하루 넘게 새로 받지 못했거나, 자료의 기준일이 너무 오래됐다. 운영자가 봐야 한다 */
export type KosafOutcome =
  | { readonly status: "ok"; readonly list: KosafList; readonly late: boolean }
  | { readonly status: "not_configured" }
  | { readonly status: "failed" };

type Stored = { readonly fetchedAt: number; readonly list: KosafList };

export function todayKst(nowMs: number): string {
  return new Date(nowMs + KST_MS).toISOString().slice(0, 10);
}

async function readStored(nowMs: number): Promise<Stored | null> {
  const hit = await readEdgeCache(KOSAF_KEY, nowMs);
  if (!hit) return null;
  try {
    const { fetchedAt, list } = JSON.parse(hit.body) as Partial<Stored>;
    return typeof fetchedAt === "number" && Array.isArray(list?.items) ? { fetchedAt, list } : null;
  } catch {
    return null;
  }
}

/** 새로 받는다. 오류·제한 시간·형식 불일치는 null */
async function refresh(key: string, fetchFn: typeof fetch, nowMs: number): Promise<KosafList | null> {
  try {
    const specResponse = await fetchFn(KOSAF_SPEC_URL, { signal: AbortSignal.timeout(KOSAF_TIMEOUT_MS) });
    const latest = specResponse.ok ? findLatestKosafPath(await specResponse.json()) : null;
    if (!latest) return null;
    const dataResponse = await fetchFn(kosafDataUrl(latest.path, key, todayKst(nowMs)), { signal: AbortSignal.timeout(KOSAF_TIMEOUT_MS) });
    return dataResponse.ok ? toKosafList(await dataResponse.json(), latest.date) : null;
  } catch {
    return null;
  }
}

function answer({ fetchedAt, list }: Stored, nowMs: number, stale: boolean): KosafOutcome {
  const dataAge = (nowMs - Date.parse(list.dataDate.replaceAll(".", "-"))) / DAY_MS;
  return { status: "ok", list: stale ? { ...list, stale } : list, late: dataAge > KOSAF_OLD_DAYS || nowMs - fetchedAt > DAY_MS };
}

export async function fetchKosaf(
  serviceKey: string | undefined,
  fetchFn: typeof fetch,
  nowMs: number,
): Promise<KosafOutcome> {
  const key = serviceKey?.trim();
  if (!key) return { status: "not_configured" };
  const stored = await readStored(nowMs);
  if (stored && nowMs - stored.fetchedAt < KOSAF_FRESH_MS && todayKst(stored.fetchedAt) === todayKst(nowMs)) return answer(stored, nowMs, false);
  const list = await refresh(key, fetchFn, nowMs);
  if (!list) return stored ? answer(stored, nowMs, true) : { status: "failed" };
  const next: Stored = { fetchedAt: nowMs, list };
  await writeEdgeCache(KOSAF_KEY, JSON.stringify(next), KOSAF_KEEP_SEC, "application/json; charset=utf-8", nowMs);
  return answer(next, nowMs, false);
}
