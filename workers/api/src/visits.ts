import {
  GA_REALTIME_REPORT,
  GA_REPORT_BATCHES,
  gaServiceAccountSchema,
  gaTokenSchema,
  readVisitStats,
  VISIT_DAYS,
  visitStatsSchema,
  type VisitStats,
} from "@kgu/shared";

import { kstDateStr } from "./ai-budget.ts";
import { readEdgeCache, writeEdgeCache } from "./guard.ts";

/**
 * 방문 통계: Google Analytics 4를 읽기 전용 서비스 계정으로 불러 개발자 화면(/dev)에 합계만 준다.
 * - 인증: https://developers.google.com/identity/protocols/oauth2/service-account#httprest
 * - 보고서: https://developers.google.com/analytics/devguides/reporting/data/v1/rest
 * 키(GA4_SERVICE_ACCOUNT_KEY)는 Workers 시크릿에만 두고 응답·오류 문구에 넣지 않는다.
 */

export type VisitsEnv = {
  /** GA4 속성 번호(비밀 아님) */
  readonly GA4_PROPERTY_ID?: string;
  /** 서비스 계정 키 파일(JSON) 내용 전체 */
  readonly GA4_SERVICE_ACCOUNT_KEY?: string;
};

export type VisitsOutcome =
  | { readonly status: "ok"; readonly stats: VisitStats }
  | { readonly status: "off" }
  /** bad_key: 키가 틀리거나 지워짐 · denied: 속성을 볼 권한이 없거나 Data API가 꺼짐 · failed: 그 밖 */
  | { readonly status: "bad_key" | "denied" | "failed" };

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const DATA_API = "https://analyticsdata.googleapis.com/v1beta";
const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const TIMEOUT_MS = 10_000;
const DAY_MS = 86_400_000;
const CACHE_KEY = "https://cache.jangak.internal/owner/visits";
/** 새로고침을 거듭 눌러도 구글을 1분에 한 번만 부른다. */
const CACHE_TTL_SEC = 60;

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** 서비스 계정 키로 서명한 1시간짜리 요청서(JWT). 구글이 이것을 접속 토큰으로 바꿔 준다. */
async function signAssertion(email: string, privateKey: string, nowMs: number): Promise<string> {
  const encoder = new TextEncoder();
  const issuedAt = Math.floor(nowMs / 1000);
  const part = (value: object) => base64Url(encoder.encode(JSON.stringify(value)));
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({
    iss: email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: issuedAt,
    exp: issuedAt + 3600,
  })}`;
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const der = Uint8Array.from(atob(privateKey.replace(/-----[^-]+-----|\s/g, "")), (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, algorithm, false, ["sign"]);
  const signature = await crypto.subtle.sign(algorithm.name, key, encoder.encode(unsigned));
  return `${unsigned}.${base64Url(new Uint8Array(signature))}`;
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function fetchFromGoogle(
  propertyId: string,
  rawKey: string,
  fetchFn: typeof fetch,
  nowMs: number,
): Promise<VisitsOutcome> {
  const account = gaServiceAccountSchema.safeParse(parseJson(rawKey));
  if (!account.success) return { status: "bad_key" };
  let assertion: string;
  try {
    assertion = await signAssertion(account.data.client_email, account.data.private_key, nowMs);
  } catch {
    return { status: "bad_key" };
  }

  const tokenResponse = await fetchFn(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // 키를 지웠거나 서비스 계정을 없앴으면 400·401이 온다
  if (tokenResponse.status === 400 || tokenResponse.status === 401) return { status: "bad_key" };
  const token = gaTokenSchema.safeParse(tokenResponse.ok ? await tokenResponse.json() : null);
  if (!token.success) return { status: "failed" };

  const report = (method: string, body: object) =>
    fetchFn(`${DATA_API}/properties/${propertyId}:${method}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token.data.access_token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  const responses = await Promise.all([
    report("runRealtimeReport", GA_REALTIME_REPORT),
    ...GA_REPORT_BATCHES.map((requests) => report("batchRunReports", { requests })),
  ]);
  if (responses.some((response) => response.status === 403)) return { status: "denied" };
  if (responses.some((response) => !response.ok)) return { status: "failed" };
  const [realtime, ...batches] = await Promise.all(responses.map((response) => response.json()));
  const dates = Array.from({ length: VISIT_DAYS }, (_, i) => kstDateStr(nowMs - (VISIT_DAYS - 1 - i) * DAY_MS));
  const stats = readVisitStats(batches, realtime, dates);
  return stats ? { status: "ok", stats } : { status: "failed" };
}

export async function fetchVisitStats(
  env: VisitsEnv,
  fetchFn: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<VisitsOutcome> {
  const propertyId = env.GA4_PROPERTY_ID?.trim() ?? "";
  const rawKey = env.GA4_SERVICE_ACCOUNT_KEY?.trim() ?? "";
  if (!rawKey || !/^\d+$/.test(propertyId)) return { status: "off" };

  const cached = await readEdgeCache(CACHE_KEY, nowMs);
  const saved = cached ? visitStatsSchema.safeParse(parseJson(cached.body)) : null;
  if (saved?.success) return { status: "ok", stats: saved.data };

  const outcome = await fetchFromGoogle(propertyId, rawKey, fetchFn, nowMs).catch(
    (): VisitsOutcome => ({ status: "failed" }),
  );
  if (outcome.status === "ok") {
    await writeEdgeCache(CACHE_KEY, JSON.stringify(outcome.stats), CACHE_TTL_SEC, "application/json; charset=utf-8", nowMs);
  }
  return outcome;
}
