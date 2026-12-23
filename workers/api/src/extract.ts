import { readNoticeFacts, type AiCheck, type AiNoticeDraft, type ScheduleTarget } from "@kgu/shared";

import {
  extractNoticeWithGemini,
  readGeminiConfig,
  type AttemptLog,
} from "./gemini.ts";

export type ScheduleKind =
  | "scholarship"
  | "extracurricular"
  | "national_scholarship"
  | "tax";

export type ScheduleStatus = "draft" | "verified" | "hidden";
export type { ScheduleTarget };

export type ExtractedDraft = {
  kind: ScheduleKind;
  title: string;
  startsAt: string | null;
  endsAt: string | null;
  amount: string | null;
  summary: string;
  evidenceQuote: string;
  sourceUrl: string;
  target: ScheduleTarget;
  /** 자격 조건 원문 요약(AI 추출 때만 채워짐). */
  eligibility?: string[];
  /** 제출 서류(AI 추출 때만 채워짐). */
  requiredDocuments?: string[];
  /** 신청 방법(AI 추출 때만 채워짐). */
  howToApply?: string | null;
  confidenceNote: string;
  /** 판정형 AI(Jev)가 원문과 다시 대조한 결과. 키가 없거나 실패하면 없음 */
  aiCheck?: AiCheck | null;
};

export type ExtractRequest = {
  title?: string;
  sourceUrl: string;
  rawText: string;
};

export type StoredSchedule = ExtractedDraft & {
  id: string;
  sourceLabel: string;
  status: ScheduleStatus;
  verifiedAt: string | null;
  recurringLabel?: string | null;
  catalogKey?: string | null;
  rejectReason?: string | null;
  rejectedAt?: string | null;
  updatedAt?: string | null;
  verifiedBy?: string | null;
  updatedBy?: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asOptionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

export function validateExtractRequest(
  body: unknown,
): { ok: true; data: ExtractRequest } | { ok: false; error: string } {
  if (!isRecord(body)) {
    return { ok: false, error: "요청 본문은 JSON 객체여야 합니다." };
  }
  const sourceUrl = asOptionalString(body["sourceUrl"]);
  if (!sourceUrl || !/^https?:\/\/[^\s]+$/i.test(sourceUrl)) {
    return {
      ok: false,
      error: "공식 공지 원문 주소(http/https)를 입력해 주세요.",
    };
  }
  const rawText = asOptionalString(body["rawText"]);
  if (!rawText || rawText.length < 10) {
    return { ok: false, error: "공지 본문은 10자 이상 입력해 주세요." };
  }
  if (rawText.length > 15000) {
    return { ok: false, error: "공지 본문은 15,000자 이하로 입력해 주세요." };
  }
  const title = asOptionalString(body["title"]) ?? undefined;
  return { ok: true, data: { title, sourceUrl, rawText } };
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function buildKstIso(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const iso = `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:00+09:00`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

function detectKind(text: string): ScheduleKind {
  if (/근로장려금|자녀장려금|종합소득세|국세청|홈택스/.test(text)) {
    return "tax";
  }
  if (/국가장학금|국가근로|한국장학재단/.test(text)) {
    return "national_scholarship";
  }
  if (/비교과|마일리지|포인트|유형Ⅱ/.test(text)) {
    return "extracurricular";
  }
  return "scholarship";
}

function extractDateRange(text: string): {
  startsAt: string | null;
  endsAt: string | null;
} {
  const fullRange = text.match(
    /(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?(?:\s*\([월화수목금토일]\))?(?:\s*(\d{1,2})\s*[:시]\s*(\d{1,2})?)?\s*[~～\-]\s*(?:(20\d{2})\s*[.\-/년]\s*)?(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?(?:\s*\([월화수목금토일]\))?(?:\s*(\d{1,2})\s*[:시]\s*(\d{1,2})?)?/,
  );

  if (!fullRange) {
    // "2026. 11. 24.(화) 09:00 ~"처럼 날짜 뒤에 점과 요일이 붙는 공문 표기. 시각이 없으면 AI 추출과 같은 값(09:00, 23:59)을 쓴다
    const facts = readNoticeFacts(text);
    return {
      startsAt: facts.startDate ? `${facts.startDate}T${facts.startTime ?? "09:00"}:00+09:00` : null,
      endsAt: facts.endDate ? `${facts.endDate}T${facts.endTime ?? "23:59"}:00+09:00` : null,
    };
  }

  const startYear = Number(fullRange[1]);
  const startMonth = Number(fullRange[2]);
  const startDay = Number(fullRange[3]);
  const startHour = fullRange[4] ? Number(fullRange[4]) : 9;
  const startMin = fullRange[5] ? Number(fullRange[5]) : 0;

  const endYear = fullRange[6]
    ? Number(fullRange[6])
    : Number(fullRange[7]) < startMonth
      ? startYear + 1
      : startYear;
  const endMonth = Number(fullRange[7]);
  const endDay = Number(fullRange[8]);
  const endHour = fullRange[9] ? Number(fullRange[9]) : 18;
  const endMin = fullRange[10] ? Number(fullRange[10]) : 0;

  return {
    startsAt: buildKstIso(startYear, startMonth, startDay, startHour, startMin),
    endsAt: buildKstIso(endYear, endMonth, endDay, endHour, endMin),
  };
}

function pickEvidenceQuote(rawText: string): string {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 8);
  const prioritized = lines.find((line) =>
    /신청\s*기간|접수\s*기간|마감|지급|지원\s*대상|20\d{2}/.test(line),
  );
  const chosen = prioritized ?? lines[0] ?? rawText.slice(0, 120);
  return chosen.length > 160 ? `${chosen.slice(0, 157)}...` : chosen;
}

/**
 * 공지 문장에서 대상 학년을 읽는다.
 * - 범위: "1~4학년", "1학년~4학년", "2-3학년" → [1,2,3,4] 등
 * - 나열: "1·2학년", "1, 2, 3학년" → [1,2] 등
 * - 이상: "3학년 이상" → [3,4] (4년제 기준)
 * - "2024학년도"처럼 연도로 쓴 숫자는 학년으로 보지 않는다.
 */
export function parseTargetGrades(text: string): number[] | undefined {
  const grades = new Set<number>();
  const addRange = (from: number, to: number): void => {
    const low = Math.min(from, to);
    const high = Math.max(from, to);
    for (let grade = low; grade <= high; grade += 1) {
      grades.add(grade);
    }
  };

  for (const match of text.matchAll(
    /(?<!\d)([1-6])\s*(?:학년\s*)?[~～\-–]\s*([1-6])\s*학년(?!도)/g,
  )) {
    addRange(Number(match[1]), Number(match[2]));
  }
  for (const match of text.matchAll(
    /(?<!\d)([1-6](?:\s*(?:학년\s*)?[·ㆍ,，、/]\s*[1-6])+)\s*학년(?!도)/g,
  )) {
    for (const digit of match[1]?.match(/[1-6]/g) ?? []) {
      grades.add(Number(digit));
    }
  }
  for (const match of text.matchAll(/(?<!\d)([1-6])\s*학년\s*이상/g)) {
    const from = Number(match[1]);
    addRange(from, Math.max(4, from));
  }
  for (const match of text.matchAll(/(?<!\d)([1-6])\s*학년(?!도)/g)) {
    grades.add(Number(match[1]));
  }

  return grades.size > 0 ? [...grades].sort((a, b) => a - b) : undefined;
}

export function extractHeuristically(input: ExtractRequest): ExtractedDraft {
  const combined = `${input.title ?? ""}\n${input.rawText}`;
  const kind = detectKind(combined);
  const { startsAt, endsAt } = extractDateRange(combined);
  const amountMatch = combined.match(
    /(?:최대\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)\s*(?:만\s*원|원)(?:\s*(?:이내|지급|지원))?/,
  );
  const amount = amountMatch ? amountMatch[0].trim() : null;

  const target: ScheduleTarget = {};
  const grades = parseTargetGrades(combined);
  if (grades) {
    target.grades = grades;
  }
  const incomeMatch = combined.match(
    /(?:소득분위|학자금\s*지원구간)\s*(\d{1,2})\s*구간\s*이하/,
  );
  if (incomeMatch) {
    const band = Number(incomeMatch[1]);
    if (band >= 0 && band <= 10) {
      target.maxIncomeBand = band;
    }
  }
  if (/아르바이트|근로소득|알바|근로장려금|종합소득세/.test(combined)) {
    target.requiresParttimeJob = true;
  }
  if (
    target.grades === undefined &&
    target.maxIncomeBand === undefined &&
    target.requiresParttimeJob === undefined
  ) {
    target.note = "공지 원문에서 세부 대상 조건을 확인해 주세요.";
  }

  const firstLine =
    input.rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? "공지 초안";
  const title =
    input.title && input.title.length > 0
      ? input.title
      : firstLine.length > 60
        ? `${firstLine.slice(0, 57)}...`
        : firstLine;

  const summaryParts: string[] = [];
  if (startsAt && endsAt) {
    summaryParts.push(
      `신청 기간(${startsAt.slice(0, 10)} ~ ${endsAt.slice(0, 10)})을 원문에서 추출했어요.`,
    );
  } else {
    summaryParts.push("원문에서 신청 기간을 찾지 못해 관리자가 직접 확인해야 해요.");
  }
  if (amount) {
    summaryParts.push(`지원 금액 표기: ${amount}.`);
  }
  summaryParts.push("최종 공개 전 원문과 날짜를 대조해 승인해 주세요.");

  return {
    kind,
    title,
    startsAt,
    endsAt,
    amount,
    summary: summaryParts.join(" "),
    evidenceQuote: pickEvidenceQuote(input.rawText),
    sourceUrl: input.sourceUrl,
    target,
    confidenceNote:
      startsAt && endsAt
        ? "규칙 기반 폴백 추출 완료 — 관리자 원문 대조 후 승인 필요"
        : "날짜 미검출 — 관리자가 원문에서 날짜를 직접 확인해 주세요",
  };
}

/**
 * AI가 적은 대상 조건 가운데 원문에 근거가 없는 것을 버린다.
 * 운영 모델이 "없음"을 null 대신 0으로 적어 "소득 0구간 이하", "0학점 이상"이 붙은 적이 있다(2026-12-23 실제 공지 3건).
 * 그대로 공개하면 거의 모든 학생이 "대상 아님"이 된다. 조건이 빠지는 쪽은 검수에서 채울 수 있다.
 */
export function groundTarget(target: ScheduleTarget, source: string): ScheduleTarget {
  const kept: ScheduleTarget = { ...target };
  const near = (value: number, unit: string) => new RegExp(`(?<![\\d.])${value}(?:\\.0+)?\\s*${unit}`).test(source);
  if (kept.maxIncomeBand !== undefined && !near(kept.maxIncomeBand, "(?:구간|분위)") && !(kept.maxIncomeBand === 0 && /기초\s*생활|차상위/.test(source))) {
    delete kept.maxIncomeBand;
  }
  if (kept.minCredits !== undefined && (kept.minCredits === 0 || !near(kept.minCredits, "학점"))) delete kept.minCredits;
  if (kept.minGpa !== undefined && (kept.minGpa === 0 || !near(kept.minGpa, "(?![\\d.])"))) delete kept.minGpa;
  if (kept.gpaScale !== undefined && (kept.minGpa === undefined || !source.includes(kept.gpaScale))) delete kept.gpaScale;
  // "1학기에 재학", "최대 4학기 지원"은 이수 학기 조건이 아니다. "N학기 이상/이하"라고 적힌 것만 받는다
  if (kept.minSemester !== undefined && (kept.minSemester === 0 || !near(kept.minSemester, "(?:개\\s*)?학기\\s*이상"))) delete kept.minSemester;
  if (kept.maxSemester !== undefined && (kept.maxSemester === 0 || !near(kept.maxSemester, "(?:개\\s*)?학기\\s*(?:이하|이내)"))) delete kept.maxSemester;
  // "이공계"는 학과가 아니라 계열이다. 학과로 두면 어느 학과와도 맞지 않는다
  if (kept.majors !== undefined) {
    kept.majors = kept.majors.filter((major) => !/(이공|인문|사회|자연|공학|예체능|의약|보건|교육)\s*계열?$/.test(major));
    if (kept.majors.length === 0) delete kept.majors;
  }
  // 거주지 조건만 받는다. "서울·경인 4년제"는 학교가 있는 곳이다
  if (kept.regions !== undefined && !/거주|주소지|주민등록|도민|시민|군민|구민/.test(source)) delete kept.regions;
  if (kept.grades !== undefined && parseTargetGrades(source) === undefined) delete kept.grades;
  if (kept.requiresParttimeJob === true && !/근로|아르바이트|알바|종합소득세/.test(source)) delete kept.requiresParttimeJob;
  return kept;
}

/** AI가 적은 날짜의 월·일이 원문에 없으면 버린다. 시작일이 없는 공지에 1월 1일을 채운 적이 있다. */
export function groundDate(iso: string | null, source: string): string | null {
  const [, month, day] = /^\d{4}-(\d{2})-(\d{2})/.exec(iso ?? "") ?? [];
  if (!month || !day) return null;
  return new RegExp(`(?<!\\d)0?${Number(month)}\\s*[.\\-/월]\\s*0?${Number(day)}(?!\\d)`).test(source) ? iso : null;
}

function toExtractedDraft(
  draft: AiNoticeDraft,
  input: ExtractRequest,
  model: string,
): ExtractedDraft {
  const source = `${input.title ?? ""}\n${input.rawText}`;
  const target: ScheduleTarget = {};
  if (draft.target.grades.length > 0) {
    target.grades = [...new Set(draft.target.grades)].sort((a, b) => a - b);
  }
  if (draft.target.minSemester !== null) {
    target.minSemester = draft.target.minSemester;
  }
  if (draft.target.maxSemester !== null) {
    target.maxSemester = draft.target.maxSemester;
  }
  if (draft.target.majors.length > 0) {
    target.majors = [...new Set(draft.target.majors.map((item) => item.trim()).filter(Boolean))];
  }
  if (draft.target.fields.length > 0) {
    target.fields = [...new Set(draft.target.fields.map((item) => item.trim()).filter(Boolean))];
  }
  if (draft.target.requiresParttimeJob !== null) {
    target.requiresParttimeJob = draft.target.requiresParttimeJob;
  }
  if (draft.target.maxIncomeBand !== null) {
    target.maxIncomeBand = draft.target.maxIncomeBand;
  }
  if (draft.target.minGpa !== null) {
    target.minGpa = draft.target.minGpa;
  }
  if (draft.target.gpaScale !== null) {
    target.gpaScale = draft.target.gpaScale;
  }
  if (draft.target.minCredits !== null) {
    target.minCredits = draft.target.minCredits;
  }
  if (draft.target.regions.length > 0) {
    target.regions = [...new Set(draft.target.regions.map((item) => item.trim()).filter(Boolean))];
  }
  if (draft.target.needAny.length > 0) {
    target.needAny = [...new Set(draft.target.needAny)];
  }
  if (draft.target.note !== null) {
    target.note = draft.target.note.trim();
  }

  return {
    kind: draft.kind,
    title: draft.title.trim(),
    startsAt: groundDate(draft.startsAt, source),
    endsAt: groundDate(draft.endsAt, source),
    amount: draft.amount?.trim() ?? null,
    summary: draft.summary.trim(),
    evidenceQuote: draft.evidenceQuote.trim(),
    // 원문 링크는 모델 답이 아니라 요청에서 그대로 가져온다.
    sourceUrl: input.sourceUrl,
    target: groundTarget(target, source),
    eligibility: draft.eligibility.map((line) => line.trim()),
    requiredDocuments: draft.requiredDocuments.map((line) => line.trim()),
    howToApply: draft.howToApply?.trim() ?? null,
    confidenceNote: `AI(${model}) 초안 — 관리자 원문 대조 후 승인 필요`,
  };
}

export type ExtractEngine = "gemini" | "demo-fallback" | "needs_review";

export type ExtractResult = {
  engine: ExtractEngine;
  draft: ExtractedDraft;
  /** 성공한 모델 ID. AI를 안 썼거나 실패하면 null. */
  model: string | null;
  /** 모델 호출 기록(모델·성공 여부·실패 이유). 원문과 키는 담지 않는다. */
  attempts: AttemptLog[];
};

/**
 * 공지 원문에서 구조화 초안을 만든다.
 *
 * - AI 키가 없으면 AI 단계를 건너뛰고 규칙 기반 초안(demo-fallback)을 돌려준다.
 * - 키가 있으면 Gemini 구조화 출력 → zod 검사 → 재시도 → 상위 모델 순서로 시도한다.
 * - 그래도 실패하면 engine = "needs_review"로, 규칙 기반 값에 "사람 확인 필요" 표시를 붙인다.
 * - 어느 경우든 결과는 draft(검수 전)이고 원문 링크가 붙는다.
 */
export async function extractWithGeminiOrFallback(
  input: ExtractRequest,
  options: {
    apiKey?: string;
    modelId?: string;
    fallbackModelId?: string;
    reasoningEffort?: string;
    fetchImpl?: typeof fetch;
  },
): Promise<ExtractResult> {
  const fallback = extractHeuristically(input);
  const config = readGeminiConfig({
    AI_API_KEY: options.apiKey,
    AI_MODEL_ID: options.modelId,
    AI_FALLBACK_MODEL_ID: options.fallbackModelId,
    AI_REASONING_EFFORT: options.reasoningEffort,
  });
  if (!config) {
    return { engine: "demo-fallback", draft: fallback, model: null, attempts: [] };
  }

  const result = await extractNoticeWithGemini(
    input,
    config,
    options.fetchImpl ?? fetch,
  );

  if (result.status === "ok") {
    return {
      engine: "gemini",
      draft: toExtractedDraft(result.draft, input, result.model),
      model: result.model,
      attempts: result.attempts,
    };
  }

  return {
    engine: "needs_review",
    draft: {
      ...fallback,
      confidenceNote: `사람 확인 필요 — AI 추출이 ${result.attempts.length}번 모두 실패해 규칙 기반 값만 넣었어요. 원문에서 날짜·대상을 직접 확인해 주세요.`,
    },
    model: null,
    attempts: result.attempts,
  };
}
