import {
  aiUsageRowsSchema,
  idRowsSchema,
  inquiryRowsSchema,
  JOBS_PAGE_COUNT,
  SERVER_KEYS,
  sourceCheckRowsSchema,
  syncedAtRowsSchema,
  type AiUsage,
  type FeedId,
  type FeedStatus,
  type Inquiry,
  type InquiryStatus,
  type OwnerOverview,
  type ServerKey,
} from "@kgu/shared";

import { notConfigured, unavailable, UUID_PATTERN, type OpsResult } from "./admin-ops.ts";
import { kstDateStr, NOTICE_COPY_BUCKET_PREFIX, readAiBudgetLimits, TIMETABLE_BUCKET_PREFIX, type AiBudgetEnv } from "./ai-budget.ts";
import { countChatFlags } from "./chat-flags.ts";
import { readDecisionConfig, type DecisionEnv } from "./decision.ts";
import { fetchJobAlio, JOB_ALIO_SHOW_FIRST_MS, type RunLater } from "./job-alio.ts";
import { fetchSaraminJobs } from "./job-saramin.ts";
import { createJobStore } from "./job-store.ts";
import { fetchKosaf } from "./kosaf.ts";
import { readSupabaseRestConfig } from "./store.ts";

/**
 * 개발자 화면(/dev) 전용: 문의함 · AI 사용량 · 서버 키 상태 · 자동 수집 상태.
 * 부르는 쪽(index.ts)이 owner인지 먼저 확인한다. 장학팀(staff)은 부를 수 없다.
 *
 * - 문의의 user_id는 읽지도 않는다. AI 사용량은 합계만 내보내고 누가 썼는지는 내보내지 않는다.
 * - 서버 키는 들어 있는지만 알려 주고 값은 내보내지 않는다.
 */

export type OwnerOpsEnv = AiBudgetEnv & { readonly [Key in ServerKey]?: string } & Pick<DecisionEnv, "DECISION_MODEL_ID" | "DECISION_DAILY_TOKENS" | "KV">;

const REQUEST_TIMEOUT_MS = 8_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const USAGE_DAYS = 7;
/** 매일 07:00에 받는 자료는 두 시간 늦는 것까지 정상으로 본다. */
const DAILY_LATE_MS = 26 * HOUR_MS;
const INQUIRY_COLUMNS = "id,message,reply_email,page,status,notified,created_at";
const INQUIRY_LIMIT = 100;

type Parser<T> = { safeParse(input: unknown): { success: true; data: T } | { success: false } };

/** Supabase 표를 읽거나 고친다. 연결 실패·오류 응답·모양이 다른 응답은 모두 null. */
async function queryRows<T>(
  env: OwnerOpsEnv,
  path: string,
  parser: Parser<T>,
  fetchFn: typeof fetch,
  init: { readonly method?: "PATCH"; readonly body?: string; readonly prefer?: string } = {},
): Promise<{ readonly rows: T; readonly total: number } | null> {
  const rest = readSupabaseRestConfig(env);
  if (!rest) return null;
  try {
    const response = await fetchFn(`${rest.baseUrl}/rest/v1/${path}`, {
      method: init.method ?? "GET",
      headers: {
        apikey: rest.serviceKey,
        authorization: `Bearer ${rest.serviceKey}`,
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...(init.prefer ? { prefer: init.prefer } : {}),
      },
      ...(init.body ? { body: init.body } : {}),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const parsed = parser.safeParse(await response.json().catch(() => null));
    if (!parsed.success) return null;
    // "prefer: count=exact"로 부르면 전체 행 수가 "0-0/603"의 뒤쪽에 온다(한 행도 없으면 "*/0")
    const total = Number(response.headers.get("content-range")?.split("/")[1]);
    return { rows: parsed.data, total: Number.isInteger(total) ? total : 0 };
  } catch {
    return null;
  }
}

// ── 문의함 ───────────────────────────────────────────────────────────────────

type InquiryRow = ReturnType<typeof inquiryRowsSchema.parse>[number];

function toInquiry(row: InquiryRow): Inquiry {
  return {
    id: row.id,
    message: row.message,
    replyEmail: row.reply_email,
    page: row.page,
    status: row.status,
    notified: row.notified,
    createdAt: row.created_at,
  };
}

export async function listInquiries(
  env: OwnerOpsEnv,
  filter: "new" | "all",
  fetchFn: typeof fetch = fetch,
): Promise<OpsResult<Inquiry[]>> {
  if (!readSupabaseRestConfig(env)) return notConfigured();
  const onlyNew = filter === "new" ? "&status=eq.new" : "";
  const result = await queryRows(
    env,
    `inquiries?select=${INQUIRY_COLUMNS}${onlyNew}&order=created_at.desc&limit=${INQUIRY_LIMIT}`,
    inquiryRowsSchema,
    fetchFn,
  );
  return result ? { ok: true, value: result.rows.map(toInquiry) } : unavailable();
}

export async function setInquiryStatus(
  env: OwnerOpsEnv,
  id: string,
  status: InquiryStatus,
  fetchFn: typeof fetch = fetch,
): Promise<OpsResult<Inquiry>> {
  if (!readSupabaseRestConfig(env)) return notConfigured();
  const notFound = { ok: false, status: 404, error: "not_found", message: "문의를 찾지 못했어요." } as const;
  if (!UUID_PATTERN.test(id)) return notFound;
  const result = await queryRows(env, `inquiries?id=eq.${id}&select=${INQUIRY_COLUMNS}`, inquiryRowsSchema, fetchFn, {
    method: "PATCH",
    body: JSON.stringify({ status }),
    prefer: "return=representation",
  });
  if (!result) return unavailable();
  const row = result.rows[0];
  return row ? { ok: true, value: toInquiry(row) } : notFound;
}

// ── AI 사용량 · 서버 키 ──────────────────────────────────────────────────────

async function readAiUsage(env: OwnerOpsEnv, fetchFn: typeof fetch, nowMs: number): Promise<AiUsage | null> {
  const dates = Array.from({ length: USAGE_DAYS }, (_, back) => kstDateStr(nowMs - back * DAY_MS));
  const [today, oldest] = [dates[0]!, dates[USAGE_DAYS - 1]!];
  const columns = "select=usage_date,scope,bucket_key,count";
  const [totals, people] = await Promise.all([
    queryRows(env, `ai_daily_usage?${columns}&scope=eq.global&usage_date=gte.${oldest}`, aiUsageRowsSchema, fetchFn),
    queryRows(env, `ai_daily_usage?${columns}&scope=neq.global&usage_date=eq.${today}`, aiUsageRowsSchema, fetchFn),
  ]);
  if (!totals || !people) return null;

  const days = dates.map((date) => ({
    date,
    count: totals.rows.find((row) => row.usage_date === date)?.count ?? 0,
  }));
  let explain = 0;
  let jobs = 0;
  let timetable = 0;
  let notice = 0;
  /** 챗봇은 전체 횟수를 따로 센다. today와 limit에는 들어가지 않는다 */
  let chat = 0;
  for (const row of people.rows) {
    if (row.scope === "user:jobs_recommend") jobs += row.count;
    // 시간표는 explain 칸을 빌려 세고, 열쇠 앞에 표시를 붙여 나눈다(ai-budget.ts)
    else if (row.scope === "global:chat") chat = row.count;
    else if (row.scope === "user:chat") continue;
    else if (row.bucket_key.startsWith(TIMETABLE_BUCKET_PREFIX)) timetable += row.count;
    else if (row.bucket_key.startsWith(NOTICE_COPY_BUCKET_PREFIX)) notice += row.count;
    else explain += row.count;
  }
  const total = days[0]!.count;
  return {
    limit: readAiBudgetLimits(env, "explain").globalLimit,
    today: total,
    explain,
    jobs,
    timetable,
    notice,
    // 실패하면 사람별 횟수만 1을 빼고 전체 횟수는 그대로 둔다. 그래서 차이가 돌려준 횟수다
    refunded: Math.max(0, total - explain - jobs - timetable - notice),
    days,
    chat: { today: chat, limit: readAiBudgetLimits(env, "chat").globalLimit },
  };
}

/** 현황 중 개발자만 보는 칸. 하나를 읽지 못해도 나머지는 보여 주도록 따로 null로 둔다. */
export async function getSystemStatus(
  env: OwnerOpsEnv,
  fetchFn: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<Pick<OwnerOverview, "newInquiries" | "newChatFlags" | "jobs" | "aiUsage" | "configuredKeys">> {
  const [inquiries, newChatFlags, jobs, aiUsage] = await Promise.all([
    // 개수만 필요하니 문의 내용과 메일은 읽지 않는다
    queryRows(env, "inquiries?select=id&status=eq.new&limit=1", idRowsSchema, fetchFn, { prefer: "count=exact" }),
    countChatFlags(env, fetchFn),
    createJobStore(env, fetchFn)?.list("all").catch(() => null) ?? null,
    readAiUsage(env, fetchFn, nowMs),
  ]);
  return {
    newInquiries: inquiries?.total ?? null,
    newChatFlags,
    jobs: jobs && {
      draft: jobs.filter((job) => job.status === "draft").length,
      verified: jobs.filter((job) => job.status === "verified").length,
    },
    aiUsage,
    configuredKeys: SERVER_KEYS.filter((name) => Boolean(env[name]?.trim())),
  };
}

// ── 자동 수집 상태 ───────────────────────────────────────────────────────────

function feed(id: FeedId, state: FeedStatus["state"], count = 0, updatedAt: string | null = null): FeedStatus {
  return { id, state, count, updatedAt };
}

function isLate(since: string, nowMs: number): boolean {
  return nowMs - Date.parse(since) > DAILY_LATE_MS;
}

async function youthFeed(env: OwnerOpsEnv, fetchFn: typeof fetch, nowMs: number): Promise<FeedStatus> {
  if (!env.YOUTH_POLICY_API_KEY?.trim()) return feed("youth", "off");
  const result = await queryRows(
    env,
    `youth_policies?select=synced_at&or=(end_date.is.null,end_date.gte.${kstDateStr(nowMs)})&order=synced_at.desc&limit=1`,
    syncedAtRowsSchema,
    fetchFn,
    { prefer: "count=exact" },
  );
  const syncedAt = result?.rows[0]?.synced_at;
  if (!result || !syncedAt) return feed("youth", "failed");
  return feed("youth", isLate(syncedAt, nowMs) ? "late" : "ok", result.total, syncedAt);
}

/** 학생이 보는 목록과 같은 캐시를 읽는다. 오래됐으면 여기서도 새로 받으므로, 그래도 오래됐다면 받지 못한 것이다. */
async function alioFeed(env: OwnerOpsEnv, fetchFn: typeof fetch, nowMs: number, runLater: RunLater): Promise<FeedStatus> {
  const pages = await Promise.all(
    Array.from({ length: JOBS_PAGE_COUNT }, (_, i) =>
      fetchJobAlio(env.DATA_GO_KR_KEY, fetchFn, nowMs, readDecisionConfig(env, "public"), i + 1, runLater),
    ),
  );
  if (pages.some((page) => page.status === "not_configured")) return feed("alio", "off");
  const received = pages.filter((page) => page.status === "ok");
  if (received.length === 0) return feed("alio", "failed");
  const oldest = Math.min(...received.map((page) => page.fetchedAt));
  const complete = received.length === pages.length && nowMs - oldest < JOB_ALIO_SHOW_FIRST_MS;
  const count = received.reduce((sum, page) => sum + page.items.length, 0);
  return feed("alio", complete ? "ok" : "late", count, new Date(oldest).toISOString());
}

async function kosafFeed(env: OwnerOpsEnv, fetchFn: typeof fetch, nowMs: number): Promise<FeedStatus> {
  const outcome = await fetchKosaf(env.DATA_GO_KR_KEY, fetchFn, nowMs);
  if (outcome.status !== "ok") return feed("kosaf", outcome.status === "not_configured" ? "off" : "failed");
  const { items, dataDate, stale } = outcome.list;
  return feed("kosaf", stale || outcome.late ? "late" : "ok", items.length, dataDate.replaceAll(".", "-"));
}

async function saraminFeed(env: OwnerOpsEnv, fetchFn: typeof fetch, nowMs: number): Promise<FeedStatus> {
  const outcome = await fetchSaraminJobs(env.SARAMIN_API_KEY, fetchFn, nowMs, readDecisionConfig(env, "public"));
  if (outcome.status !== "ok") return feed("saramin", outcome.status === "not_configured" ? "off" : "failed");
  return feed("saramin", "ok", outcome.items.length);
}

/** 등록한 출처에서 공지를 읽어 초안을 만드는 일. 인스타그램은 아직 수집하지 않아서 세지 않는다(cron.ts). */
async function noticesFeed(env: OwnerOpsEnv, fetchFn: typeof fetch, nowMs: number): Promise<FeedStatus> {
  const result = await queryRows(
    env,
    "sources?select=last_checked_at,created_at&crawl_enabled=eq.true&kind=neq.instagram",
    sourceCheckRowsSchema,
    fetchFn,
  );
  if (!result) return feed("notices", "failed");
  if (result.rows.length === 0) return feed("notices", "off");
  // 하나라도 못 읽고 있으면 알 수 있게 가장 오래된 것을 본다. 아직 한 번도 읽지 않았으면 등록한 때부터 센다
  const late = result.rows.some((row) => isLate(row.last_checked_at ?? row.created_at, nowMs));
  const checked = result.rows.flatMap((row) => row.last_checked_at ?? []);
  const oldest = checked.length < result.rows.length ? null : new Date(Math.min(...checked.map(Date.parse))).toISOString();
  return feed("notices", late ? "late" : "ok", result.rows.length, oldest);
}

export async function getFeedStatuses(
  env: OwnerOpsEnv,
  runLater: RunLater,
  fetchFn: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<FeedStatus[]> {
  return Promise.all([
    youthFeed(env, fetchFn, nowMs),
    alioFeed(env, fetchFn, nowMs, runLater),
    kosafFeed(env, fetchFn, nowMs),
    saraminFeed(env, fetchFn, nowMs),
    noticesFeed(env, fetchFn, nowMs),
  ]);
}
