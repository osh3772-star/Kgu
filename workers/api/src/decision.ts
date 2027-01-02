import { DECISION_API_URL, DECISION_DAILY_TOKENS, DEFAULT_DECISION_MODEL, guessDecisionTokens, readDecisionReply, toDecisionBody, type DecisionImage, type DecisionMeter, type DecisionRequest } from "@kgu/shared";

/**
 * 판정 모델을 부르는 단 하나의 길. 여기를 거치지 않고 부르지 않는다.
 *
 * 2027-01-02에 한도 없이 시험하다 하루에 1억 토큰을 썼다. 그래서
 * - 보내기 전에 쓸 양을 먼저 적고, 하루 한도를 넘게 되면 보내지 않는다. 적을 곳(KV)이 없어도 보내지 않는다.
 * - 무료 열쇠로 보낸 내용은 구글이 제품 개선에 쓰고 사람이 볼 수도 있다. 그래서 무엇에 관한 것인지 나눠서 보낸다.
 *   public 공개된 글. 보낸다.
 *   chat 챗봇 질문. 이 사실을 알리고 동의를 받은 것만, 전화번호·메일·긴 숫자를 지우고 보낸다(2027-01-02 사용자가 정함).
 *   student 시간표 그림, 조건 확인 결과, 취업 추천, 제보 글. DECISION_STUDENT_DATA가 "on"일 때만 보낸다.
 *   유료 열쇠로 바꾸고 처리방침과 동의를 고친 뒤에만 켠다.
 */
export type DecisionKv = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
};
export type DecisionEnv = {
  DECISION_API_KEY?: string;
  DECISION_MODEL_ID?: string;
  DECISION_STUDENT_DATA?: string;
  DECISION_DAILY_TOKENS?: string;
  KV?: DecisionKv;
};
export type DecisionConfig = { readonly apiKey: string; readonly model: string; readonly meter: DecisionMeter };

const MODEL_PATTERN = /^gemini-decision-[a-z0-9.-]{1,30}$/;
const TIMEOUT_MS = 10_000;
const KEEP_SECONDS = 3 * 86_400;

/** KV에는 늦게 적힐 수 있어, 이 서버가 스스로 센 것과 견줘 큰 쪽을 믿는다 */
const counted = new Map<string, number>();
/** 지금 KV에 적고 있는 것과 시작한 때. 끊긴 요청이 남긴 표시는 SAVE_STALE_MS 뒤에 무시한다 */
const saving = new Map<string, number>();
const SAVE_STALE_MS = 15_000;
/**
 * KV는 무료로 하루 1,000번까지 적을 수 있고, 매일 밤 백업도 같은 KV에 적는다. 그래서 질문 하나가 끝날 만큼 모았다가 한 번 적는다.
 * 하루 100만 토큰이면 챗봇 질문 200~300개라 그만큼만 적는다. 더 드물게 적으면 서버가 꺼질 때 센 것이 사라져 한도가 샌다.
 */
const SAVE_GAP_MS = 3_000;
const SAVE_TRIES = 4;
export const resetDecisionMeterForTests = (): void => {
  counted.clear();
  saving.clear();
};

/** 답을 보낸 뒤에 마저 할 일(Workers의 ctx.waitUntil) */
export type Later = (work: Promise<unknown>) => void;

async function saveSoon(kv: DecisionKv, key: string, gapMs: number): Promise<void> {
  const startedAt = saving.get(key);
  if (startedAt !== undefined && Date.now() - startedAt < SAVE_STALE_MS) return;
  saving.set(key, Date.now());
  try {
    for (let tries = 0; tries < SAVE_TRIES; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, gapMs));
      const total = counted.get(key) ?? 0;
      const done = await kv.put(key, String(total), { expirationTtl: KEEP_SECONDS }).then(() => true, () => false);
      if (done && counted.get(key) === total) return;
    }
  } finally {
    saving.delete(key);
  }
}

/** later가 있으면 KV에 적는 것을 기다리지 않는다. 서울에서 한 번 적는 데 1초쯤 걸려, 세 번 묻는 챗봇은 3초를 기다렸다 */
export function createKvMeter(kv: DecisionKv | undefined, limit: number, now: () => Date = () => new Date(), later?: Later, gapMs: number = SAVE_GAP_MS): DecisionMeter {
  const today = (): string => `decision-tokens:${new Date(now().getTime() + 9 * 3_600_000).toISOString().slice(0, 10)}`;
  return {
    take: async (tokens) => {
      if (!kv) return false;
      const key = today();
      try {
        const saved = Number((await kv.get(key)) ?? 0);
        if (!Number.isFinite(saved)) return false;
        // 기다리는 사이 다른 요청이 적었을 수 있어 여기서 다시 읽는다
        const used = Math.max(saved, counted.get(key) ?? 0);
        if (used + tokens > limit) return false;
        counted.set(key, used + tokens);
        return true;
      } catch {
        return false;
      }
    },
    settle: async (taken, used) => {
      const key = today();
      const total = Math.max(0, (counted.get(key) ?? 0) + used - taken);
      counted.set(key, total);
      if (used <= 0 || !kv) return;
      if (later) later(saveSoon(kv, key, gapMs));
      else await kv.put(key, String(total), { expirationTtl: KEEP_SECONDS }).catch(() => undefined);
    },
  };
}

/** 열쇠가 없거나, 학생 것인데 켜지 않았으면 null. 부르는 쪽은 저마다 판정 없이 이어 간다 */
export function readDecisionConfig(env: DecisionEnv, about: "public" | "chat" | "student", later?: Later): DecisionConfig | null {
  const apiKey = env.DECISION_API_KEY?.trim();
  if (!apiKey || (about === "student" && env.DECISION_STUDENT_DATA !== "on")) return null;
  const model = env.DECISION_MODEL_ID?.trim();
  const asked = Number(env.DECISION_DAILY_TOKENS?.trim() || DECISION_DAILY_TOKENS);
  return {
    apiKey,
    model: model && MODEL_PATTERN.test(model) ? model : DEFAULT_DECISION_MODEL,
    meter: createKvMeter(env.KV, Number.isFinite(asked) ? asked : 0, undefined, later),
  };
}

/** 하루 한도를 넘게 되면 보내지 않고 402를 준다 */
export async function postDecision(
  request: DecisionRequest,
  config: DecisionConfig,
  fetchFn: typeof fetch,
  { image, waitMs = TIMEOUT_MS }: { readonly image?: DecisionImage; readonly waitMs?: number } = {},
): Promise<Response> {
  const guess = guessDecisionTokens(request, image);
  if (!(await config.meter.take(guess))) return new Response(null, { status: 402 });
  // 답을 못 받고 끊기면 얼마를 썼는지 모르므로 적어 둔 것을 되돌리지 않는다
  const response = await fetchFn(DECISION_API_URL, {
    method: "POST",
    headers: { "x-goog-api-key": config.apiKey, "content-type": "application/json" },
    body: toDecisionBody(request, image),
    signal: AbortSignal.timeout(waitMs),
  });
  if (!response.ok) {
    await config.meter.settle(guess, 0);
    return response;
  }
  const reply = readDecisionReply(await response.json(), request.model);
  await config.meter.settle(guess, reply?.tokens ?? guess);
  return reply ? Response.json({ model: reply.model, answers: reply.answers }) : new Response(null, { status: 502 });
}
