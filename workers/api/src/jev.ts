import {
  buildJevRequest,
  buildStudentJevRequest,
  DEFAULT_JEV_MODEL,
  JEV_API_URL,
  summarizeJev,
  summarizeStudentJev,
  type AiCheck,
  type ExplainRequest,
  type JevDraftInput,
  type StudentJevCheck,
} from "@kgu/shared";

/**
 * TypeSafe Jev(판정형 AI) 호출. AI 추출 초안을 공고문과 다시 대조하고(예/아니오), 공고 여부·교내외·유형을 고른다.
 * 키는 Workers 시크릿 JEV_API_KEY에만 둔다. 없거나 실패하면 판정 없이 초안을 그대로 저장한다(추출을 막지 않는다).
 * 공식 문서: https://docs.typesafe.ai/api/system-one.md
 */

const TIMEOUT_MS = 10_000;
/** 429(요청 많음)·529(과부하)는 한 번만 잠깐 쉬고 다시 묻는다(문서 권장: 물러났다가 재시도). */
const RETRY_STATUSES: ReadonlySet<number> = new Set([429, 529]);
const RETRY_DELAY_MS = 800;
const MODEL_PATTERN = /^jev-[a-z0-9.-]{1,40}$/;

export type JevConfig = { readonly apiKey: string; readonly model: string };

export type JevOutcome =
  | { readonly status: "ok"; readonly check: AiCheck }
  | { readonly status: "off" }
  | { readonly status: "failed"; readonly reason: string };

export function readJevConfig(env: { JEV_API_KEY?: string; JEV_MODEL_ID?: string }): JevConfig | null {
  const apiKey = env.JEV_API_KEY?.trim();
  if (!apiKey) return null;
  const model = env.JEV_MODEL_ID?.trim();
  return { apiKey, model: model && MODEL_PATTERN.test(model) ? model : DEFAULT_JEV_MODEL };
}

async function post(body: string, apiKey: string, fetchFn: typeof fetch): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetchFn(JEV_API_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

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
  const body = JSON.stringify(request);
  try {
    let response = await post(body, config.apiKey, fetchFn);
    if (RETRY_STATUSES.has(response.status)) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      response = await post(body, config.apiKey, fetchFn);
    }
    if (!response.ok) {
      // 응답 본문(오류 설명)은 남기지 않는다. 상태 코드만 돌려준다.
      return { status: "failed", reason: `http_${response.status}` };
    }
    const check = summarizeJev(await response.json(), facts, now().toISOString());
    return check ? { status: "ok", check } : { status: "failed", reason: "bad_response" };
  } catch (error) {
    return { status: "failed", reason: error instanceof Error && error.name === "AbortError" ? "timeout" : "network" };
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
  const body = JSON.stringify(buildStudentJevRequest(input, config.model));
  try {
    let response = await post(body, config.apiKey, fetchFn);
    if (RETRY_STATUSES.has(response.status)) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      response = await post(body, config.apiKey, fetchFn);
    }
    if (!response.ok) {
      return { status: "failed", reason: `http_${response.status}` };
    }
    const check = summarizeStudentJev(await response.json(), now().toISOString());
    return check ? { status: "ok", check } : { status: "failed", reason: "bad_response" };
  } catch (error) {
    return {
      status: "failed",
      reason: error instanceof Error && error.name === "AbortError" ? "timeout" : "network",
    };
  }
}
