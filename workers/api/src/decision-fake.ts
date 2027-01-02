import type { DecisionConfig } from "./decision.ts";

/** 테스트에서 판정 모델을 흉내 낼 때 쓴다. 운영 코드에서는 부르지 않는다 */
export const FAKE_DECISION: DecisionConfig = {
  apiKey: "decision-test",
  model: "gemini-decision-2",
  meter: { take: async () => true, settle: async () => undefined },
};

export const decisionReply = (answers: object, tokens = 100): Response => Response.json({ answers, usage: { total_input_tokens: tokens } });

/** 값을 기억하는 KV. 쓴 양을 적을 곳이 없으면 판정 모델을 부르지 않아서 필요하다 */
export function fakeKv(): { readonly kv: KVNamespace; readonly saved: Map<string, string> } {
  const saved = new Map<string, string>();
  const kv = {
    get: async (key: string) => saved.get(key) ?? null,
    put: async (key: string, value: string) => void saved.set(key, value),
  };
  return { kv: kv as unknown as KVNamespace, saved };
}
