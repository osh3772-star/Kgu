import { z } from "zod";

import type { NoticeCopy } from "./notice-assist.ts";

/**
 * 장학팀 안내 글을 AI가 쓸 때의 요청·응답 형식.
 * 모델에는 `AI_NOTICE_COPY_JSON_SCHEMA`를 구조화 출력으로 넘기고, 답은 `aiNoticeCopySchema`로 한 번 더 검사한다.
 */

export const noticeCopyRequestSchema = z.object({
  title: z.string().trim().min(1, "공지 제목을 넣어 주세요.").max(200, "공지 제목은 200자 이하로 넣어 주세요."),
  text: z.string().trim().min(10, "공지 본문은 10자 이상 넣어 주세요.").max(15_000, "공지 본문은 15,000자 이하로 넣어 주세요."),
  sourceUrl: z.url({ protocol: /^https?$/, message: "공지 원문 주소를 확인해 주세요." }).max(500).optional(),
});

export type NoticeCopyRequest = z.infer<typeof noticeCopyRequestSchema>;

const answerText = (max: number) =>
  z
    .string()
    .trim()
    .min(1, { message: "빈 문자열은 쓸 수 없습니다." })
    .max(max, { message: `${max}자보다 길게 쓰지 마세요.` });

export const aiNoticeCopySchema = z.object({
  message: answerText(700),
  faqs: z
    .array(z.object({ question: answerText(80), answer: answerText(200) }))
    .min(1, { message: "질문과 답을 한 개 이상 쓰세요." })
    .max(10),
});

/** 구조화 출력용 JSON Schema. 필드는 `aiNoticeCopySchema`와 같아야 한다(테스트로 확인). */
export const AI_NOTICE_COPY_JSON_SCHEMA = {
  type: "object",
  properties: {
    message: {
      type: "string",
      description: "학생 단체방에 그대로 붙여 넣을 짧은 안내 글. 줄을 나눠 읽기 쉽게, 400자 안팎.",
    },
    faqs: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: { type: "string", description: "학생이 실제로 물어볼 말투의 짧은 질문" },
          answer: { type: "string", description: "공지에 적힌 내용만으로 쓴 한두 문장 답" },
        },
        required: ["question", "answer"],
      },
      description: "학생이 자주 물어볼 질문과 답",
    },
  },
  required: ["message", "faqs"],
} as const;

/** API 응답(kgu-api → 장학팀 화면). engine이 rules면 AI를 쓰지 못해 규칙으로 쓴 글이다. */
export type NoticeCopyResponse = {
  readonly engine: "ai" | "rules";
  readonly model: string | null;
  readonly copy: NoticeCopy;
};
