import { jobAlioUrl, parseJobAlioResponse, type JobPosting } from "@kgu/shared";

import { classifyJobsWithJev, type JevConfig } from "./jev.ts";

import { readEdgeCache, writeEdgeCache } from "./guard.ts";
import { todayKst } from "./kosaf.ts";

/**
 * 기획재정부 공공기관 채용정보 조회서비스(잡알리오) 중계.
 * - 기존 DATA_GO_KR_KEY 시크릿을 재사용한다.
 * - 키가 없거나 API 활용신청 전이면 전체 /api/jobs를 깨지 않고 격리된 상태를 돌려준다.
 * - 한 번에 한 쪽(최신순 100건)만 맡는다. 여러 쪽은 부르는 쪽이 따로 불러 합친다.
 */

const JOB_ALIO_TIMEOUT_MS = 8_000;
/** 응답을 보낸 뒤에 받을 때는 기다리는 사람이 없으니 더 오래 준다(2026-12-22 운영에서 한 쪽에 6초 넘게 걸렸다). */
const JOB_ALIO_BACKGROUND_TIMEOUT_MS = 20_000;
const JOB_ALIO_PAGE_SIZE = 100;
const JOB_ALIO_CACHE_KEY = "https://cache.jangak.internal/job-alio";
const HOUR_MS = 60 * 60_000;
/** 받은 지 1시간 안이면 그대로 쓴다. */
const JOB_ALIO_FRESH_MS = HOUR_MS;
/**
 * 6시간 안이면 지난 목록을 먼저 보여 주고 새 목록은 응답을 보낸 뒤에 받는다. 잡알리오가 느려서
 * (2026-12-22 운영 첫 응답 8~10초) 화면이 기다리지 않게 한다. 평일 새 공고가 하루 30건쯤이라 더 길게 잡으면 많이 빠진다.
 */
export const JOB_ALIO_SHOW_FIRST_MS = 6 * HOUR_MS;
/** 그보다 오래된 목록은 새로 받지 못했을 때만 쓴다. */
const JOB_ALIO_KEEP_SEC = 72 * 60 * 60;

export type JobAlioOutcome =
  | { readonly status: "ok"; readonly items: readonly JobPosting[]; readonly fetchedAt: number; readonly stale?: boolean }
  | { readonly status: "not_configured" }
  | { readonly status: "unavailable" };

/** 응답을 보낸 뒤에 이어서 할 일을 맡기는 함수(Workers의 ctx.waitUntil). */
export type RunLater = (task: Promise<unknown>) => void;

type StoredPage = { readonly fetchedAt: number; readonly items: readonly JobPosting[] };

const pageKey = (page: number): string => `${JOB_ALIO_CACHE_KEY}?p=${page}`;

async function readPage(page: number, nowMs: number): Promise<StoredPage | null> {
  const hit = await readEdgeCache(pageKey(page), nowMs);
  if (!hit) return null;
  try {
    const { fetchedAt, items } = JSON.parse(hit.body) as Partial<StoredPage>;
    return typeof fetchedAt === "number" && Array.isArray(items) ? { fetchedAt, items } : null;
  } catch {
    return null;
  }
}

/** 한 쪽을 새로 받아 캐시에 넣는다. 오류·제한 시간·형식 불일치는 던지지 않고 null로 돌려준다. */
async function refreshPage(
  key: string,
  page: number,
  fetchFn: typeof fetch,
  nowMs: number,
  jev: JevConfig | null,
  timeoutMs: number,
): Promise<readonly JobPosting[] | null> {
  try {
    // Cloudflare의 캐시에 맡기지 않는다. 원본에 못 닿으면 옛 사본을 새것처럼 준다(kosaf.ts)
    const response = await fetchFn(jobAlioUrl(key, page, JOB_ALIO_PAGE_SIZE), { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) return null;
    const json: unknown = await response.json();
    const parsedItems = parseJobAlioResponse(json, todayKst(nowMs));
    if (!parsedItems) return null;
    // 새로 받은 공고만 Jev가 직무를 고른다(캐시에 같이 넣으니 화면을 열 때마다 묻지 않는다)
    const items = await classifyJobsWithJev(parsedItems, jev, fetchFn);
    const stored: StoredPage = { fetchedAt: nowMs, items };
    await writeEdgeCache(pageKey(page), JSON.stringify(stored), JOB_ALIO_KEEP_SEC, "application/json; charset=utf-8", nowMs);
    return items;
  } catch {
    return null;
  }
}

/** 정한 시간 안에 끝나지 않으면 "late". 하던 일은 멈추지 않는다 */
async function within<T>(work: Promise<T>, ms: number): Promise<T | "late"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), ms);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 잡알리오 공고 한 쪽을 돌려준다. 받은 지 오래됐는지에 따라 그대로 쓰거나, 먼저 보여 주고 뒤에서 새로 받거나, 새로 받을 때까지 기다린다.
 * runLater가 없으면 지난 목록이 있을 때 새로 받지 않는다(AI 추천은 화면에 보인 목록을 그대로 쓴다).
 */
export async function fetchJobAlio(
  serviceKey: string | undefined,
  fetchFn: typeof fetch = fetch,
  nowMs: number = Date.now(),
  jev: JevConfig | null = null,
  page = 1,
  runLater?: RunLater,
): Promise<JobAlioOutcome> {
  const key = serviceKey?.trim();
  if (!key) return { status: "not_configured" };

  const stored = await readPage(page, nowMs);
  if (stored) {
    const ageMs = nowMs - stored.fetchedAt;
    if (ageMs < JOB_ALIO_FRESH_MS) return { status: "ok", ...stored };
    if (!runLater || ageMs < JOB_ALIO_SHOW_FIRST_MS) {
      runLater?.(refreshPage(key, page, fetchFn, nowMs, jev, JOB_ALIO_BACKGROUND_TIMEOUT_MS));
      return { status: "ok", ...stored, stale: true };
    }
  }

  // 화면은 8초까지만 기다리지만, 받던 것은 뒤에서 끝까지 받는다. 그래야 느린 날에도 다음 사람은 바로 본다
  const work = refreshPage(key, page, fetchFn, nowMs, jev, runLater ? JOB_ALIO_BACKGROUND_TIMEOUT_MS : JOB_ALIO_TIMEOUT_MS);
  const done = runLater ? await within(work, JOB_ALIO_TIMEOUT_MS) : await work;
  if (done === "late") runLater?.(work);
  const items = done === "late" ? null : done;
  if (items) return { status: "ok", items, fetchedAt: nowMs };
  return stored ? { status: "ok", ...stored, stale: true } : { status: "unavailable" };
}
