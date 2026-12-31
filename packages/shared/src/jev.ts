import { z } from "zod";

import { AI_CHECK_LOW, percent, type AiCheck, type AiCheckFact } from "./ai-check.ts";
import { hasUnknowns, isUnjudged, type ExplainRequest } from "./ai-explain.ts";
import type { JobCategory } from "./enums.ts";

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
  readonly minGpa?: number;
  readonly gpaScale?: string;
  readonly requiredDocuments?: readonly string[];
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
  if (draft.minGpa !== undefined) {
    facts.push({
      key: "minGpa",
      label: "최소 평점",
      claim: draft.gpaScale ? `${draft.minGpa}/${draft.gpaScale}` : String(draft.minGpa),
    });
  }
  const docs = (draft.requiredDocuments ?? [])
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 4);
  if (docs.length > 0) {
    facts.push({ key: "requiredDocuments", label: "제출 서류", claim: docs.join(", ").slice(0, 200) });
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
    case "minGpa":
      return `이 공고의 최소 평점 기준이 ${fact.claim}인가?`;
    case "requiredDocuments":
      return `이 공고에 제출 서류로 "${fact.claim}"이(가) 적혀 있는가?`;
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

// ── 학생용 공고 재확인 (Gemini 쉽게 보기와 병렬 실행) ─────────────────────────

export const STUDENT_PRIORITY_CRITERIA = {
  바로신청: "핵심 자격과 기간이 잘 맞아 바로 신청 준비를 시작하는 것이 좋음",
  서류준비: "지원 가능성이 높지만 제출 서류나 증빙을 먼저 챙겨야 함",
  조건확인: "금액·기간·세부 자격 중 공고 원문이나 기관에 먼저 확인할 항목이 있음",
  다음기회: "현재 주어진 조건으로는 대상이 맞지 않을 가능성이 높음",
} as const;

export const studentJevCheckSchema = z.object({
  engine: z.literal("jev"),
  model: z.string().min(1).max(80),
  checkedAt: z.string().min(1).max(40),
  worthApplying: probability,
  needsExtraCheck: probability,
  priority: z.object({ choice: z.string().min(1), confidence: probability }).nullable(),
  verdictLabel: z.string().min(1).max(120),
  cautionNote: z.string().min(1).max(240).nullable(),
});

export type StudentJevCheck = z.infer<typeof studentJevCheckSchema>;

const EXPLAIN_TONE_LABELS: Readonly<Record<ExplainRequest["checks"][number]["tone"], string>> = {
  pass: "충족",
  need: "확인 필요",
  fail: "미충족",
  info: "참고",
};

/** 학생용 Jev 요청. 개인 식별 정보 없이 공고 정보와 규칙 확인 결과만 담는다. */
export function buildStudentJevRequest(
  input: ExplainRequest,
  model: string = DEFAULT_JEV_MODEL,
): JevRequest {
  const { scholarship } = input;
  const lines = [
    `장학금명: ${scholarship.name}`,
    `기관: ${scholarship.org || "-"} (${scholarship.kind})`,
    `금액: ${scholarship.amount || "표기 없음"}`,
    `기간: ${scholarship.period || "표기 없음"}`,
    `설명: ${scholarship.desc || "표기 없음"}`,
    `필요 서류: ${scholarship.docs.length > 0 ? scholarship.docs.join(", ") : "표기 없음"}`,
    `규칙 판정: ${
      isUnjudged(input)
        ? "앱이 대상 여부를 판정하지 못함(지역·소속·대상 제한을 공고에서 확인해야 함)"
        : hasUnknowns(input)
          ? "걸리는 조건은 없지만 아직 확인하지 못한 조건이 있음"
          : input.eligible
            ? "조건이 모두 맞아 신청 가능"
            : "현재 조건으로 어려움"
    }`,
  ];
  if (input.checks.length > 0) {
    lines.push("확인 결과:");
    for (const item of input.checks) {
      lines.push(`- [${EXPLAIN_TONE_LABELS[item.tone]}] ${item.text}`);
    }
  }
  if (input.gaps.length > 0) {
    lines.push("부족·확인 필요:");
    for (const item of input.gaps) {
      lines.push(`- [${EXPLAIN_TONE_LABELS[item.tone]}] ${item.text}`);
    }
  }
  return {
    model,
    state: lines.join("\n").slice(0, JEV_STATE_MAX_CHARS),
    questions: {
      worth_applying: {
        type: "noul",
        instructions:
          "주어진 장학금 정보와 학생의 조건 확인 결과를 볼 때, 이 학생이 신청을 검토·도전해 볼 만한가?",
      },
      needs_extra_check: {
        type: "noul",
        instructions:
          "주어진 금액·기간·세부 자격 중 공고 원문이나 운영 기관에 추가로 확인해야 하는 불확실하거나 빠진 조건이 있는가?",
      },
      priority: {
        type: "choice",
        instructions: "이 학생이 지금 가장 먼저 해야 할 행동은 무엇인가?",
        criteria: STUDENT_PRIORITY_CRITERIA,
      },
    },
  };
}

/** 학생용 Jev 응답을 검사해 판정 요약으로 바꾼다. 형식이 틀리면 null. */
export function summarizeStudentJev(raw: unknown, nowIso: string): StudentJevCheck | null {
  const parsed = jevResponseSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { answers } = parsed.data;
  const readNoul = (key: string): number | null => {
    const answer = noulAnswer.safeParse(answers[key]);
    return answer.success ? answer.data.noul : null;
  };
  const worthApplying = readNoul("worth_applying");
  const needsExtraCheck = readNoul("needs_extra_check");
  if (worthApplying === null || needsExtraCheck === null) return null;

  const priorityAnswer = choiceAnswer.safeParse(answers["priority"]);
  const priority =
    priorityAnswer.success && priorityAnswer.data.choice in STUDENT_PRIORITY_CRITERIA
      ? { choice: priorityAnswer.data.choice, confidence: priorityAnswer.data.confidence }
      : null;

  const verdictLabel =
    worthApplying >= 0.7 && needsExtraCheck >= 0.6
      ? "도전해 볼 만해요 · 원문 조건 재확인 권장"
      : worthApplying >= 0.7
        ? "지금 조건으로 도전해 볼 만해요"
        : worthApplying >= 0.4
          ? "조건 확인 후 지원을 검토해 보세요"
          : "이번에는 조건이 맞지 않을 수 있어요";

  const cautionNote =
    needsExtraCheck >= 0.6
      ? "세부 자격이나 일정에 확인이 필요한 부분이 있어요. 신청 전 공고 원문을 꼭 확인하세요."
      : null;

  return {
    engine: "jev",
    model: parsed.data.model,
    checkedAt: nowIso,
    worthApplying,
    needsExtraCheck,
    priority,
    verdictLabel,
    cautionNote,
  };
}

export function parseStudentJevCheck(raw: unknown): StudentJevCheck | null {
  const parsed = studentJevCheckSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** 공고 직무 판단에 쓰는 직무 설명. 열쇠는 @kgu/shared JOB_CATEGORIES와 같다(NCS 대분류 기준 16개). */
export const JOB_CATEGORY_CRITERIA: Readonly<Record<JobCategory, string>> = {
  it_dev: "IT·개발: 소프트웨어·웹·앱·전산·보안 개발",
  data_ai: "데이터·AI: 데이터 분석, 통계, 인공지능",
  product_pm: "기획·사업관리: 서비스·사업 기획, 프로젝트·사업 관리",
  marketing: "마케팅·홍보: 광고, 홍보, 브랜드, 콘텐츠·SNS",
  design_ux: "디자인·UX: 시각·제품·공간 디자인, UI/UX",
  business_finance: "경영·회계·금융: 회계, 세무, 재무, 금융·보험, 인사·총무 등 경영 지원",
  sales_bd: "영업·판매: 영업, 판매, 고객 응대, 제휴",
  public_admin: "공공·행정·법률: 행정 사무, 법무, 경찰·소방·국방, 공공 업무",
  engineering: "공학·엔지니어링: 건설·기계·재료·화학·전기전자·에너지·안전·생산·품질",
  education_research: "교육·연구: 교육·강의, 연구·연구 보조",
  health_medical: "보건·의료: 병원·보건, 간호, 의료 행정",
  social_welfare: "사회복지·상담: 복지, 상담, 아동·청소년 지원",
  media_arts: "문화·예술·방송: 방송·영상, 공연·문화예술, 출판",
  hospitality_tourism: "관광·숙박·외식·스포츠: 호텔·여행·외식 서비스, 스포츠·레저",
  logistics: "운송·물류: 물류, 유통, 운송·운전",
  other: "기타: 위 분야에 맞지 않음",
};

/** 한 번에 묻는 공고 수. 질문마다 같은 공고 목록(state)을 보고 자기 번호 공고만 판단한다. */
export const JOB_CATEGORY_BATCH = 20;
/** 2순위도 붙이는 확률(1순위와 함께 2개까지) */
const JOB_SECOND_MIN = 0.25;

const jobChoiceSchema = z
  .object({ type: z.literal("choice"), probabilities: z.record(z.string(), z.number().finite()) })
  .loose();

export function pickJobCategories(probabilities: Record<string, number>): JobCategory[] | null {
  const ranked = (Object.keys(JOB_CATEGORY_CRITERIA) as JobCategory[])
    .map((key) => [key, probabilities[key] ?? 0] as const)
    .sort((a, b) => b[1] - a[1]);
  const first = ranked[0];
  if (!first || first[1] <= 0) return null;
  const picked: JobCategory[] = [first[0]];
  const second = ranked[1];
  if (second && second[1] >= JOB_SECOND_MIN && second[0] !== "other") picked.push(second[0]);
  return picked;
}

/** 공고 N개를 묻는 choice 질문 묶음(job_0 … job_{N-1}) */
export function buildJobCategoryQuestions(count: number): Record<string, { type: "choice"; instructions: string; criteria: Readonly<Record<JobCategory, string>> }> {
  return Object.fromEntries(
    Array.from({ length: count }, (_, n) => [
      `job_${n}`,
      {
        type: "choice" as const,
        instructions: `목록에서 [${n}]번 채용 공고 하나만 보고, 그 공고가 뽑는 직무 분야를 고른다.`,
        criteria: JOB_CATEGORY_CRITERIA,
      },
    ]),
  );
}

/** Jev 응답에서 공고마다 고른 직무(1~2개). 형식이 틀린 공고는 null */
export function readJobCategoryAnswers(raw: unknown, count: number): (JobCategory[] | null)[] {
  const parsed = jevResponseSchema.safeParse(raw);
  return Array.from({ length: count }, (_, n) => {
    if (!parsed.success) return null;
    const answer = jobChoiceSchema.safeParse(parsed.data.answers[`job_${n}`]);
    return answer.success ? pickJobCategories(answer.data.probabilities) : null;
  });
}
