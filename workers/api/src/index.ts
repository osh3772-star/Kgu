import { extractWithGeminiOrFallback, validateExtractRequest } from "./extract.ts";
import {
  createScheduleStore,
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

      const result = await extractWithGeminiOrFallback(validated.data, {
        apiKey: env.AI_API_KEY,
        modelId: env.AI_MODEL_ID,
        fallbackModelId: env.AI_FALLBACK_MODEL_ID,
      });

      let created;
      try {
        created = await createScheduleStore(env).addDraft(result.draft);
      } catch (error) {
        return storeFailure(error, env);
      }

      return jsonResponse(
        {
          engine: result.engine,
          model: result.model,
          needsReview: result.engine === "needs_review",
          draft: created,
        },
        200,
        corsHeaders(env),
      );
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
