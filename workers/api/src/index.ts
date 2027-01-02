import {
  JOB_RECOMMEND_STREAM_TYPE,
  aiJobExtractRequestSchema,
  aiJobRecommendRequestSchema,
  buildIcs,
  createInquiryRequestSchema,
  createReportRequestSchema,
  draftPatchSchema,
  explainRequestSchema,
  inquiryStatusPatchSchema,
  isSidoName,
  jobPatchSchema,
  JOBS_PAGE_COUNT,
  jobStatusPatchSchema,
  manualJobCreateSchema,
  manualScheduleCreateSchema,
  noticeCopyRequestSchema,
  ownerAddAdminSchema,
  ownerSourceCreateSchema,
  ownerSourcePatchSchema,
  restoreRequestSchema,
  parseStudentJevCheck,
  rankJobPostings,
  resolveReportSchema,
  scheduleMarks,
  scheduleSourceUrl,
  scheduleStatusPatchSchema,
  TIMETABLE_IMAGE_MAX,
  timetableReadRequestSchema,
  uniqueJobPostings,
  chatFlagActionSchema,
  chatFlagRequestSchema,
  chatRequestSchema,
  wikiChatRequestSchema,
  type ExportEvent,
  type JobPosting,
  type JobRecommendStage,
  type JobRecommendStreamEvent,
  type JobSourcesMeta,
  type OwnerOverview,
  type TimetableReadResponse,
} from "@kgu/shared";

import { deleteUserAccount } from "./account-delete.ts";
import { readClientError } from "./client-error.ts";
import { createInquiry } from "./contact.ts";
import {
  consumeAiDailyBudget,
  DEFAULT_GUEST_LIMIT_CHAT,
  DEFAULT_GUEST_LIMIT_TIMETABLE,
  DEFAULT_GUEST_TRIAL_LIMIT_JOBS,
  refundAiDailyBudget,
  resetAiBudgetForTests,
} from "./ai-budget.ts";
import {
  addStaffAdminByEmail,
  createCrawlSource,
  createStudentReport,
  deleteCrawlSource,
  getAnonymousReportById,
  getOwnerOverview,
  listAnonymousReports,
  markReportConverted,
  removeStaffAdmin,
  resetAdminOpsDemoForTests,
  resolveReport,
  updateCrawlSource,
  type OpsResult,
} from "./admin-ops.ts";
import { runScheduledCrawl } from "./cron.ts";
import { type AdminRole, verifyAdminRequest, verifySupabaseUser } from "./explain.ts";
import { extractWithGeminiOrFallback, validateExtractRequest } from "./extract.ts";
import { explainScholarshipWithGemini, readGeminiConfig } from "./gemini.ts";
import {
  allowedOriginsFromEnv,
  checkRateLimit,
  corsHeadersFor,
  deleteEdgeCache,
  isAllowedOrigin,
  isRobotsBlockedHost,
  isSafePublicHttpUrl,
  readClientIp,
  readEdgeCache,
  resetCachesForTests,
  resetRateLimitsForTests,
  sha256Hex,
  writeEdgeCache,
} from "./guard.ts";
import { readDecisionConfig, type Later } from "./decision.ts";
import { checkDraftWithJev, checkStudentExplainWithJev } from "./jev.ts";
import { extractJobPostingWithGemini, recommendJobsWithGemini } from "./job-ai.ts";
import { fetchJobAlio, type RunLater } from "./job-alio.ts";
import { fetchSaraminJobs } from "./job-saramin.ts";
import { createJobStore, resetDemoJobStoreForTests, type JobStore } from "./job-store.ts";
import { fetchKosaf } from "./kosaf.ts";
import { logError, logInfo, reasonOf } from "./log.ts";
import { rulesCopy, writeNoticeCopyWithAi } from "./notice-copy.ts";
import { getFeedStatuses, getSystemStatus, listInquiries, setInquiryStatus } from "./owner-ops.ts";
import { readTimetable, readTimetableAiConfig } from "./timetable-ai.ts";
import { alertOperator } from "./alert.ts";
import { backupFile, listBackups, restoreStudents, runBackup } from "./backup.ts";
import { CRONS } from "./crons.ts";
import { sendDueReminders } from "./reminders.ts";
import { deleteOldRecords } from "./retention.ts";
import { fetchVisitStats } from "./visits.ts";
import { answerChat } from "./chat.ts";
import { actOnChatFlag, createChatFlag, listChatFlags } from "./chat-flags.ts";
import { answerFromWiki, loadWikiDrafts, loadWikiReady } from "./wiki-chat.ts";
import {
  listYouthPolicies,
  resetDemoYouthPoliciesForTests,
  syncYouthPolicies,
  YOUTH_POLICIES_CACHE_KEY,
  YOUTH_POLICIES_CACHE_TTL_SEC,
} from "./youth-policy.ts";
import {
  createScheduleStore,
  extractHashOf,
  REJECT_REASON_MAX,
  resetDemoStoreForTests,
  StoreError,
  type ScheduleStore,
} from "./store.ts";

export {
  resetAdminOpsDemoForTests,
  resetAiBudgetForTests,
  resetCachesForTests,
  resetDemoJobStoreForTests,
  resetDemoStoreForTests,
  resetDemoYouthPoliciesForTests,
  resetRateLimitsForTests,
};

export interface Env {
  AI_API_KEY?: string;
  AI_MODEL_ID?: string;
  /** 기본 모델이 계속 실패할 때 넘길 상위 모델. "none"이면 넘기지 않는다. */
  AI_FALLBACK_MODEL_ID?: string;
  /** 선택: 추론 강도(none|minimal|low|medium|high|xhigh|max). */
  AI_REASONING_EFFORT?: string;
  /** 선택: AI 일일 예산 상한(비우면 설명 20회·채용 추천 10회·전체 300회). */
  AI_DAILY_USER_LIMIT_EXPLAIN?: string;
  AI_DAILY_USER_LIMIT_JOBS?: string;
  AI_DAILY_USER_LIMIT_TIMETABLE?: string;
  AI_DAILY_GLOBAL_LIMIT?: string;
  /** 선택: 기룡이 챗봇이 AI에 묻는 횟수(비우면 로그인 30번, 전체 500번). 위의 전체 한도와 따로 센다 */
  AI_DAILY_USER_LIMIT_CHAT?: string;
  AI_DAILY_GLOBAL_LIMIT_CHAT?: string;
  /** 시간표 캡처를 읽는 이미지 AI(DeepSeek V4.1 Flash) 키. 없으면 POST /api/timetable/read는 503. wrangler secret으로만 넣는다. */
  TIMETABLE_AI_API_KEY?: string;
  /** 선택: OpenAI 형식 주소와 모델 이름(비우면 timetable-ai.ts의 기본값) */
  TIMETABLE_AI_URL?: string;
  TIMETABLE_AI_MODEL_ID?: string;
  FIRECRAWL_API_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  /** 사이트 문의 메일 알림(Resend). 없으면 문의는 저장만 하고 알림은 건너뛴다. wrangler secret으로만 넣는다. */
  RESEND_API_KEY?: string;
  /** 문의 알림을 받을 운영자 메일 */
  CONTACT_TO?: string;
  /** 선택: 문의 메일 보내는 사람(Resend에서 인증한 주소) */
  CONTACT_FROM?: string;
  /** 쉼표로 구분된 허용 웹 출처 목록(예: https://team03-app.team03click.workers.dev). */
  ALLOWED_ORIGIN?: string;
  /** "true"일 때만 메모리 데모 저장소 허용(로컬 개발·단위 테스트 전용). */
  ALLOW_DEMO_STORE?: string;
  /** 배치/CLI용 관리자 비밀 키(선택). 웹 관리자는 Supabase JWT + public.admins로 인증한다. */
  ADMIN_API_TOKEN?: string;
  /** 공공데이터포털 일반 인증키(한국장학재단 학자금지원정보). 없으면 GET /api/kosaf는 503. */
  DATA_GO_KR_KEY?: string;
  /** 판정 AI(Gemini Decision 2) 열쇠. 없으면 초안 재확인과 직무 나누기를 건너뛴다. wrangler secret으로만 넣는다. */
  DECISION_API_KEY?: string;
  /** 판정 모델(기본 gemini-decision-2). gemini-decision-으로 시작해야 한다. */
  DECISION_MODEL_ID?: string;
  /** 챗봇 질문 말고 다른 학생 것도 보낼지. "on"일 때만 보낸다(까닭은 decision.ts) */
  DECISION_STUDENT_DATA?: string;
  /** 하루에 쓸 입력 토큰(비우면 100만) */
  DECISION_DAILY_TOKENS?: string;
  /** 선택: 사람인 Open API 키. 없으면 사람인 연동을 건너뛴다. */
  SARAMIN_API_KEY?: string;
  /** 온통청년 청년정책API 키(wrangler secret). 없으면 청년정책 동기화를 건너뛴다. */
  YOUTH_POLICY_API_KEY?: string;
  /** 매일 백업과 오류 메일을 언제 보냈는지. wrangler.jsonc의 kv_namespaces */
  KV?: KVNamespace;
  /** 웹 알림(마감 알림) 서명 열쇠. 개인 열쇠는 wrangler secret으로만 넣는다. 없으면 알림을 켤 수 없다 */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  /** 이보다 낮은 번호의 휴대폰 앱에는 "업데이트해 주세요"만 띄운다(예: "1.2.0"). 비워 두면 막지 않는다 */
  MIN_APP_VERSION?: string;
  /** 방문 통계(Google Analytics 4) 속성 번호. 비밀이 아니라 wrangler.jsonc에 적는다. */
  GA4_PROPERTY_ID?: string;
  /** 방문 통계를 읽는 서비스 계정 키(JSON 전체). wrangler secret으로만 넣는다. 없으면 /dev에 통계가 안 나온다. */
  GA4_SERVICE_ACCOUNT_KEY?: string;
}

const SCHEDULES_CACHE_KEY = "https://cache.jangak.internal/api/schedules/verified";
const SCHEDULES_CACHE_TTL_SEC = 60;
/** 저장소가 멈췄을 때 대신 보여 줄 마지막 목록 */
const SCHEDULES_LAST_KEY = "https://cache.jangak.internal/api/schedules/last-good";
const SCHEDULES_LAST_TTL_SEC = 3 * 24 * 60 * 60;
const JOBS_CACHE_KEY = "https://cache.jangak.internal/api/jobs/public";
const JOBS_CACHE_TTL_SEC = 60;
const JOB_RECOMMEND_CACHE_TTL_SEC = 6 * 60 * 60;
const MAX_JOB_RECOMMEND_BODY_BYTES = 48 * 1024;
const EXPLAIN_CACHE_TTL_SEC = 24 * 60 * 60;
/** 설명 지시문을 바꾸면 올린다. 그대로 두면 예전 지시로 쓴 글이 하루 동안 저장된 채로 다시 나온다 */
const EXPLAIN_PROMPT_VERSION = 2;
const FIRECRAWL_TIMEOUT_MS = 10_000;
const MAX_EXPLAIN_BODY_BYTES = 32 * 1024;
/** 질문 하나와, 브라우저가 답할 수 있는 것의 목록 */
const MAX_CHAT_BODY_BYTES = 64 * 1024;
/** 표 그림과 확대 칸 그림 두 장, 칸 위치까지 */
const MAX_TIMETABLE_BODY_BYTES = 2 * TIMETABLE_IMAGE_MAX + 20_000;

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

/** 검수 완료 일정을 구독용 종일 일정으로 바꾼다. 날짜가 하나도 없는 일정(상시)은 빠진다. */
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
    const endTime = kstTime(schedule.endsAt);
    return scheduleMarks({
      id: schedule.id,
      title: schedule.title,
      start: kstDate(schedule.startsAt),
      end: kstDate(schedule.endsAt),
      endTimeKst: endTime === "00:00" ? null : endTime,
      note: "대학생zip에서 검수한 일정이에요. 신청 전에 원문 공고를 꼭 확인하세요.",
      url: scheduleSourceUrl(schedule.title, schedule.sourceUrl),
    });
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

/** 누구나 보는 검수 완료 일정(JSON 글). 저장소가 멈추면 마지막으로 받은 목록을 준다 */
async function readVerifiedFeed(
  env: Env,
  cors: Record<string, string>,
): Promise<{ readonly ok: true; readonly body: string; readonly cache: "HIT" | "MISS" | "STALE" } | { readonly ok: false; readonly response: Response }> {
  const storeCheck = requireStore(env, cors);
  if (!storeCheck.ok) return storeCheck;
  const cached = await readEdgeCache(SCHEDULES_CACHE_KEY);
  if (cached) return { ok: true, body: cached.body, cache: "HIT" };
  try {
    // 검수한 관리자의 계정 번호는 넣지 않는다
    const schedules = (await storeCheck.store.list("verified")).map((item) => ({ ...item, verifiedBy: undefined, updatedBy: undefined }));
    const minApp = env.MIN_APP_VERSION?.trim();
    const body = JSON.stringify({ schedules, count: schedules.length, ...(minApp ? { minApp } : {}) });
    await writeEdgeCache(SCHEDULES_CACHE_KEY, body, SCHEDULES_CACHE_TTL_SEC);
    await writeEdgeCache(SCHEDULES_LAST_KEY, body, SCHEDULES_LAST_TTL_SEC);
    return { ok: true, body, cache: "MISS" };
  } catch (error) {
    logError("schedules_failed", { reason: reasonOf(error) });
    const last = await readEdgeCache(SCHEDULES_LAST_KEY);
    return last ? { ok: true, body: last.body, cache: "STALE" } : { ok: false, response: storeFailure(error, cors) };
  }
}

async function requireAdmin(
  request: Request,
  env: Env,
  cors: Record<string, string>,
): Promise<
  | {
      readonly ok: true;
      readonly userId: string | null;
      readonly role: AdminRole;
      readonly via: "token" | "supabase";
    }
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
  return { ok: true, userId: result.userId, role: result.role, via: result.via };
}

async function requireOwner(
  request: Request,
  env: Env,
  cors: Record<string, string>,
): Promise<
  | {
      readonly ok: true;
      readonly userId: string | null;
      readonly role: "owner";
      readonly via: "token" | "supabase";
    }
  | { readonly ok: false; readonly response: Response }
> {
  const admin = await requireAdmin(request, env, cors);
  if (!admin.ok) return admin;
  if (admin.role !== "owner") {
    return {
      ok: false,
      response: jsonResponse(
        {
          error: "owner_required",
          message: "개발자 계정만 쓸 수 있는 기능이에요.",
        },
        403,
        cors,
      ),
    };
  }
  return { ok: true, userId: admin.userId, role: "owner", via: admin.via };
}

function opsFailure<T>(result: Exclude<OpsResult<T>, { ok: true }>, cors: Record<string, string>): Response {
  return jsonResponse({ error: result.error, message: result.message }, result.status, cors);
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

function requireJobStore(
  env: Env,
  cors: Record<string, string>,
): { readonly ok: true; readonly store: JobStore } | { readonly ok: false; readonly response: Response } {
  const store = createJobStore(env);
  if (!store) {
    return {
      ok: false,
      response: jsonResponse(
        {
          error: "job_store_not_configured",
          message: "인턴·취업 공고 저장소(Supabase)가 설정되지 않았어요.",
        },
        503,
        cors,
      ),
    };
  }
  return { ok: true, store };
}

/** 공고 목록의 몇 쪽인지(1부터). 없거나 범위를 벗어나면 1쪽. */
function readJobsPage(request: Request): number {
  const page = Number(new URL(request.url).searchParams.get("page") ?? "");
  return Number.isInteger(page) && page >= 1 && page <= JOBS_PAGE_COUNT ? page : 1;
}

/**
 * 공개 공고 한 쪽을 모은다. 출처마다 장애를 격리한다.
 * 1쪽은 DB 검수 공고 + 잡알리오 1쪽 + (선택) 사람인, 2쪽부터는 잡알리오의 그 쪽만 담는다.
 */
async function loadPublicJobPool(
  env: Env,
  fetchFn: typeof fetch,
  nowMs: number,
  page: number,
  runLater?: RunLater,
): Promise<{ readonly jobs: JobPosting[]; readonly sources: JobSourcesMeta }> {
  const first = page === 1;
  const jobStore = first ? createJobStore(env, fetchFn) : null;
  const [dbRes, alioRes, saraminRes] = await Promise.allSettled([
    jobStore ? jobStore.list("verified") : Promise.resolve<JobPosting[]>([]),
    fetchJobAlio(env.DATA_GO_KR_KEY, fetchFn, nowMs, readDecisionConfig(env, "public"), page, runLater),
    fetchSaraminJobs(first ? env.SARAMIN_API_KEY : undefined, fetchFn, nowMs, readDecisionConfig(env, "public")),
  ]);

  const dbJobs = dbRes.status === "fulfilled" ? dbRes.value : [];
  const alioOutcome =
    alioRes.status === "fulfilled" ? alioRes.value : { status: "unavailable" as const };
  const saraminOutcome =
    saraminRes.status === "fulfilled" ? saraminRes.value : { status: "unavailable" as const };

  const alioJobs = alioOutcome.status === "ok" ? alioOutcome.items : [];
  const saraminJobs = saraminOutcome.status === "ok" ? saraminOutcome.items : [];

  return {
    jobs: uniqueJobPostings([...dbJobs, ...alioJobs, ...saraminJobs]),
    sources: {
      db: dbJobs.length,
      alio: {
        status: alioOutcome.status,
        count: alioJobs.length,
        ...(alioOutcome.status === "ok" && alioOutcome.stale ? { stale: true } : {}),
      },
      saramin: {
        status: saraminOutcome.status,
        count: saraminJobs.length,
      },
    },
  };
}

/**
 * 추천을 돌리면서 지금 단계를 한 줄씩 보내고, 마지막 줄에 결과를 보낸다.
 * 첫 단계 전에 끝난 요청(로그인 만료·횟수 제한·형식 오류)은 평소처럼 그 상태 코드 그대로 돌려준다.
 */
function streamJobRecommend(
  run: (onStage: (stage: JobRecommendStage) => void) => Promise<Response>,
  cors: Record<string, string>,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const encoder = new TextEncoder();
    let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
    let open = true;
    const send = (event: JobRecommendStreamEvent) => {
      if (open) controller?.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
    };
    const finish = (status: number, body: unknown) => {
      send({ type: "done", status, body });
      if (open) controller?.close();
      open = false;
    };
    run((stage) => {
      if (!controller) {
        const body = new ReadableStream<Uint8Array>({
          start(created) {
            controller = created;
          },
          cancel() {
            // 학생이 화면을 떠났다. 더 보내지 않는다
            open = false;
          },
        });
        resolve(
          new Response(body, {
            headers: { ...JSON_HEADERS, ...cors, "content-type": `${JOB_RECOMMEND_STREAM_TYPE}; charset=utf-8` },
          }),
        );
      }
      send({ type: "stage", stage });
    }).then(
      async (response) => {
        if (!controller) {
          resolve(response);
          return;
        }
        finish(response.status, await response.json().catch(() => null));
      },
      (error: unknown) => {
        if (!controller) {
          reject(error);
          return;
        }
        finish(500, { status: "error", error: "internal_error", message: "AI 맞춤 분석을 만들지 못했어요. 잠시 뒤 다시 시도해 주세요." });
      },
    );
  });
}

/** 로그인했으면 계정으로, 아니면 주소(IP)를 뭉갠 값으로 부른 사람을 가른다. 로그인 없이는 우리 사이트에서만 부를 수 있다. */
async function identifyCaller(
  request: Request,
  env: Env,
  fetchFn: typeof fetch,
): Promise<
  | { readonly ok: true; readonly actorId: string; readonly isGuest: boolean }
  | { readonly ok: false; readonly status: number; readonly error: string; readonly message: string }
> {
  if (request.headers.get("authorization")?.trim()) {
    const auth = await verifySupabaseUser(request, env, fetchFn);
    return auth.ok ? { ok: true, actorId: auth.userId, isGuest: false } : auth;
  }
  if (request.headers.get("origin") && !isAllowedOrigin(request, env)) {
    return { ok: false, status: 403, error: "forbidden_origin", message: "허용되지 않은 사이트에서의 요청이에요." };
  }
  const actorId = `guest:${(await sha256Hex(readClientIp(request))).slice(0, 24)}`;
  return { ok: true, actorId, isGuest: true };
}

/** 인턴·취업 AI 맞춤 추천(로그인 하루 20회, 비로그인 브라우저마다 1회 체험). */
async function handleJobRecommend(
  request: Request,
  env: Env,
  cors: Record<string, string>,
  fetchFn: typeof fetch,
  onStage: (stage: JobRecommendStage) => void = () => {},
): Promise<Response> {
  const fail = (status: number, error: string, message: string) =>
    jsonResponse({ status: "error", error, message }, status, cors);

  const caller = await identifyCaller(request, env, fetchFn);
  if (!caller.ok) return fail(caller.status, caller.error, caller.message);
  const { actorId, isGuest } = caller;

  const perMin = checkRateLimit(
    isGuest ? `jobrec:guest:min:${actorId}` : `jobrec:min:${actorId}`,
    5,
    60_000,
  );
  if (!perMin.ok) return rateLimitedResponse(perMin.retryAfterSec, cors);
  const perHour = checkRateLimit(
    isGuest ? `jobrec:guest:hr:${actorId}` : `jobrec:hr:${actorId}`,
    isGuest ? 10 : 25,
    3_600_000,
  );
  if (!perHour.ok) return rateLimitedResponse(perHour.retryAfterSec, cors);

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_JOB_RECOMMEND_BODY_BYTES) {
    return fail(413, "too_large", "보낸 내용이 너무 길어요.");
  }
  const raw = await request.text().catch(() => "");
  if (raw.length > MAX_JOB_RECOMMEND_BODY_BYTES) {
    return fail(413, "too_large", "보낸 내용이 너무 길어요.");
  }
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    body = null;
  }
  const parsed = aiJobRecommendRequestSchema.safeParse(body);
  if (!parsed.success) {
    return fail(400, "invalid_request", "커리어 프로필 입력 형식을 확인해 주세요.");
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  onStage("collect");
  // 학생이 화면에서 본 목록 전체(모든 쪽)에서 고른다. 지난 목록이 있으면 그대로 쓰고, 새로 받는 일은 목록 요청이 맡는다.
  const pools = await Promise.all(
    Array.from({ length: JOBS_PAGE_COUNT }, (_, i) => loadPublicJobPool(env, fetchFn, nowMs, i + 1)),
  );
  const publicJobs = uniqueJobPostings(pools.flatMap((pool) => pool.jobs));
  // 비로그인 체험에서는 프롬프트 주입을 막기 위해 외부 전달 후보(candidates)를 받지 않는다.
  const usingDemoCandidates =
    !isGuest && publicJobs.length === 0 && (parsed.data.candidates?.length ?? 0) > 0;
  let candidatePool: readonly JobPosting[] = usingDemoCandidates
    ? (parsed.data.candidates ?? [])
    : publicJobs;

  const filters = parsed.data.filters;
  if (filters?.employmentTypes && filters.employmentTypes.length > 0) {
    const allowed = new Set(filters.employmentTypes);
    candidatePool = candidatePool.filter((job) => allowed.has(job.employmentType));
  }
  if (filters?.categories && filters.categories.length > 0) {
    const allowed = new Set(filters.categories);
    candidatePool = candidatePool.filter(
      (job) => job.jobCategories.length === 0 || job.jobCategories.some((c) => allowed.has(c)),
    );
  }
  if ((filters?.employmentTypes?.length || filters?.categories?.length) && candidatePool.length === 0) {
    return fail(
      404,
      "no_candidates",
      "고른 희망 직무·채용 유형에 맞는 진행 중 공고가 지금은 없어요. 직무나 채용 유형을 더 고르면 추천을 받을 수 있어요.",
    );
  }

  // 지원할 수 없는 공고(장애인 제한경쟁 등)는 후보에 넣지 않는다. 넣으면 AI가 추천 이유까지 지어 보여 준다
  const ranked = rankJobPostings(candidatePool, parsed.data.profile, nowIso)
    .filter((entry) => entry.phase !== "closed" && entry.eligible)
    .slice(0, 12);

  if (ranked.length === 0) {
    return fail(404, "no_candidates", "추천할 수 있는 진행 중 공고가 아직 없어요.");
  }

  const config = readGeminiConfig(env);
  const cacheFingerprint = JSON.stringify({
    model: config?.modelId ?? env.AI_MODEL_ID ?? "",
    reasoningEffort: config?.reasoningEffort ?? "",
    profile: parsed.data.profile,
    filters: filters ?? null,
    candidates: ranked.map((entry) => ({
      id: entry.job.id,
      company: entry.job.company,
      title: entry.job.title,
      summary: entry.job.summary,
      requirements: entry.job.requirements,
      preferred: entry.job.preferred,
      updatedAt: entry.job.updatedAt ?? "",
      score: entry.score,
    })),
  });
  const cacheKey = `https://cache.jangak.internal/jobs-recommend/${await sha256Hex(cacheFingerprint)}`;

  // 비로그인 체험은 캐시 적중 여부와 무관하게 센다. 화면은 브라우저마다 1회로 안내하고, 서버는 주소(IP)로 센다.
  let guestBudget: Extract<Awaited<ReturnType<typeof consumeAiDailyBudget>>, { readonly ok: true }> | null = null;
  if (isGuest) {
    if (!config) {
      return fail(503, "ai_not_configured", "AI 추천을 아직 쓸 수 없어요(관리자 설정 전).");
    }
    const trialBudget = await consumeAiDailyBudget(
      env,
      {
        userId: actorId,
        feature: "jobs_recommend",
        nowMs,
        userLimitOverride: DEFAULT_GUEST_TRIAL_LIMIT_JOBS,
        isGuest: true,
      },
      fetchFn,
    );
    if (!trialBudget.ok) {
      return jsonResponse(
        { status: "error", error: trialBudget.error, message: trialBudget.message },
        trialBudget.status,
        {
          ...cors,
          ...(trialBudget.retryAfterSec ? { "retry-after": String(trialBudget.retryAfterSec) } : {}),
        },
      );
    }
    guestBudget = trialBudget;
  }

  if (!usingDemoCandidates) {
    const cached = await readEdgeCache(cacheKey, nowMs);
    if (cached) {
      try {
        const hit = JSON.parse(cached.body) as {
          model: string;
          recommendation: unknown;
          demoCandidates?: boolean;
          jobs?: unknown;
        };
        return jsonResponse(
          {
            status: "ok",
            model: hit.model,
            recommendation: hit.recommendation,
            demoCandidates: hit.demoCandidates === true,
            ...(Array.isArray(hit.jobs) ? { jobs: hit.jobs } : {}),
            ...(guestBudget
              ? {
                  guestTrial: true,
                  dailyUsage: { used: guestBudget.userCount, limit: guestBudget.userLimit },
                }
              : {}),
            cached: true,
          },
          200,
          cors,
        );
      } catch {
        // 손상된 캐시는 무시하고 다시 만든다.
      }
    }
  }

  if (!config) {
    return fail(503, "ai_not_configured", "AI 추천을 아직 쓸 수 없어요(관리자 설정 전).");
  }

  let budget = guestBudget;
  if (!budget) {
    const memberBudget = await consumeAiDailyBudget(
      env,
      { userId: actorId, feature: "jobs_recommend", nowMs },
      fetchFn,
    );
    if (!memberBudget.ok) {
      return jsonResponse(
        { status: "error", error: memberBudget.error, message: memberBudget.message },
        memberBudget.status,
        {
          ...cors,
          ...(memberBudget.retryAfterSec ? { "retry-after": String(memberBudget.retryAfterSec) } : {}),
        },
      );
    }
    budget = memberBudget;
  }

  const outcome = await recommendJobsWithGemini(
    parsed.data.profile,
    ranked,
    config,
    fetchFn,
    readDecisionConfig(env, "student"),
    Date.now,
    onStage,
  );
  if (outcome.status === "failed") {
    // 결과를 못 받았으면 센 횟수를 돌려준다. 비로그인 1회 체험이 AI 실패로 사라지지 않게 한다.
    await refundAiDailyBudget(
      env,
      { userId: actorId, feature: "jobs_recommend", userCount: budget.userCount, nowMs },
      fetchFn,
    );
    return jsonResponse(
      {
        status: "error",
        error: "ai_failed",
        message: "AI 맞춤 분석을 만들지 못했어요. 아래 조건별 추천 공고를 먼저 확인해 주세요.",
        reason: outcome.reason,
      },
      502,
      cors,
    );
  }

  const recIds = new Set(outcome.recommendation.recommendations.map((rec) => rec.jobId));
  const referencedJobs = ranked
    .filter((entry) => recIds.has(entry.job.id))
    .map((entry) => entry.job);

  const payload = {
    status: "ok",
    model: outcome.model,
    recommendation: outcome.recommendation,
    ...(outcome.quality ? { quality: outcome.quality } : {}),
    demoCandidates: usingDemoCandidates,
    jobs: referencedJobs,
    ...(isGuest ? { guestTrial: true } : {}),
    dailyUsage: {
      used: budget.userCount,
      limit: budget.userLimit,
    },
  };
  if (!usingDemoCandidates) {
    await writeEdgeCache(
      cacheKey,
      JSON.stringify({
        model: outcome.model,
        recommendation: outcome.recommendation,
        demoCandidates: false,
        jobs: referencedJobs,
      }),
      JOB_RECOMMEND_CACHE_TTL_SEC,
      "application/json; charset=utf-8",
      nowMs,
    );
  }
  return jsonResponse(payload, 200, cors);
}

/**
 * 시간표 캡처 읽기(로그인 하루 30회, 비로그인 20회).
 * 이미지는 이 요청이 끝나면 버린다. 저장하지 않고, 이미지나 읽은 글을 로그·오류 문구에 남기지 않는다.
 */
async function handleTimetableRead(
  request: Request,
  env: Env,
  cors: Record<string, string>,
  fetchFn: typeof fetch,
): Promise<Response> {
  const reply = (body: TimetableReadResponse, status = 200, headers: Record<string, string> = {}) =>
    jsonResponse(body, status, { ...cors, ...headers });
  const fail = (status: number, error: string, message: string) => reply({ status: "error", error, message }, status);

  const caller = await identifyCaller(request, env, fetchFn);
  if (!caller.ok) return fail(caller.status, caller.error, caller.message);
  const { actorId, isGuest } = caller;
  const perMin = checkRateLimit(`timetable:min:${actorId}`, 10, 60_000);
  if (!perMin.ok) return rateLimitedResponse(perMin.retryAfterSec, cors);
  const perHour = checkRateLimit(`timetable:hr:${actorId}`, 60, 3_600_000);
  if (!perHour.ok) return rateLimitedResponse(perHour.retryAfterSec, cors);

  if (Number(request.headers.get("content-length") ?? "0") > MAX_TIMETABLE_BODY_BYTES) {
    return fail(413, "too_large", "이미지가 너무 커요. 시간표만 보이게 잘라서 올려 주세요.");
  }
  const parsed = timetableReadRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) return fail(400, "invalid_request", "이미지를 읽을 수 없는 형식이에요. 다른 캡처로 다시 해 주세요.");

  const config = readTimetableAiConfig(env);
  if (!config) return fail(503, "ai_not_configured", "지금은 캡처를 읽을 수 없어요. 수업을 직접 넣어 주세요.");

  const nowMs = Date.now();
  const budget = await consumeAiDailyBudget(
    env,
    {
      userId: actorId,
      feature: "timetable",
      nowMs,
      ...(isGuest ? { isGuest: true, userLimitOverride: DEFAULT_GUEST_LIMIT_TIMETABLE } : {}),
    },
    fetchFn,
  );
  if (!budget.ok) {
    return reply(
      { status: "error", error: budget.error, message: budget.message },
      budget.status,
      budget.retryAfterSec ? { "retry-after": String(budget.retryAfterSec) } : {},
    );
  }

  const outcome = await readTimetable(parsed.data, config, readDecisionConfig(env, "student"), fetchFn);
  if (outcome.status === "failed") {
    await refundAiDailyBudget(env, { userId: actorId, feature: "timetable", userCount: budget.userCount, nowMs }, fetchFn);
    if (outcome.code === "daily_limit") {
      return fail(503, "ai_daily_limit", "오늘 AI가 읽을 수 있는 양을 모두 썼어요. 내일 다시 하거나 수업을 직접 넣어 주세요.");
    }
    return outcome.code === "http_429"
      ? fail(503, "ai_busy", "지금은 읽기 요청이 꽉 찼어요. 잠시 뒤 다시 하거나 수업을 직접 넣어 주세요.")
      : fail(502, "ai_failed", "캡처를 읽지 못했어요. 잠시 뒤 다시 하거나 수업을 직접 넣어 주세요.");
  }
  if (outcome.status === "not_timetable") {
    return fail(422, "not_timetable", "이 이미지에서 시간표를 찾지 못했어요. 요일과 시간이 모두 보이는 시간표 화면을 올려 주세요.");
  }
  return reply({ ...outcome, model: config.model });
}

/** 검수한 위키. 질문마다 DB를 읽지 않게 5분 동안 다시 쓴다 */
const WIKI_READY_TTL_MS = 5 * 60_000;
let wikiReady: { readonly at: number; readonly topics: NonNullable<Awaited<ReturnType<typeof loadWikiReady>>> } | null = null;

/**
 * 기룡이 챗봇(로그인 하루 30번, 비로그인은 주소마다 20번). 브라우저가 낱말로 못 알아들은 질문만 온다.
 * 질문과 답은 저장하지 않고, 로그와 오류 문구에도 남기지 않는다.
 */
async function handleChat(request: Request, env: Env, cors: Record<string, string>, fetchFn: typeof fetch, later: Later): Promise<Response> {
  const fail = (status: number, error: string, message: string, headers: Record<string, string> = {}) => jsonResponse({ error, message }, status, { ...cors, ...headers });
  if (Number(request.headers.get("content-length") ?? "0") > MAX_CHAT_BODY_BYTES) return fail(413, "too_large", "질문이 너무 길어요.");
  const parsed = chatRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) return fail(400, "invalid_request", parsed.error.issues[0]?.message ?? "질문을 확인해 주세요.");
  const nowMs = Date.now();
  // 예전 화면은 구글 이야기가 없던 문구로 동의를 받았다
  const tools = { ai: readGeminiConfig(env), jev: parsed.data.google ? readDecisionConfig(env, "chat", later) : null, nowMs };

  // 총괄은 검수 전 글까지 읽고, 학생이 나눠 쓰는 횟수에서 빼지 않는다
  if (parsed.data.drafts) {
    const owner = await requireOwner(request, env, cors);
    if (!owner.ok) return owner.response;
    const limit = checkRateLimit(`chat:owner:${owner.userId ?? "token"}`, 120, 60_000);
    if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec, cors);
    const reply = await answerChat(parsed.data, (await loadWikiDrafts(env, nowMs, fetchFn)) ?? [], tools, fetchFn);
    return reply ? jsonResponse(reply, 200, cors) : fail(502, "ai_failed", "지금 답을 가져오지 못했어요.");
  }

  const caller = await identifyCaller(request, env, fetchFn);
  if (!caller.ok) return fail(caller.status, caller.error, caller.message);
  const { actorId, isGuest } = caller;
  // 로그인하지 않으면 접속 주소로 센다. 학교 와이파이에서는 여럿이 한 주소를 쓴다
  const perMin = checkRateLimit(`chat:min:${actorId}`, isGuest ? 30 : 10, 60_000);
  if (!perMin.ok) return rateLimitedResponse(perMin.retryAfterSec, cors);
  if (!tools.jev && !tools.ai) return fail(503, "ai_not_configured", "지금은 글로 묻는 질문에 답할 수 없어요.");

  const count = { userId: actorId, feature: "chat", nowMs } as const;
  // 위키를 새로 읽어야 하면 횟수를 확인하는 동안 같이 읽는다. 읽지 못했으면 기억하지 않는다. 위키 없이도 데이터로 답할 수 있다
  const fresh = wikiReady && nowMs - wikiReady.at <= WIKI_READY_TTL_MS ? wikiReady.topics : null;
  const [budget, topics] = await Promise.all([
    consumeAiDailyBudget(env, { ...count, ...(isGuest ? { isGuest: true, userLimitOverride: DEFAULT_GUEST_LIMIT_CHAT } : {}) }, fetchFn),
    fresh ?? loadWikiReady(env, nowMs, fetchFn),
  ]);
  if (!fresh) wikiReady = topics ? { at: nowMs, topics } : null;
  if (!budget.ok) return fail(budget.status, budget.error, budget.message, budget.retryAfterSec ? { "retry-after": String(budget.retryAfterSec) } : {});

  const reply = await answerChat(parsed.data, topics ?? [], tools, fetchFn);
  if (reply) return jsonResponse(reply, 200, cors);
  await refundAiDailyBudget(env, { ...count, userCount: budget.userCount }, fetchFn);
  return fail(502, "ai_failed", "지금 답을 가져오지 못했어요.");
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

  const config = readGeminiConfig(env);
  const explainFingerprint = JSON.stringify({
    prompt: EXPLAIN_PROMPT_VERSION,
    model: config?.modelId ?? env.AI_MODEL_ID ?? "",
    reasoningEffort: config?.reasoningEffort ?? "",
    data: parsed.data,
  });
  const cacheKey = `https://cache.jangak.internal/explain/${await sha256Hex(explainFingerprint)}`;
  const cached = await readEdgeCache(cacheKey);
  if (cached) {
    try {
      const hit = JSON.parse(cached.body) as {
        model: string;
        explanation: unknown;
        jevCheck?: unknown;
      };
      const jevCheck = parseStudentJevCheck(hit.jevCheck);
      return jsonResponse(
        {
          status: "ok",
          model: hit.model,
          explanation: hit.explanation,
          ...(jevCheck ? { jevCheck } : {}),
          cached: true,
        },
        200,
        cors,
      );
    } catch {
      // 손상된 캐시는 무시하고 새로 생성한다.
    }
  }

  if (!config) {
    return fail(503, "ai_not_configured", "AI 설명을 아직 쓸 수 없어요(관리자 설정 전).");
  }

  const nowMs = Date.now();
  const budget = await consumeAiDailyBudget(
    env,
    { userId: auth.userId, feature: "explain", nowMs },
    fetchFn,
  );
  if (!budget.ok) {
    return jsonResponse(
      { status: "error", error: budget.error, message: budget.message },
      budget.status,
      {
        ...cors,
        ...(budget.retryAfterSec ? { "retry-after": String(budget.retryAfterSec) } : {}),
      },
    );
  }

  const [result, jevOutcome] = await Promise.all([
    explainScholarshipWithGemini(parsed.data, config, fetchFn),
    checkStudentExplainWithJev(parsed.data, readDecisionConfig(env, "student"), fetchFn),
  ]);
  if (result.status === "failed") {
    // 받지 못한 설명 때문에 오늘 남은 횟수가 줄지 않게 한다
    await refundAiDailyBudget(env, { userId: auth.userId, feature: "explain", userCount: budget.userCount, nowMs }, fetchFn);
    return jsonResponse(
      {
        status: "error",
        error: "ai_failed",
        message: "AI 설명을 만들지 못했어요. 오늘 횟수는 그대로예요. 잠시 뒤 다시 해 주세요.",
        reason: result.reason,
      },
      502,
      cors,
    );
  }

  const jevCheck = jevOutcome.status === "ok" ? jevOutcome.check : null;
  const payload = {
    status: "ok",
    model: result.model,
    explanation: result.explanation,
    ...(jevCheck ? { jevCheck } : {}),
  };
  await writeEdgeCache(
    cacheKey,
    JSON.stringify({
      model: result.model,
      explanation: result.explanation,
      ...(jevCheck ? { jevCheck } : {}),
    }),
    EXPLAIN_CACHE_TTL_SEC,
  );
  return jsonResponse(payload, 200, cors);
}

const app = {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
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
        reasoningEffort: env.AI_REASONING_EFFORT,
      });

      const jev = await checkDraftWithJev(
        {
          title: result.draft.title,
          startsAt: result.draft.startsAt,
          endsAt: result.draft.endsAt,
          amount: result.draft.amount,
          grades: result.draft.target.grades,
          minGpa: result.draft.target.minGpa,
          gpaScale: result.draft.target.gpaScale,
          requiredDocuments: result.draft.requiredDocuments,
          eligibility: result.draft.eligibility,
        },
        validated.data.rawText,
        readDecisionConfig(env, "public"),
      );
      const draftToSave =
        jev.status === "ok" ? { ...result.draft, aiCheck: jev.check } : result.draft;

      const rawCatalogKey =
        typeof rawBody === "object" &&
        rawBody !== null &&
        "catalogKey" in rawBody &&
        typeof (rawBody as { catalogKey?: unknown }).catalogKey === "string"
          ? (rawBody as { catalogKey: string }).catalogKey.trim()
          : "";
      const catalogKey = /^[a-z0-9_-]{1,64}$/.test(rawCatalogKey) ? rawCatalogKey : null;

      let created;
      try {
        created = await store.addDraft(draftToSave, extractHash, null, catalogKey);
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

    if (pathname === "/api/jobs") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "GET",
        });
      }
      const page = readJobsPage(request);
      // 화면 하나가 쪽 수만큼 부르므로 횟수 제한도 쪽마다 따로 센다
      const blocked = enforcePublicLimit(request, page > 1 ? `jobs-${page}` : "jobs", cors);
      if (blocked) return blocked;

      const cacheKey = page > 1 ? `${JOBS_CACHE_KEY}?p=${page}` : JOBS_CACHE_KEY;
      const cached = await readEdgeCache(cacheKey);
      if (cached) {
        return new Response(cached.body, {
          status: 200,
          headers: {
            ...JSON_HEADERS,
            ...cors,
            "cache-control": `public, max-age=${JOBS_CACHE_TTL_SEC}, stale-while-revalidate=300`,
            "x-cache": "HIT",
          },
        });
      }

      const pool = await loadPublicJobPool(env, fetch, Date.now(), page, (task) => ctx.waitUntil(task));
      const bodyText = JSON.stringify({
        jobs: pool.jobs,
        count: pool.jobs.length,
        sources: pool.sources,
      });
      // 못 받은 답을 저장하면 다시 받을 수 있는데도 모두가 "0건"을 본다
      const missing = pool.sources.alio.status === "unavailable" || pool.sources.saramin.status === "unavailable";
      if (!missing) await writeEdgeCache(cacheKey, bodyText, JOBS_CACHE_TTL_SEC);
      return new Response(bodyText, {
        status: 200,
        headers: {
          ...JSON_HEADERS,
          ...cors,
          "cache-control": missing ? "no-store" : `public, max-age=${JOBS_CACHE_TTL_SEC}, stale-while-revalidate=300`,
          "x-cache": "MISS",
        },
      });
    }

    if (pathname === "/api/jobs/recommend") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "POST",
        });
      }
      if (request.headers.get("accept")?.includes(JOB_RECOMMEND_STREAM_TYPE)) {
        return streamJobRecommend((onStage) => handleJobRecommend(request, env, cors, fetch, onStage), cors);
      }
      return handleJobRecommend(request, env, cors, fetch);
    }

    if (pathname === "/api/chat") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "POST" });
      }
      return handleChat(request, env, cors, fetch, (work) => ctx.waitUntil(work));
    }

    if (pathname === "/api/timetable/read") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "POST" });
      }
      return handleTimetableRead(request, env, cors, fetch);
    }

    if (pathname === "/api/admin/jobs/extract") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "POST",
        });
      }
      const admin = await requireAdmin(request, env, cors);
      if (!admin.ok) return admin.response;
      const limit = checkRateLimit(`job-extract:${admin.userId ?? "token"}`, 15, 60_000);
      if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec, cors);

      const storeCheck = requireJobStore(env, cors);
      if (!storeCheck.ok) return storeCheck.response;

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
                "경기대 사이트는 robots.txt 정책을 존중해 자동 수집하지 않아요. 공고 본문을 직접 붙여 넣어 주세요.",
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

      const parsed = aiJobExtractRequestSchema.safeParse(candidateBody);
      if (!parsed.success) {
        return jsonResponse(
          {
            error: "invalid_request",
            message: parsed.error.issues[0]?.message ?? "공고 추출 요청 형식을 확인해 주세요.",
          },
          400,
          cors,
        );
      }

      const extractHash = await extractHashOf(parsed.data.sourceUrl, parsed.data.rawText);
      let existing;
      try {
        existing = await storeCheck.store.findByExtractHash(extractHash);
      } catch (error) {
        return storeFailure(error, cors);
      }
      if (existing) {
        return jsonResponse(
          { engine: "duplicate", duplicate: true, job: existing },
          200,
          cors,
        );
      }

      const config = readGeminiConfig(env);
      if (!config) {
        return jsonResponse(
          {
            error: "ai_not_configured",
            message: "AI 키가 아직 설정되지 않았어요. 직접 등록 폼을 이용해 주세요.",
          },
          503,
          cors,
        );
      }

      const extracted = await extractJobPostingWithGemini(parsed.data, config, fetch);
      if (extracted.status === "failed") {
        return jsonResponse(
          {
            error: "ai_failed",
            message: "AI로 공고 초안을 뽑지 못했어요. 직접 등록으로 입력해 주세요.",
            reason: extracted.reason,
          },
          502,
          cors,
        );
      }

      let created;
      try {
        created = await storeCheck.store.addDraft(
          extracted.draft,
          parsed.data.sourceUrl,
          extractHash,
          admin.userId,
        );
      } catch (error) {
        return storeFailure(error, cors);
      }

      return jsonResponse(
        { engine: "gemini", model: extracted.model, duplicate: false, job: created },
        200,
        cors,
      );
    }

    if (pathname === "/api/admin/jobs") {
      const admin = await requireAdmin(request, env, cors);
      if (!admin.ok) return admin.response;
      const storeCheck = requireJobStore(env, cors);
      if (!storeCheck.ok) return storeCheck.response;

      if (request.method === "GET") {
        const statusParam = new URL(request.url).searchParams.get("status") ?? "all";
        const filterStatus =
          statusParam === "draft" || statusParam === "verified" || statusParam === "hidden"
            ? statusParam
            : "all";
        let allJobs: JobPosting[];
        try {
          allJobs = await storeCheck.store.list("all");
        } catch (error) {
          return storeFailure(error, cors);
        }
        const nowMs = Date.now();
        const counts = {
          all: allJobs.length,
          draft: allJobs.filter((item) => item.status === "draft").length,
          verified: allJobs.filter((item) => item.status === "verified").length,
          hidden: allJobs.filter((item) => item.status === "hidden").length,
          expiredVerified: allJobs.filter(
            (item) => item.status === "verified" && item.endsAt !== null && Date.parse(item.endsAt) < nowMs,
          ).length,
        };
        const jobs =
          filterStatus === "all"
            ? allJobs
            : allJobs.filter((item) => item.status === filterStatus);
        return jsonResponse({ jobs, count: jobs.length, counts }, 200, cors);
      }

      if (request.method === "POST") {
        const rawBody = await readJsonBody(request);
        const parsed = manualJobCreateSchema.safeParse(rawBody);
        if (!parsed.success) {
          return jsonResponse(
            {
              error: "invalid_request",
              message: parsed.error.issues[0]?.message ?? "입력한 공고 형식을 확인해 주세요.",
            },
            400,
            cors,
          );
        }
        let created;
        try {
          created = await storeCheck.store.addManual(parsed.data, admin.userId);
        } catch (error) {
          return storeFailure(error, cors);
        }
        await deleteEdgeCache(JOBS_CACHE_KEY);
        return jsonResponse({ job: created }, 201, cors);
      }

      return jsonResponse({ error: "method_not_allowed" }, 405, {
        ...cors,
        allow: "GET, POST",
      });
    }

    const adminJobStatusMatch = pathname.match(/^\/api\/admin\/jobs\/([^/]+)\/status$/);
    if (adminJobStatusMatch) {
      if (request.method !== "PATCH") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "PATCH",
        });
      }
      const admin = await requireAdmin(request, env, cors);
      if (!admin.ok) return admin.response;
      const storeCheck = requireJobStore(env, cors);
      if (!storeCheck.ok) return storeCheck.response;

      const rawBody = await readJsonBody(request);
      const parsed = jobStatusPatchSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonResponse(
          { error: "invalid_request", message: "상태 변경 형식이 올바르지 않아요." },
          400,
          cors,
        );
      }
      let updated;
      try {
        updated = await storeCheck.store.setStatus(
          adminJobStatusMatch[1] ?? "",
          parsed.data.status,
          admin.userId,
          parsed.data.reason,
        );
      } catch (error) {
        return storeFailure(error, cors);
      }
      if (!updated) return jsonResponse({ error: "not_found" }, 404, cors);
      await deleteEdgeCache(JOBS_CACHE_KEY);
      return jsonResponse({ job: updated }, 200, cors);
    }

    const adminJobMatch = pathname.match(/^\/api\/admin\/jobs\/([^/]+)$/);
    if (adminJobMatch) {
      const jobId = adminJobMatch[1] ?? "";

      if (request.method === "PATCH") {
        const admin = await requireAdmin(request, env, cors);
        if (!admin.ok) return admin.response;
        const storeCheck = requireJobStore(env, cors);
        if (!storeCheck.ok) return storeCheck.response;
        const rawBody = await readJsonBody(request);
        const parsed = jobPatchSchema.safeParse(rawBody);
        if (!parsed.success) {
          return jsonResponse(
            { error: "invalid_request", message: "수정할 공고 형식이 올바르지 않아요." },
            400,
            cors,
          );
        }
        let updated;
        try {
          updated = await storeCheck.store.update(jobId, parsed.data, admin.userId);
        } catch (error) {
          return storeFailure(error, cors);
        }
        if (!updated) return jsonResponse({ error: "not_found" }, 404, cors);
        await deleteEdgeCache(JOBS_CACHE_KEY);
        return jsonResponse({ job: updated }, 200, cors);
      }

      if (request.method === "DELETE") {
        const owner = await requireOwner(request, env, cors);
        if (!owner.ok) return owner.response;
        const storeCheck = requireJobStore(env, cors);
        if (!storeCheck.ok) return storeCheck.response;
        let deleted;
        try {
          deleted = await storeCheck.store.remove(jobId);
        } catch (error) {
          return storeFailure(error, cors);
        }
        if (!deleted) return jsonResponse({ error: "not_found" }, 404, cors);
        await deleteEdgeCache(JOBS_CACHE_KEY);
        return jsonResponse({ ok: true }, 200, cors);
      }

      return jsonResponse({ error: "method_not_allowed" }, 405, {
        ...cors,
        allow: "PATCH, DELETE",
      });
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
      if (outcome.late) {
        ctx.waitUntil(alertOperator(env, "data", { 이름: "한국장학재단 장학금 목록", 기준일: outcome.list.dataDate, 건수: `${outcome.list.items.length}` }, fetch, Date.now()));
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

      const feed = await readVerifiedFeed(env, cors);
      if (!feed.ok) return feed.response;
      const ics = buildIcs({
        name: "대학생zip 장학금 일정",
        events: schedulesToExportEvents(JSON.parse(feed.body).schedules as Parameters<typeof schedulesToExportEvents>[0]),
        nowMs: Date.now(),
      });
      return new Response(ics, {
        status: 200,
        headers: {
          ...cors,
          "content-type": "text/calendar; charset=utf-8",
          "content-disposition": 'inline; filename="daehaksaeng-zip-calendar.ics"',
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

      const feed = await readVerifiedFeed(env, cors);
      if (!feed.ok) return feed.response;
      return new Response(feed.body, {
        status: 200,
        headers: {
          ...JSON_HEADERS,
          ...cors,
          "cache-control": `public, max-age=${SCHEDULES_CACHE_TTL_SEC}, stale-while-revalidate=300`,
          "x-cache": feed.cache,
        },
      });
    }

    if (pathname === "/api/admin/me") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "GET",
        });
      }
      const admin = await requireAdmin(request, env, cors);
      if (!admin.ok) return admin.response;
      return jsonResponse({ role: admin.role, userId: admin.userId, via: admin.via }, 200, cors);
    }

    if (pathname === "/api/admin/notices/copy") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "POST" });
      }
      const admin = await requireAdmin(request, env, cors);
      if (!admin.ok) return admin.response;
      const userId = admin.userId ?? "token";
      const limit = checkRateLimit(`notice-copy:${userId}`, 10, 60_000);
      if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec, cors);

      const parsed = noticeCopyRequestSchema.safeParse(await readJsonBody(request));
      if (!parsed.success) {
        return jsonResponse(
          { error: "invalid_request", message: parsed.error.issues[0]?.message ?? "공지 내용을 확인해 주세요." },
          400,
          cors,
        );
      }
      const config = readGeminiConfig(env);
      if (!config) return jsonResponse(rulesCopy(parsed.data), 200, cors);

      const nowMs = Date.now();
      const budget = await consumeAiDailyBudget(env, { userId, feature: "notice_copy", nowMs }, fetch);
      // 한도를 넘었거나 횟수를 못 세어도 일은 멈추지 않게 규칙으로 쓴 글을 준다
      if (!budget.ok) return jsonResponse(rulesCopy(parsed.data), 200, cors);
      const written = await writeNoticeCopyWithAi(parsed.data, config, fetch);
      if (written.engine === "rules") {
        await refundAiDailyBudget(env, { userId, feature: "notice_copy", userCount: budget.userCount, nowMs }, fetch);
      }
      return jsonResponse(written, 200, cors);
    }

    if (pathname === "/api/admin/schedules") {
      const admin = await requireAdmin(request, env, cors);
      if (!admin.ok) return admin.response;
      const storeCheck = requireStore(env, cors);
      if (!storeCheck.ok) return storeCheck.response;

      if (request.method === "GET") {
        const statusParam = new URL(request.url).searchParams.get("status") ?? "all";
        const filterStatus =
          statusParam === "draft" || statusParam === "verified" || statusParam === "hidden"
            ? statusParam
            : "all";
        let schedules;
        let allForCounts;
        try {
          allForCounts = await storeCheck.store.list("all");
          schedules =
            filterStatus === "all"
              ? allForCounts
              : allForCounts.filter((item) => item.status === filterStatus);
        } catch (error) {
          return storeFailure(error, cors);
        }
        const nowMs = Date.now();
        const counts = {
          all: allForCounts.length,
          draft: allForCounts.filter((item) => item.status === "draft").length,
          verified: allForCounts.filter((item) => item.status === "verified").length,
          hidden: allForCounts.filter((item) => item.status === "hidden").length,
          expiredVerified: allForCounts.filter(
            (item) => item.status === "verified" && item.endsAt !== null && Date.parse(item.endsAt) < nowMs,
          ).length,
        };
        const sorted = [...schedules].sort((a, b) => {
          if (filterStatus === "draft") {
            const flagDiff = Number(b.aiCheck?.flagged === true) - Number(a.aiCheck?.flagged === true);
            if (flagDiff !== 0) return flagDiff;
          }
          const ta = Date.parse(a.updatedAt ?? a.verifiedAt ?? a.startsAt ?? "") || 0;
          const tb = Date.parse(b.updatedAt ?? b.verifiedAt ?? b.startsAt ?? "") || 0;
          return tb - ta;
        });
        return jsonResponse({ schedules: sorted, count: sorted.length, counts }, 200, cors);
      }

      if (request.method === "POST") {
        const rawBody = await readJsonBody(request);
        const parsed = manualScheduleCreateSchema.safeParse(rawBody);
        if (!parsed.success) {
          return jsonResponse(
            {
              error: "invalid_request",
              message: parsed.error.issues[0]?.message ?? "입력한 일정 형식을 확인해 주세요.",
            },
            400,
            cors,
          );
        }
        if (!isSafePublicHttpUrl(parsed.data.sourceUrl)) {
          return jsonResponse(
            {
              error: "invalid_source_url",
              message: "외부 공개 http/https 원문 주소만 등록할 수 있어요.",
            },
            400,
            cors,
          );
        }
        let created;
        try {
          created = await storeCheck.store.addManual(parsed.data, admin.userId);
        } catch (error) {
          return storeFailure(error, cors);
        }
        if (created.status === "verified") {
          await deleteEdgeCache(SCHEDULES_CACHE_KEY);
        }
        return jsonResponse({ schedule: created }, 201, cors);
      }

      return jsonResponse({ error: "method_not_allowed" }, 405, {
        ...cors,
        allow: "GET, POST",
      });
    }

    const scheduleStatusMatch = pathname.match(/^\/api\/admin\/schedules\/([^/]+)\/status$/);
    if (scheduleStatusMatch) {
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

      const rawBody = await readJsonBody(request);
      const parsed = scheduleStatusPatchSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonResponse(
          { error: "invalid_request", message: "바꿀 상태 형식이 올바르지 않아요." },
          400,
          cors,
        );
      }
      let updated;
      try {
        updated = await storeCheck.store.setStatus(
          scheduleStatusMatch[1] ?? "",
          parsed.data.status,
          admin.userId,
          parsed.data.reason,
        );
      } catch (error) {
        return storeFailure(error, cors);
      }
      if (!updated) {
        return jsonResponse({ error: "not_found" }, 404, cors);
      }
      await deleteEdgeCache(SCHEDULES_CACHE_KEY);
      return jsonResponse({ schedule: updated }, 200, cors);
    }

    const schedulePatchMatch = pathname.match(/^\/api\/admin\/schedules\/([^/]+)$/);
    if (schedulePatchMatch) {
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
          {
            error: "invalid_request",
            message: parsed.error.issues[0]?.message ?? "수정할 일정 값의 형식이 올바르지 않아요.",
          },
          400,
          cors,
        );
      }
      if (parsed.data.sourceUrl && !isSafePublicHttpUrl(parsed.data.sourceUrl)) {
        return jsonResponse(
          { error: "invalid_source_url", message: "외부 공개 http/https 원문 주소만 쓸 수 있어요." },
          400,
          cors,
        );
      }
      let updated;
      try {
        updated = await storeCheck.store.updateSchedule(
          schedulePatchMatch[1] ?? "",
          parsed.data,
          admin.userId,
          { draftOnly: false },
        );
      } catch (error) {
        return storeFailure(error, cors);
      }
      if (!updated) {
        return jsonResponse({ error: "not_found" }, 404, cors);
      }
      await deleteEdgeCache(SCHEDULES_CACHE_KEY);
      return jsonResponse({ schedule: updated }, 200, cors);
    }

    if (pathname === "/api/contact") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "POST" });
      }
      const ct = request.headers.get("content-type")?.toLowerCase() ?? "";
      if (!ct.includes("application/json")) {
        return jsonResponse(
          { error: "unsupported_media_type", message: "JSON 형식으로만 보낼 수 있어요." },
          415,
          cors,
        );
      }
      if (
        request.headers.has("origin") &&
        allowedOriginsFromEnv(env.ALLOWED_ORIGIN).length > 0 &&
        !isAllowedOrigin(request, env)
      ) {
        return jsonResponse(
          { error: "forbidden_origin", message: "허용된 사이트에서만 문의를 보낼 수 있어요." },
          403,
          cors,
        );
      }
      // 로그인 없이도 보낼 수 있다. 같은 곳에서 한 시간에 5건, 전체 60건까지
      const limit = checkRateLimit(`contact:${readClientIp(request)}`, 5, 3_600_000);
      if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec, cors);
      const globalLimit = checkRateLimit("contact:global", 60, 3_600_000);
      if (!globalLimit.ok) return rateLimitedResponse(globalLimit.retryAfterSec, cors);
      const parsed = createInquiryRequestSchema.safeParse(await readJsonBody(request));
      if (!parsed.success) {
        return jsonResponse(
          { error: "invalid_request", message: "문의 내용을 5~2,000자로 적고, 메일은 비우거나 올바르게 적어 주세요." },
          400,
          cors,
        );
      }
      // 사람에게 안 보이는 칸이 채워져 있으면 봇이다. 저장하지 않고 받은 척만 한다
      if (parsed.data.website) return jsonResponse({ ok: true }, 201, cors);
      const auth = request.headers.has("authorization") ? await verifySupabaseUser(request, env, fetch) : null;
      const created = await createInquiry(env, auth?.ok ? auth.userId : null, parsed.data, fetch);
      if (!created.ok) return jsonResponse({ error: created.error, message: created.message }, created.status, cors);
      return jsonResponse({ ok: true }, 201, cors);
    }

    if (pathname === "/api/reports") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "POST",
        });
      }
      const auth = await verifySupabaseUser(request, env, fetch);
      if (!auth.ok) {
        return jsonResponse({ error: auth.error, message: auth.message }, auth.status, cors);
      }
      const limit = checkRateLimit(`report:${auth.userId}`, 5, 3_600_000);
      if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec, cors);

      const rawBody = await readJsonBody(request);
      const parsed = createReportRequestSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonResponse(
          {
            error: "invalid_request",
            message: "제보 내용을 5~2,000자로 적고 올바른 공고 링크를 넣어 주세요.",
          },
          400,
          cors,
        );
      }
      const created = await createStudentReport(env, auth.userId, parsed.data, fetch);
      if (!created.ok) return opsFailure(created, cors);
      return jsonResponse({ ok: true, id: created.value.id }, 201, cors);
    }

    if (pathname === "/api/admin/reports") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "GET",
        });
      }
      const admin = await requireAdmin(request, env, cors);
      if (!admin.ok) return admin.response;

      const statusParam = new URL(request.url).searchParams.get("status") === "all" ? "all" : "pending";
      const result = await listAnonymousReports(env, statusParam, fetch);
      if (!result.ok) return opsFailure(result, cors);
      return jsonResponse({ reports: result.value, count: result.value.length }, 200, cors);
    }

    const reportConvertMatch = pathname.match(/^\/api\/admin\/reports\/([^/]+)\/convert$/);
    if (reportConvertMatch) {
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

      const reportRes = await getAnonymousReportById(env, reportConvertMatch[1] ?? "", fetch);
      if (!reportRes.ok) return opsFailure(reportRes, cors);
      const report = reportRes.value;
      if (!report.sourceUrl) {
        return jsonResponse(
          {
            error: "source_url_required",
            message: "원문 링크가 없는 제보는 바로 초안으로 넘길 수 없어요. 새 공고 등록 탭에서 링크와 함께 등록해 주세요.",
          },
          400,
          cors,
        );
      }
      const rawText = [report.targetTitle, report.message].filter(Boolean).join("\n\n").trim();
      if (rawText.length < 10) {
        return jsonResponse(
          {
            error: "message_too_short",
            message: "제보 본문이 너무 짧아 AI 초안을 만들기 어려워요. 직접 등록해 주세요.",
          },
          400,
          cors,
        );
      }
      const extractHash = await extractHashOf(report.sourceUrl, rawText);
      let draft;
      try {
        const result = await extractWithGeminiOrFallback(
          {
            title: report.targetTitle ?? undefined,
            sourceUrl: report.sourceUrl,
            rawText,
          },
          {
            apiKey: env.AI_API_KEY,
            modelId: env.AI_MODEL_ID,
            fallbackModelId: env.AI_FALLBACK_MODEL_ID,
            reasoningEffort: env.AI_REASONING_EFFORT,
          },
        );
        const jev = await checkDraftWithJev(
          {
            title: result.draft.title,
            startsAt: result.draft.startsAt,
            endsAt: result.draft.endsAt,
            amount: result.draft.amount,
            grades: result.draft.target.grades,
            eligibility: result.draft.eligibility,
          },
          rawText,
          // 제보는 학생이 쓴 글이다
          readDecisionConfig(env, "student"),
        );
        const draftToSave =
          jev.status === "ok" ? { ...result.draft, aiCheck: jev.check } : result.draft;
        draft = await storeCheck.store.addDraft(
          draftToSave,
          extractHash,
          null,
          report.catalogKey,
        );
      } catch (error) {
        return storeFailure(error, cors);
      }
      const marked = await markReportConverted(env, report.id, draft.id, admin.userId, fetch);
      if (!marked.ok) return opsFailure(marked, cors);
      return jsonResponse({ draft, report: marked.value }, 200, cors);
    }

    const reportResolveMatch = pathname.match(/^\/api\/admin\/reports\/([^/]+)\/resolve$/);
    if (reportResolveMatch) {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "POST",
        });
      }
      const admin = await requireAdmin(request, env, cors);
      if (!admin.ok) return admin.response;

      const rawBody = await readJsonBody(request);
      const parsed = resolveReportSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonResponse(
          { error: "invalid_request", message: "처리 상태와 메모 형식을 확인해 주세요." },
          400,
          cors,
        );
      }
      const resolved = await resolveReport(
        env,
        reportResolveMatch[1] ?? "",
        parsed.data.status,
        parsed.data.note,
        admin.userId,
        fetch,
      );
      if (!resolved.ok) return opsFailure(resolved, cors);
      return jsonResponse({ report: resolved.value }, 200, cors);
    }

    if (pathname === "/api/owner/overview") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "GET",
        });
      }
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;
      const storeCheck = requireStore(env, cors);
      if (!storeCheck.ok) return storeCheck.response;

      const [overview, system] = await Promise.all([
        getOwnerOverview(env, storeCheck.store, fetch),
        getSystemStatus(env, fetch),
      ]);
      if (!overview.ok) return opsFailure(overview, cors);
      return jsonResponse({ ...overview.value, ...system } satisfies OwnerOverview, 200, cors);
    }

    if (pathname === "/api/owner/feeds") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "GET" });
      }
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;
      const feeds = await getFeedStatuses(env, (task) => ctx.waitUntil(task), fetch);
      return jsonResponse({ feeds }, 200, cors);
    }

    if (pathname === "/api/owner/visits") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "GET" });
      }
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;
      const visits = await fetchVisitStats(env, fetch);
      if (visits.status === "ok") return jsonResponse({ stats: visits.stats }, 200, cors);
      if (visits.status === "off") return jsonResponse({ stats: null }, 200, cors);
      const message = {
        bad_key: "구글이 서비스 계정 키를 받아 주지 않아요. GA4_SERVICE_ACCOUNT_KEY를 새 키로 바꿔 주세요.",
        denied: "구글이 통계를 보여 주지 않아요. 애널리틱스 속성에 서비스 계정이 뷰어로 들어 있는지, Google Analytics Data API가 켜져 있는지 확인해 주세요.",
        failed: "구글에서 방문 통계를 받지 못했어요. 잠시 뒤 다시 시도해 주세요.",
      }[visits.status];
      return jsonResponse({ error: `visits_${visits.status}`, message }, 502, cors);
    }

    // 챗봇 답의 "틀렸어요". 로그인하지 않아도 누를 수 있고, 누가 눌렀는지는 적지 않는다
    if (pathname === "/api/chat/flag") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "POST" });
      }
      if (!isAllowedOrigin(request, env)) {
        return jsonResponse({ error: "forbidden_origin", message: "허용되지 않은 사이트에서의 요청이에요." }, 403, cors);
      }
      const limit = checkRateLimit(`chat-flag:${readClientIp(request)}`, 20, 600_000);
      if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec, cors);
      const globalLimit = checkRateLimit("chat-flag:global", 300, 3_600_000);
      if (!globalLimit.ok) return rateLimitedResponse(globalLimit.retryAfterSec, cors);
      const parsed = chatFlagRequestSchema.safeParse(await readJsonBody(request));
      if (!parsed.success) return jsonResponse({ error: "invalid_request", message: "보낸 내용이 올바르지 않아요." }, 400, cors);
      const saved = await createChatFlag(env, parsed.data, fetch);
      return saved.ok ? jsonResponse({ ok: true }, 201, cors) : opsFailure(saved, cors);
    }

    if (pathname === "/api/owner/chat-flags") {
      if (request.method !== "GET" && request.method !== "PATCH") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "GET, PATCH" });
      }
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;
      if (request.method === "PATCH") {
        const parsed = chatFlagActionSchema.safeParse(await readJsonBody(request));
        if (!parsed.success) return jsonResponse({ error: "invalid_request", message: "할 일의 형식이 올바르지 않아요." }, 400, cors);
        const done = await actOnChatFlag(env, parsed.data.target, parsed.data.action, fetch);
        if (!done.ok) return opsFailure(done, cors);
        // 숨긴 글로 계속 답하지 않게 기억해 둔 것을 버린다. 다른 서버에서도 5분이면 바뀐다
        wikiReady = null;
      }
      const flags = await listChatFlags(env, fetch);
      return flags.ok ? jsonResponse({ flags: flags.value }, 200, cors) : opsFailure(flags, cors);
    }

    // 챗봇 시험. 검수 전 자료까지 읽으므로 총괄만 쓴다. 학생이 나눠 쓰는 하루 AI 횟수에서는 빼지 않는다
    if (pathname === "/api/owner/chat") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "POST" });
      }
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;
      const limit = checkRateLimit(`wiki-chat:${owner.userId ?? "token"}`, 120, 60_000);
      if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec, cors);
      const parsed = wikiChatRequestSchema.safeParse(await readJsonBody(request));
      if (!parsed.success) {
        return jsonResponse({ error: "invalid_request", message: parsed.error.issues[0]?.message ?? "질문을 확인해 주세요." }, 400, cors);
      }
      const nowMs = Date.now();
      const topics = await loadWikiDrafts(env, nowMs, fetch);
      if (!topics) return jsonResponse({ error: "wiki_unavailable", message: "위키 자료를 읽지 못했어요. 잠시 뒤 다시 해 주세요." }, 502, cors);
      return jsonResponse(await answerFromWiki(parsed.data.question, topics, { ai: readGeminiConfig(env), jev: readDecisionConfig(env, "chat"), nowMs }, fetch), 200, cors);
    }

    if (pathname === "/api/owner/backups") {
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;
      if (!env.KV) return jsonResponse({ error: "not_configured", message: "백업을 둘 곳이 연결되지 않았어요." }, 503, cors);
      if (request.method === "GET") return jsonResponse({ backups: await listBackups(env.KV) }, 200, cors);
      if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "GET, POST" });
      const limit = checkRateLimit("owner-backup", 3, 600_000);
      if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec, cors);
      try {
        const made = await runBackup(env, fetch, Date.now());
        const others = (await listBackups(env.KV)).filter(({ day }) => day !== made?.day);
        // KV 목록에는 방금 넣은 것이 늦게 보일 수 있다
        return jsonResponse({ backups: made ? [made, ...others] : others }, 200, cors);
      } catch (error) {
        logError("backup_failed", { reason: reasonOf(error) });
        return jsonResponse({ error: "backup_failed", message: "백업하지 못했어요. 잠시 뒤 다시 해 주세요." }, 502, cors);
      }
    }

    const backupMatch = /^\/api\/owner\/backups\/(\d{4}-\d{2}-\d{2})(\/restore)?$/.exec(pathname);
    if (backupMatch) {
      const [, day = "", restoring] = backupMatch;
      const allow = restoring ? "POST" : "GET";
      if (request.method !== allow) return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow });
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;
      const missing = () => jsonResponse({ error: "not_found", message: "그날 백업이 없어요." }, 404, cors);
      if (!restoring) {
        const file = env.KV ? await backupFile(env.KV, day) : null;
        return file ? new Response(file, { headers: { ...JSON_HEADERS, ...cors, "cache-control": "no-store" } }) : missing();
      }
      const input = restoreRequestSchema.safeParse(await request.json().catch(() => null));
      if (!input.success) return jsonResponse({ error: "invalid_request", message: "학생 번호가 올바르지 않아요." }, 400, cors);
      try {
        const result = await restoreStudents(env, day, input.data.userId, fetch);
        if (!result) return missing();
        logInfo("backup_restore", { day, one: input.data.userId !== null, ...result });
        return jsonResponse(result, 200, cors);
      } catch (error) {
        logError("restore_failed", { reason: reasonOf(error) });
        return jsonResponse({ error: "restore_failed", message: "되살리지 못했어요. 잠시 뒤 다시 해 주세요." }, 502, cors);
      }
    }

    if (pathname === "/api/owner/crawl") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "POST" });
      }
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;
      // 한 번 돌 때마다 Firecrawl 크레딧과 AI를 쓴다
      const limit = checkRateLimit("owner-crawl", 3, 600_000);
      if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec, cors);
      return jsonResponse(await runScheduledCrawl(env, fetch, Date.now()), 200, cors);
    }

    if (pathname === "/api/owner/inquiries") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "GET" });
      }
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;
      const filter = new URL(request.url).searchParams.get("status") === "all" ? "all" : "new";
      const inquiries = await listInquiries(env, filter, fetch);
      if (!inquiries.ok) return opsFailure(inquiries, cors);
      return jsonResponse({ inquiries: inquiries.value }, 200, cors);
    }

    const ownerInquiryMatch = pathname.match(/^\/api\/owner\/inquiries\/([^/]+)$/);
    if (ownerInquiryMatch) {
      if (request.method !== "PATCH") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "PATCH" });
      }
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;
      const parsed = inquiryStatusPatchSchema.safeParse(await readJsonBody(request));
      if (!parsed.success) {
        return jsonResponse({ error: "invalid_request", message: "바꿀 상태 형식이 올바르지 않아요." }, 400, cors);
      }
      const updated = await setInquiryStatus(env, ownerInquiryMatch[1] ?? "", parsed.data.status, fetch);
      if (!updated.ok) return opsFailure(updated, cors);
      return jsonResponse({ inquiry: updated.value }, 200, cors);
    }

    if (pathname === "/api/owner/admins") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "POST",
        });
      }
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;

      const rawBody = await readJsonBody(request);
      const parsed = ownerAddAdminSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonResponse(
          { error: "invalid_request", message: "올바른 이메일 주소와 표시 이름을 넣어 주세요." },
          400,
          cors,
        );
      }
      const added = await addStaffAdminByEmail(env, parsed.data.email, parsed.data.label, fetch);
      if (!added.ok) return opsFailure(added, cors);
      return jsonResponse({ admin: added.value }, 201, cors);
    }

    const ownerAdminMatch = pathname.match(/^\/api\/owner\/admins\/([^/]+)$/);
    if (ownerAdminMatch) {
      if (request.method !== "DELETE") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "DELETE",
        });
      }
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;

      const removed = await removeStaffAdmin(env, ownerAdminMatch[1] ?? "", owner.userId, fetch);
      if (!removed.ok) return opsFailure(removed, cors);
      return jsonResponse({ ok: true }, 200, cors);
    }

    if (pathname === "/api/owner/sources") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "POST",
        });
      }
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;

      const rawBody = await readJsonBody(request);
      const parsed = ownerSourceCreateSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonResponse(
          {
            error: "invalid_request",
            message: parsed.error.issues[0]?.message ?? "수집 출처 형식을 확인해 주세요.",
          },
          400,
          cors,
        );
      }
      const created = await createCrawlSource(env, parsed.data, fetch);
      if (!created.ok) return opsFailure(created, cors);
      return jsonResponse({ source: created.value }, 201, cors);
    }

    const ownerSourceMatch = pathname.match(/^\/api\/owner\/sources\/([^/]+)$/);
    if (ownerSourceMatch) {
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;
      const sourceId = ownerSourceMatch[1] ?? "";

      if (request.method === "PATCH") {
        const rawBody = await readJsonBody(request);
        const parsed = ownerSourcePatchSchema.safeParse(rawBody);
        if (!parsed.success) {
          return jsonResponse(
            {
              error: "invalid_request",
              message: parsed.error.issues[0]?.message ?? "수정할 출처 형식을 확인해 주세요.",
            },
            400,
            cors,
          );
        }
        const updated = await updateCrawlSource(env, sourceId, parsed.data, fetch);
        if (!updated.ok) return opsFailure(updated, cors);
        return jsonResponse({ source: updated.value }, 200, cors);
      }

      if (request.method === "DELETE") {
        const deleted = await deleteCrawlSource(env, sourceId, fetch);
        if (!deleted.ok) return opsFailure(deleted, cors);
        return jsonResponse({ ok: true }, 200, cors);
      }

      return jsonResponse({ error: "method_not_allowed" }, 405, {
        ...cors,
        allow: "PATCH, DELETE",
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
        item = await storeCheck.store.updateDraft(patchMatch[1] ?? "", parsed.data, admin.userId);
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
        item = await storeCheck.store.reject(rejectMatch[1] ?? "", reason, admin.userId);
      } catch (error) {
        return storeFailure(error, cors);
      }
      if (!item) {
        return jsonResponse({ error: "not_found" }, 404, cors);
      }
      await deleteEdgeCache(SCHEDULES_CACHE_KEY);
      return jsonResponse({ schedule: item }, 200, cors);
    }

    if (pathname === "/api/youth-policies") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "GET",
        });
      }
      const blocked = enforcePublicLimit(request, "youth-policies", cors);
      if (blocked) return blocked;

      const reqUrl = new URL(request.url);
      const rawLimit = Number(reqUrl.searchParams.get("limit") ?? "");
      const limit =
        Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 1000 ? rawLimit : 600;
      const rawRegion = reqUrl.searchParams.get("region")?.trim() ?? "";
      const region = isSidoName(rawRegion) ? rawRegion : undefined;
      const cacheKey = `${YOUTH_POLICIES_CACHE_KEY}?l=${limit}&r=${encodeURIComponent(region ?? "")}`;

      const cached = await readEdgeCache(cacheKey);
      if (cached) {
        return new Response(cached.body, {
          status: 200,
          headers: {
            ...JSON_HEADERS,
            ...cors,
            "cache-control": `public, max-age=${YOUTH_POLICIES_CACHE_TTL_SEC}, stale-while-revalidate=600`,
            "x-cache": "HIT",
          },
        });
      }

      const outcome = await listYouthPolicies(env, { limit, region }, fetch, Date.now());
      if (outcome.status === "not_configured") {
        return jsonResponse(
          { error: "not_configured", message: "청년정책 저장소가 설정되지 않았어요." },
          503,
          cors,
        );
      }
      if (outcome.status === "failed") {
        return jsonResponse(
          { error: "upstream_failed", message: "청년정책 목록을 불러오지 못했어요." },
          502,
          cors,
        );
      }

      const bodyText = JSON.stringify(outcome.data);
      const ttlSec = outcome.data.count > 0 ? YOUTH_POLICIES_CACHE_TTL_SEC : 60;
      await writeEdgeCache(cacheKey, bodyText, ttlSec);
      return new Response(bodyText, {
        status: 200,
        headers: {
          ...JSON_HEADERS,
          ...cors,
          "cache-control": `public, max-age=${ttlSec}, stale-while-revalidate=600`,
          "x-cache": "MISS",
        },
      });
    }

    if (pathname === "/api/admin/youth-policies/sync") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "POST",
        });
      }
      const owner = await requireOwner(request, env, cors);
      if (!owner.ok) return owner.response;
      const limit = checkRateLimit(`youth-sync:${owner.userId ?? "token"}`, 10, 60_000);
      if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec, cors);

      const rawBody = await readJsonBody(request);
      const body =
        typeof rawBody === "object" && rawBody !== null && !Array.isArray(rawBody)
          ? (rawBody as Record<string, unknown>)
          : {};
      const startPage =
        typeof body["startPage"] === "number" && Number.isInteger(body["startPage"])
          ? Math.max(1, Math.min(200, body["startPage"]))
          : 1;
      const maxPages =
        typeof body["maxPages"] === "number" && Number.isInteger(body["maxPages"])
          ? Math.max(1, Math.min(35, body["maxPages"]))
          : 22;

      const result = await syncYouthPolicies(env, fetch, { startPage, maxPages });
      if (result.status === "not_configured") {
        return jsonResponse(
          { error: "not_configured", message: "YOUTH_POLICY_API_KEY 또는 Supabase 설정이 없어요." },
          503,
          cors,
        );
      }
      if (result.status === "failed") {
        return jsonResponse(
          { error: "sync_failed", message: "온통청년 API 동기화에 실패했어요.", result },
          502,
          cors,
        );
      }
      return jsonResponse(result, 200, cors);
    }

    if (pathname === "/api/me") {
      if (request.method !== "DELETE") {
        return jsonResponse({ error: "method_not_allowed" }, 405, {
          ...cors,
          allow: "DELETE",
        });
      }

      const auth = await verifySupabaseUser(request, env, fetch);
      if (!auth.ok) {
        return jsonResponse(
          { status: "error", error: auth.error, message: auth.message },
          auth.status,
          cors,
        );
      }

      const limit = checkRateLimit(`delete_me:${auth.userId}`, 5, 3_600_000);
      if (!limit.ok) {
        return rateLimitedResponse(limit.retryAfterSec, cors);
      }

      const deleted = await deleteUserAccount(auth.userId, env, fetch);
      if (!deleted.ok) {
        return jsonResponse(
          { status: "error", error: deleted.error, message: deleted.message },
          deleted.status,
          cors,
        );
      }
      return jsonResponse({ status: "ok", deleted: true }, 200, cors);
    }

    if (pathname === "/api/push/key") {
      if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "GET" });
      // 개인 열쇠가 없으면 보내지 못하니, 켤 수 있다고 하지 않는다
      const key = env.VAPID_PRIVATE_KEY?.trim() ? (env.VAPID_PUBLIC_KEY?.trim() ?? "") : "";
      return jsonResponse({ key: key || null }, 200, { ...cors, "cache-control": "public, max-age=300" });
    }

    if (pathname === "/api/client-error") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "method_not_allowed" }, 405, { ...cors, allow: "POST" });
      }
      const limit = checkRateLimit(`client-error:${readClientIp(request)}`, 10, 60_000);
      if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec, cors);
      const report = readClientError(await request.text().catch(() => ""));
      if (!report) return jsonResponse({ error: "invalid_request" }, 400, cors);
      logError("client_error", report);
      ctx.waitUntil(alertOperator(env, "screen", report, fetch, Date.now()));
      return new Response(null, { status: 204, headers: { ...JSON_HEADERS, ...cors } });
    }

    return jsonResponse({ error: "not_found" }, 404, cors);
  },

  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    const nowMs = Date.now();
    // 하나가 실패해도 나머지는 돌린다. 실패는 로그에 남기고 운영자에게 메일로 알린다
    const run = async (name: string, job: () => Promise<unknown>): Promise<void> => {
      try {
        logInfo("cron", { name, result: await job() });
      } catch (error) {
        logError("cron_failed", { name, reason: reasonOf(error) });
        await alertOperator(env, "cron", { 이름: name, 까닭: reasonOf(error) }, fetch, nowMs);
      }
    };
    if (controller.cron === CRONS.backup) return run("backup", () => runBackup(env, fetch, nowMs));
    if (controller.cron === CRONS.reminders) return run("reminders", () => sendDueReminders(env, fetch, nowMs));
    if (controller.cron === CRONS.policies) {
      if (!env.YOUTH_POLICY_API_KEY?.trim()) return;
      // 무료 플랜 서브요청 한도를 지키려고 하루에 20쪽씩, 날마다 다음 묶음을 받는다
      return run("youth_policies", () => syncYouthPolicies(env, fetch, { rotate: Math.floor(nowMs / 86_400_000), maxPages: 20, nowMs }));
    }
    await run("notices", () => runScheduledCrawl(env, fetch, nowMs));
    await run("cleanup", () => deleteOldRecords(env, fetch, nowMs));
  },
} satisfies ExportedHandler<Env>;

export default {
  /** 예상하지 못한 오류도 까닭을 담아 답한다. 그냥 두면 학생 화면에는 이유 없는 연결 오류로만 보이고 로그도 남지 않는다 */
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const path = new URL(request.url).pathname;
    const alert = (reason: string): void => ctx.waitUntil(alertOperator(env, "server", { 주소: path, 까닭: reason }, fetch, Date.now()));
    try {
      const response = await app.fetch(request, env, ctx);
      // DB나 바깥 서비스가 멈춰 스스로 오류로 답한 것도 알린다. 503은 키를 넣지 않아 꺼 둔 기능이라 뺀다
      if (response.status >= 500 && response.status !== 503) alert(`${response.status}`);
      return response;
    } catch (error) {
      logError("unhandled", { method: request.method, path, reason: reasonOf(error) });
      alert(reasonOf(error));
      return jsonResponse(
        { status: "error", error: "internal", message: "서버에 문제가 생겼어요. 잠시 뒤 다시 해 주세요." },
        500,
        corsHeadersFor(request, env),
      );
    }
  },
  scheduled: app.scheduled,
} satisfies ExportedHandler<Env>;
