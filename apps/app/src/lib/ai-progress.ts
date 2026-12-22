import type { JobRecommendStage } from "@kgu/shared";

/** 도는 중인 AI 분석. stage는 서버가 알려 준 단계(아직 없거나 단계를 안 보내는 서버면 null) */
export type AiRun = {
  readonly stage: JobRecommendStage | null;
  /** 끝났으면 새로 만든 결과인지, 받아 둔 결과인지 */
  readonly done: "fresh" | "cached" | null;
};

/** 100%를 보여 주고 결과로 바꾸기까지 */
export const AI_DONE_HOLD_MS = 600;

/** 분석이 이만큼 길어지면 멈춘 게 아니라고 알려 준다 */
export const AI_SLOW_AFTER_MS = 25_000;

/**
 * 단계마다 차지하는 구간(%)과 그 단계가 보통 걸리는 시간.
 * 단계가 바뀐 것은 서버가 알려 준 사실이고, 한 단계 안에서 차오르는 양만 시간으로 어림한다.
 */
const STAGE_RANGE: Readonly<Record<JobRecommendStage | "unknown", { from: number; to: number; paceMs: number }>> = {
  unknown: { from: 0, to: 90, paceMs: 20_000 },
  collect: { from: 5, to: 20, paceMs: 2_500 },
  write: { from: 20, to: 75, paceMs: 14_000 },
  review: { from: 75, to: 88, paceMs: 3_000 },
  rewrite: { from: 88, to: 98, paceMs: 14_000 },
};

/** 지금 몇 %인지. 다음 단계 신호가 오기 전에는 그 단계의 끝을 넘지 않는다. */
export function aiProgressPercent(run: AiRun, stageElapsedMs: number): number {
  if (run.done) return 100;
  const { from, to, paceMs } = STAGE_RANGE[run.stage ?? "unknown"];
  const filled = 1 - Math.exp(-Math.max(0, stageElapsedMs) / paceMs);
  return Math.min(to - 1, Math.floor(from + (to - from) * filled));
}

const STAGE_LABEL: Readonly<Record<JobRecommendStage | "unknown", string>> = {
  unknown: "AI가 분석하고 있어요",
  collect: "공고를 모으고 있어요",
  write: "맞는 공고를 고르고 있어요",
  review: "추천 이유를 검사하고 있어요",
  rewrite: "걸린 추천을 다시 쓰고 있어요",
};

export function aiProgressLabel(run: AiRun): string {
  if (run.done === "cached") return "조건이 같아 받아 둔 결과예요";
  if (run.done) return "분석을 마쳤어요";
  return STAGE_LABEL[run.stage ?? "unknown"];
}
