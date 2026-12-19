import type { Check, Evaluation } from "./manager-engine.ts";

/**
 * 추천 화면 "AI 설명": kgu-api `POST /api/explain`(Gemini Helium)을 부른다.
 * - 로그인한 학생만 쓴다. Supabase 로그인 토큰을 Authorization 헤더로 보내고, kgu-api가 확인한다.
 * - 보내는 것은 장학금 정보와 앱 규칙 판정 문장뿐이다. 이름·학번·이메일은 보내지 않는다.
 * - 받은 답은 형식을 검사하고, 틀리면 버린다. 길이 제한은 packages/shared/src/ai-explain.ts와 같다.
 */

export type AiExplanation = {
  readonly summary: string;
  readonly steps: readonly string[];
  readonly caution: string | null;
};

export type ExplainOutcome =
  | { readonly status: "ok"; readonly model: string; readonly explanation: AiExplanation }
  | { readonly status: "login" }
  | { readonly status: "error"; readonly message: string };

type ExplainCheckBody = { tone: Check["tone"]; text: string };

export type ExplainRequestBody = {
  scholarship: {
    name: string;
    org: string;
    kind: "교내" | "교외";
    amount: string;
    period: string;
    desc: string;
    sourceUrl: string | null;
    docs: string[];
  };
  eligible: boolean;
  fit: "상" | "중" | "하" | null;
  checks: ExplainCheckBody[];
  gaps: ExplainCheckBody[];
};

function clip(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

function checksBody(checks: readonly Check[]): ExplainCheckBody[] {
  return checks
    .map((check) => ({ tone: check.tone, text: clip(check.text, 300) }))
    .filter((check) => check.text.length > 0)
    .slice(0, 24);
}

function safeSourceUrl(url: string | null): string | null {
  if (!url || url.length > 500) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

/** 화면의 판정 결과를 API 요청 본문으로 바꾼다(링크·개인 정보는 넣지 않는다). */
export function toExplainRequest(evaluation: Evaluation): ExplainRequestBody {
  const item = evaluation.scholarship;
  return {
    scholarship: {
      name: clip(item.name, 120) || "장학금",
      org: clip(item.org, 80),
      kind: item.kind,
      amount: clip(item.amount, 200),
      period: clip(item.period, 200),
      desc: clip(item.desc, 1200),
      sourceUrl: safeSourceUrl(item.sourceUrl),
      docs: item.docs
        .map((required) => clip(required.name, 80))
        .filter((name) => name.length > 0)
        .slice(0, 20),
    },
    eligible: evaluation.eligible,
    fit: evaluation.fit,
    checks: checksBody(evaluation.checks),
    gaps: checksBody(evaluation.gaps),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : null;
}

/** kgu-api 응답을 검사한다. 형식이 틀리면 null. */
export function parseExplanation(raw: unknown): { model: string; explanation: AiExplanation } | null {
  if (!isRecord(raw) || raw["status"] !== "ok" || !isRecord(raw["explanation"])) return null;
  const body = raw["explanation"];
  const summary = cleanText(body["summary"], 400);
  const stepsRaw = body["steps"];
  if (!summary || !Array.isArray(stepsRaw) || stepsRaw.length === 0 || stepsRaw.length > 6) return null;
  const steps = stepsRaw.map((step) => cleanText(step, 200));
  if (steps.some((step) => step === null)) return null;
  const caution = body["caution"] === null ? null : cleanText(body["caution"], 300);
  if (body["caution"] !== null && caution === null) return null;
  const model = typeof raw["model"] === "string" ? raw["model"] : "";
  return { model, explanation: { summary, steps: steps.filter((step): step is string => step !== null), caution } };
}

function errorMessage(raw: unknown, fallback: string): string {
  return isRecord(raw) && typeof raw["message"] === "string" && raw["message"].length <= 200
    ? raw["message"]
    : fallback;
}

/** API를 부른다. 토큰이 없으면 바로 로그인 안내를 돌려준다. 예외를 던지지 않는다. */
export async function requestExplanation(
  evaluation: Evaluation,
  options: {
    readonly apiBase: string | undefined;
    readonly accessToken: string | null;
    readonly fetchFn?: typeof fetch;
  },
): Promise<ExplainOutcome> {
  const base = options.apiBase?.trim().replace(/\/+$/, "");
  if (!base) {
    return { status: "error", message: "AI 설명 서버 주소가 설정되지 않았어요." };
  }
  if (!options.accessToken) {
    return { status: "login" };
  }
  const fetchFn = options.fetchFn ?? fetch;
  let response: Response;
  try {
    response = await fetchFn(`${base}/api/explain`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${options.accessToken}`,
      },
      body: JSON.stringify(toExplainRequest(evaluation)),
    });
  } catch {
    return { status: "error", message: "AI 설명 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요." };
  }
  const payload: unknown = await response.json().catch(() => null);
  if (response.status === 401) {
    return { status: "login" };
  }
  if (!response.ok) {
    return { status: "error", message: errorMessage(payload, "AI 설명을 만들지 못했어요. 잠시 뒤 다시 해 주세요.") };
  }
  const parsed = parseExplanation(payload);
  return parsed
    ? { status: "ok", model: parsed.model, explanation: parsed.explanation }
    : { status: "error", message: "AI 설명 형식이 올바르지 않아 보여 주지 않았어요." };
}
