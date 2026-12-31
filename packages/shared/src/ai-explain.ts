import { z } from "zod";

import type { StudentJevCheck } from "./jev.ts";

/**
 * 장학닷컴 추천 화면의 "AI 설명" 요청·응답 형식.
 *
 * - 앱은 장학금 정보(이름·기관·금액·기간·설명·원문 링크)와, 앱의 규칙 판정 결과(통과·부족·확인 필요 문장)만 보낸다.
 *   이름·학번·이메일 같은 개인 식별 정보는 보내지 않는다.
 * - 자격 판정은 앱의 규칙 코드가 이미 했다. 모델은 그 결과를 쉬운 말로 풀어 주기만 한다(새 조건을 만들지 않는다).
 * - 모델 답은 `AI_EXPLANATION_JSON_SCHEMA`를 구조화 출력으로 넘기고, `aiExplanationSchema`로 한 번 더 검사한다.
 */

const text = (max: number) => z.string().trim().max(max);
const requiredText = (max: number) => text(max).min(1);

export const explainCheckSchema = z.object({
  tone: z.enum(["pass", "need", "fail", "info"]),
  text: requiredText(300),
});

export type ExplainCheck = z.infer<typeof explainCheckSchema>;

export const explainRequestSchema = z.object({
  scholarship: z.object({
    name: requiredText(120),
    org: text(80),
    kind: z.enum(["교내", "교외"]),
    amount: text(200),
    period: text(200),
    desc: text(1200),
    sourceUrl: z.url({ protocol: /^https?$/ }).max(500).nullable(),
    docs: z.array(requiredText(80)).max(20),
  }),
  eligible: z.boolean(),
  fit: z.enum(["상", "중", "하"]).nullable(),
  checks: z.array(explainCheckSchema).max(24),
  gaps: z.array(explainCheckSchema).max(24),
});

export type ExplainRequest = z.infer<typeof explainRequestSchema>;

/**
 * 앱이 대상 여부를 판정하지 않은 요청인지(공공데이터 공고, 공고 내용만 보내기, 재단마다 조건이 다른 유형).
 * 이런 공고에는 지역·소속 제한이 빠져 있어서 "신청 가능"이라고 말하면 안 된다. 화물차 운전자 자녀 장학금을
 * 모든 학생에게 "신청 가능"이라고 쓴 적이 있다(2026-12-24 확인).
 */
export function isUnjudged(input: Pick<ExplainRequest, "eligible" | "fit">): boolean {
  return input.eligible && input.fit === null;
}

/** 걸리는 조건은 없지만 아직 모르는 조건이 남았는지(평점을 안 넣었거나, 공고에서 확인할 것이 있다). 이때도 "신청 가능"은 아직 모르는 말이다 */
export function hasUnknowns(input: Pick<ExplainRequest, "eligible" | "gaps">): boolean {
  return input.eligible && input.gaps.some((gap) => gap.tone === "need");
}

/** 판정하지 않은 공고의 설명이 신청할 수 있다고 단정했는지 본다. "신청 가능 여부", "신청할 수 있는지"는 단정이 아니다 */
export function claimsEligible(written: string): boolean {
  return /신청\s*(?:이\s*)?가능(?!\s*(?:여부|한지|한\s*지|성|기간|대상))|신청할\s*수\s*있(?!는지|을지|는\s*(?:사람|학생|대상|조건|기간|곳))/.test(written);
}

const answerText = (max: number) =>
  z
    .string()
    .trim()
    .min(1, { message: "빈 문자열은 쓸 수 없습니다." })
    .max(max, { message: `${max}자보다 길게 쓰지 마세요.` });

export const aiExplanationSchema = z.object({
  summary: answerText(400),
  steps: z.array(answerText(200)).min(1, { message: "할 일을 한 개 이상 쓰세요." }).max(6),
  caution: answerText(300).nullable(),
});

export type AiExplanation = z.infer<typeof aiExplanationSchema>;

/** Gemini 구조화 출력용 JSON Schema. 필드는 `aiExplanationSchema`와 같아야 한다(테스트로 확인). */
export const AI_EXPLANATION_JSON_SCHEMA = {
  type: "object",
  properties: {
    summary: {
      type: "string",
      description: "이 장학금이 무엇이고, 이 학생이 지금 신청할 수 있는지를 쉬운 한국어 2~3문장으로.",
    },
    steps: {
      type: "array",
      items: { type: "string" },
      description: "학생이 할 일을 순서대로 한 줄씩(2~5개). 서류 준비, 부족한 조건 확인, 신청 순서 등.",
    },
    caution: {
      type: ["string", "null"],
      description: "놓치기 쉬운 주의점 한 줄. 없으면 null.",
    },
  },
  required: ["summary", "steps", "caution"],
} as const;

/** Supabase Auth `GET /auth/v1/user` 응답에서 쓰는 부분(로그인한 학생인지 확인용). */
export const supabaseAuthUserSchema = z.object({ id: z.uuid() });

/** API 응답(kgu-api → 앱) */
export type ExplainResponse =
  | {
      readonly status: "ok";
      readonly model: string;
      readonly explanation: AiExplanation;
      readonly jevCheck?: StudentJevCheck | null;
      readonly cached?: boolean;
    }
  | { readonly status: "error"; readonly error: string; readonly message: string };
