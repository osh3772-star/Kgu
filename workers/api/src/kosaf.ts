import {
  findLatestKosafPath,
  KOSAF_SPEC_URL,
  kosafDataUrl,
  toKosafList,
  type KosafList,
} from "@kgu/shared";

/**
 * GET /api/kosaf: 한국장학재단 공공데이터(대학생 학자금지원정보) 중계.
 * 예전에는 따로 있던 team03-app 워커가 맡았는데, 사이트를 하나로 묶으려고 kgu-api로 옮겼다.
 * 공공데이터포털 키(DATA_GO_KR_KEY)는 Workers 시크릿에만 두고, 응답에는 키를 넣지 않는다.
 */

const KST_MS = 9 * 60 * 60 * 1000;

export type KosafOutcome =
  | { readonly status: "ok"; readonly list: KosafList }
  | { readonly status: "not_configured" }
  | { readonly status: "failed" };

export function todayKst(nowMs: number): string {
  return new Date(nowMs + KST_MS).toISOString().slice(0, 10);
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
    const specResponse = await fetchFn(KOSAF_SPEC_URL, { cf: { cacheTtl: 86400, cacheEverything: true } });
    if (!specResponse.ok) return { status: "failed" };
    const latest = findLatestKosafPath(await specResponse.json());
    if (!latest) return { status: "failed" };
    const dataResponse = await fetchFn(kosafDataUrl(latest.path, key, todayKst(nowMs)), {
      cf: { cacheTtl: 3600, cacheEverything: true },
    });
    if (!dataResponse.ok) return { status: "failed" };
    const list = toKosafList(await dataResponse.json(), latest.date);
    return list ? { status: "ok", list } : { status: "failed" };
  } catch {
    return { status: "failed" };
  }
}
