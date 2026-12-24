import type { AiExplanation, ExplainRequest, StudentJevCheck } from "@kgu/shared";

/**
 * 데모 학생에게 보여 줄, 미리 받아 둔 장학금 "AI 쉽게 보기" 결과.
 * 실시간 AI 설명은 로그인해야 쓸 수 있다. 로그인 없이 둘러보는 사람도 같은 결과를 보게 실제 AI로 한 번 받아 둔다.
 */
export type DemoExplainAi = {
  /** AiExplainPanel의 cacheKey */
  readonly key: string;
  /** AI에 보낸 내용. 공고나 데모 학생의 조건이 바뀌면 달라져서, 옛 설명을 보여 주지 않는다 */
  readonly request: ExplainRequest;
  readonly model: string;
  /** 받은 날(한국 시간, YYYY-MM-DD) */
  readonly generatedAt: string;
  readonly explanation: AiExplanation;
  readonly jevCheck: StudentJevCheck | null;
};

/** 지금 보려는 공고와 똑같은 내용으로 받아 둔 결과가 있으면 돌려준다 */
export function storedExplanation(
  list: readonly DemoExplainAi[],
  key: string,
  request: ExplainRequest,
): DemoExplainAi | null {
  const wanted = JSON.stringify(request);
  return list.find((item) => item.key === key && JSON.stringify(item.request) === wanted) ?? null;
}
