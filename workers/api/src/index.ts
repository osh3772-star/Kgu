export interface Env {
  // TODO(확인 필요): 수집·검수 단계에서 Supabase, Firecrawl, Meta, AI 시크릿 바인딩을 추가한다.
  // 시크릿은 wrangler secret 또는 .dev.vars에만 두고 커밋하지 않는다.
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

export default {
  async fetch(
    request: Request,
    _env: Env,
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

    return jsonResponse({ error: "not_found" }, 404);
  },

  async scheduled(
    _controller: ScheduledController,
    _env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    // 의도적으로 비어 있다. 다음 단계에서 매일 07:00 KST 수집(목록 확인 → 새 글 추출 → draft 저장)을 연결한다.
  },
} satisfies ExportedHandler<Env>;
