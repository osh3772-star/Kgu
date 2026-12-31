/**
 * Workers API 보안·안정성 공통 도우미:
 * - SSRF 방어(사설/루프백/링크로컬/내부 호스트 차단) + robots.txt 보호 도메인 검사
 * - CORS 화이트리스트 (와일드카드 * 폴백 없음)
 * - 인메모리 슬라이딩 윈도우 레이트 리밋
 * - Cloudflare Cache API 우선 + 인메모리 TTL 캐시 폴백
 */

const BLOCKED_ROBOTS_HOST = (hostname: string): boolean =>
  hostname === "kyonggi.ac.kr" || hostname.endsWith(".kyonggi.ac.kr");

function isPrivateIpv4(hostname: string): boolean {
  const match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);
  const c = Number(match[3]);
  const d = Number(match[4]);
  if ([a, b, c, d].some((part) => part < 0 || part > 255)) return true;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateIpv6(hostname: string): boolean {
  const bare = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!bare.includes(":")) return false;
  return (
    bare === "::1" ||
    bare === "::" ||
    bare.startsWith("fc") ||
    bare.startsWith("fd") ||
    bare.startsWith("fe80:")
  );
}

export function isRobotsBlockedHost(rawUrl: string): boolean {
  try {
    const hostname = new URL(rawUrl).hostname.toLowerCase();
    return BLOCKED_ROBOTS_HOST(hostname);
  } catch {
    return true;
  }
}

/** SSRF 방어: 외부 공개 http(s) 주소만 허용한다. */
export function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return false;
    }
    if (isPrivateIpv4(host) || isPrivateIpv6(host)) return false;
    return true;
  } catch {
    return false;
  }
}

function isLocalDevOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
}

export function allowedOriginsFromEnv(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((item) => item.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

/** 허용 출처(ALLOWED_ORIGIN 또는 로컬 개발)인지 확인한다. */
export function isAllowedOrigin(
  request: Request,
  env: { ALLOWED_ORIGIN?: string },
): boolean {
  const origin = request.headers.get("origin")?.trim().replace(/\/+$/, "") ?? "";
  const allowed = allowedOriginsFromEnv(env.ALLOWED_ORIGIN);
  return origin !== "" && (allowed.includes(origin) || isLocalDevOrigin(origin));
}

/** 허용 출처(ALLOWED_ORIGIN 또는 로컬 개발)만 Access-Control-Allow-Origin으로 돌려준다. */
export function corsHeadersFor(
  request: Request,
  env: { ALLOWED_ORIGIN?: string },
): Record<string, string> {
  const origin = request.headers.get("origin")?.trim().replace(/\/+$/, "") ?? "";
  const ok = isAllowedOrigin(request, env);
  return {
    ...(ok ? { "access-control-allow-origin": origin } : {}),
    vary: "Origin",
    "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type, authorization",
  };
}

/** IPv6는 한 집이 주소를 수없이 바꿔 쓸 수 있어, 한 집에 주는 단위(앞 네 마디)로 센다 */
function sameHome(ip: string): string {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head = "", tail] = ip.toLowerCase().split("::");
  const front = head.split(":").filter(Boolean);
  const back = (tail ?? "").split(":").filter(Boolean);
  const groups = tail === undefined ? front : [...front, ...Array<string>(Math.max(0, 8 - front.length - back.length)).fill("0"), ...back];
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

export function readClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return sameHome(cfIp);
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return sameHome(forwarded);
  return "unknown";
}

// ── 레이트 리밋 (워커 인스턴스 내 슬라이딩 윈도우) ────────────────────────────

const rateBuckets = new Map<string, number[]>();

export type RateLimitDecision =
  | { readonly ok: true }
  | { readonly ok: false; readonly retryAfterSec: number };

const RATE_BUCKETS_MAX = 5000;

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  nowMs: number = Date.now(),
): RateLimitDecision {
  const cutoff = nowMs - windowMs;
  // 다녀간 주소가 계속 쌓여 워커 메모리를 채우지 않게, 많아지면 한 시간 넘게 조용한 것을 비운다
  if (rateBuckets.size > RATE_BUCKETS_MAX) {
    for (const [other, times] of rateBuckets) if ((times.at(-1) ?? 0) < nowMs - 3_600_000) rateBuckets.delete(other);
  }
  const hits = (rateBuckets.get(key) ?? []).filter((ts) => ts > cutoff);
  if (hits.length >= limit) {
    const oldest = hits[0] ?? nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    rateBuckets.set(key, hits);
    return { ok: false, retryAfterSec };
  }
  hits.push(nowMs);
  rateBuckets.set(key, hits);
  return { ok: true };
}

export function resetRateLimitsForTests(): void {
  rateBuckets.clear();
}

// ── 캐시 (Cloudflare Cache API 우선 + 메모리 TTL 폴백) ───────────────────────

type MemoryCacheEntry = { readonly body: string; readonly contentType: string; readonly expiresAt: number };
const memoryCache = new Map<string, MemoryCacheEntry>();
const MEMORY_CACHE_MAX = 200;

function cfDefaultCache(): Cache | null {
  try {
    const store = (globalThis as { caches?: { default?: Cache } }).caches;
    return store?.default ?? null;
  } catch {
    return null;
  }
}

export async function readEdgeCache(
  cacheKeyUrl: string,
  nowMs: number = Date.now(),
): Promise<{ readonly body: string; readonly contentType: string } | null> {
  const mem = memoryCache.get(cacheKeyUrl);
  if (mem) {
    if (mem.expiresAt > nowMs) {
      return { body: mem.body, contentType: mem.contentType };
    }
    memoryCache.delete(cacheKeyUrl);
  }
  const cache = cfDefaultCache();
  if (!cache) return null;
  try {
    const hit = await cache.match(new Request(cacheKeyUrl, { method: "GET" }));
    if (!hit) return null;
    const body = await hit.text();
    const contentType = hit.headers.get("content-type") ?? "application/json; charset=utf-8";
    return { body, contentType };
  } catch {
    return null;
  }
}

export async function writeEdgeCache(
  cacheKeyUrl: string,
  body: string,
  ttlSeconds: number,
  contentType = "application/json; charset=utf-8",
  nowMs: number = Date.now(),
): Promise<void> {
  // 오래된 것부터 비워 워커 메모리가 끝없이 늘지 않게 한다
  for (const [key, item] of memoryCache) {
    if (memoryCache.size < MEMORY_CACHE_MAX && item.expiresAt > nowMs) break;
    memoryCache.delete(key);
  }
  memoryCache.set(cacheKeyUrl, {
    body,
    contentType,
    expiresAt: nowMs + ttlSeconds * 1000,
  });
  const cache = cfDefaultCache();
  if (!cache) return;
  try {
    await cache.put(
      new Request(cacheKeyUrl, { method: "GET" }),
      new Response(body, {
        status: 200,
        headers: {
          "content-type": contentType,
          "cache-control": `public, max-age=${ttlSeconds}`,
        },
      }),
    );
  } catch {
    // 캐시 기록 실패는 요청 실패로 번지지 않게 둔다.
  }
}

export async function deleteEdgeCache(cacheKeyUrl: string): Promise<void> {
  memoryCache.delete(cacheKeyUrl);
  const cache = cfDefaultCache();
  if (!cache) return;
  try {
    await cache.delete(new Request(cacheKeyUrl, { method: "GET" }));
  } catch {
    // 무시
  }
}

export function resetCachesForTests(): void {
  memoryCache.clear();
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(a)).then((buf) => new Uint8Array(buf)),
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(b)).then((buf) => new Uint8Array(buf)),
  ]);
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return diff === 0;
}
