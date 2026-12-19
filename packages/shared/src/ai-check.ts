/**
 * 판정형 AI(Jev, TypeSafe)가 AI 추출 초안을 다시 확인한 결과. 의존성 없는 타입과 읽기 함수만 둔다
 * (웹 번들이 zod를 끌어오지 않도록). 만드는 쪽은 jev.ts(kgu-api)다.
 * 설계: docs system-design-3-features.md 4장 "판정형 AI(Decision 모델)" — 추출 검증, 공고 거르기.
 */

/** 이 확률보다 낮으면 "원문과 다를 수 있음"으로 보고 검토 대기 맨 위에 빨간 표시를 한다. */
export const AI_CHECK_LOW = 0.5;

export type AiCheckChoice = {
  /** 고른 보기 이름(예: 교외, 소득) */
  readonly choice: string;
  /** 0~1 */
  readonly confidence: number;
};

export type AiCheckFact = {
  /** 질문 이름(예: endsAt, eligibility_0) */
  readonly key: string;
  /** 화면에 보일 항목 이름(예: 신청 마감) */
  readonly label: string;
  /** AI 초안이 적은 값 */
  readonly claim: string;
  /** 공고문에 그렇게 적혀 있을 확률 0~1 */
  readonly yes: number;
};

export type AiCheck = {
  readonly engine: "jev";
  /** 답한 모델의 버전 id(예: jev-1.16.0) */
  readonly model: string;
  readonly checkedAt: string;
  /** 대학생 장학·지원 공고일 확률 */
  readonly notice: number | null;
  /** 교내 / 교외 / 알수없음 */
  readonly scope: AiCheckChoice | null;
  /** 성적 / 소득 / 근로 / 활동·봉사 / 자격·어학 / 특정대상 / 기타 */
  readonly category: AiCheckChoice | null;
  readonly facts: readonly AiCheckFact[];
  /** 검토가 더 필요함(공고가 아닐 수 있거나, 원문과 다른 값이 있음) */
  readonly flagged: boolean;
  /** 왜 표시했는지 짧은 문장들 */
  readonly reasons: readonly string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function prob(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
}

function shortText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text.slice(0, max) : null;
}

function readChoice(value: unknown): AiCheckChoice | null {
  if (!isRecord(value)) return null;
  const choice = shortText(value["choice"], 20);
  const confidence = prob(value["confidence"]);
  return choice && confidence !== null ? { choice, confidence } : null;
}

/** 저장된 판정 결과를 검사한다. 모양이 틀리면 null(표시하지 않음). */
export function parseAiCheck(raw: unknown): AiCheck | null {
  if (!isRecord(raw) || raw["engine"] !== "jev") return null;
  const model = shortText(raw["model"], 40);
  const checkedAt = shortText(raw["checkedAt"], 40);
  if (!model || !checkedAt) return null;
  const facts: AiCheckFact[] = [];
  if (Array.isArray(raw["facts"])) {
    for (const item of raw["facts"].slice(0, 20)) {
      if (!isRecord(item)) continue;
      const key = shortText(item["key"], 40);
      const label = shortText(item["label"], 40);
      const claim = shortText(item["claim"], 300);
      const yes = prob(item["yes"]);
      if (key && label && claim && yes !== null) facts.push({ key, label, claim, yes });
    }
  }
  const reasons = Array.isArray(raw["reasons"])
    ? raw["reasons"]
        .flatMap((reason) => {
          const text = shortText(reason, 200);
          return text ? [text] : [];
        })
        .slice(0, 10)
    : [];
  return {
    engine: "jev",
    model,
    checkedAt,
    notice: prob(raw["notice"]),
    scope: readChoice(raw["scope"]),
    category: readChoice(raw["category"]),
    facts,
    flagged: raw["flagged"] === true,
    reasons,
  };
}

/** 확률을 화면용 퍼센트로(예: 0.934 → "93%") */
export function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}
