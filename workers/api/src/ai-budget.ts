/**
 * DB 기반 AI 일일 예산 상한 (유저별 + 전체).
 *
 * - 프로덕션(SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY 설정, ALLOW_DEMO_STORE !== "true")에서는
 *   public.consume_ai_daily_budget RPC로 Postgres에서 원자적으로 차감한다.
 * - 로컬 데모·단위 테스트(ALLOW_DEMO_STORE === "true") 또는 Supabase 미설정 환경에서는
 *   인메모리 일일 카운터로 동일한 한도 규칙을 적용한다.
 * - RPC 통신 실패 시 무제한 과금을 막기 위해 fail-closed(503)로 차단한다.
 */

export type AiBudgetFeature = "explain" | "jobs_recommend";

export type AiBudgetEnv = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  ALLOW_DEMO_STORE?: string;
  AI_DAILY_USER_LIMIT_EXPLAIN?: string;
  AI_DAILY_USER_LIMIT_JOBS?: string;
  AI_DAILY_GLOBAL_LIMIT?: string;
};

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
export const DEFAULT_GUEST_TRIAL_LIMIT_JOBS = 1;
export const DEFAULT_GLOBAL_LIMIT = 300;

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
  const userLimit =
    feature === "explain"
      ? parsePositiveLimit(env.AI_DAILY_USER_LIMIT_EXPLAIN, DEFAULT_USER_LIMIT_EXPLAIN)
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
  if (isGuest) {
    return {
      ok: false,
      status: 429,
      error: "guest_trial_limit",
      message: `비로그인 AI 맞춤 분석 체험(${userLimit}회)을 모두 썼어요. 로그인하면 하루 ${memberDailyLimit}회까지 계속 이용할 수 있어요.`,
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
  const globalKey = `${usageDate}|global|all`;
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
        p_user_id: input.userId,
        p_feature: input.feature,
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
