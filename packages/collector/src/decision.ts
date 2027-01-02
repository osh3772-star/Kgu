import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { DECISION_API_URL, DECISION_DAILY_TOKENS, DEFAULT_DECISION_MODEL, guessDecisionTokens, readDecisionReply, toDecisionBody, type DecisionMeter } from "@kgu/shared";
import { z } from "zod";

import { limiter } from "./net.ts";

/** 판정만 하는 AI(Gemini Decision 2). 예/아니오의 확률이나, 여럿 가운데 하나를 고른 확률을 준다 */
export type Question =
  | { readonly type: "noul"; readonly instructions: string }
  | { readonly type: "choice"; readonly instructions: string; readonly criteria: Readonly<Record<string, string>> };
const answersSchema = z.record(z.string(), z.object({ noul: z.number().optional(), probabilities: z.record(z.string(), z.number()).optional() }));
export type Answers = Readonly<z.infer<typeof answersSchema>>;
/** 답을 못 받으면 null. 부르는 쪽은 "모른다"로 다룬다 */
export type AskAi = (state: string, questions: Readonly<Record<string, Question>>) => Promise<Answers | null>;

/** 이 PC의 열쇠를 쓴다. 무료 열쇠로 보낸 글은 구글이 제품 개선에 쓰므로 공개된 글만 보낸다 */
export function readDecisionKey(file: string = process.env["DECISION_KEY_FILE"] ?? join(homedir(), ".claude", "secrets", "gemini.key")): string {
  const raw = process.env["DECISION_API_KEY"] ?? (existsSync(file) ? readFileSync(file, "utf8") : "");
  const key = raw.trim().replace(/^[A-Z_]+\s*=\s*/, "").replace(/^["']|["']$/g, "").trim();
  if (key === "") throw new Error("제미나이 열쇠가 없습니다. DECISION_API_KEY나 DECISION_KEY_FILE을 적어 주세요.");
  return key;
}

/**
 * 이 PC에서 하루에 쓴 양. 프로그램을 여러 개 띄우거나 다시 켜도 한 파일에 함께 쌓인다.
 * 쓸 때마다 한 줄씩 덧붙이기만 해서, 나란히 돌아도 서로의 것을 지우지 않는다.
 */
export function createFileMeter(limit: number = Number(process.env["DECISION_DAILY_TOKENS"] || DECISION_DAILY_TOKENS), folder: string = join(homedir(), ".kgu-decision"), now: () => Date = () => new Date()): DecisionMeter & { readonly used: () => number } {
  const file = (): string => join(folder, `${new Date(now().getTime() + 9 * 3_600_000).toISOString().slice(0, 10)}.log`);
  const used = (): number => (existsSync(file()) ? readFileSync(file(), "utf8").split("\n").reduce((sum, line) => sum + Number(line), 0) : 0);
  const write = (tokens: number): void => {
    mkdirSync(folder, { recursive: true });
    appendFileSync(file(), `${tokens}\n`);
  };
  return {
    used,
    take: async (tokens) => {
      const sum = used();
      // 파일이 깨져 셀 수 없으면 보내지 않는다
      if (!Number.isFinite(sum) || sum + tokens > limit) return false;
      write(tokens);
      return true;
    },
    settle: async (taken, spent) => {
      if (spent !== taken) write(spent - taken);
    },
  };
}

export type DecisionStats = {
  calls: number;
  failed: number;
  tokens: number;
  /** 더 부르지 않는 까닭. 부를 수 있으면 null */
  off: string | null;
};

/** key가 null이면 한 번도 부르지 않는다. 이번에 쓸 양(maxTokens)과 하루 한도(meter) 가운데 먼저 닿는 쪽에서 멈춘다 */
export function createDecision(
  key: string | null,
  maxTokens: number,
  { meter = createFileMeter(), atOnce = 2, restMs = 15_000 }: { readonly meter?: DecisionMeter; readonly atOnce?: number; readonly restMs?: number } = {},
): { readonly ask: AskAi; readonly stats: DecisionStats } {
  const stats: DecisionStats = { calls: 0, failed: 0, tokens: 0, off: key === null ? "AI를 켜지 않음" : null };
  const together = limiter(atOnce);
  /** 보냈지만 아직 답을 못 받은 양 */
  let waiting = 0;
  const once = async (request: Parameters<typeof toDecisionBody>[0]): Promise<Answers | "again" | null> => {
    const guess = guessDecisionTokens(request);
    if (stats.tokens + waiting + guess > maxTokens) {
      stats.off = `이번에 쓰기로 한 ${maxTokens}토큰을 다 씀`;
      return null;
    }
    waiting += guess;
    let spent = guess;
    try {
      if (!(await meter.take(guess))) {
        spent = 0;
        stats.off = "하루 한도를 다 씀";
        return null;
      }
      stats.calls += 1;
      const response = await fetch(DECISION_API_URL, {
        method: "POST",
        headers: { "x-goog-api-key": key ?? "", "content-type": "application/json" },
        body: toDecisionBody(request),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        spent = 0;
        await meter.settle(guess, 0);
        if (response.status === 429 || response.status >= 500) return "again";
        if (response.status === 402) stats.off = "크레딧이 없음";
        if (response.status === 401 || response.status === 403) stats.off = "열쇠가 틀림";
        return null;
      }
      const reply = readDecisionReply(await response.json(), request.model);
      spent = reply?.tokens ?? guess;
      await meter.settle(guess, spent);
      const answers = answersSchema.safeParse(reply?.answers);
      return answers.success ? answers.data : null;
    } catch {
      return "again";
    } finally {
      waiting -= guess;
      stats.tokens += spent;
    }
  };
  return {
    stats,
    ask: (state, questions) =>
      together(async () => {
        for (let tries = 1; tries <= 4; tries += 1) {
          if (stats.off !== null) return null;
          const answers = await once({ model: DEFAULT_DECISION_MODEL, state, questions });
          if (answers !== "again") {
            if (answers === null) stats.failed += 1;
            return answers;
          }
          // 무료 열쇠는 1분에 5만 토큰까지라 길게 쉰다
          if (tries < 4) await sleep(restMs * tries);
        }
        stats.failed += 1;
        stats.off = "여러 번 거절당해 멈춤(1분이나 하루에 보낼 수 있는 양을 넘었을 수 있음)";
        return null;
      }),
  };
}
