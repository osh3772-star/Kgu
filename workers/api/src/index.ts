import {
  buildIcs,
  draftPatchSchema,
  explainRequestSchema,
  type ExportEvent,
} from "@kgu/shared";

import { runScheduledCrawl } from "./cron.ts";
import { verifyAdminRequest, verifySupabaseUser } from "./explain.ts";
import { extractWithGeminiOrFallback, validateExtractRequest } from "./extract.ts";
import { explainScholarshipWithGemini, readGeminiConfig } from "./gemini.ts";
import {
  checkRateLimit,
  corsHeadersFor,
  deleteEdgeCache,
  isRobotsBlockedHost,
  isSafePublicHttpUrl,
  readClientIp,
  readEdgeCache,
  resetCachesForTests,
  resetRateLimitsForTests,
  sha256Hex,
  writeEdgeCache,
} from "./guard.ts";
import { checkDraftWithJev, readJevConfig } from "./jev.ts";
import { fetchKosaf } from "./kosaf.ts";
import {
  createScheduleStore,
  extractHashOf,
  REJECT_REASON_MAX,
  resetDemoStoreForTests,
  StoreError,
  type ScheduleStore,
} from "./store.ts";

export { resetCachesForTests, resetDemoStoreForTests, resetRateLimitsForTests };

export interface Env {
  AI_API_KEY?: string;
  AI_MODEL_ID?: string;
  /** 기본 모델이 계속 실패할 때 넘길 상위 모델. "none"이면 넘기지 않는다. */
  AI_FALLBACK_MODEL_ID?: string;
  FIRECRAWL_API_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  /** 쉼표로 구분된 허용 웹 출처 목록(예: https://team03-app.team03click.workers.dev). */
  ALLOWED_ORIGIN?: string;
  /** "true"일 때만 메모리 데모 저장소 허용(로컬 개발·단위 테스트 전용). */
  ALLOW_DEMO_STORE?: string;
  /** 배치/CLI용 관리자 비밀 키(선택). 웹 관리자는 Supabase JWT + public.admins로 인증한다. */
  ADMIN_API_TOKEN?: string;
  /** 공공데이터포털 일반 인증키(한국장학재단 학자금지원정보). 없으면 GET /api/kosaf는 503. */
  DATA_GO_KR_KEY?: string;
  /** TypeSafe Jev(판정형 AI) 키. 없으면 추출 초안 재확인(판정)을 건너뛴다. wrangler secret으로만 넣는다. */
  JEV_API_KEY?: string;
  /** Jev 모델 버전(기본 jev-1.16.0). jev-로 시작해야 한다. */
  JEV_MODEL_ID?: string;
}

const SCHEDULES_CACHE_KEY = "https://cache.jangak.internal/api/schedules/verified";
const SCHEDULES_CACHE_TTL_SEC = 60;
const EXPLAIN_CACHE_TTL_SEC = 24 * 60 * 60;
const FIRECRAWL_TIMEOUT_MS = 10_000;
const MAX_EXPLAIN_BODY_BYTES = 32 * 1024;

/** 모든 JSON 응답에 공통으로 붙이는 헤더. */
const JSON_HEADERS: Record<string, string> = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(), geolocation=(), microphone=()",
};

/** ISO 시각을 한국 날짜(YYYY-MM-DD)로. 읽을 수 없으면 null */
function kstDate(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
}

/** ISO 시각을 한국 시간(HH:MM)으로. 읽을 수 없으면 null */
function kstTime(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Date(ms + 9 * 3_600_000).toISOString().slice(11, 16);
}

/** 검수 완료 일정을 구독용 종일 일정으로 바꾼다. 날짜가 하나도 없는 일정(상시)은 뺀다. */
export function schedulesToExportEvents(
  schedules: readonly {
    id: string;
    title: string;
    startsAt: string | null;
    endsAt: string | null;
    sourceUrl: string;
  }[],
): ExportEvent[] {
  return schedules.flatMap((schedule) => {
    const start = kstDate(schedule.startsAt);
    const end = kstDate(schedule.endsAt);
    const first = start ?? end;
    if (!first) return [];
    const endTimeKst = kstTime(schedule.endsAt);
    return [
      {
        uid: `${schedule.id}@jangak`,
        title: start ? schedule.title : `[마감] ${schedule.title}`,
        start: first,
        end,
        description: "장학닷컴에서 검수한 일정이에요. 신청 전에 원문 공고를 꼭 확인하세요.",
        url: schedule.sourceUrl,
        ...(endTimeKst && endTimeKst !== "00:00" ? { endTimeKst } : {}),
      },
    ];
  });
}

function jsonResponse(
  body: unknown,
  status = 200,
  headers?: Record<string, string>,
): Response {
  return Response.json(body, {
    status,
    headers: { ...JSON_HEADERS, ...headers },
  });
}

function rateLimitedResponse(retryAfterSec: number, cors: Record<string, string>): Response {
  return jsonResponse(
    {
      error: "rate_limited",
      message: "요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.",
    },
    429,
    { ...cors, "retry-after": String(retryAfterSec) },
  );
}

function enforcePublicLimit(request: Request, bucket: string, cors: Record<string, string>): Response | null {
  const decision = checkRateLimit(`pub:${bucket}:${readClientIp(request)}`, 60, 60_000);
  return decision.ok ? null : rateLimitedResponse(decision.retryAfterSec, cors);
}

function requireStore(
  env: Env,
  cors: Record<string, string>,
): { readonly ok: true; readonly store: ScheduleStore } | { readonly ok: false; readonly response: Response } {
  const store = createScheduleStore(env);
  if (!store) {
    return {
      ok: false,
      response: jsonResponse(
        {
          error: "store_not_configured",
          message: "일정 저장소(Supabase)가 설정되지 않았어요. 관리자에게 문의해 주세요.",
        },
        503,
        cors,
      ),
    };
  }
  return { ok: true, store };
}

async function requireAdmin(
  request: Request,
  env: Env,
  cors: Record<string, string>,
): Promise<
  | { readonly ok: true; readonly userId: string | null }
  | { readonly ok: false; readonly response: Response }
> {
  const result = await verifyAdminRequest(request, env, fetch);
  if (!result.ok) {
    return {
      ok: false,
      response: jsonResponse(
        { error: result.error, message: result.message },
        result.status,
        {
          ...cors,
          ...(result.status === 401 ? { "www-authenticate": 'Bearer realm="kgu-admin"' } : {}),
        },
      ),
    };
  }
  return { ok: true, userId: result.userId };
}

async function fetchMarkdownViaFirecrawl(
  sourceUrl: string,
  apiKey: string,
): Promise<string | null> {
  if (isRobotsBlockedHost(sourceUrl) || !isSafePublicHttpUrl(sourceUrl)) {
    return null;
  }
  try {
    const response = await fetch("https://api.firecrawl.dev/v1/scrape", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        url: sourceUrl,
        formats: ["markdown"],
        onlyMainContent: true,
      }),
      signal: AbortSignal.timeout(FIRECRAWL_TIMEOUT_MS),
    });
    if (!response.ok) {
      return null;
    }
    const payload: unknown = await response.json();
    if (
      typeof payload === "object" &&
      payload !== null &&
      "data" in payload &&
      typeof (payload as { data?: unknown }).data === "object" &&
      (payload as { data?: unknown }).data !== null
    ) {
      const md = (payload as { data: { markdown?: unknown } }).data.markdown;
      return typeof md === "string" && md.trim().length >= 10
        ? md.trim().slice(0, 15000)
        : null;
    }
    return null;
  } catch {
    return null;
  }
}

/** 저장소 실패를 응답으로 바꾼다. 내부 오류 내용은 밖으로 내보내지 않는다. */
function storeFailure(error: unknown, cors: Record<string, string>): Response {
  const rejected = error instanceof StoreError && error.rejected;
  if (rejected) {
    return jsonResponse(
      {
        error: "draft_rejected",
        message: "DB가 이 초안을 받아들이지 않았어요. 날짜 순서나 원문 주소를 확인해 주세요.",
      },
      422,
      cors,
    );
  }
  return jsonResponse(
    {
      error: "store_unavailable",
      message: "일정 저장소에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
    },
    502,
    cors,
  );
}

async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

/** 로그인한 학생에게 장학금 하나를 쉬운 말로 설명해 준다(24시간 서버 캐시 + 유저당 레이트 리밋). */
async function handleExplain(
  request: Request,
  env: Env,
  cors: Record<string, string>,
  fetchFn: typeof fetch,
): Promise<Response> {
  const fail = (status: number, error: string, message: string) =>
    jsonResponse({ status: "error", error, message }, status, cors);

  const auth = await verifySupabaseUser(request, env, fetchFn);
  if (!auth.ok) {
    return fail(auth.status, auth.error, auth.message);
  }

  const perMin = checkRateLimit(`explain:min:${auth.userId}`, 10, 60_000);
  if (!perMin.ok) {
    return rateLimitedResponse(perMin.retryAfterSec, cors);
  }
  const perHour = checkRateLimit(`explain:hr:${auth.userId}`, 60, 3_600_000);
  if (!perHour.ok) {
    return rateLimitedResponse(perHour.retryAfterSec, cors);
  }

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_EXPLAIN_BODY_BYTES) {
    return fail(413, "too_large", "보낸 내용이 너무 길어요.");
  }
  const raw = await request.text().catch(() => "");
  if (raw.length > MAX_EXPLAIN_BODY_BYTES) {
    return fail(413, "too_large", "보낸 내용이 너무 길어요.");
  }
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    body = null;
  }
  const parsed = explainRequestSchema.safeParse(body);
  if (!parsed.success) {
    return fail(400, "invalid_request", "장학금 정보 형식이 올바르지 않아요.");
  }

  const cacheKey = `https://cache.jangak.internal/explain/${await sha256Hex(JSON.stringify(parsed.data))}`;
  const cached = await readEdgeCache(cacheKey);
  if (cached) {
    try {
      const hit = JSON.parse(cached.body) as { model: string; explanation: unknown };
      return jsonResponse(
        { status: "ok", model: hit.model, explanation: hit.explanation, cached: true },
        200,
        cors,
      );
    } catch {
      // 손상된 캐시는 무시하고 새로 생성한다.
    }
  }

  const config = readGeminiConfig(env);
  if (!config) {
    return fail(503, "ai_not_configured", "AI 설명을 아직 쓸 수 없어요(관리자 설정 전).");
  }

  const result = await explainScholarshipWithGemini(parsed.data, config, fetchFn);
  if (result.status === "failed") {
    return jsonResponse(
      {
        status: "error",
        error: "ai_failed",
        message: "AI 설명을 만들지 못했어요. 잠시 뒤 다시 해 주세요.",
        reason: result.reason,
      },
      502,
      cors,
    );
  }

  const payload = { status: "ok", model: result.model, explanation: result.explanation };
  await writeEdgeCache(cacheKey, JSON.stringify({ model: result.model, explanation: result.explanation }), EXPLAIN_CACHE_TTL_SEC);
  return jsonResponse(payload, 200, cors);
}

export default {
  async fetch(
    request: Request,
    env: Env,
    _ctx: ExecutionContext,
  ): Promise<Response> {
    const { pathname } = new URL(request.url);
    const cors = corsHeadersFor(request, env);

    if (pathname === "/health") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          allow: "GET",
        });
      }
      return jsonResponse({ status: "ok", service: "kgu-api" });
    }

    if (pathname.startsWith("/api/") && request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: { ...JSON_HEADERS, ...cors },
      });
    }

    if (pathname === "/api/extract") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "POST",
        });
      }

      const admin = await requireAdmin(request, env, cors);
      if (!admin.ok) return admin.response;

      const limit = checkRateLimit(`extract:${admin.userId ?? "token"}`, 15, 60_000);
      if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec, cors);

      const storeCheck = requireStore(env, cors);
      if (!storeCheck.ok) return storeCheck.response;
      const store = storeCheck.store;

      const rawBody = await readJsonBody(request);
      let candidateBody = rawBody;

      if (
        typeof rawBody === "object" &&
        rawBody !== null &&
        !(
          "rawText" in rawBody &&
          typeof (rawBody as { rawText?: unknown }).rawText === "string" &&
          (rawBody as { rawText: string }).rawText.trim().length >= 10
        ) &&
        "sourceUrl" in rawBody &&
        typeof (rawBody as { sourceUrl?: unknown }).sourceUrl === "string" &&
        env.FIRECRAWL_API_KEY?.trim()
      ) {
        const urlStr = (rawBody as { sourceUrl: string }).sourceUrl.trim();
        if (isRobotsBlockedHost(urlStr)) {
          return jsonResponse(
            {
              error: "robots_blocked",
              message:
                "경기대 사이트는 robots.txt 정책을 존중해 자동 수집하지 않아요. 공지 본문을 직접 붙여 넣어 주세요.",
            },
            400,
            cors,
          );
        }
        if (!isSafePublicHttpUrl(urlStr)) {
          return jsonResponse(
            {
              error: "invalid_source_url",
              message: "내부 주소나 허용되지 않은 주소는 수집할 수 없어요.",
            },
            400,
            cors,
          );
        }
        const scraped = await fetchMarkdownViaFirecrawl(urlStr, env.FIRECRAWL_API_KEY.trim());
        if (scraped) {
          candidateBody = { ...(rawBody as Record<string, unknown>), rawText: scraped };
        }
      }

      const validated = validateExtractRequest(candidateBody);
      if (!validated.ok) {
        return jsonResponse(
          { error: "invalid_request", message: validated.error },
          400,
          cors,
        );
      }

      const extractHash = await extractHashOf(validated.data.sourceUrl, validated.data.rawText);
      let existing;
      try {
        existing = await store.findByExtractHash(extractHash);
      } catch (error) {
        return storeFailure(error, cors);
      }
      if (existing) {
        return jsonResponse(
          {
            engine: "duplicate",
            model: null,
            needsReview: existing.status === "draft",
            duplicate: true,
            draft: existing,
          },
          200,
          cors,
        );
      }

      const result = await extractWithGeminiOrFallback(validated.data, {
        apiKey: env.AI_API_KEY,
        modelId: env.AI_MODEL_ID,
        fallbackModelId: env.AI_FALLBACK_MODEL_ID,
      });

      const jev = await checkDraftWithJev(
        {
          title: result.draft.title,
          startsAt: result.draft.startsAt,
          endsAt: result.draft.endsAt,
          amount: result.draft.amount,
          grades: result.draft.target.grades,
          eligibility: result.draft.eligibility,
        },
        validated.data.rawText,
        readJevConfig(env),
      );
      const draftToSave =
        jev.status === "ok" ? { ...result.draft, aiCheck: jev.check } : result.draft;

      let created;
      try {
        created = await store.addDraft(draftToSave, extractHash);
      } catch (error) {
        return storeFailure(error, cors);
      }

      return jsonResponse(
        {
          engine: result.engine,
          model: result.model,
          needsReview: result.engine === "needs_review" || (jev.status === "ok" && jev.check.flagged),
          decision: jev.status === "ok" ? { status: "ok", flagged: jev.check.flagged } : jev,
          draft: created,
        },
        200,
        cors,
      );
    }

    if (pathname === "/api/explain") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "POST",
        });
      }
      return handleExplain(request, env, cors, fetch);
    }

    if (pathname === "/api/kosaf") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "GET",
        });
      }
      const blocked = enforcePublicLimit(request, "kosaf", cors);
      if (blocked) return blocked;

      const outcome = await fetchKosaf(env.DATA_GO_KR_KEY, fetch, Date.now());
      if (outcome.status === "not_configured") {
        return jsonResponse(
          { error: "kosaf_not_configured", message: "공공데이터 키가 아직 없어요(관리자 설정 전)." },
          503,
          cors,
        );
      }
      if (outcome.status === "failed") {
        return jsonResponse(
          { error: "kosaf_failed", message: "한국장학재단 공공데이터를 불러오지 못했어요. 잠시 뒤 다시 해 주세요." },
          502,
          cors,
        );
      }
      return jsonResponse(outcome.list, 200, {
        ...cors,
        "cache-control": outcome.list.stale ? "public, max-age=120" : "public, max-age=600",
        ...(outcome.list.stale ? { "x-kosaf-stale": "1" } : {}),
      });
    }

    if (pathname === "/api/calendar.ics") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "GET" });
      }
      const blocked = enforcePublicLimit(request, "ics", cors);
      if (blocked) return blocked;

      const storeCheck = requireStore(env, cors);
      if (!storeCheck.ok) return storeCheck.response;

      let verified;
      try {
        verified = await storeCheck.store.list("verified");
      } catch (error) {
        return storeFailure(error, cors);
      }
      const ics = buildIcs({
        name: "장학닷컴 장학금 일정",
        events: schedulesToExportEvents(verified),
        nowMs: Date.now(),
      });
      return new Response(ics, {
        status: 200,
        headers: {
          ...cors,
          "content-type": "text/calendar; charset=utf-8",
          "content-disposition": 'inline; filename="jangak-calendar.ics"',
          "cache-control": "public, max-age=1800",
          "x-content-type-options": "nosniff",
        },
      });
    }

    if (pathname === "/api/schedules") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "GET",
        });
      }
      const blocked = enforcePublicLimit(request, "schedules", cors);
      if (blocked) return blocked;

      const storeCheck = requireStore(env, cors);
      if (!storeCheck.ok) return storeCheck.response;

      const cached = await readEdgeCache(SCHEDULES_CACHE_KEY);
      if (cached) {
        return new Response(cached.body, {
          status: 200,
          headers: {
            ...JSON_HEADERS,
            ...cors,
            "cache-control": `public, max-age=${SCHEDULES_CACHE_TTL_SEC}, stale-while-revalidate=300`,
            "x-cache": "HIT",
          },
        });
      }

      let verified;
      try {
        verified = await storeCheck.store.list("verified");
      } catch (error) {
        return storeFailure(error, cors);
      }
      const bodyText = JSON.stringify({ schedules: verified, count: verified.length });
      await writeEdgeCache(SCHEDULES_CACHE_KEY, bodyText, SCHEDULES_CACHE_TTL_SEC);
      return new Response(bodyText, {
        status: 200,
        headers: {
          ...JSON_HEADERS,
          ...cors,
          "cache-control": `public, max-age=${SCHEDULES_CACHE_TTL_SEC}, stale-while-revalidate=300`,
          "x-cache": "MISS",
        },
      });
    }

    if (pathname === "/api/admin/drafts") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "GET",
        });
      }

      const admin = await requireAdmin(request, env, cors);
      if (!admin.ok) return admin.response;

      const storeCheck = requireStore(env, cors);
      if (!storeCheck.ok) return storeCheck.response;

      let drafts;
      try {
        drafts = await storeCheck.store.list("draft");
      } catch (error) {
        return storeFailure(error, cors);
      }
      drafts = [...drafts].sort(
        (a, b) => Number(b.aiCheck?.flagged === true) - Number(a.aiCheck?.flagged === true),
      );
      return jsonResponse({ drafts, count: drafts.length }, 200, cors);
    }

    const patchMatch = pathname.match(/^\/api\/admin\/drafts\/([^/]+)$/);
    if (patchMatch) {
      if (request.method !== "PATCH") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "PATCH",
        });
      }

      const admin = await requireAdmin(request, env, cors);
      if (!admin.ok) return admin.response;

      const storeCheck = requireStore(env, cors);
      if (!storeCheck.ok) return storeCheck.response;

      const rawBody = await readJsonBody(request);
      const parsed = draftPatchSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonResponse(
          { error: "invalid_request", message: "수정할 초안 값의 형식이 올바르지 않아요." },
          400,
          cors,
        );
      }

      let item;
      try {
        item = await storeCheck.store.updateDraft(patchMatch[1] ?? "", parsed.data);
      } catch (error) {
        return storeFailure(error, cors);
      }
      if (!item) {
        return jsonResponse({ error: "not_found" }, 404, cors);
      }
      await deleteEdgeCache(SCHEDULES_CACHE_KEY);
      return jsonResponse({ schedule: item }, 200, cors);
    }

    const approveMatch = pathname.match(/^\/api\/admin\/drafts\/([^/]+)\/approve$/);
    if (approveMatch) {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "POST",
        });
      }

      const admin = await requireAdmin(request, env, cors);
      if (!admin.ok) return admin.response;

      const storeCheck = requireStore(env, cors);
      if (!storeCheck.ok) return storeCheck.response;

      let item;
      try {
        item = await storeCheck.store.approve(approveMatch[1] ?? "", admin.userId);
      } catch (error) {
        return storeFailure(error, cors);
      }
      if (!item) {
        return jsonResponse({ error: "not_found" }, 404, cors);
      }
      await deleteEdgeCache(SCHEDULES_CACHE_KEY);
      return jsonResponse({ schedule: item }, 200, cors);
    }

    const rejectMatch = pathname.match(/^\/api\/admin\/drafts\/([^/]+)\/reject$/);
    if (rejectMatch) {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "POST",
        });
      }

      const admin = await requireAdmin(request, env, cors);
      if (!admin.ok) return admin.response;

      const storeCheck = requireStore(env, cors);
      if (!storeCheck.ok) return storeCheck.response;

      const body = await readJsonBody(request);
      const rawReason =
        typeof body === "object" && body !== null && "reason" in body
          ? (body as { reason?: unknown }).reason
          : undefined;
      const reason = typeof rawReason === "string" ? rawReason.trim() : "";
      if (!reason || reason.length > REJECT_REASON_MAX) {
        return jsonResponse(
          {
            error: "reason_required",
            message: `반려 사유를 1~${REJECT_REASON_MAX}자로 적어 주세요.`,
          },
          400,
          cors,
        );
      }

      let item;
      try {
        item = await storeCheck.store.reject(rejectMatch[1] ?? "", reason);
      } catch (error) {
        return storeFailure(error, cors);
      }
      if (!item) {
        return jsonResponse({ error: "not_found" }, 404, cors);
      }
      await deleteEdgeCache(SCHEDULES_CACHE_KEY);
      return jsonResponse({ schedule: item }, 200, cors);
    }

    return jsonResponse({ error: "not_found" }, 404);
  },

  async scheduled(
    _controller: ScheduledController,
    env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    await runScheduledCrawl(env, fetch, Date.now());
  },
} satisfies ExportedHandler<Env>;
