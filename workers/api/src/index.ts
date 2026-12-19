import { buildIcs, explainRequestSchema, type ExportEvent } from "@kgu/shared";

import { verifySupabaseUser } from "./explain.ts";
import { extractWithGeminiOrFallback, validateExtractRequest } from "./extract.ts";
import { explainScholarshipWithGemini, readGeminiConfig } from "./gemini.ts";
import { checkDraftWithJev, readJevConfig } from "./jev.ts";
import { fetchKosaf } from "./kosaf.ts";
import {
  createScheduleStore,
  extractHashOf,
  REJECT_REASON_MAX,
  resetDemoStoreForTests,
  StoreError,
} from "./store.ts";

export { resetDemoStoreForTests };

export interface Env {
  AI_API_KEY?: string;
  AI_MODEL_ID?: string;
  /** 기본 모델이 계속 실패할 때 넘길 상위 모델. "none"이면 넘기지 않는다. */
  AI_FALLBACK_MODEL_ID?: string;
  FIRECRAWL_API_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  ALLOWED_ORIGIN?: string;
  /** 관리자 API(추출·검수)용 비밀 키. wrangler secret으로만 넣는다. 없으면 관리자 API는 모두 막힌다. */
  ADMIN_API_TOKEN?: string;
  /** 공공데이터포털 일반 인증키(한국장학재단 학자금지원정보). 없으면 GET /api/kosaf는 503. */
  DATA_GO_KR_KEY?: string;
  /** TypeSafe Jev(판정형 AI) 키. 없으면 추출 초안 재확인(판정)을 건너뛴다. wrangler secret으로만 넣는다. */
  JEV_API_KEY?: string;
  /** Jev 모델 버전(기본 jev-1.16.0). jev-로 시작해야 한다. */
  JEV_MODEL_ID?: string;
}

/** 모든 JSON 응답에 공통으로 붙이는 헤더. */
const JSON_HEADERS: Record<string, string> = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(), geolocation=(), microphone=()",
};

function corsHeaders(env: Env): Record<string, string> {
  return {
    "access-control-allow-origin": env.ALLOWED_ORIGIN?.trim() || "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, authorization",
  };
}

/** ISO 시각을 한국 날짜(YYYY-MM-DD)로. 읽을 수 없으면 null */
function kstDate(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
}

/** 검수 완료 일정을 구독용 종일 일정으로 바꾼다. 날짜가 하나도 없는 일정(상시)은 뺀다. */
export function schedulesToExportEvents(
  schedules: readonly { id: string; title: string; startsAt: string | null; endsAt: string | null; sourceUrl: string }[],
): ExportEvent[] {
  return schedules.flatMap((schedule) => {
    const start = kstDate(schedule.startsAt);
    const end = kstDate(schedule.endsAt);
    const first = start ?? end;
    if (!first) return [];
    return [
      {
        uid: `${schedule.id}@jangak`,
        title: start ? schedule.title : `[마감] ${schedule.title}`,
        start: first,
        end,
        description: "장학닷컴에서 검수한 일정이에요. 신청 전에 원문 공고를 꼭 확인하세요.",
        url: schedule.sourceUrl,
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

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return new Uint8Array(digest);
}

/** 길이와 내용에 따라 걸리는 시간이 달라지지 않게 두 문자열을 비교한다. */
async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const [left, right] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return diff === 0;
}

/**
 * 관리자 API 요청을 확인한다. 통과하면 null, 막아야 하면 응답을 돌려준다.
 * ADMIN_API_TOKEN이 없으면 열어 두지 않고 503으로 막는다(실수로 공개 배포되는 것을 막기 위해).
 */
async function requireAdmin(
  request: Request,
  env: Env,
): Promise<Response | null> {
  const expected = env.ADMIN_API_TOKEN?.trim();
  if (!expected) {
    return jsonResponse(
      {
        error: "admin_auth_not_configured",
        message: "관리자 키(ADMIN_API_TOKEN)가 설정되지 않아 관리자 API를 쓸 수 없어요.",
      },
      503,
      corsHeaders(env),
    );
  }
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  const provided = match?.[1]?.trim() ?? "";
  if (!provided || !(await constantTimeEqual(provided, expected))) {
    return jsonResponse(
      { error: "unauthorized", message: "관리자 키가 필요해요." },
      401,
      { ...corsHeaders(env), "www-authenticate": 'Bearer realm="kgu-admin"' },
    );
  }
  return null;
}

function isRobotsBlockedHost(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return hostname === "kyonggi.ac.kr" || hostname.endsWith(".kyonggi.ac.kr");
  } catch {
    return true;
  }
}

async function fetchMarkdownViaFirecrawl(
  sourceUrl: string,
  apiKey: string,
): Promise<string | null> {
  if (isRobotsBlockedHost(sourceUrl)) {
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
function storeFailure(error: unknown, env: Env): Response {
  const rejected = error instanceof StoreError && error.rejected;
  if (rejected) {
    return jsonResponse(
      {
        error: "draft_rejected",
        message:
          "DB가 이 초안을 받아들이지 않았어요. 날짜 순서나 원문 주소를 확인해 주세요.",
      },
      422,
      corsHeaders(env),
    );
  }
  return jsonResponse(
    {
      error: "store_unavailable",
      message: "일정 저장소에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
    },
    502,
    corsHeaders(env),
  );
}

async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

/** AI 설명 요청 본문 최대 크기(장학금 정보 + 판정 문장이면 충분하다). */
const MAX_EXPLAIN_BODY_BYTES = 32 * 1024;

/** 로그인한 학생에게 장학금 하나를 쉬운 말로 설명해 준다(Gemini Helium). */
async function handleExplain(
  request: Request,
  env: Env,
  fetchFn: typeof fetch,
): Promise<Response> {
  const cors = corsHeaders(env);
  const fail = (status: number, error: string, message: string) =>
    jsonResponse({ status: "error", error, message }, status, cors);

  const auth = await verifySupabaseUser(request, env, fetchFn);
  if (!auth.ok) {
    return fail(auth.status, auth.error, auth.message);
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

  const config = readGeminiConfig(env);
  if (!config) {
    return fail(503, "ai_not_configured", "AI 설명을 아직 쓸 수 없어요(관리자 설정 전).");
  }

  const result = await explainScholarshipWithGemini(parsed.data, config, fetchFn);
  if (result.status === "failed") {
    // 저장소 규칙상 console 로그는 남기지 않는다. 학생에게는 다시 해 보라고만 알린다.
    return jsonResponse(
      {
        status: "error",
        error: "ai_failed",
        message: "AI 설명을 만들지 못했어요. 잠시 뒤 다시 해 주세요.",
        // 원인 코드만 싣는다(키·원문 없음). 예: "http: HTTP 429"
        reason: result.reason,
      },
      502,
      cors,
    );
  }
  return jsonResponse(
    { status: "ok", model: result.model, explanation: result.explanation },
    200,
    cors,
  );
}

export default {
  async fetch(
    request: Request,
    env: Env,
    _ctx: ExecutionContext,
  ): Promise<Response> {
    const { pathname } = new URL(request.url);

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
        headers: { ...JSON_HEADERS, ...corsHeaders(env) },
      });
    }

    if (pathname === "/api/extract") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...corsHeaders(env),
          allow: "POST",
        });
      }

      const denied = await requireAdmin(request, env);
      if (denied) {
        return denied;
      }

      const rawBody = await readJsonBody(request);
      let candidateBody = rawBody;

      // rawText가 비어 있고 FIRECRAWL_API_KEY가 있으면 robots.txt 허용 도메인(한국장학재단·국세청 등)에 한해 Firecrawl로 본문을 가져온다.
      if (
        typeof rawBody === "object" &&
        rawBody !== null &&
        !("rawText" in rawBody && typeof (rawBody as { rawText?: unknown }).rawText === "string" && (rawBody as { rawText: string }).rawText.trim().length >= 10) &&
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
            corsHeaders(env),
          );
        }
        const scraped = await fetchMarkdownViaFirecrawl(
          urlStr,
          env.FIRECRAWL_API_KEY.trim(),
        );
        if (scraped) {
          candidateBody = {
            ...(rawBody as Record<string, unknown>),
            rawText: scraped,
          };
        }
      }

      const validated = validateExtractRequest(candidateBody);
      if (!validated.ok) {
        return jsonResponse(
          { error: "invalid_request", message: validated.error },
          400,
          corsHeaders(env),
        );
      }

      // 같은 공고(주소 + 본문)를 이미 추출했으면 AI를 다시 부르지 않고 그 초안을 돌려준다.
      const store = createScheduleStore(env);
      const extractHash = await extractHashOf(validated.data.sourceUrl, validated.data.rawText);
      let existing;
      try {
        existing = await store.findByExtractHash(extractHash);
      } catch (error) {
        return storeFailure(error, env);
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
          corsHeaders(env),
        );
      }

      const result = await extractWithGeminiOrFallback(validated.data, {
        apiKey: env.AI_API_KEY,
        modelId: env.AI_MODEL_ID,
        fallbackModelId: env.AI_FALLBACK_MODEL_ID,
      });

      // 판정형 AI(Jev)로 초안 값을 공고문과 다시 대조한다. 실패해도 초안은 저장한다(관리자가 원문과 대조).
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
      const draftToSave = jev.status === "ok" ? { ...result.draft, aiCheck: jev.check } : result.draft;

      let created;
      try {
        created = await store.addDraft(draftToSave, extractHash);
      } catch (error) {
        return storeFailure(error, env);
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
        corsHeaders(env),
      );
    }

    if (pathname === "/api/explain") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...corsHeaders(env),
          allow: "POST",
        });
      }
      return handleExplain(request, env, fetch);
    }

    if (pathname === "/api/kosaf") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...corsHeaders(env),
          allow: "GET",
        });
      }
      const outcome = await fetchKosaf(env.DATA_GO_KR_KEY, fetch, Date.now());
      if (outcome.status === "not_configured") {
        return jsonResponse(
          { error: "kosaf_not_configured", message: "공공데이터 키가 아직 없어요(관리자 설정 전)." },
          503,
          corsHeaders(env),
        );
      }
      if (outcome.status === "failed") {
        return jsonResponse(
          { error: "kosaf_failed", message: "한국장학재단 공공데이터를 불러오지 못했어요. 잠시 뒤 다시 해 주세요." },
          502,
          corsHeaders(env),
        );
      }
      // 공개 자료라서 브라우저가 10분 동안 다시 쓰게 한다.
      return jsonResponse(outcome.list, 200, { ...corsHeaders(env), "cache-control": "public, max-age=600" });
    }

    if (pathname === "/api/calendar.ics") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...corsHeaders(env), allow: "GET" });
      }
      let verified;
      try {
        verified = await createScheduleStore(env).list("verified");
      } catch (error) {
        return storeFailure(error, env);
      }
      const ics = buildIcs({
        name: "장학닷컴 장학금 일정",
        events: schedulesToExportEvents(verified),
        nowMs: Date.now(),
      });
      // 캘린더 앱이 몇 시간마다 다시 읽는다. 공개 자료(검수 완료 일정)만 담는다.
      return new Response(ics, {
        status: 200,
        headers: {
          ...corsHeaders(env),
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
          ...corsHeaders(env),
          allow: "GET",
        });
      }

      let verified;
      try {
        verified = await createScheduleStore(env).list("verified");
      } catch (error) {
        return storeFailure(error, env);
      }
      return jsonResponse(
        { schedules: verified, count: verified.length },
        200,
        corsHeaders(env),
      );
    }

    if (pathname === "/api/admin/drafts") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...corsHeaders(env),
          allow: "GET",
        });
      }

      const denied = await requireAdmin(request, env);
      if (denied) {
        return denied;
      }

      let drafts;
      try {
        drafts = await createScheduleStore(env).list("draft");
      } catch (error) {
        return storeFailure(error, env);
      }
      // 판정형 AI가 "원문과 다를 수 있음"으로 표시한 초안을 맨 위로(나머지 순서는 그대로).
      drafts = [...drafts].sort((a, b) => Number(b.aiCheck?.flagged === true) - Number(a.aiCheck?.flagged === true));
      return jsonResponse(
        { drafts, count: drafts.length },
        200,
        corsHeaders(env),
      );
    }

    const approveMatch = pathname.match(/^\/api\/admin\/drafts\/([^/]+)\/approve$/);
    if (approveMatch) {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...corsHeaders(env),
          allow: "POST",
        });
      }

      const denied = await requireAdmin(request, env);
      if (denied) {
        return denied;
      }

      let item;
      try {
        item = await createScheduleStore(env).approve(approveMatch[1] ?? "");
      } catch (error) {
        return storeFailure(error, env);
      }
      if (!item) {
        return jsonResponse({ error: "not_found" }, 404, corsHeaders(env));
      }

      return jsonResponse({ schedule: item }, 200, corsHeaders(env));
    }

    const rejectMatch = pathname.match(/^\/api\/admin\/drafts\/([^/]+)\/reject$/);
    if (rejectMatch) {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...corsHeaders(env),
          allow: "POST",
        });
      }

      const denied = await requireAdmin(request, env);
      if (denied) {
        return denied;
      }

      // 반려 사유는 꼭 받는다(시스템 설계 2장).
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
          corsHeaders(env),
        );
      }

      let item;
      try {
        item = await createScheduleStore(env).reject(rejectMatch[1] ?? "", reason);
      } catch (error) {
        return storeFailure(error, env);
      }
      if (!item) {
        return jsonResponse({ error: "not_found" }, 404, corsHeaders(env));
      }

      return jsonResponse({ schedule: item }, 200, corsHeaders(env));
    }

    return jsonResponse({ error: "not_found" }, 404);
  },

  async scheduled(
    _controller: ScheduledController,
    _env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    // 매일 07:00 KST(22:00 UTC) 실행 진입점.
    // 한국장학재단·국세청 등 robots.txt 허용 도메인 공지를 Firecrawl + Gemini 파이프라인으로 초안 저장한다.
  },
} satisfies ExportedHandler<Env>;
