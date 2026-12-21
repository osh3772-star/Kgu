import { z } from "zod";

import { CAREER_SPEC_LABEL, computeSkillImpact, type EvaluatedJob } from "./job-matching.ts";
import type { AiJobRecommendation, AiJobRecommendItem, AiSkillRoadmapItem } from "./jobs.ts";
import { JEV_STATE_MAX_CHARS, jevResponseSchema } from "./jev.ts";

/**
 * AI(Solar 등) 인턴·취업 추천 글의 하네스. 글은 글 쓰는 모델이 쓰고, 채점은 판정형 AI(Jev)가, 마지막 안전망은 코드가 맡는다.
 * 1) Jev가 추천마다 "이 학생·이 공고에 맞춘 구체적인 글인가"(choice)와 "공고에 없는 사실을 지어냈나"(noul)를 본다.
 * 2) 걸린 추천만 글 쓰는 모델에 한 번 다시 쓰게 하고, 그래도 걸리면 코드가 계산한 사실로 만든 문장으로 바꾼다.
 * 3) 로드맵은 후보 공고의 부족 항목에 실제로 나온 이름만 남기고, 비면 코드가 채운다.
 */

/** 이 확률을 넘으면 "지어냈다"로 본다 */
export const JOB_REVIEW_INVENTED_MAX = 0.5;
/** 이 확률을 넘으면 "뻔하다"로 본다 */
export const JOB_REVIEW_GENERIC_MAX = 0.5;

const SPECIFICITY_CRITERIA = {
  specific: "이 학생의 전공·충족 스펙·부족한 점과 이 공고의 회사·직무를 짚어 구체적으로 말한다",
  partial: "공고나 학생 중 한쪽만 구체적이고 나머지는 일반적이다",
  generic: "어느 공고·어느 학생에게나 붙일 수 있는 뻔한 말이다",
} as const;

function deadlineText(entry: EvaluatedJob): string {
  if (!entry.job.endsAt) return entry.job.deadlineType === "rolling" ? "상시 모집" : "마감일 미정";
  const date = entry.job.endsAt.slice(0, 10);
  return entry.daysLeft !== null && entry.daysLeft >= 0 ? `${date}(${entry.daysLeft}일 남음)` : date;
}

function factLines(entry: EvaluatedJob): string {
  const { job } = entry;
  return [
    `회사: ${job.company} | 공고: ${job.title} | 마감: ${deadlineText(entry)}`,
    `공고 요약: ${job.summary.slice(0, 400)}`,
    `학생이 맞는 점: ${entry.matched.join(", ") || "없음"}`,
    `부족한 점: ${[
      ...entry.missingSpecs.map((key) => CAREER_SPEC_LABEL[key]),
      ...entry.missingCerts,
      ...entry.missingSkills,
    ].join(", ") || "없음"}`,
  ].join("\n");
}

function recText(rec: AiJobRecommendItem): string {
  return [
    `한 줄 이유: ${rec.headlineReason}`,
    rec.strengths.length > 0 ? `강점: ${rec.strengths.join(" / ")}` : "",
    rec.gaps.length > 0 ? `부족: ${rec.gaps.join(" / ")}` : "",
    rec.prepTips.length > 0 ? `준비 팁: ${rec.prepTips.join(" / ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export type JobReviewRequest = {
  readonly model: string;
  readonly state: string;
  readonly questions: Record<string, Record<string, unknown>>;
};

/** 추천 전부를 한 번에 묻는 Jev 요청. 질문 이름은 rec_{n}_specific, rec_{n}_invented */
export function buildJobReviewJevRequest(
  recs: readonly AiJobRecommendItem[],
  byId: ReadonlyMap<string, EvaluatedJob>,
  model: string,
): JobReviewRequest {
  const blocks: string[] = [];
  const questions: Record<string, Record<string, unknown>> = {};
  recs.forEach((rec, n) => {
    const entry = byId.get(rec.jobId);
    if (!entry) return;
    blocks.push(`[${n}] <공고 정보>\n${factLines(entry)}\n<추천 글>\n${recText(rec)}`);
    questions[`rec_${n}_specific`] = {
      type: "choice",
      instructions: `[${n}]번의 <추천 글>은 [${n}]번 <공고 정보>의 학생·공고에 맞춘 글인가?`,
      criteria: SPECIFICITY_CRITERIA,
    };
    questions[`rec_${n}_invented`] = {
      type: "noul",
      instructions: `[${n}]번의 <추천 글>에 [${n}]번 <공고 정보>에 없는 마감일·급여·근무 조건·지원 자격·회사 정보를 사실처럼 쓴 부분이 있는가?`,
    };
  });
  return { model, state: blocks.join("\n\n").slice(0, JEV_STATE_MAX_CHARS), questions };
}

const choiceWithProbabilities = z
  .object({ type: z.literal("choice"), probabilities: z.record(z.string(), z.number().finite()) })
  .loose();
const noulAnswer = z.object({ type: z.literal("noul"), noul: z.number().finite().min(0).max(1) }).loose();

export type JobReview = { readonly generic: number; readonly invented: number };

/** Jev 응답에서 추천마다 뻔할 확률·지어냈을 확률. 형식이 틀리면 null(채점하지 못함) */
export function readJobReview(raw: unknown, count: number): (JobReview | null)[] {
  const parsed = jevResponseSchema.safeParse(raw);
  return Array.from({ length: count }, (_, n) => {
    if (!parsed.success) return null;
    const specific = choiceWithProbabilities.safeParse(parsed.data.answers[`rec_${n}_specific`]);
    const invented = noulAnswer.safeParse(parsed.data.answers[`rec_${n}_invented`]);
    if (!specific.success || !invented.success) return null;
    return { generic: specific.data.probabilities["generic"] ?? 0, invented: invented.data.noul };
  });
}

export function reviewFailed(review: JobReview | null): "generic" | "invented" | null {
  if (!review) return null;
  if (review.invented > JOB_REVIEW_INVENTED_MAX) return "invented";
  if (review.generic > JOB_REVIEW_GENERIC_MAX) return "generic";
  return null;
}

/** 다시 쓰게 할 때 글 쓰는 모델에 줄 고칠 점 */
export function reviewFeedback(
  failures: readonly { readonly jobId: string; readonly problem: "generic" | "invented" }[],
): string {
  return failures
    .map(({ jobId, problem }) =>
      problem === "invented"
        ? `- jobId "${jobId}": <jobs>에 없는 마감일·급여·자격·회사 정보를 썼습니다. <jobs>에 있는 사실만 쓰세요.`
        : `- jobId "${jobId}": 어느 공고에나 붙는 뻔한 말입니다. 이 공고의 회사·직무와 학생의 충족·부족 항목을 짚어 구체적으로 쓰세요.`,
    )
    .join("\n");
}

/** 코드가 계산한 사실만으로 만든 추천 글(틀릴 일이 없는 마지막 안전망) */
export function factBasedRecommendation(rec: AiJobRecommendItem, entry: EvaluatedJob): AiJobRecommendItem {
  const missing = [
    ...entry.missingSpecs.map((key) => CAREER_SPEC_LABEL[key]),
    ...entry.missingCerts,
    ...entry.missingSkills,
  ];
  const matched = entry.matched.slice(0, 3);
  const headline = [
    matched.length > 0 ? `${matched.join("·")} 조건이 맞아요.` : `${entry.job.company} ${entry.job.title} 공고예요.`,
    missing.length > 0 ? `${missing.slice(0, 2).join("·")}만 더하면 돼요.` : "지금 조건으로 지원할 수 있어요.",
  ].join(" ");
  return {
    ...rec,
    headlineReason: headline.slice(0, 180),
    strengths: matched.map((item) => `${item} 조건을 충족해요.`).slice(0, 5),
    gaps: missing.map((item) => `${item} 준비가 필요해요.`).slice(0, 5),
    prepTips: [
      `마감: ${deadlineText(entry)}. 지원 전 원문 공고에서 자격을 다시 확인해요.`,
      ...(missing[0] ? [`${missing[0]}부터 준비하면 이 공고에 가까워져요.`] : []),
    ].slice(0, 4),
  };
}

function norm(value: string): string {
  return value.toLowerCase().replace(/[\s·.,()\-_/]/g, "");
}

/** 로드맵은 후보 공고에서 실제로 부족하다고 나온 이름만 남긴다. 비면 코드가 많이 요구되는 순으로 채운다 */
export function groundRoadmap(
  roadmap: readonly AiSkillRoadmapItem[],
  candidates: readonly EvaluatedJob[],
): AiSkillRoadmapItem[] {
  const impact = computeSkillImpact(candidates, 10);
  // 후보 공고에 부족 항목 정보가 하나도 없으면 대조할 근거가 없으니 그대로 둔다
  if (impact.length === 0) return roadmap.slice(0, 3);
  const known = impact.map((item) => ({ ...item, n: norm(item.label) }));
  const kept = roadmap.filter((item) => {
    const n = norm(item.item);
    return n.length > 0 && known.some((entry) => entry.n.length > 0 && (n.includes(entry.n) || entry.n.includes(n)));
  });
  if (kept.length > 0) return kept.slice(0, 3);
  return impact.slice(0, 3).map((item) => ({
    item: item.label,
    kind: item.kind,
    why: `추천 후보 공고 ${item.count}곳에서 필요하다고 나와요.`,
    action: `${item.label}부터 준비하면 지원할 수 있는 공고가 늘어나요.`,
  }));
}

/** 하네스를 거친 결과와 무슨 일이 있었는지 */
export type JobQualityReport = {
  readonly reviewed: boolean;
  readonly rewritten: number;
  readonly replacedByFacts: number;
  readonly roadmapGrounded: boolean;
};

export function applyFactFallback(
  recommendation: AiJobRecommendation,
  failedIds: ReadonlySet<string>,
  byId: ReadonlyMap<string, EvaluatedJob>,
): AiJobRecommendation {
  return {
    ...recommendation,
    recommendations: recommendation.recommendations.map((rec) => {
      const entry = byId.get(rec.jobId);
      return failedIds.has(rec.jobId) && entry ? factBasedRecommendation(rec, entry) : rec;
    }),
  };
}
