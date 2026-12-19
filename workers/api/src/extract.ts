export type ScheduleKind =
  | "scholarship"
  | "extracurricular"
  | "national_scholarship"
  | "tax";

export type ScheduleStatus = "draft" | "verified" | "hidden";

export type ScheduleTarget = {
  grades?: number[];
  minSemester?: number;
  maxSemester?: number;
  requiresParttimeJob?: boolean;
  maxIncomeBand?: number;
  note?: string;
};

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
  confidenceNote: string;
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
  /** 반려 사유. 반려된 초안에만 있다. */
  reviewNote?: string | null;
};

const VALID_KINDS: ReadonlySet<string> = new Set([
  "scholarship",
  "extracurricular",
  "national_scholarship",
  "tax",
]);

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
    return { startsAt: null, endsAt: null };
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

function sanitizeGeminiDraft(
  parsed: unknown,
  fallback: ExtractedDraft,
): ExtractedDraft {
  if (!isRecord(parsed)) {
    return fallback;
  }
  const rawKind = asOptionalString(parsed["kind"]);
  const kind: ScheduleKind =
    rawKind && VALID_KINDS.has(rawKind)
      ? (rawKind as ScheduleKind)
      : fallback.kind;

  const title = asOptionalString(parsed["title"]) ?? fallback.title;
  const startsAt = asOptionalString(parsed["startsAt"]);
  const endsAt = asOptionalString(parsed["endsAt"]);
  const validStarts =
    startsAt && !Number.isNaN(Date.parse(startsAt)) ? startsAt : null;
  const validEnds =
    endsAt && !Number.isNaN(Date.parse(endsAt)) ? endsAt : null;

  const orderedEnds =
    validStarts && validEnds && Date.parse(validEnds) < Date.parse(validStarts)
      ? null
      : validEnds;

  const rawTarget = parsed["target"];
  const target: ScheduleTarget = {};
  if (isRecord(rawTarget)) {
    if (Array.isArray(rawTarget["grades"])) {
      const grades = rawTarget["grades"].filter(
        (g): g is number =>
          typeof g === "number" && Number.isInteger(g) && g >= 1 && g <= 6,
      );
      if (grades.length > 0) {
        target.grades = [...new Set(grades)].sort((a, b) => a - b);
      }
    }
    if (typeof rawTarget["requiresParttimeJob"] === "boolean") {
      target.requiresParttimeJob = rawTarget["requiresParttimeJob"];
    }
    if (
      typeof rawTarget["maxIncomeBand"] === "number" &&
      Number.isInteger(rawTarget["maxIncomeBand"]) &&
      rawTarget["maxIncomeBand"] >= 0 &&
      rawTarget["maxIncomeBand"] <= 10
    ) {
      target.maxIncomeBand = rawTarget["maxIncomeBand"];
    }
    const note = asOptionalString(rawTarget["note"]);
    if (note) {
      target.note = note;
    }
  }

  return {
    kind,
    title,
    startsAt: validStarts,
    endsAt: orderedEnds,
    amount: asOptionalString(parsed["amount"]),
    summary: asOptionalString(parsed["summary"]) ?? fallback.summary,
    evidenceQuote:
      asOptionalString(parsed["evidenceQuote"]) ?? fallback.evidenceQuote,
    sourceUrl: fallback.sourceUrl,
    target: Object.keys(target).length > 0 ? target : fallback.target,
    confidenceNote:
      asOptionalString(parsed["confidenceNote"]) ??
      "Gemini AI 초안 생성 완료 — 관리자 원문 대조 후 승인 필요",
  };
}

/**
 * Gemini REST API로 공지 원문에서 구조화 초안을 추출한다.
 * API 키가 없거나 외부 호출이 실패하면 결정론적 폴백으로 안전하게 내려간다.
 */
export async function extractWithGeminiOrFallback(
  input: ExtractRequest,
  options: {
    apiKey?: string;
    modelId?: string;
    fetchImpl?: typeof fetch;
  },
): Promise<{ engine: "gemini" | "demo-fallback"; draft: ExtractedDraft }> {
  const fallback = extractHeuristically(input);
  const apiKey = options.apiKey?.trim();
  if (!apiKey) {
    return { engine: "demo-fallback", draft: fallback };
  }

  const modelId = options.modelId?.trim() || "gemini-2.5-flash";
  const fetchFn = options.fetchImpl ?? fetch;

  const prompt = [
    "너는 경기대학교 학생용 장학금·비교과·세금 캘린더의 공지 구조화 AI다.",
    "절대 추측하지 마라. 원문에 없는 날짜·금액·대상 조건은 반드시 null 또는 생략으로 둔다.",
    "모든 시각은 한국 시간(+09:00) ISO 8601 문자열(예: 2027-01-07T18:00:00+09:00)로 반환한다.",
    "evidenceQuote에는 원문에서 그대로 발췌한 핵심 근거 문장 1줄을 넣는다.",
    "summary는 대학생이 5초 만에 이해할 수 있는 쉬운 한국어 2문장으로 작성한다.",
    "반드시 다음 JSON 스키마만 반환하라:",
    '{"kind":"scholarship|extracurricular|national_scholarship|tax","title":"string","startsAt":"ISO8601|null","endsAt":"ISO8601|null","amount":"string|null","summary":"string","evidenceQuote":"string","target":{"grades":[1,2,3,4],"requiresParttimeJob":false,"maxIncomeBand":8,"note":"string"},"confidenceNote":"string"}',
    "",
    `[공지 제목] ${input.title ?? "(원문에서 추출)"}`,
    `[공식 URL] ${input.sourceUrl}`,
    `[공지 원문]\n${input.rawText}`,
  ].join("\n");

  try {
    const response = await fetchFn(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      },
    );

    if (!response.ok) {
      return { engine: "demo-fallback", draft: fallback };
    }

    const payload: unknown = await response.json();
    if (!isRecord(payload) || !Array.isArray(payload["candidates"])) {
      return { engine: "demo-fallback", draft: fallback };
    }
    const firstCandidate = payload["candidates"][0];
    if (!isRecord(firstCandidate) || !isRecord(firstCandidate["content"])) {
      return { engine: "demo-fallback", draft: fallback };
    }
    const parts = firstCandidate["content"]["parts"];
    if (!Array.isArray(parts) || !isRecord(parts[0])) {
      return { engine: "demo-fallback", draft: fallback };
    }
    const rawJsonText = asOptionalString(parts[0]["text"]);
    if (!rawJsonText) {
      return { engine: "demo-fallback", draft: fallback };
    }

    const parsed: unknown = JSON.parse(rawJsonText);
    return {
      engine: "gemini",
      draft: sanitizeGeminiDraft(parsed, fallback),
    };
  } catch {
    return { engine: "demo-fallback", draft: fallback };
  }
}
