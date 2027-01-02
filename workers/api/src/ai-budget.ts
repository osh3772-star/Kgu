/**
 * DB 기반 AI 일일 예산 상한 (유저별 + 전체).
 *
 * - 프로덕션(SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY 설정, ALLOW_DEMO_STORE !== "true")에서는
 *   public.consume_ai_daily_budget RPC로 Postgres에서 원자적으로 차감한다.
 * - 로컬 데모·단위 테스트(ALLOW_DEMO_STORE === "true") 또는 Supabase 미설정 환경에서는
 *   인메모리 일일 카운터로 동일한 한도 규칙을 적용한다.
 * - RPC 통신 실패 시 무제한 과금을 막기 위해 fail-closed(503)로 차단한다.
 * - AI 호출이 실패하면 refundAiDailyBudget으로 그 사용자의 횟수만 돌려준다(전체 횟수는 그대로).
 */

export type AiBudgetFeature = "explain" | "jobs_recommend" | "timetable" | "notice_copy" | "chat";

export type AiBudgetEnv = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  ALLOW_DEMO_STORE?: string;
  AI_DAILY_USER_LIMIT_EXPLAIN?: string;
  AI_DAILY_USER_LIMIT_JOBS?: string;
  AI_DAILY_USER_LIMIT_TIMETABLE?: string;
  AI_DAILY_GLOBAL_LIMIT?: string;
  AI_DAILY_USER_LIMIT_CHAT?: string;
  AI_DAILY_GLOBAL_LIMIT_CHAT?: string;
};

/**
 * DB 함수(20261223000000_ai_daily_usage.sql, 20270102000000_chat_budget.sql)는 기능 이름을 explain·jobs_recommend·chat만 받는다.
 * chat은 전체 횟수도 따로 센다. 챗봇을 많이 쓴 날에도 장학금 설명과 시간표 읽기가 멈추지 않게 하려는 것이다.
 * 시간표와 장학팀 안내 글은 explain 칸을 빌리되 사용자 열쇠 앞에 이름을 붙여 설명 횟수와 섞이지 않게 센다.
 */
export const TIMETABLE_BUCKET_PREFIX = "timetable:";
export const NOTICE_COPY_BUCKET_PREFIX = "notice:";

function budgetBucket(feature: AiBudgetFeature, userId: string): { readonly feature: "explain" | "jobs_recommend" | "chat"; readonly userId: string } {
  if (feature === "timetable") return { feature: "explain", userId: `${TIMETABLE_BUCKET_PREFIX}${userId}` };
  if (feature === "notice_copy") return { feature: "explain", userId: `${NOTICE_COPY_BUCKET_PREFIX}${userId}` };
  return { feature, userId };
}

export type AiBudgetResult =
  | {
      readonly ok: true;
      readonly userCount: number;
      readonly userLimit: number;
      readonly globalCount: number;
    }
  | {
      readonly ok: false;
      readonly status: 429 | 503;
      readonly error:
        | "daily_user_limit"
        | "guest_trial_limit"
        | "daily_global_limit"
        | "budget_check_unavailable";
      readonly message: string;
      readonly retryAfterSec?: number;
    };

export const DEFAULT_USER_LIMIT_EXPLAIN = 20;
export const DEFAULT_USER_LIMIT_JOBS = 20;
/**
 * 비로그인은 주소(IP)로 센다. 화면은 브라우저마다 1회만 열어 주지만, 학교나 사무실처럼 여럿이 한 주소를 같이 쓰면
 * 첫 사람만 써 보고 나머지는 막혔다. 그래서 주소마다 다섯 번까지 받는다.
 */
export const DEFAULT_GUEST_TRIAL_LIMIT_JOBS = 5;
/** 여덟 학기를 한 번에 올리고 몇 장은 다시 올릴 수 있는 만큼 */
export const DEFAULT_USER_LIMIT_TIMETABLE = 30;
/** 비로그인은 주소(IP)로 센다. 학교 와이파이처럼 여럿이 한 주소를 같이 쓰는 곳을 생각해 넉넉히 둔다 */
export const DEFAULT_GUEST_LIMIT_TIMETABLE = 20;
/** 장학팀이 하루에 올리는 공지는 몇 건이다. 고쳐 가며 다시 쓰는 것까지 넉넉히 둔다 */
export const DEFAULT_USER_LIMIT_NOTICE_COPY = 30;
export const DEFAULT_GLOBAL_LIMIT = 300;
/** 챗봇. 단추와 낱말로 바로 답한 것은 세지 않고, AI에 물어본 것만 센다. 일주일 써 보고 고친다(docs/giryongi.md) */
export const DEFAULT_USER_LIMIT_CHAT = 30;
/** 비로그인은 주소(IP)로 센다. 학교 와이파이를 쓰는 학생들이 한 주소를 나눠 쓴다 */
export const DEFAULT_GUEST_LIMIT_CHAT = 20;
export const DEFAULT_GLOBAL_LIMIT_CHAT = 500;

const KST_OFFSET_MS = 9 * 3_600_000;
const DAY_MS = 86_400_000;
const BUDGET_RPC_TIMEOUT_MS = 8_000;

const memoryDailyCounts = new Map<string, number>();

export function resetAiBudgetForTests(): void {
  memoryDailyCounts.clear();
}

function parsePositiveLimit(raw: string | undefined, fallback: number): number {
  const trimmed = raw?.trim() ?? "";
  if (!/^\d+$/.test(trimmed)) return fallback;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : fallback;
}

export function readAiBudgetLimits(
  env: AiBudgetEnv,
  feature: AiBudgetFeature,
): { readonly userLimit: number; readonly globalLimit: number } {
  if (feature === "chat") {
    return {
      userLimit: parsePositiveLimit(env.AI_DAILY_USER_LIMIT_CHAT, DEFAULT_USER_LIMIT_CHAT),
      globalLimit: parsePositiveLimit(env.AI_DAILY_GLOBAL_LIMIT_CHAT, DEFAULT_GLOBAL_LIMIT_CHAT),
    };
  }
  const userLimit =
    feature === "explain"
      ? parsePositiveLimit(env.AI_DAILY_USER_LIMIT_EXPLAIN, DEFAULT_USER_LIMIT_EXPLAIN)
      : feature === "timetable"
        ? parsePositiveLimit(env.AI_DAILY_USER_LIMIT_TIMETABLE, DEFAULT_USER_LIMIT_TIMETABLE)
        : feature === "notice_copy"
          ? DEFAULT_USER_LIMIT_NOTICE_COPY
          : parsePositiveLimit(env.AI_DAILY_USER_LIMIT_JOBS, DEFAULT_USER_LIMIT_JOBS);
  const globalLimit = parsePositiveLimit(env.AI_DAILY_GLOBAL_LIMIT, DEFAULT_GLOBAL_LIMIT);
  return { userLimit, globalLimit };
}

export function kstDateStr(nowMs: number = Date.now()): string {
  return new Date(nowMs + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 다음 한국 시간(KST) 자정까지 남은 초(최소 60초). */
export function secondsUntilKstMidnight(nowMs: number = Date.now()): number {
  const kstMs = nowMs + KST_OFFSET_MS;
  const elapsedInDay = ((kstMs % DAY_MS) + DAY_MS) % DAY_MS;
  return Math.max(60, Math.ceil((DAY_MS - elapsedInDay) / 1000));
}

function userLimitFailure(
  feature: AiBudgetFeature,
  userLimit: number,
  nowMs: number,
  isGuest = false,
  memberDailyLimit = DEFAULT_USER_LIMIT_JOBS,
): AiBudgetResult {
  if (feature === "chat") {
    return {
      ok: false,
      status: 429,
      error: isGuest ? "guest_trial_limit" : "daily_user_limit",
      message: isGuest
        ? `지금 쓰는 인터넷에서 오늘 글로 묻는 횟수(${userLimit}번)를 다 썼어요. 로그인하면 하루 ${memberDailyLimit}번까지 물을 수 있어요.`
        : `오늘 글로 묻는 횟수(${userLimit}번)를 다 썼어요. 내일 다시 물어보세요.`,
      retryAfterSec: secondsUntilKstMidnight(nowMs),
    };
  }
  if (feature === "timetable") {
    return {
      ok: false,
      status: 429,
      error: "daily_user_limit",
      message: `오늘 시간표 읽기 횟수(${userLimit}회)를 모두 썼어요. ${isGuest ? `로그인하면 하루 ${memberDailyLimit}회까지 쓸 수 있어요. ` : ""}수업은 직접 넣을 수도 있어요.`,
      retryAfterSec: secondsUntilKstMidnight(nowMs),
    };
  }
  if (isGuest) {
    return {
      ok: false,
      status: 429,
      error: "guest_trial_limit",
      message: `지금 쓰는 인터넷에서 오늘 비로그인 체험 ${userLimit}번을 모두 썼어요. 로그인하면 하루 ${memberDailyLimit}회까지 계속 이용할 수 있어요.`,
      retryAfterSec: secondsUntilKstMidnight(nowMs),
    };
  }
  const message =
    feature === "jobs_recommend"
      ? `오늘 AI 맞춤 분석 횟수(${userLimit}회)를 모두 썼어요. 밤 12시(자정)가 지나면 다시 쓸 수 있어요. 아래 조건별 추천 공고는 제한 없이 볼 수 있어요.`
      : `오늘 장학금 AI 설명 횟수(${userLimit}회)를 모두 썼어요. 밤 12시(자정)가 지나면 다시 쓸 수 있어요.`;
  return {
    ok: false,
    status: 429,
    error: "daily_user_limit",
    message,
    retryAfterSec: secondsUntilKstMidnight(nowMs),
  };
}

function globalLimitFailure(nowMs: number): AiBudgetResult {
  return {
    ok: false,
    status: 429,
    error: "daily_global_limit",
    message: "오늘 전체 AI 사용 한도에 도달했어요. 내일 다시 이용해 주세요.",
    retryAfterSec: secondsUntilKstMidnight(nowMs),
  };
}

function consumeInMemory(
  usageDate: string,
  userId: string,
  feature: AiBudgetFeature,
  userLimit: number,
  globalLimit: number,
  nowMs: number,
  isGuest: boolean,
  memberDailyLimit: number,
): AiBudgetResult {
  const globalKey = `${usageDate}|global|${feature === "chat" ? "chat" : "all"}`;
  const userKey = `${usageDate}|user:${feature}|${userId}`;
  const currentGlobal = memoryDailyCounts.get(globalKey) ?? 0;
  const currentUser = memoryDailyCounts.get(userKey) ?? 0;

  if (currentUser >= userLimit) {
    return userLimitFailure(feature, userLimit, nowMs, isGuest, memberDailyLimit);
  }
  if (currentGlobal >= globalLimit) {
    return globalLimitFailure(nowMs);
  }

  const nextGlobal = currentGlobal + 1;
  const nextUser = currentUser + 1;
  memoryDailyCounts.set(globalKey, nextGlobal);
  memoryDailyCounts.set(userKey, nextUser);
  return { ok: true, userCount: nextUser, userLimit, globalCount: nextGlobal };
}

function unavailableFailure(): AiBudgetResult {
  return {
    ok: false,
    status: 503,
    error: "budget_check_unavailable",
    message: "AI 사용량 확인이 잠시 지연되고 있어요. 잠시 뒤 다시 시도해 주세요.",
  };
}

function parseRpcRow(raw: unknown): {
  readonly allowed: boolean;
  readonly reason: string;
  readonly userCount: number;
  readonly globalCount: number;
} | null {
  const row = Array.isArray(raw) ? raw[0] : raw;
  if (typeof row !== "object" || row === null || Array.isArray(row)) {
    return null;
  }
  const record = row as Record<string, unknown>;
  if (
    typeof record["allowed"] !== "boolean" ||
    typeof record["reason"] !== "string" ||
    typeof record["user_count"] !== "number" ||
    typeof record["global_count"] !== "number"
  ) {
    return null;
  }
  return {
    allowed: record["allowed"],
    reason: record["reason"],
    userCount: record["user_count"],
    globalCount: record["global_count"],
  };
}

export async function consumeAiDailyBudget(
  env: AiBudgetEnv,
  input: {
    readonly userId: string;
    readonly feature: AiBudgetFeature;
    readonly nowMs?: number;
    readonly userLimitOverride?: number;
    readonly isGuest?: boolean;
  },
  fetchFn: typeof fetch = fetch,
): Promise<AiBudgetResult> {
  const nowMs = input.nowMs ?? Date.now();
  const usageDate = kstDateStr(nowMs);
  const { userLimit: memberDailyLimit, globalLimit } = readAiBudgetLimits(env, input.feature);
  const isGuest = input.isGuest === true;
  const userLimit =
    typeof input.userLimitOverride === "number" &&
    Number.isSafeInteger(input.userLimitOverride) &&
    input.userLimitOverride >= 1
      ? input.userLimitOverride
      : memberDailyLimit;
  const bucket = budgetBucket(input.feature, input.userId);
  const base = env.SUPABASE_URL?.trim().replace(/\/+$/, "") ?? "";
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";

  if (env.ALLOW_DEMO_STORE === "true" || !base || !serviceKey) {
    return consumeInMemory(
      usageDate,
      input.userId,
      input.feature,
      userLimit,
      globalLimit,
      nowMs,
      isGuest,
      memberDailyLimit,
    );
  }

  let response: Response;
  try {
    response = await fetchFn(`${base}/rest/v1/rpc/consume_ai_daily_budget`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        p_usage_date: usageDate,
        p_user_id: bucket.userId,
        p_feature: bucket.feature,
        p_user_limit: userLimit,
        p_global_limit: globalLimit,
      }),
      signal: AbortSignal.timeout(BUDGET_RPC_TIMEOUT_MS),
    });
  } catch {
    return unavailableFailure();
  }

  if (!response.ok) {
    return unavailableFailure();
  }

  const parsed = parseRpcRow(await response.json().catch(() => null));
  if (!parsed) {
    return unavailableFailure();
  }

  if (parsed.allowed) {
    return {
      ok: true,
      userCount: parsed.userCount,
      userLimit,
      globalCount: parsed.globalCount,
    };
  }
  if (parsed.reason === "user_limit_exceeded") {
    return userLimitFailure(input.feature, userLimit, nowMs, isGuest, memberDailyLimit);
  }
  if (parsed.reason === "global_limit_exceeded") {
    return globalLimitFailure(nowMs);
  }
  return unavailableFailure();
}

/**
 * AI가 결과를 못 만들었을 때 방금 센 사용자 횟수를 한 번 돌려준다.
 *
 * - 전체 횟수(global)는 돌려주지 않는다. 실패한 호출에도 비용이 들어서, 실패를 되풀이해 전체 한도를 넘길 수 없게 한다.
 * - 방금 센 값과 같을 때만 1을 뺀다. 그사이 다른 요청이 더 셌으면 건드리지 않는다(두 번 돌려주는 일을 막는다).
 * - 돌려주지 못해도 예외를 던지지 않는다. 호출한 쪽은 원래 실패 응답을 그대로 보낸다.
 */
export async function refundAiDailyBudget(
  env: AiBudgetEnv,
  input: {
    readonly userId: string;
    readonly feature: AiBudgetFeature;
    /** consumeAiDailyBudget이 돌려준 userCount */
    readonly userCount: number;
    /** 셀 때 쓴 시각. 자정을 넘겨 실패해도 센 날짜에서 뺀다 */
    readonly nowMs: number;
  },
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  if (!Number.isSafeInteger(input.userCount) || input.userCount < 1) return false;
  const usageDate = kstDateStr(input.nowMs);
  const bucket = budgetBucket(input.feature, input.userId);
  const base = env.SUPABASE_URL?.trim().replace(/\/+$/, "") ?? "";
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";

  if (env.ALLOW_DEMO_STORE === "true" || !base || !serviceKey) {
    const userKey = `${usageDate}|user:${input.feature}|${input.userId}`;
    if (memoryDailyCounts.get(userKey) !== input.userCount) return false;
    memoryDailyCounts.set(userKey, input.userCount - 1);
    return true;
  }

  const query = new URLSearchParams({
    usage_date: `eq.${usageDate}`,
    scope: `eq.user:${bucket.feature}`,
    bucket_key: `eq.${bucket.userId}`,
    count: `eq.${input.userCount}`,
  });
  try {
    const response = await fetchFn(`${base}/rest/v1/ai_daily_usage?${query.toString()}`, {
      method: "PATCH",
      headers: {
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
        "content-type": "application/json",
        prefer: "return=minimal",
      },
      body: JSON.stringify({ count: input.userCount - 1, updated_at: new Date().toISOString() }),
      signal: AbortSignal.timeout(BUDGET_RPC_TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}
