import { z } from "zod";

import { scheduleKindSchema, type ScheduleKind } from "./enums.ts";
import { scheduleTargetSchema, type ScheduleTarget } from "./matching.ts";

const httpUrlSchema = z
  .string()
  .trim()
  .regex(/^https?:\/\/[^\s]+$/i, "공식 공지 원문 주소(http/https)를 입력해 주세요.");

export const noticeExtractRequestSchema = z.object({
  title: z.string().trim().max(200).optional(),
  sourceUrl: httpUrlSchema,
  rawText: z
    .string()
    .trim()
    .min(10, "공지 본문은 10자 이상 입력해 주세요.")
    .max(15000, "공지 본문은 15,000자 이하로 입력해 주세요."),
});

export type NoticeExtractRequest = z.infer<typeof noticeExtractRequestSchema>;

export const noticeExtractDraftSchema = z.object({
  kind: scheduleKindSchema,
  title: z.string().trim().min(1),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  amount: z.string().nullable(),
  summary: z.string().trim().min(1),
  evidenceQuote: z.string().trim().min(1),
  sourceUrl: httpUrlSchema,
  target: scheduleTargetSchema,
  confidenceNote: z.string().trim().min(1),
});

export type NoticeExtractDraft = z.infer<typeof noticeExtractDraftSchema>;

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

  if (fullRange) {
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

  return { startsAt: null, endsAt: null };
}

function extractAmount(text: string): string | null {
  const match = text.match(
    /(?:최대\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)\s*(?:만\s*원|원)(?:\s*(?:이내|지급|지원))?/,
  );
  return match ? match[0].trim() : null;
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

function extractTarget(text: string): ScheduleTarget {
  const target: ScheduleTarget = {};

  const grades = parseTargetGrades(text);
  if (grades) {
    target.grades = grades;
  }

  const incomeMatch = text.match(/(?:소득분위|학자금\s*지원구간)\s*(\d{1,2})\s*구간\s*이하/);
  if (incomeMatch) {
    const band = Number(incomeMatch[1]);
    if (band >= 0 && band <= 10) {
      target.maxIncomeBand = band;
    }
  }

  if (/아르바이트|근로소득|알바|근로장려금|종합소득세/.test(text)) {
    target.requiresParttimeJob = true;
  }

  if (
    target.grades === undefined &&
    target.maxIncomeBand === undefined &&
    target.requiresParttimeJob === undefined
  ) {
    target.note = "공지 원문에서 세부 대상 조건을 확인해 주세요.";
  }

  return target;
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

function pickTitle(input: NoticeExtractRequest): string {
  if (input.title && input.title.trim().length > 0) {
    return input.title.trim();
  }
  const firstLine =
    input.rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? "공지 초안";
  return firstLine.length > 60 ? `${firstLine.slice(0, 57)}...` : firstLine;
}

/**
 * AI API 키가 없는 데모·오프라인 환경에서도 공지 원문을 구조화 초안으로 추출하는
 * 결정론적 폴백 추출기. 추측하지 않고 원문에 없는 날짜·금액은 null로 둔다.
 */
export function extractDraftHeuristically(
  input: NoticeExtractRequest,
): NoticeExtractDraft {
  const parsed = noticeExtractRequestSchema.parse(input);
  const combined = `${parsed.title ?? ""}\n${parsed.rawText}`;
  const kind = detectKind(combined);
  const { startsAt, endsAt } = extractDateRange(combined);
  const amount = extractAmount(combined);
  const target = extractTarget(combined);
  const evidenceQuote = pickEvidenceQuote(parsed.rawText);
  const title = pickTitle(parsed);

  const summaryParts: string[] = [];
  if (startsAt && endsAt) {
    summaryParts.push(
      `원문에 기재된 신청 기간(${startsAt.slice(0, 10)} ~ ${endsAt.slice(0, 10)})을 추출했어요.`,
    );
  } else {
    summaryParts.push("신청 기간이 원문에 명확하지 않아 검수자가 직접 확인해야 해요.");
  }
  if (amount) {
    summaryParts.push(`지원 금액 표기: ${amount}.`);
  }
  summaryParts.push("최종 공개 전 원문 링크와 날짜를 한 번 더 확인해 주세요.");

  return noticeExtractDraftSchema.parse({
    kind,
    title,
    startsAt,
    endsAt,
    amount,
    summary: summaryParts.join(" "),
    evidenceQuote,
    sourceUrl: parsed.sourceUrl,
    target,
    confidenceNote:
      startsAt && endsAt
        ? "원문 날짜·키워드 기반 초안 생성 완료 — 관리자 원문 대조 후 승인 필요"
        : "날짜 패턴 미검출 — 관리자가 원문에서 시작·마감일을 직접 입력해야 합니다",
  });
}
