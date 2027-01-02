import {
  aiExplanationSchema,
  parseStudentJevCheck,
  type AiExplanation,
  type ExplainCheck,
  type ExplainRequest,
  type StudentJevCheck,
} from "@kgu/shared";

import { kosafTitle } from "@kgu/shared/kosaf-match";

import type { PublicScholarship } from "./live-data.ts";
import { effectiveBracket, type Evaluation, type ManagerProfile } from "./manager-engine.ts";

/**
 * 학생용 "AI 쉽게 보기(Gemini) + 내 조건 재확인(판정 AI)" 클라이언트.
 *
 * 보안 원칙(AGENTS.md 5장):
 * - 이름(realName)·학번(studentId)·연락처(phone)·캠퍼스(campus)·이메일·서류 파일은 절대 보내지 않는다.
 * - 공고 정보와 비식별 학사·소득 수치 요약만 POST /api/explain 으로 전송한다.
 */

function clip(value: string | null | undefined, max: number): string {
  const clean = (value ?? "").trim();
  return clean.length > max ? clean.slice(0, max) : clean;
}

function safeHttpUrl(url: string | null | undefined): string | null {
  const clean = (url ?? "").trim();
  if (!clean || !/^https?:\/\/\S+$/i.test(clean)) return null;
  return clean.length <= 500 ? clean : null;
}

type CheckLine = { readonly tone: ExplainCheck["tone"]; readonly text: string; readonly aiText?: string };

/** 장애·보훈·기초·차상위를 알 수 있는 줄은 바꾼 글(aiText)로 보내거나 보내지 않는다 */
function toExplainChecks(items: readonly CheckLine[]): ExplainCheck[] {
  return items
    .map((item) => ({ tone: item.tone, text: clip(item.aiText ?? item.text, 300) }))
    .filter((item) => item.text.length > 0)
    .slice(0, 24);
}

/** 규칙 판정이 끝난 장학금(신규 DB 승인 공고·직접 추가 장학금)을 ExplainRequest로 변환한다. */
export function buildExplainRequestFromEvaluation(
  evaluation: Evaluation,
  withProfile = true,
): ExplainRequest {
  const item = evaluation.scholarship;
  // 장애·보훈 학생 대상 장학금에서는 "신청 가능"이라는 결과만으로도 자격이 드러난다. 이때는 공고 내용만 보낸다
  const includeProfileSummary = withProfile && !item.rules.needAny;
  const name = clip(item.name, 120) || "장학금 공고";
  return {
    scholarship: {
      name,
      org: clip(item.org, 80),
      kind: item.kind === "교내" ? "교내" : "교외",
      amount: clip(item.amount, 200),
      period: clip(item.period, 200),
      desc: clip(item.desc, 1200),
      sourceUrl: safeHttpUrl(item.sourceUrl),
      docs: item.docs
        .map((d) => clip(d.name, 80))
        .filter((d) => d.length > 0)
        .slice(0, 20),
    },
    eligible: includeProfileSummary ? evaluation.eligible : true,
    fit: includeProfileSummary ? evaluation.fit : null,
    checks: includeProfileSummary ? toExplainChecks(evaluation.checks) : [],
    gaps: includeProfileSummary ? toExplainChecks(evaluation.gaps) : [],
  };
}

/**
 * 한국장학재단 공공데이터 공고를 ExplainRequest로 변환한다.
 * 프로필에서는 개인 식별 정보(realName·studentId·phone·campus)를 절대 읽지 않고 비식별 조건 수치만 넣는다.
 */
export function buildExplainRequestFromPublic(
  item: PublicScholarship,
  profile?: ManagerProfile,
): ExplainRequest {
  const period = `${(item.start ?? "미정").replaceAll("-", ".")} ~ ${item.end.replaceAll("-", ".")}`;
  const descParts = [
    item.orgType ? `기관 유형: ${item.orgType}` : "",
    item.kind ? `분류: ${item.kind}` : "",
    item.need ? `대상: ${item.need}` : "",
    item.region ? `사는 곳 조건: ${item.region}` : "",
    item.recommend ? `추천: ${item.recommend}` : "",
    item.income ? `소득 기준: ${item.income}` : "",
    item.grade ? `성적 기준: ${item.grade}` : "",
  ].filter(Boolean);

  const checks: ExplainCheck[] = [];
  const gaps: ExplainCheck[] = [];

  if (profile) {
    const summary: string[] = [];
    if (profile.status) summary.push(`학적 ${profile.status}`);
    if (profile.year.trim()) summary.push(`${profile.year.trim()}학년`);
    const bracket = effectiveBracket(profile);
    // 0구간은 기초·차상위라는 뜻이라 그대로 보내지 않는다
    if (bracket !== null) summary.push(bracket === 0 ? "소득 1구간 이하" : `소득 ${bracket}구간`);
    if (profile.gpa.trim()) summary.push(`평점 ${profile.gpa.trim()}/${profile.gpaMax}`);
    if (profile.credits.trim()) summary.push(`직전학기 ${profile.credits.trim()}학점`);
    if (profile.region.trim()) summary.push(`거주지 ${profile.region.trim()}`);
    if (summary.length > 0) {
      checks.push({ tone: "info", text: clip(`내 조건(비식별): ${summary.join(", ")}`, 300) });
    }
  }
  if (item.need) {
    gaps.push({ tone: "need", text: clip(`공고 대상 확인: ${item.need}`, 300) });
  }
  if (item.region) {
    gaps.push({ tone: "need", text: clip(`사는 곳 조건 확인: ${item.region}`, 300) });
  }
  if (item.income) {
    gaps.push({ tone: "need", text: clip(`공고 소득 기준 확인: ${item.income}`, 300) });
  }
  if (item.grade) {
    gaps.push({ tone: "need", text: clip(`공고 성적 기준 확인: ${item.grade}`, 300) });
  }
  if (gaps.length === 0) {
    gaps.push({ tone: "need", text: "세부 지역·학과·중복수혜 제한은 운영 기관 홈페이지에서 확인 필요" });
  }

  return {
    scholarship: {
      name: clip(kosafTitle(item), 120) || "공공데이터 장학금",
      org: clip(item.org, 80),
      kind: "교외",
      amount: clip(item.support, 200),
      period: clip(period, 200),
      desc: clip(descParts.join(" · "), 1200),
      sourceUrl: safeHttpUrl(item.link),
      docs: [],
    },
    eligible: true,
    fit: null,
    checks: toExplainChecks(checks),
    gaps: toExplainChecks(gaps),
  };
}

export type AiExplainResult =
  | {
      readonly ok: true;
      readonly model: string;
      readonly explanation: AiExplanation;
      readonly jevCheck: StudentJevCheck | null;
      readonly cached: boolean;
    }
  | {
      readonly ok: false;
      readonly reason: "unauthorized" | "rate_limited" | "not_configured" | "unavailable";
      readonly message: string;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function requestAiExplanation(
  baseUrl: string | undefined,
  userJwt: string,
  payload: ExplainRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<AiExplainResult> {
  const base = baseUrl?.trim().replace(/\/+$/, "");
  if (!base) {
    return {
      ok: false,
      reason: "not_configured",
      message: "지금은 AI 설명을 쓸 수 없어요. 잠시 뒤 다시 눌러 주세요.",
    };
  }
  const token = userJwt.trim();
  if (!token) {
    return {
      ok: false,
      reason: "unauthorized",
      message: "로그인하면 AI 쉽게 보기를 쓸 수 있어요.",
    };
  }
  try {
    const response = await fetchImpl(`${base}/api/explain`, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const raw: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const serverMsg =
        isRecord(raw) && typeof raw["message"] === "string" && raw["message"].trim()
          ? raw["message"].trim()
          : "";
      if (response.status === 401) {
        return {
          ok: false,
          reason: "unauthorized",
          message: serverMsg || "로그인이 만료됐어요. 다시 로그인해 주세요.",
        };
      }
      if (response.status === 429) {
        return {
          ok: false,
          reason: "rate_limited",
          message: serverMsg || "요청이 많았어요. 잠시 뒤 다시 시도해 주세요.",
        };
      }
      if (response.status === 503) {
        return {
          ok: false,
          reason: "not_configured",
          message: serverMsg || "AI 설명 기능이 아직 준비되지 않았어요.",
        };
      }
      return {
        ok: false,
        reason: "unavailable",
        message: serverMsg || "AI 설명을 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.",
      };
    }
    if (!isRecord(raw) || raw["status"] !== "ok") {
      return {
        ok: false,
        reason: "unavailable",
        message: "AI의 답을 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.",
      };
    }
    const parsedExp = aiExplanationSchema.safeParse(raw["explanation"]);
    if (!parsedExp.success) {
      return {
        ok: false,
        reason: "unavailable",
        message: "AI의 답을 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.",
      };
    }
    const model = typeof raw["model"] === "string" ? raw["model"] : "gemini";
    const jevCheck = parseStudentJevCheck(raw["jevCheck"]);
    return {
      ok: true,
      model,
      explanation: parsedExp.data,
      jevCheck,
      cached: raw["cached"] === true,
    };
  } catch {
    return {
      ok: false,
      reason: "unavailable",
      message: "인터넷이 끊겨서 설명을 받지 못했어요. 연결한 뒤 다시 눌러 주세요.",
    };
  }
}
