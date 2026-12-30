import {
  normalizeYouthPolicyRaw,
  YOUTH_POLICY_API_BASE,
  youthPolicyApiResponseSchema,
  youthPolicyRowsSchema,
  youthPolicyRowToModel,
  youthPolicyToDbRow,
  type YouthPolicy,
  type YouthPolicyListResponse,
  type YouthPolicyRow,
} from "@kgu/shared";

import { todayKst } from "./kosaf.ts";
import { readSupabaseRestConfig, type StoreEnv } from "./store.ts";

/**
 * 온통청년 청년정책API(국무조정실·한국고용정보원) 수집·DB 동기화·조회 모듈.
 * - API 키(YOUTH_POLICY_API_KEY)는 Workers 시크릿에만 두고 응답·로그에 절대 노출하지 않는다.
 * - 간헐적 500 응답에 대비해 요청 간 500ms 딜레이 + 최대 3회 재시도를 적용한다.
 * - 만료(endDate < todayKst) 정책은 적재하지 않고, 끝났거나 며칠째 원본에 없는 정책은 DB에서 지운다.
 * - 하루에 다 못 받을 만큼 많으면 쪽을 나눠 날마다 다음 묶음을 받는다(rotate).
 */

export type YouthPolicyEnv = StoreEnv & {
  YOUTH_POLICY_API_KEY?: string;
};

export type YouthSyncOptions = {
  readonly startPage?: number;
  /** 날마다 하나씩 커지는 수. 전체를 maxPages씩 나눠 그날의 묶음부터 받는다. startPage 대신 쓴다 */
  readonly rotate?: number;
  readonly maxPages?: number;
  readonly pageSize?: number;
  readonly delayMs?: number;
  readonly nowMs?: number;
  readonly sleepFn?: (ms: number) => Promise<void>;
};

export type YouthSyncResult = {
  readonly status: "ok" | "not_configured" | "failed";
  readonly totalCount: number;
  readonly totalPages: number;
  readonly startPage: number;
  readonly endPage: number;
  readonly nextPage: number | null;
  readonly fetched: number;
  readonly activeUpserted: number;
  readonly skippedExpired: number;
  readonly failedPages: readonly number[];
  readonly syncedAt: string;
};

export type YouthListQuery = {
  /** 시·도 이름. 있으면 그 지역과 전국 정책만 받는다. 없으면 전국 정책을 먼저 채우고 나머지를 마감순으로 채운다 */
  readonly region?: string;
  readonly category?: string;
  readonly limit?: number;
};

export const YOUTH_POLICIES_CACHE_KEY = "https://cache.jangak.internal/api/youth-policies";
export const YOUTH_POLICIES_CACHE_TTL_SEC = 600;

const API_TIMEOUT_MS = 10_000;
const DB_TIMEOUT_MS = 10_000;
const UPSERT_CHUNK_SIZE = 250;
const DEFAULT_PAGE_SIZE = 100;
const DEFAULT_DELAY_MS = 500;
const MAX_ATTEMPTS = 3;
/** 이만큼 원본에 다시 나오지 않으면 없어진 정책으로 본다. 묶음을 나눠 받느라 며칠에 한 번 확인해도 지우지 않을 만큼 둔다 */
const GONE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_LIST_LIMIT = 600;
const MAX_LIST_LIMIT = 1000;
const BOOTSTRAP_MAX_PAGES = 3;
const BOOTSTRAP_COOLDOWN_MS = 5 * 60 * 1000;
let lastBootstrapAtMs = 0;

const defaultSleep = (ms: number): Promise<void> =>
  ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));

// ── 데모(메모리) 저장소 (ALLOW_DEMO_STORE === "true" 전용) ─────────────────────

const demoPolicies = new Map<string, YouthPolicy>();

export function resetDemoYouthPoliciesForTests(): void {
  demoPolicies.clear();
  lastBootstrapAtMs = 0;
}

function allowDemo(env: YouthPolicyEnv): boolean {
  return env.ALLOW_DEMO_STORE === "true";
}

function buildYouthApiUrl(apiKey: string, pageNum: number, pageSize: number): string {
  const params = new URLSearchParams({
    apiKeyNm: apiKey,
    pageNum: String(pageNum),
    pageSize: String(pageSize),
    rtnType: "json",
  });
  return `${YOUTH_POLICY_API_BASE}?${params.toString()}`;
}

export type YouthPageFetchResult =
  | { readonly ok: true; readonly totalCount: number; readonly rawItems: readonly unknown[] }
  | { readonly ok: false; readonly status: number };

/** 온통청년 API 1페이지를 호출하고, 5xx·429·네트워크 오류 시 최대 3회 재시도한다. */
export async function fetchYouthPolicyPage(
  apiKey: string,
  pageNum: number,
  pageSize: number = DEFAULT_PAGE_SIZE,
  fetchFn: typeof fetch = fetch,
  sleepFn: (ms: number) => Promise<void> = defaultSleep,
): Promise<YouthPageFetchResult> {
  const url = buildYouthApiUrl(apiKey, pageNum, pageSize);
  let lastStatus = 0;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetchFn(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(API_TIMEOUT_MS),
      });
      lastStatus = response.status;
      if (response.ok) {
        const json: unknown = await response.json().catch(() => null);
        const parsed = youthPolicyApiResponseSchema.safeParse(json);
        if (!parsed.success) {
          return { ok: false, status: 502 };
        }
        return {
          ok: true,
          totalCount: parsed.data.result.pagging.totCount,
          rawItems: parsed.data.result.youthPolicyList,
        };
      }
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        return { ok: false, status: response.status };
      }
    } catch {
      lastStatus = 504;
    }

    if (attempt < MAX_ATTEMPTS) {
      await sleepFn(500 * attempt);
    }
  }

  return { ok: false, status: lastStatus || 502 };
}

async function upsertRowsToSupabase(
  baseUrl: string,
  serviceKey: string,
  rows: readonly YouthPolicyRow[],
  fetchFn: typeof fetch,
): Promise<boolean> {
  for (let i = 0; i < rows.length; i += UPSERT_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + UPSERT_CHUNK_SIZE);
    const res = await fetchFn(`${baseUrl}/rest/v1/youth_policies?on_conflict=plcy_no`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
        "content-type": "application/json",
        prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(chunk),
      signal: AbortSignal.timeout(DB_TIMEOUT_MS),
    });
    if (!res.ok) {
      return false;
    }
  }
  return true;
}

async function deleteStaleFromSupabase(
  baseUrl: string,
  serviceKey: string,
  cutoffIso: string,
  fetchFn: typeof fetch,
): Promise<void> {
  await fetchFn(
    `${baseUrl}/rest/v1/youth_policies?synced_at=lt.${encodeURIComponent(cutoffIso)}`,
    {
      method: "DELETE",
      headers: {
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
      },
      signal: AbortSignal.timeout(DB_TIMEOUT_MS),
    },
  ).catch(() => undefined);
}

async function deleteExpiredFromSupabase(
  baseUrl: string,
  serviceKey: string,
  today: string,
  fetchFn: typeof fetch,
): Promise<void> {
  await fetchFn(
    `${baseUrl}/rest/v1/youth_policies?end_date=lt.${encodeURIComponent(today)}`,
    {
      method: "DELETE",
      headers: {
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
      },
      signal: AbortSignal.timeout(DB_TIMEOUT_MS),
    },
  ).catch(() => undefined);
}

/** 온통청년 API를 페이지네이션 수집해 Supabase(또는 데모 저장소)에 동기화한다. */
export async function syncYouthPolicies(
  env: YouthPolicyEnv,
  fetchFn: typeof fetch = fetch,
  options: YouthSyncOptions = {},
): Promise<YouthSyncResult> {
  const nowMs = options.nowMs ?? Date.now();
  const syncedAt = new Date(nowMs).toISOString();
  const today = todayKst(nowMs);
  let startPage = Math.max(1, Math.trunc(options.startPage ?? 1));
  const maxPages = Math.min(35, Math.max(1, Math.trunc(options.maxPages ?? 22)));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(options.pageSize ?? DEFAULT_PAGE_SIZE)));
  const delayMs = Math.max(0, options.delayMs ?? DEFAULT_DELAY_MS);
  const sleepFn = options.sleepFn ?? defaultSleep;

  const apiKey = env.YOUTH_POLICY_API_KEY?.trim() ?? "";
  const rest = readSupabaseRestConfig(env);
  const useDemo = !rest && allowDemo(env);
  if (!apiKey || (!rest && !useDemo)) {
    return {
      status: "not_configured",
      totalCount: 0,
      totalPages: 0,
      startPage,
      endPage: startPage,
      nextPage: null,
      fetched: 0,
      activeUpserted: 0,
      skippedExpired: 0,
      failedPages: [],
      syncedAt,
    };
  }

  let totalCount = 0;
  let totalPages = startPage;
  let endPage = startPage;
  let fetched = 0;
  let skippedExpired = 0;
  const failedPages: number[] = [];
  const activeByNo = new Map<string, YouthPolicy>();

  if (options.rotate !== undefined) {
    const first = await fetchYouthPolicyPage(apiKey, 1, 1, fetchFn, sleepFn);
    const parts = first.ok ? Math.max(1, Math.ceil(first.totalCount / pageSize / maxPages)) : 1;
    startPage = (Math.trunc(options.rotate) % parts) * maxPages + 1;
    endPage = startPage;
    totalPages = startPage;
  }

  const targetLastPage = startPage + maxPages - 1;
  for (let page = startPage; page <= targetLastPage; page += 1) {
    if (page > startPage && delayMs > 0) {
      await sleepFn(delayMs);
    }

    const res = await fetchYouthPolicyPage(apiKey, page, pageSize, fetchFn, sleepFn);
    if (!res.ok) {
      failedPages.push(page);
      if (page === startPage) {
        return {
          status: "failed",
          totalCount: 0,
          totalPages: 0,
          startPage,
          endPage: startPage,
          nextPage: null,
          fetched: 0,
          activeUpserted: 0,
          skippedExpired: 0,
          failedPages,
          syncedAt,
        };
      }
      continue;
    }

    totalCount = res.totalCount;
    totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    endPage = page;
    fetched += res.rawItems.length;

    for (const raw of res.rawItems) {
      const normalized = normalizeYouthPolicyRaw(raw, syncedAt);
      if (!normalized) continue;
      if (normalized.endDate !== null && normalized.endDate < today) {
        skippedExpired += 1;
        continue;
      }
      activeByNo.set(normalized.plcyNo, normalized);
    }

    if (page >= totalPages || res.rawItems.length < pageSize) {
      break;
    }
  }

  const activeList = [...activeByNo.values()];
  const nextPage = endPage < totalPages ? endPage + 1 : null;

  if (useDemo) {
    for (const item of activeList) {
      demoPolicies.set(item.plcyNo, item);
    }
    if (nextPage === null) {
      for (const [id, item] of demoPolicies.entries()) {
        if (item.endDate !== null && item.endDate < today) {
          demoPolicies.delete(id);
        }
      }
    }
  } else if (rest) {
    if (activeList.length > 0) {
      const dbRows = activeList.map((item) => youthPolicyToDbRow(item, syncedAt));
      const ok = await upsertRowsToSupabase(rest.baseUrl, rest.serviceKey, dbRows, fetchFn);
      if (!ok) {
        return {
          status: "failed",
          totalCount,
          totalPages,
          startPage,
          endPage,
          nextPage,
          fetched,
          activeUpserted: 0,
          skippedExpired,
          failedPages,
          syncedAt,
        };
      }
    }
    await deleteExpiredFromSupabase(rest.baseUrl, rest.serviceKey, today, fetchFn);
    // 원본이 일시적으로 빈 쪽을 돌려준 날에는 지우지 않는다
    const asked = Math.min(maxPages, totalPages - startPage + 1) * pageSize;
    if (failedPages.length === 0 && totalCount > 0 && fetched >= Math.min(asked, totalCount) * 0.5) {
      const cutoff = new Date(nowMs - GONE_AFTER_MS).toISOString();
      await deleteStaleFromSupabase(rest.baseUrl, rest.serviceKey, cutoff, fetchFn);
    }
  }

  return {
    status: "ok",
    totalCount,
    totalPages,
    startPage,
    endPage,
    nextPage,
    fetched,
    activeUpserted: activeList.length,
    skippedExpired,
    failedPages,
    syncedAt,
  };
}

async function querySupabaseYouthPolicies(
  baseUrl: string,
  serviceKey: string,
  today: string,
  query: YouthListQuery,
  fetchFn: typeof fetch,
): Promise<YouthPolicy[] | null> {
  const limit = Math.min(MAX_LIST_LIMIT, Math.max(1, Math.trunc(query.limit ?? DEFAULT_LIST_LIMIT)));
  // 마감순으로만 자르면 연말에는 이틀 안에 끝나는 다른 지역 정책으로 다 차고, 전국·상시 정책이 하나도 오지 않는다(2026-12-30 운영에서 확인)
  // 한도를 넘으면 뒤에 둔 것부터 잘리므로, 사는 곳을 알면 그 지역 정책을 앞에 둔다
  const nationwide = { is_nationwide: "is.true" };
  const filters: readonly Readonly<Record<string, string>>[] = query.region
    ? [{ regions: `cs.${JSON.stringify([query.region])}` }, nationwide]
    : [nationwide, { is_nationwide: "is.false" }];
  const lists = await Promise.all(filters.map((filter) => readRows(filter)));
  if (lists.some((list) => list === null)) return null;
  const byNo = new Map(lists.flatMap((list) => list ?? []).map((item) => [item.plcyNo, item]));
  return [...byNo.values()].slice(0, limit);

  async function readRows(filter: Readonly<Record<string, string>>): Promise<YouthPolicy[] | null> {
    const params = new URLSearchParams({
      ...filter,
      select:
        "plcy_no,title,lclsf_nm,mclsf_nm,keywords,summary,support,min_age,max_age,age_limited,school_cd,major_cd,job_cd,earn_cnd_se_cd,earn_min_amt,earn_max_amt,extra_qual,regions,zip_codes,is_nationwide,apply_period_raw,start_date,end_date,date_source,apply_method,documents,source_url,ref_url,synced_at",
      or: `(end_date.is.null,end_date.gte.${today})`,
      order: "end_date.asc.nullslast,synced_at.desc",
      limit: String(limit),
    });

    try {
      const res = await fetchFn(`${baseUrl}/rest/v1/youth_policies?${params.toString()}`, {
        headers: {
          apikey: serviceKey,
          authorization: `Bearer ${serviceKey}`,
          accept: "application/json",
        },
        signal: AbortSignal.timeout(DB_TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const raw: unknown = await res.json().catch(() => null);
      const parsed = youthPolicyRowsSchema.safeParse(raw);
      if (!parsed.success) return null;
      return parsed.data.map(youthPolicyRowToModel);
    } catch {
      return null;
    }
  }
}

export type YouthListOutcome =
  | { readonly status: "ok"; readonly data: YouthPolicyListResponse }
  | { readonly status: "not_configured" }
  | { readonly status: "failed" };

/** 진행 중·상시 청년정책 목록을 조회한다. 테이블이 비어 있으면 최초 3페이지 부트스트랩 동기화를 수행한다. */
export async function listYouthPolicies(
  env: YouthPolicyEnv,
  query: YouthListQuery = {},
  fetchFn: typeof fetch = fetch,
  nowMs: number = Date.now(),
  sleepFn: (ms: number) => Promise<void> = defaultSleep,
): Promise<YouthListOutcome> {
  const today = todayKst(nowMs);
  const limit = Math.min(MAX_LIST_LIMIT, Math.max(1, Math.trunc(query.limit ?? DEFAULT_LIST_LIMIT)));
  const rest = readSupabaseRestConfig(env);
  const useDemo = !rest && allowDemo(env);

  if (!rest && !useDemo) {
    return { status: "not_configured" };
  }

  let items: YouthPolicy[] | null;
  if (useDemo) {
    const cat = query.category?.trim();
    items = [...demoPolicies.values()]
      .filter((item) => item.endDate === null || item.endDate >= today)
      .filter((item) => !cat || cat === "전체" || item.lclsfNm === cat)
      .filter((item) => !query.region || item.isNationwide || item.regions.includes(query.region))
      .sort((a, b) => (a.endDate ?? "9999-12-31").localeCompare(b.endDate ?? "9999-12-31"))
      .slice(0, limit);
  } else if (rest) {
    items = await querySupabaseYouthPolicies(rest.baseUrl, rest.serviceKey, today, query, fetchFn);
  } else {
    items = null;
  }

  if (items === null) {
    return { status: "failed" };
  }

  // 최초 배포 직후 빈 테이블이면 쿨다운 간격으로 빠르게 3페이지만 부트스트랩한다.
  if (
    items.length === 0 &&
    !query.category &&
    env.YOUTH_POLICY_API_KEY?.trim() &&
    (lastBootstrapAtMs === 0 || nowMs - lastBootstrapAtMs >= BOOTSTRAP_COOLDOWN_MS)
  ) {
    lastBootstrapAtMs = nowMs;
    const boot = await syncYouthPolicies(env, fetchFn, {
      startPage: 1,
      maxPages: BOOTSTRAP_MAX_PAGES,
      delayMs: DEFAULT_DELAY_MS,
      nowMs,
      sleepFn,
    });
    if (boot.status === "ok" && boot.activeUpserted > 0) {
      if (useDemo) {
        items = [...demoPolicies.values()]
          .filter((item) => item.endDate === null || item.endDate >= today)
          .sort((a, b) => (a.endDate ?? "9999-12-31").localeCompare(b.endDate ?? "9999-12-31"))
          .slice(0, limit);
      } else if (rest) {
        items =
          (await querySupabaseYouthPolicies(rest.baseUrl, rest.serviceKey, today, query, fetchFn)) ??
          [];
      }
    }
  }

  const syncedAt = items.reduce<string | null>((latest, item) => {
    if (!item.syncedAt) return latest;
    if (!latest || item.syncedAt > latest) return item.syncedAt;
    return latest;
  }, null);

  return {
    status: "ok",
    data: {
      items,
      count: items.length,
      syncedAt,
    },
  };
}
