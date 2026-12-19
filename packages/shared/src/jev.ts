import { z } from "zod";

import { AI_CHECK_LOW, percent, type AiCheck, type AiCheckFact } from "./ai-check.ts";

/**
 * TypeSafe Jev(판정형 AI, System One) 요청을 만들고 응답을 검사하는 순수 함수.
 * 공식 문서: https://docs.typesafe.ai/api/system-one.md (POST https://api.typesafe.ai/v1/systemone,
 * Authorization: Bearer 키, body { model, state, questions }, 질문 type은 noul(예/아니오)·choice·score).
 * Jev는 글만 받으므로 텍스트 판정만 맡긴다. 조건 추출(JSON 쓰기)은 제미나이가 한다.
 */

export const JEV_API_URL = "https://api.typesafe.ai/v1/systemone";
/** 확률 기준을 쓰므로 별칭(jev-latest) 대신 버전을 고정한다(문서 권장). LTSafe 24개월. */
export const DEFAULT_JEV_MODEL = "jev-1.16.0";
/** 기본 문맥은 질문당 32k 토큰. 한글은 글자당 토큰이 많을 수 있어 공고문을 넉넉히 줄인다. */
export const JEV_STATE_MAX_CHARS = 12_000;

const SCOPE_CRITERIA = {
  교내: "특정 대학(학교)이 자기 학생에게 주는 장학금이나 지원",
  교외: "정부·한국장학재단·지자체·기업·재단 등 학교 밖 기관이 주는 장학금이나 지원",
  알수없음: "글만으로는 판단할 수 없음",
} as const;

const CATEGORY_CRITERIA = {
  성적: "성적·학점이 좋은 학생을 뽑음",
  소득: "소득 구간이나 형편(기초·차상위 등)을 보고 지원",
  근로: "일(근로)을 하고 받는 장학금",
  "활동·봉사": "봉사·비교과·학생 활동 실적으로 받음",
  "자격·어학": "자격증이나 어학 성적으로 받음",
  특정대상: "보훈·장애·다자녀·한부모·특정 지역 등 대상이 정해진 지원",
  기타: "위 어디에도 맞지 않음",
} as const;

/** 확인할 초안 값(kgu-api의 ExtractedDraft에서 필요한 것만) */
export type JevDraftInput = {
  readonly title: string;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly amount: string | null;
  readonly grades?: readonly number[];
  readonly eligibility?: readonly string[];
};

type NoulQuestion = { readonly type: "noul"; readonly instructions: string };
type ChoiceQuestion = {
  readonly type: "choice";
  readonly instructions: string;
  readonly criteria: Readonly<Record<string, string>>;
};

export type JevRequest = {
  readonly model: string;
  readonly state: string;
  readonly questions: Readonly<Record<string, NoulQuestion | ChoiceQuestion>>;
};

/** 화면 항목 이름과 초안 값. 질문 이름(key)으로 응답과 짝을 맞춘다. */
export type JevFactPlan = { readonly key: string; readonly label: string; readonly claim: string };

/** ISO 시각을 한국 날짜 글자로(예: 2027년 1월 7일). 읽을 수 없으면 null */
export function kstDateText(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const date = new Date(ms + 9 * 3_600_000);
  return `${date.getUTCFullYear()}년 ${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일`;
}

/** 초안에서 다시 물어볼 사실 목록 */
export function planJevFacts(draft: JevDraftInput): JevFactPlan[] {
  const facts: JevFactPlan[] = [{ key: "title", label: "제목·사업명", claim: draft.title }];
  const start = kstDateText(draft.startsAt);
  const end = kstDateText(draft.endsAt);
  if (start) facts.push({ key: "startsAt", label: "신청 시작", claim: start });
  if (end) facts.push({ key: "endsAt", label: "신청 마감", claim: end });
  if (draft.amount?.trim()) facts.push({ key: "amount", label: "금액", claim: draft.amount.trim() });
  if (draft.grades && draft.grades.length > 0) {
    facts.push({ key: "grades", label: "대상 학년", claim: `${draft.grades.join("·")}학년` });
  }
  (draft.eligibility ?? [])
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 5)
    .forEach((item, index) => facts.push({ key: `eligibility_${index}`, label: "자격 조건", claim: item.slice(0, 200) }));
  return facts;
}

function factQuestion(fact: JevFactPlan): string {
  switch (fact.key) {
    case "title":
      return `이 공고의 제목이나 사업 이름이 "${fact.claim}"(또는 거의 같은 이름)인가?`;
    case "startsAt":
      return `이 공고에 신청(접수) 시작일이 ${fact.claim}이라고 적혀 있는가?`;
    case "endsAt":
      return `이 공고에 신청(접수) 마감일이 ${fact.claim}이라고 적혀 있는가?`;
    case "amount":
      return `이 공고에 지원 금액이 "${fact.claim}"라고 적혀 있는가?`;
    case "grades":
      return `이 공고의 지원 대상 학년이 ${fact.claim}인가?`;
    default:
      return `이 공고에 "${fact.claim}"라는 자격 조건이 적혀 있는가?`;
  }
}

/** Jev에 보낼 요청. 공고문(state)에 대해 공고 여부·교내외·유형과 초안 값마다 예/아니오를 묻는다. */
export function buildJevRequest(
  draft: JevDraftInput,
  rawText: string,
  model: string = DEFAULT_JEV_MODEL,
): { readonly request: JevRequest; readonly facts: JevFactPlan[] } {
  const facts = planJevFacts(draft);
  const questions: Record<string, NoulQuestion | ChoiceQuestion> = {
    notice: {
      type: "noul",
      instructions: "이 글은 대학생이 신청할 수 있는 장학금·학자금·지원금 모집 공고인가?",
    },
    scope: { type: "choice", instructions: "이 장학금(지원)은 누가 주는가?", criteria: SCOPE_CRITERIA },
    category: { type: "choice", instructions: "이 장학금(지원)은 주로 무엇을 보고 주는가?", criteria: CATEGORY_CRITERIA },
  };
  for (const fact of facts) {
    questions[`fact_${fact.key}`] = { type: "noul", instructions: factQuestion(fact) };
  }
  return {
    request: { model, state: rawText.trim().slice(0, JEV_STATE_MAX_CHARS), questions },
    facts,
  };
}

const probability = z.number().finite().min(0).max(1);
const noulAnswer = z.object({ type: z.literal("noul"), noul: probability }).loose();
const choiceAnswer = z
  .object({ type: z.literal("choice"), choice: z.string().min(1), confidence: probability })
  .loose();
const anyAnswer = z.object({ type: z.string() }).loose();

export const jevResponseSchema = z
  .object({
    model: z.string().min(1).max(80),
    answers: z.record(z.string(), anyAnswer),
  })
  .loose();

/** Jev 응답을 검사해 판정 결과로 바꾼다. 형식이 틀리면 null(저장하지 않음). */
export function summarizeJev(raw: unknown, facts: readonly JevFactPlan[], nowIso: string): AiCheck | null {
  const parsed = jevResponseSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { answers } = parsed.data;
  const noul = (name: string): number | null => {
    const answer = noulAnswer.safeParse(answers[name]);
    return answer.success ? answer.data.noul : null;
  };
  const choice = (name: string, options: Readonly<Record<string, string>>) => {
    const answer = choiceAnswer.safeParse(answers[name]);
    return answer.success && answer.data.choice in options
      ? { choice: answer.data.choice, confidence: answer.data.confidence }
      : null;
  };

  const notice = noul("notice");
  const checked: AiCheckFact[] = facts.flatMap((fact) => {
    const yes = noul(`fact_${fact.key}`);
    return yes === null ? [] : [{ ...fact, yes }];
  });
  // 물어본 것 중 하나라도 답이 없으면 응답이 틀린 것으로 본다.
  if (notice === null || checked.length !== facts.length) return null;

  const reasons: string[] = [];
  if (notice < AI_CHECK_LOW) reasons.push(`장학·지원 공고가 아닐 수 있어요 (공고일 확률 ${percent(notice)})`);
  for (const fact of checked) {
    if (fact.yes < AI_CHECK_LOW) {
      reasons.push(`${fact.label} "${fact.claim}"이(가) 원문과 다를 수 있어요 (${percent(fact.yes)})`);
    }
  }
  return {
    engine: "jev",
    model: parsed.data.model,
    checkedAt: nowIso,
    notice,
    scope: choice("scope", SCOPE_CRITERIA),
    category: choice("category", CATEGORY_CRITERIA),
    facts: checked,
    flagged: reasons.length > 0,
    reasons,
  };
}
