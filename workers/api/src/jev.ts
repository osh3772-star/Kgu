import {
  buildJevRequest,
  buildStudentJevRequest,
  JEV_STATE_MAX_CHARS,
  JOB_CATEGORY_BATCH,
  buildJobCategoryQuestions,
  readJobCategoryAnswers,
  buildJobReviewJevRequest,
  readJobReview,
  type AiJobRecommendItem,
  type EvaluatedJob,
  type JobReview,
  summarizeJev,
  summarizeStudentJev,
  type AiCheck,
  type ExplainRequest,
  type JevDraftInput,
  type JobCategory,
  type StudentJevCheck,
} from "@kgu/shared";

import { postDecision, type DecisionConfig } from "./decision.ts";

/**
 * 판정 모델로 AI 추출 초안을 공고문과 다시 대조하고(예/아니오), 공고 여부·교내외·유형을 고른다.
 * 열쇠가 없거나 실패하면 판정 없이 초안을 그대로 저장한다(추출을 막지 않는다). 부르는 길은 decision.ts 하나다.
 */

/** 429(요청 많음)·503(과부하)은 한 번만 잠깐 쉬고 다시 묻는다(문서 권장: 물러났다가 재시도). */
const RETRY_STATUSES: ReadonlySet<number> = new Set([429, 503]);
const RETRY_DELAY_MS = 800;

const failureOf = (error: unknown): string => (error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name) ? "timeout" : "network");

export type JevConfig = DecisionConfig;

export type JevOutcome =
  | { readonly status: "ok"; readonly check: AiCheck }
  | { readonly status: "off" }
  | { readonly status: "failed"; readonly reason: string };

export async function checkDraftWithJev(
  draft: JevDraftInput,
  rawText: string,
  config: JevConfig | null,
  fetchFn: typeof fetch = fetch,
  now: () => Date = () => new Date(),
  retryDelayMs: number = RETRY_DELAY_MS,
): Promise<JevOutcome> {
  if (!config) return { status: "off" };
  const { request, facts } = buildJevRequest(draft, rawText, config.model);
  try {
    let response = await postDecision(request, config, fetchFn);
    if (RETRY_STATUSES.has(response.status)) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      response = await postDecision(request, config, fetchFn);
    }
    if (!response.ok) {
      // 응답 본문(오류 설명)은 남기지 않는다. 상태 코드만 돌려준다.
      return { status: "failed", reason: `http_${response.status}` };
    }
    const check = summarizeJev(await response.json(), facts, now().toISOString());
    return check ? { status: "ok", check } : { status: "failed", reason: "bad_response" };
  } catch (error) {
    return { status: "failed", reason: failureOf(error) };
  }
}

export type StudentJevOutcome =
  | { readonly status: "ok"; readonly check: StudentJevCheck }
  | { readonly status: "off" }
  | { readonly status: "failed"; readonly reason: string };

/** 학생용 공고 설명에 덧붙일 Jev 판정. 실패해도 예외를 던지지 않고 Gemini 설명 응답을 막지 않는다. */
export async function checkStudentExplainWithJev(
  input: ExplainRequest,
  config: JevConfig | null,
  fetchFn: typeof fetch = fetch,
  now: () => Date = () => new Date(),
  retryDelayMs: number = RETRY_DELAY_MS,
): Promise<StudentJevOutcome> {
  if (!config) return { status: "off" };
  const request = buildStudentJevRequest(input, config.model);
  try {
    let response = await postDecision(request, config, fetchFn);
    if (RETRY_STATUSES.has(response.status)) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      response = await postDecision(request, config, fetchFn);
    }
    if (!response.ok) {
      return { status: "failed", reason: `http_${response.status}` };
    }
    const check = summarizeStudentJev(await response.json(), now().toISOString());
    return check ? { status: "ok", check } : { status: "failed", reason: "bad_response" };
  } catch (error) {
    return {
      status: "failed",
      reason: failureOf(error),
    };
  }
}

/**
 * 공공기관·사람인 공고의 직무를 Jev choice로 고른다(공고를 새로 받아 캐시에 넣기 전에 한 번).
 * 실패한 공고는 원래 낱말 대응 결과를 그대로 둔다. 키가 없으면 아무것도 하지 않는다.
 */
export async function classifyJobsWithJev<T extends { readonly title: string; readonly company: string; readonly jobCategories: readonly JobCategory[] }>(
  jobs: readonly T[],
  config: JevConfig | null,
  fetchFn: typeof fetch = fetch,
  hints: (job: T) => string = () => "",
): Promise<T[]> {
  if (!config || jobs.length === 0) return [...jobs];
  const out = [...jobs];
  const batches: number[][] = [];
  for (let start = 0; start < jobs.length; start += JOB_CATEGORY_BATCH) {
    batches.push(Array.from({ length: Math.min(JOB_CATEGORY_BATCH, jobs.length - start) }, (_, i) => start + i));
  }
  await Promise.all(
    batches.map(async (indexes) => {
      const state = indexes
        .map((i, n) => {
          const job = jobs[i];
          return job ? `[${n}] ${job.company} | ${job.title}${hints(job) ? ` | ${hints(job)}` : ""}` : "";
        })
        .join("\n")
        .slice(0, JEV_STATE_MAX_CHARS);
      const questions = buildJobCategoryQuestions(indexes.length);
      try {
        const response = await postDecision({ model: config.model, state, questions }, config, fetchFn);
        if (!response.ok) return;
        const picks = readJobCategoryAnswers(await response.json(), indexes.length);
        indexes.forEach((i, n) => {
          const job = out[i];
          const picked = picks[n];
          if (job && picked) out[i] = { ...job, jobCategories: picked };
        });
      } catch {
        // 실패하면 낱말 대응 결과를 그대로 쓴다
      }
    }),
  );
  return out;
}

/**
 * AI 추천 글 채점: 추천 전부를 한 번에 묻는다(구체적인가, 공고에 없는 걸 지어냈나).
 * 키가 없거나 실패하면 전부 null(채점 못 함 → 글은 그대로 두고 로드맵 대조만 한다).
 */
export async function reviewJobRecommendationsWithJev(
  recs: readonly AiJobRecommendItem[],
  byId: ReadonlyMap<string, EvaluatedJob>,
  config: JevConfig | null,
  fetchFn: typeof fetch = fetch,
): Promise<(JobReview | null)[]> {
  const none = recs.map(() => null);
  if (!config || recs.length === 0) return none;
  const request = buildJobReviewJevRequest(recs, byId, config.model);
  if (Object.keys(request.questions).length === 0) return none;
  try {
    let response = await postDecision(request, config, fetchFn);
    if (RETRY_STATUSES.has(response.status)) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      response = await postDecision(request, config, fetchFn);
    }
    if (!response.ok) return none;
    return readJobReview(await response.json(), recs.length);
  } catch {
    return none;
  }
}

/**
 * 그림 한 장(JPEG)에 대해 묻는다. 질문에서는 그림을 `name`으로 부른다.
 * 답을 못 받으면 null을 돌려주고 부르는 쪽은 채점 없이 이어 간다.
 */
export async function askJevAboutImage(
  name: string,
  jpegBase64: string,
  questions: Readonly<Record<string, unknown>>,
  config: JevConfig,
  fetchFn: typeof fetch = fetch,
): Promise<unknown> {
  try {
    const response = await postDecision({ model: config.model, state: `아래 그림의 이름은 ${name}이다.`, questions }, config, fetchFn, { image: { data: jpegBase64, mimeType: "image/jpeg" } });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
