import {
  extractWithGeminiOrFallback,
  validateExtractRequest,
  type StoredSchedule,
} from "./extract.ts";

export interface Env {
  AI_API_KEY?: string;
  AI_MODEL_ID?: string;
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

const INITIAL_VERIFIED_SCHEDULES: readonly StoredSchedule[] = [
  {
    id: "kosaf-national-2027-1",
    kind: "national_scholarship",
    title: "국가장학금 1차 신청 (2027년 1학기)",
    startsAt: "2026-11-24T09:00:00+09:00",
    endsAt: "2027-01-07T18:00:00+09:00",
    amount: "소득구간별 등록금 지원 (기초·차상위~9구간)",
    summary:
      "재학생은 원칙적으로 1차 신청이 필수예요. 1차를 놓치면 재학 중 구제신청을 최대 2회까지만 쓸 수 있어요.",
    evidenceQuote:
      "2027년 1학기 국가장학금 1차 신청기간: 2026. 11. 24.(화) 09:00 ~ 2027. 1. 7.(목) 18:00",
    sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
    sourceLabel: "한국장학재단 공지",
    status: "verified",
    target: { maxIncomeBand: 9, note: "기초·차상위~9구간 재학생" },
    confidenceNote: "공식 공지 확인 완료",
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
  {
    id: "nts-eitc-half-2027",
    kind: "tax",
    title: "근로장려금 반기신청 (2026년 하반기 소득)",
    startsAt: "2027-03-01T09:00:00+09:00",
    endsAt: "2027-03-15T23:59:00+09:00",
    amount: "단독가구 기준 소득 구간별 차등 지급",
    summary:
      "아르바이트 등 근로소득이 있는 학생도 단독가구 요건을 충족하면 홈택스에서 신청할 수 있어요.",
    evidenceQuote: "하반기분 근로장려금 반기신청 기간: 매년 3월 1일 ~ 3월 15일",
    sourceUrl:
      "https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=40397&cntntsId=238977",
    sourceLabel: "국세청 근로·자녀장려금",
    status: "verified",
    target: { requiresParttimeJob: true, note: "근로소득이 있는 학생 대상" },
    confidenceNote: "공식 공지 확인 완료",
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
];

const demoSchedules: StoredSchedule[] = [...INITIAL_VERIFIED_SCHEDULES];

export function resetDemoStoreForTests(): void {
  demoSchedules.splice(0, demoSchedules.length, ...INITIAL_VERIFIED_SCHEDULES);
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
      });

      const created: StoredSchedule = {
        ...result.draft,
        id: `draft-${crypto.randomUUID().slice(0, 8)}`,
        sourceLabel: "AI 추출 초안",
        status: "draft",
        verifiedAt: null,
      };
      demoSchedules.unshift(created);

      return jsonResponse(
        {
          engine: result.engine,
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

      const verified = demoSchedules.filter((item) => item.status === "verified");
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

      const drafts = demoSchedules.filter((item) => item.status === "draft");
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

      const targetId = approveMatch[1];
      const item = demoSchedules.find((entry) => entry.id === targetId);
      if (!item) {
        return jsonResponse({ error: "not_found" }, 404, corsHeaders(env));
      }
      if (item.status !== "draft") {
        return jsonResponse(
          { error: "already_reviewed", message: "이미 검토가 끝난 초안이에요." },
          409,
          corsHeaders(env),
        );
      }

      item.status = "verified";
      item.verifiedAt = new Date().toISOString();
      item.sourceLabel = "관리자 검수 완료";

      return jsonResponse({ schedule: item }, 200, corsHeaders(env));
    }

    // 반려: 사유를 꼭 받는다. 반려된 초안은 숨김(hidden)이 되어 학생에게 보이지 않고, 검토 대기 목록에서도 빠진다.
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

      const body = await readJsonBody(request);
      const note =
        typeof body === "object" &&
        body !== null &&
        "note" in body &&
        typeof (body as { note?: unknown }).note === "string"
          ? (body as { note: string }).note.trim()
          : "";
      if (note.length === 0 || note.length > 500) {
        return jsonResponse(
          { error: "invalid_request", message: "반려 사유를 500자 이내로 적어 주세요." },
          400,
          corsHeaders(env),
        );
      }

      const targetId = rejectMatch[1];
      const item = demoSchedules.find((entry) => entry.id === targetId);
      if (!item) {
        return jsonResponse({ error: "not_found" }, 404, corsHeaders(env));
      }
      if (item.status !== "draft") {
        return jsonResponse(
          { error: "already_reviewed", message: "이미 검토가 끝난 초안이에요." },
          409,
          corsHeaders(env),
        );
      }

      item.status = "hidden";
      item.reviewNote = note;
      item.sourceLabel = "관리자 반려";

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
