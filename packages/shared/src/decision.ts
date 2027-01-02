import { z } from "zod";

/**
 * 판정 모델(Gemini Decision 2)과 주고받는 모양. 예/아니오(noul)와 고르기(choice)를 확률로 답한다.
 * 2027-01-02에 TypeSafe Jev에서 옮겼다. 묻는 모양이 거의 같아 질문을 만드는 코드는 그대로 쓰고 여기서만 바꾼다.
 * 공식 문서: https://ai.google.dev/gemini-api/docs/decisions-api
 */
export const DECISION_API_URL = "https://generativelanguage.googleapis.com/v1beta/decisions";
export const DEFAULT_DECISION_MODEL = "gemini-decision-2";

export type DecisionRequest = {
  readonly model: string;
  readonly state: string;
  readonly questions: Readonly<Record<string, unknown>>;
};
export type DecisionImage = { readonly data: string; readonly mimeType: string };

export function toDecisionBody({ model, state, questions }: DecisionRequest, image?: DecisionImage): string {
  const input = image
    ? [...(state ? [{ type: "text", text: state }] : []), { type: "image", data: image.data, mime_type: image.mimeType }]
    : state;
  return JSON.stringify({ model, input, questions });
}

const replySchema = z.object({
  answers: z.record(z.string(), z.object({ type: z.string() }).loose()),
  usage: z.object({ total_input_tokens: z.number().int().nonnegative() }),
});
export type DecisionReply = { readonly model: string; readonly answers: z.infer<typeof replySchema>["answers"]; readonly tokens: number };

/** 형식이 틀리면 null. 쓴 양을 알려 주지 않는 답도 쓰지 않는다 */
export function readDecisionReply(raw: unknown, model: string): DecisionReply | null {
  const parsed = replySchema.safeParse(raw);
  return parsed.success ? { model, answers: parsed.data.answers, tokens: parsed.data.usage.total_input_tokens } : null;
}

/** 하루에 쓰는 입력 토큰의 기본 한도. 서버와 이 PC가 따로 센다. 유료 값으로 하루 0.1달러다(2027-01-02 사용자가 정함) */
export const DECISION_DAILY_TOKENS = 1_000_000;
const IMAGE_TOKENS = 2_000;

/** 보내기 전에 넉넉히 잡는 양. 2027-01-02에 재니 드문 글자와 기호만 모아도 한 글자에 1.4토큰이었고, 아주 짧게 물어도 64토큰이 들었다 */
export const guessDecisionTokens = ({ state, questions }: DecisionRequest, image?: DecisionImage): number =>
  100 + Math.ceil(1.5 * (state.length + JSON.stringify(questions).length)) + (image ? IMAGE_TOKENS : 0);

/** 쓴 양을 적는 곳. 보내기 전에 take로 자리를 잡고, 답을 받은 뒤 settle로 실제 쓴 양에 맞춘다 */
export type DecisionMeter = {
  readonly take: (tokens: number) => Promise<boolean>;
  readonly settle: (taken: number, used: number) => Promise<void>;
};
