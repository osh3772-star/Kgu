/**
 * 장학금 매니저(장학닷컴)의 규칙 엔진.
 *
 * 적합도는 AI가 아니라 이 규칙으로 정한다(docs: app-features 2026-12-18).
 *   1) 필수 조건(학적·학점·소득분위 등)을 하나라도 못 채우면 추천에서 뺀다.
 *   2) 남은 장학금은 "확인이 필요한 조건" 수로 상·중·하를 매긴다. 0개 상, 1개 중, 2개 이상 하.
 *      공식 기준을 다 알지 못하는 장학금(generic)은 "올해 공고 확인"이 늘 하나 남아서 상이 되지 않는다.
 *      재단·지역마다 조건이 다른 유형(varies)은 공고 하나가 아니라서 적합도를 매기지 않는다.
 *   3) 이유(충족·부족한 점)를 그대로 보여 준다. 합계 금액은 만들지 않는다.
 *   4) 마감이 지난 것은 상·중·하에서 빼고 다음 회차 준비로 보낸다(placeOf). 지금 신청할 수 있는 것을 맨 앞에 둔다.
 *
 * 브라우저·React에 기대지 않는 순수 함수만 둔다. node --test로 바로 검사한다.
 */

import { findKguDepartment, inferLangGroupForDepartment } from "@kgu/scholarship-data/departments";
import { graduationCreditsFor } from "@kgu/scholarship-data/graduation";
import { MAJOR_FIELDS, wantedFields } from "@kgu/shared";
import { googleCalendarLink, normalizeReminderDays } from "@kgu/shared/ics";

import { formatKstPeriod, type CalendarScheduleItem } from "./calendar-engine.ts";
import { findCertificate } from "./certificates.ts";
import { estimateType2, type1Check } from "./mirae-jobkki.ts";
import { fieldFor } from "./info-fields.ts";
import { secondMajorOf, settleProfile } from "./profile-rules.ts";
import { applyTerm, termName } from "./school-term.ts";
import { DEFAULT_PLAN, parsePlan, type StudentPlan } from "./student-plan.ts";

export type ScholarshipKind = "교내" | "교외";
export type AcademicStatus = "재학" | "휴학" | "졸업예정";
export type GpaScale = "4.5" | "4.3" | "4.0";
export type FlagKey =
  | "basic"
  | "nearPoor"
  | "disabled"
  | "veteran"
  | "singleParent"
  | "sibling";

export type ManagerProfile = {
  school: string;
  college: string;
  major: string;
  /** 복수전공 여부와 복수전공 학과 */
  doubleMajor: boolean;
  major2: string;
  field: string;
  year: string;
  /** 이번 학기까지 등록한 정규학기 수 */
  semesters: string;
  status: AcademicStatus;
  firstSem: boolean;
  gpa: string;
  gpaMax: GpaScale;
  credits: string;
  /** 평점·이수학점이 어느 학기 것인지("2026-2"). 새 성적이 나오면 바꾸라고 알려 준다. 모르면 빈 값 */
  gradesTerm: string;
  /** 학년·학기 수·학적을 언제 넣었는지("2026-2"). 모르면 빈 값 */
  standingTerm: string;
  volunteer: string;
  hasCert: boolean;
  hasLang: boolean;
  /** 입학년도(어학 지급 목록표가 학번마다 달라서 쓴다), 예: "2023" */
  admissionYear: string;
  /** 출생연도(선택, 온통청년 청년정책 연령 조건 판정에만 쓴다), 예: "2004" */
  birthYear: string;
  /** 보유 자격증 이름(미래잡끼 자격증 목록표 표기) */
  certs: string[];
  /** 공인 어학 성적. test는 어학 목록표 열 키(toeic 등) */
  langScores: LangScore[];
  /** 어학 목록표 계열 그룹 번호("1"~"3", 모르면 빈 값) */
  langGroup: string;
  /** 지금 가진 KGU+ 포인트(BARUN에서 확인한 값) */
  kguPoints: string;
  /** 미래잡끼 유형Ⅱ에서 이미 받은 가장 높은 등급(없으면 빈 값) */
  type2Received: "" | "A" | "B" | "C";
  /** 미래잡끼 유형Ⅰ로 이미 받은 것(자격증 이름, "toeic 820"처럼 시험과 점수). 같은 것은 다시 신청할 수 없다 */
  type1Used: string[];
  /** 마지막으로 "이미 받았어요"를 눌렀을 때 새로 적은 것. 되돌리면 이것만 지운다. 모르면 null */
  type1Latest: string[] | null;
  /** 제출 서류 준비용(선택, 본인만 봄): 이름·학번·연락처·캠퍼스 */
  realName: string;
  studentId: string;
  phone: string;
  campus: "" | Campus;
  /** 학생용 AI 쉽게 보기 최초 동의 및 전송 범위 선택("" | "with_profile" | "notice_only") */
  aiExplainConsent: AiExplainConsent;
  /** 아르바이트 등 근로소득이 있는지(근로장려금 판단에 쓴다). 아직 답하지 않았으면 빈 값 */
  partTime: "" | "yes" | "no";
  bracket: string;
  region: string;
  children: string;
  basic: boolean;
  nearPoor: boolean;
  disabled: boolean;
  veteran: boolean;
  singleParent: boolean;
  sibling: boolean;
  /** 내 대학생활(/my): 들은 학점·스펙·남은 필수과목·다 한 일 */
  plan: StudentPlan;
};

export type LangScore = { test: string; score: string };

export type Campus = "수원" | "서울";
export const CAMPUSES: readonly Campus[] = ["수원", "서울"];
export type AiExplainConsent = "" | "with_profile" | "notice_only";

export const CERTS_MAX = 30;
export const LANG_SCORES_MAX = 10;
export const LANG_GROUPS: readonly string[] = ["1", "2", "3"];

export const DEFAULT_PROFILE: ManagerProfile = {
  school: "경기대학교",
  college: "",
  major: "",
  doubleMajor: false,
  major2: "",
  field: "",
  year: "",
  semesters: "",
  status: "재학",
  firstSem: false,
  gpa: "",
  gpaMax: "4.5",
  credits: "",
  gradesTerm: "",
  standingTerm: "",
  volunteer: "",
  hasCert: false,
  hasLang: false,
  admissionYear: "",
  birthYear: "",
  certs: [],
  langScores: [],
  langGroup: "",
  kguPoints: "",
  type2Received: "",
  type1Used: [],
  type1Latest: null,
  realName: "",
  studentId: "",
  phone: "",
  campus: "",
  aiExplainConsent: "",
  partTime: "",
  bracket: "",
  region: "",
  children: "",
  basic: false,
  nearPoor: false,
  disabled: false,
  veteran: false,
  singleParent: false,
  sibling: false,
  plan: DEFAULT_PLAN,
};

export const REGIONS: readonly string[] = [
  "서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기",
  "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주",
];

export const FIELDS: readonly string[] = MAJOR_FIELDS;

export const STATUSES: readonly AcademicStatus[] = ["재학", "휴학", "졸업예정"];
export const GPA_SCALES: readonly GpaScale[] = ["4.5", "4.3", "4.0"];

export const FLAG_LABELS: Readonly<Record<FlagKey, string>> = {
  basic: "기초생활수급자",
  nearPoor: "차상위계층",
  disabled: "장애인 등록",
  veteran: "국가보훈 대상자(본인·자녀)",
  singleParent: "한부모 가정",
  sibling: "가족이 경기대에 함께 재학(부모·형제자매·배우자)",
};

// ── 서류함 카테고리 ─────────────────────────────────────────────────────────

export type DocCategory = {
  readonly id: string;
  readonly name: string;
};

/** 기본 카테고리. 기능 문서의 네 가지(자기소개서·성적증명서·자격증·어학 성적)를 맨 앞에 둔다. */
export const DEFAULT_CATEGORIES: readonly DocCategory[] = [
  { id: "essay", name: "자기소개서" },
  { id: "transcript", name: "성적증명서" },
  { id: "cert", name: "자격증" },
  { id: "lang", name: "어학 성적" },
  { id: "enrollment", name: "재학증명서" },
  { id: "income", name: "소득·가족 서류" },
  { id: "proof", name: "자격 증명서" },
  { id: "activity", name: "활동 증빙" },
  { id: "bank", name: "통장 사본" },
  { id: "form", name: "신청서·추천서" },
  { id: "etc", name: "기타" },
];

export const DOC_SUGGESTIONS: Readonly<Record<string, readonly string[]>> = {
  essay: ["자기소개서", "학업계획서"],
  transcript: ["성적증명서"],
  cert: ["자격증 사본"],
  lang: ["어학 성적표"],
  enrollment: ["재학증명서"],
  income: [
    "소득분위(학자금지원구간) 통지서",
    "가족관계증명서",
    "주민등록등본",
    "건강보험료 납부확인서",
  ],
  proof: [
    "기초·차상위 증명서",
    "장애인 증명서",
    "국가유공자(보훈) 증명서",
    "한부모가족 증명서",
  ],
  activity: ["봉사활동 확인서", "수상·활동 증빙"],
  bank: ["통장 사본"],
  form: ["장학금 신청서", "추천서"],
  etc: ["기타 서류"],
};

/** 한 카테고리에 서류가 한 종류뿐이라 이름이 달라도 같은 서류로 보는 카테고리 */
const SINGLE_DOC_CATEGORIES = new Set([
  "transcript",
  "enrollment",
  "cert",
  "lang",
  "bank",
]);

const REGION_ALIASES: Readonly<Record<string, string>> = {
  충청북도: "충북",
  충청남도: "충남",
  전라북도: "전북",
  전북특별자치도: "전북",
  전라남도: "전남",
  경상북도: "경북",
  경상남도: "경남",
  강원특별자치도: "강원",
  제주특별자치도: "제주",
};

function toRegionKey(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (REGION_ALIASES[trimmed]) return REGION_ALIASES[trimmed];
  const stripped = trimmed.replace(/(?:특별자치시|특별자치도|특별시|광역시|시|도)$/, "").trim();
  return REGIONS.includes(stripped) ? stripped : null;
}

/** 서류 이름으로 기본 카테고리를 고른다. 정확 일치가 없으면 자주 쓰이는 키워드로 맞춘다. */
export function categoryForDocName(name: string): string {
  const trimmed = name.trim();
  for (const [id, names] of Object.entries(DOC_SUGGESTIONS)) {
    if (names.includes(trimmed)) {
      return id;
    }
  }
  const compact = trimmed.replace(/\s+/g, "").toLowerCase();
  if (!compact) return "etc";
  if (/어학|토익|toeic|토플|toefl|오픽|opic|텝스|teps|ielts/.test(compact)) return "lang";
  if (/성적증명|성적표/.test(compact)) return "transcript";
  if (/재학증명|휴학증명|졸업예정|수료증명/.test(compact)) return "enrollment";
  if (/자기소개|자소서|학업계획|활동계획/.test(compact)) return "essay";
  if (/자격증/.test(compact)) return "cert";
  if (/통장|계좌/.test(compact)) return "bank";
  if (/신청서|추천서|지원서|동의서|서약서/.test(compact)) return "form";
  if (/소득|지원구간|가족관계|주민등록|등본|초본|건강보험|세목별/.test(compact)) return "income";
  if (/기초생활|차상위|장애|보훈|유공|한부모/.test(compact)) return "proof";
  if (/봉사|활동|수상|경력/.test(compact)) return "activity";
  return "etc";
}

export type RequiredDoc = {
  readonly name: string;
  /** 이 서류로 쓸 수 있는 서류함 카테고리. 신청 준비함 드롭다운은 이 카테고리의 파일만 보여 준다. */
  readonly cats: readonly string[];
};

/** 이름만으로 필요 서류를 만든다(카테고리는 이름으로 고른다). */
export function doc(name: string, cats?: readonly string[]): RequiredDoc {
  return { name, cats: cats ?? [categoryForDocName(name)] };
}

export type VaultFileMeta = {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  readonly type: string;
  readonly cat: string;
  /** 서류 종류(예: 성적증명서). 비어 있을 수 있다. */
  readonly docType: string;
  /** 발급일 YYYY-MM-DD. 비어 있을 수 있다. */
  readonly issued: string;
  readonly added: number;
  /** 자격증 카테고리일 때 자격증 이름 */
  readonly certName: string;
  /** 발표용 가상 예시 파일 */
  readonly sample: boolean;
};

/** 파일이 필요 서류에 쓸 수 있는지. 카테고리가 맞고, 서류 이름이 같거나 비어 있거나 한 종류뿐인 카테고리면 쓸 수 있다. */
export function fileMatchesDoc(
  file: Pick<VaultFileMeta, "cat" | "docType">,
  required: RequiredDoc,
): boolean {
  if (!required.cats.includes(file.cat)) {
    return false;
  }
  return (
    file.docType === required.name ||
    file.docType === "" ||
    SINGLE_DOC_CATEGORIES.has(file.cat) ||
    required.cats.length > 1
  );
}

// ── 장학금 ──────────────────────────────────────────────────────────────────

export type ScholarshipRecurring = "semester" | "annual" | "once";

export type ScholarshipRules = {
  readonly status?: readonly AcademicStatus[];
  readonly years?: readonly number[];
  readonly minSemesters?: number;
  readonly maxSemesters?: number;
  /** 정규학기 안에서만 신청할 수 있다(초과학기생 불가). 4년제는 8학기, 건축학과는 10학기 */
  readonly regularTermsOnly?: boolean;
  /** 정규학기 수만큼만 받을 수 있다. 초과학기여도 남은 횟수가 있으면 받을 수 있어 확인으로 남긴다 */
  readonly timesPerRegularTerm?: boolean;
  /** 졸업·초과학기 학생은 이수학점 기준을 보지 않는다 */
  readonly exemptLastCredits?: boolean;
  /** 휴학 중인 학생에게만 알릴 조건 */
  readonly leaveNote?: string;
  /** 대상 학과·전공 키워드 목록 */
  readonly majors?: readonly string[];
  /** 대상 계열 목록(인문·사회, 이공·자연 등) */
  readonly fields?: readonly string[];
  /** 근로소득(아르바이트 등) 필수 여부 */
  readonly requiresParttimeJob?: boolean;
  /** 거주지 제한 지역 목록 */
  readonly regions?: readonly string[];
  /** 평점 기준: 만점 대비 비율(예: 0.45 → 4.5 만점에서 약 2.03) */
  readonly minGpaRatio?: number;
  /** 평점 기준: 절대값(직접 추가 또는 공고 추출). minGpaScale이 있으면 만점 비율로 환산 비교한다. */
  readonly minGpa?: number;
  readonly minGpaScale?: GpaScale;
  /**
   * 직전학기 백분위(100점 만점) 기준. 국가장학금·국가근로가 쓴다. lowIncome은 기초·차상위에게 적용하는 점수.
   * 평점 환산은 학교가 하므로 평점만으로 확실할 때만 판정하고, 애매하면 확인으로 남긴다. 장애 학생은 성적·이수학점을 보지 않는다.
   */
  readonly minPercentile?: { readonly base: number; readonly lowIncome: number };
  /** 여러 학기 평균 평점 기준(예: 직전 2개 학기 평균 4.0/4.5). 앱은 직전 학기만 알아서 확인으로 남긴다 */
  readonly averageGpa?: { readonly semesters: number; readonly min: number; readonly scale: GpaScale };
  /** 신청하는 학기에 재학(복학)하면 받을 수 있다. 휴학·졸업예정이어도 빼지 않고 확인으로 남긴다 */
  readonly enrolledNextTerm?: boolean;
  /** 공고에 안 된다는 말이 없는 학적. 빼지 않고 확인으로 남긴다(공고에 없는 조건을 만들지 않는다) */
  readonly askStatus?: readonly AcademicStatus[];
  /** 입학 후 첫 학기는 성적·이수학점 기준 면제 */
  readonly exemptFirst?: boolean;
  readonly minCredits?: number;
  /** 학년별 최소 이수학점(예: 1~3학년 17학점, 4학년 11학점) */
  readonly minCreditsByGrade?: Readonly<Record<number, number>>;
  readonly maxBracket?: number;
  readonly minChildren?: number;
  readonly needAny?: readonly FlagKey[];
  readonly needCertOrLang?: boolean;
  readonly minVolunteer?: number;
  /** 거주지 지자체 공고 확인이 필요한 유형 */
  readonly regionCheck?: boolean;
  /** 공고의 구조화 자격 조건이 아직 정리되지 않음(적합도 '상' 부풀림 방지) */
  readonly unverifiedCriteria?: boolean;
  /** 지금 자격·어학·학기·포인트를 준비하면 도전 가능한 핵심 교내 장학금 */
  readonly preparable?: boolean;
};

export type Scholarship = {
  readonly id: string;
  readonly kind: ScholarshipKind;
  readonly org: string;
  readonly name: string;
  readonly amount: string;
  readonly period: string;
  /** 마감일 YYYY-MM-DD(KST). 모르면 null */
  readonly deadline: string | null;
  /** 마감 시각(KST HH:MM, 예: "18:00"). 모르면 null */
  readonly deadlineTime?: string | null;
  /** 반복 주기: 학기별/연간/1회성. 학기·연간 반복 장학금은 "이미 받았어요"가 다음 주기에 자동 해제된다. */
  readonly recurring?: ScholarshipRecurring;
  /** 모집은 해마다 하지만 한 사람이 재학 중 한 번만 받는다. "이미 받았어요"가 다음 해에 풀리지 않는다 */
  readonly oncePerStudent?: boolean;
  /** 마감 후 다음 회차 안내 문구(미발표 확정 날짜 대신 일반 주기 안내만 적는다). */
  readonly nextCycleHint?: string;
  /** 마감 후 미리 준비할 행동 안내(서류함·비교과 등). */
  readonly prepHint?: string;
  /** 신청을 받는 달(학교의 연간 안내에 적힌 것만). 다음 공고를 확인할 날을 정할 때 쓴다 */
  readonly applyMonths?: readonly number[];
  /** 서버(/api/schedules)에서 검수 완료된 공고인지 */
  readonly verifiedNotice?: boolean;
  readonly desc: string;
  readonly sourceUrl: string | null;
  readonly sourceLabel: string;
  /** 공식 기준을 다 알지 못한다(지난 학년도 안내, 학교 추천 등). 확인할 조건이 늘 하나 남아 적합도 '상'이 되지 않는다. */
  readonly generic: boolean;
  /** 앱이 판정하지 못해 학생이 확인해야 하는 것(generic이거나 unverifiedCriteria일 때) */
  readonly confirm?: string;
  /** 이 장학금의 신청서로 같이 신청한다(예: 다자녀는 국가장학금 신청서). 할 일을 두 번 만들지 않는다 */
  readonly appliedWith?: string;
  /** 함께 받을 수 없는 장학금과 그 안내. 목록(scholarship-catalog)이 짝마다 양쪽에 붙인다 */
  readonly exclusiveWith?: readonly { readonly id: string; readonly note: string }[];
  /** 재단·지역마다 조건과 금액이 다른 유형(공고 하나가 아니다). 적합도를 매기지 않고 지금 모집 중인 공고를 찾아보게 한다. */
  readonly varies?: boolean;
  /** 판정에 넣지 않는 안내(예: 자격이 맞아도 학교가 뽑는다) */
  readonly notes?: readonly string[];
  /** KGU+ 포인트로 받는 장학금. 포인트는 미래잡끼에서 확인하게 한다. */
  readonly kguPlus?: boolean;
  readonly custom?: boolean;
  readonly rules: ScholarshipRules;
  readonly docs: readonly RequiredDoc[];
  /** 이 카드에 합쳐진 검수 공고의 id. 달력의 공고와 카드가 같은 것인지 볼 때 쓴다 */
  readonly scheduleIds?: readonly string[];
  /** 공고에서 뽑은 자격 조건 요약 줄(있을 때 상세 모달에 표시) */
  readonly eligibilityLines?: readonly string[];
  /** 신청 방법(있을 때 상세 모달에 표시) */
  readonly howToApply?: string | null;
};

export type CheckTone = "pass" | "need" | "fail" | "info";

export type Check = {
  readonly tone: CheckTone;
  readonly text: string;
  /** "재학"처럼 거의 누구나 통과하는 조건. 근거로 앞세우지 않는다 */
  readonly minor?: boolean;
  /** 외부 AI에는 이 글로 바꿔 보낸다. 빈 글이면 보내지 않는다(장애·보훈·기초·차상위를 알 수 있는 줄) */
  readonly aiText?: string;
  readonly link?: { readonly href: string; readonly label: string };
};

export type Fit = "상" | "중" | "하";

export type Evaluation = {
  readonly scholarship: Scholarship;
  /** 필수 조건을 하나도 어기지 않았다 */
  readonly eligible: boolean;
  /** 당장 미충족이지만 준비(자격증·어학·KGU+ 포인트·학기)하면 신청 가능한 상태 */
  readonly preparable: boolean;
  /** eligible일 때만 값이 있다. 공고마다 조건이 다른 유형(varies)은 eligible이어도 null */
  readonly fit: Fit | null;
  readonly checks: readonly Check[];
  /** 부족한 점: 못 채운 조건(fail)과 확인이 필요한 조건(need) */
  readonly gaps: readonly Check[];
  readonly score: number;
};

export const KGU_PLUS_URL = "https://www.kyonggi.ac.kr/CEP/index.do";

function num(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/** 기초·차상위면 0구간으로 본다. */
export function effectiveBracket(profile: ManagerProfile): number | null {
  if (profile.basic || profile.nearPoor) {
    return 0;
  }
  return num(profile.bracket);
}

function bracketLabel(value: number): string {
  return value === 0 ? "기초·차상위(0구간)" : `${value}구간`;
}

/** 정규학기 수: 4년제 8학기, 5년제(건축학과, 졸업 160학점) 10학기 */
export function regularTerms(profile: Pick<ManagerProfile, "major" | "admissionYear">): number {
  return graduationCreditsFor(profile.major, profile.admissionYear) >= 160 ? 10 : 8;
}

function formatGpa(value: number): string {
  return value.toFixed(2).replace(/0$/, "");
}

export function evaluateScholarship(
  scholarship: Scholarship,
  profile: ManagerProfile,
): Evaluation {
  const rules = scholarship.rules;
  const checks: Check[] = [];
  let hardFails = 0;
  let preparableFails = 0;
  const add = (tone: CheckTone, text: string, link?: Check["link"], isPreparableFail = false, aiText?: string): void => {
    checks.push({ tone, text, ...(link ? { link } : {}), ...(aiText === undefined ? {} : { aiText }) });
    if (tone === "fail") {
      if (isPreparableFail && rules.preparable) {
        preparableFails += 1;
      } else {
        hardFails += 1;
      }
    }
  };

  if (rules.status) {
    if (rules.status.includes(profile.status)) {
      checks.push({ tone: "pass", text: `학적 상태 충족 (${profile.status})`, minor: true });
    } else if (rules.enrolledNextTerm) {
      const back = profile.status === "휴학" ? "복학" : "재학";
      const term = scholarship.deadline ? termName(applyTerm(scholarship.deadline)) : "신청하는 학기";
      add("need", `${term}에 ${back}하면 받을 수 있어요 (지금: ${profile.status})`);
    } else if (rules.askStatus?.includes(profile.status)) {
      add("need", `${profile.status === "휴학" ? "휴학생" : "졸업예정자"}도 신청할 수 있는지 공고에서 확인해 주세요`);
    } else {
      add("fail", `${rules.status.join("·")} 학생만 신청할 수 있어요 (지금: ${profile.status})`);
    }
  }

  if (rules.years) {
    const year = num(profile.year);
    if (year === null) {
      add("need", "현재 학년을 입력해 주세요");
    } else if (rules.years.includes(year)) {
      add("pass", `${year}학년 대상`);
    } else {
      add("fail", `대상 학년: ${rules.years.join("·")}학년`);
    }
  }

  if (rules.minSemesters !== undefined) {
    const semesters = num(profile.semesters);
    if (semesters === null) {
      add("need", `정규학기 ${rules.minSemesters}학기 이상 대상 — 재학 학기 수를 입력해 주세요`);
    } else if (semesters >= rules.minSemesters) {
      add("pass", `${semesters}학기 재학 (기준 ${rules.minSemesters}학기 이상)`);
    } else {
      add(
        "fail",
        `정규학기 ${rules.minSemesters}학기 이상 대상 (지금 ${semesters}학기 · 미리 준비 가능)`,
        undefined,
        true,
      );
    }
  }

  if (rules.maxSemesters !== undefined) {
    const semesters = num(profile.semesters);
    if (semesters === null) {
      add("need", `정규학기 ${rules.maxSemesters}학기 이하 대상 — 재학 학기 수를 입력해 주세요`);
    } else if (semesters <= rules.maxSemesters) {
      add("pass", `${semesters}학기 재학 (기준 ${rules.maxSemesters}학기 이하)`);
    } else {
      add("fail", `정규학기 ${rules.maxSemesters}학기 이하 대상 (지금 ${semesters}학기)`);
    }
  }

  const semestersNow = num(profile.semesters);
  const regular = regularTerms(profile);
  const overRegular = semestersNow !== null && semestersNow > regular;
  if (rules.regularTermsOnly && overRegular) {
    add("fail", `정규학기(${regular}학기) 안에서만 신청할 수 있어요 (지금 ${semestersNow}학기)`);
  }
  if (rules.timesPerRegularTerm && overRegular) {
    add("need", `모두 ${regular}번까지만 받을 수 있어요. 지금까지 몇 번 받았는지 확인해 주세요`);
  }
  if (rules.leaveNote && profile.status === "휴학") {
    add("info", rules.leaveNote);
  }

  if (rules.requiresParttimeJob === true) {
    if (profile.partTime === "yes") {
      add("pass", "근로·아르바이트 소득 있음");
    } else if (profile.partTime === "") {
      add("need", "근로·아르바이트 소득이 있는지 내 정보에서 골라 주세요");
    } else {
      add("fail", "근로·아르바이트 소득이 있는 학생 대상이에요");
    }
  }

  if (rules.majors && rules.majors.length > 0) {
    const normDept = (value: string) => value.toLowerCase().replace(/[\s·ㆍ・()]/g, "");
    const deptStem = (value: string): string => {
      let s = normDept(value);
      s = s.replace(/(학전공|학부|학과|전공|계열)$/, "");
      if (s.length >= 3 && s.endsWith("학")) {
        s = s.slice(0, -1);
      }
      return s;
    };
    /** 한 글자 어간(법·화·사 등)은 '학'을 붙인 2글자 원형(법학·화학·사학)으로 보존해 생화학·역사학과 구분한다. */
    const deptCanonical = (value: string): string => {
      const stem = deptStem(value);
      if (stem.length === 1) {
        return `${stem}학`;
      }
      return stem;
    };
    const DEPT_SHORT_ALIASES: Readonly<Record<string, readonly string[]>> = {
      국어국문: ["국문"],
      영어영문: ["영문"],
      일어일문: ["일문"],
      중어중문: ["중문"],
      독어독문: ["독문"],
      불어불문: ["불문"],
      응용통계: ["통계"],
      산업디자인: ["디자인"],
      시각정보디자인: ["디자인", "시각디자인"],
      회계세무: ["회계", "세무"],
    };
    const expandDeptCanonical = (value: string): string[] => {
      const base = deptCanonical(value);
      if (!base) return [];
      const out = [base];
      for (const alias of DEPT_SHORT_ALIASES[base] ?? []) {
        out.push(alias);
      }
      return out;
    };
    /** "경영·회계·세무 계열" 같은 묶음 표기를 개별 학과·전공 토큰으로 나눈다. */
    const splitMajorRuleTokens = (raw: string): string[] => {
      const trimmed = raw.trim();
      if (!trimmed) return [];
      const strippedTail = trimmed.replace(/\s*(계열|학과군|전공군|관련\s*학과|관련\s*전공)$/, "").trim();
      const parts = strippedTail
        .split(/[·ㆍ・,/]|\s+및\s+/)
        .map((part) => part.trim())
        .filter(Boolean);
      return [...new Set([trimmed, ...parts])];
    };
    const normCollege = (value: string): string => {
      let s = normDept(value);
      s = s.replace(/(전체|소속|학생)$/, "");
      if (s.endsWith("대") && !s.endsWith("대학")) {
        s = `${s}학`;
      }
      return s;
    };
    const COLLEGE_ALIASES: Readonly<Record<string, readonly string[]>> = {
      창의공과대학: ["공과대학", "공대", "창의공과대", "창의공대"],
      인문대학: ["인문대"],
      사회과학대학: ["사회과학대", "사과대"],
      융합과학대학: ["융합과학대", "자연과학대학", "자연대"],
      관광문화대학: ["관광문화대", "관광대"],
      예술체육대학: ["예술체육대", "예체대", "예술대학", "체육대학"],
      소프트웨어경영대학: ["소프트웨어경영대", "소경대"],
      자유교양대학: ["자유교양대"],
      자유전공학부: ["자유전공"],
    };
    const expandCollege = (
      college: string,
      deptName: string,
      schoolName: string,
      fieldName: string,
    ): string[] => {
      const cleaned = college.trim();
      if (!cleaned) return [];
      const baseNorm = normCollege(cleaned);
      const out = [cleaned, baseNorm, ...(COLLEGE_ALIASES[baseNorm] ?? [])];
      if (baseNorm === "소프트웨어경영대학") {
        const lowerDept = `${deptName} ${schoolName}`;
        if (schoolName === "경영학부" || /(경영|회계|세무)/.test(lowerDept)) {
          out.push("경영대학", "경영대");
        } else if (fieldName === "이공·자연" && !/(경영|회계|세무)/.test(lowerDept)) {
          out.push("소프트웨어대학", "SW대학");
        }
      }
      return out;
    };

    const primaryMajor = profile.major.trim();
    const secondMajor = secondMajorOf(profile);
    const primaryDept = primaryMajor ? findKguDepartment(primaryMajor) : null;
    const secondDept = secondMajor ? findKguDepartment(secondMajor) : null;
    const actualMajors = [primaryMajor, secondMajor].filter(Boolean);
    const majorCandidates = [
      ...new Set(
        [
          primaryMajor,
          primaryDept?.name ?? "",
          primaryDept?.school ?? "",
          ...(primaryDept?.aliases ?? []),
          secondMajor,
          secondDept?.name ?? "",
          secondDept?.school ?? "",
          ...(secondDept?.aliases ?? []),
        ].filter(Boolean),
      ),
    ];
    const collegeCandidates = [
      ...new Set(
        [
          ...expandCollege(
            primaryDept?.college ?? "",
            primaryDept?.name ?? primaryMajor,
            primaryDept?.school ?? "",
            primaryDept?.field ?? profile.field,
          ),
          ...expandCollege(
            profile.college.trim(),
            primaryDept?.name ?? primaryMajor,
            primaryDept?.school ?? "",
            primaryDept?.field ?? profile.field,
          ),
          ...expandCollege(
            secondDept?.college ?? "",
            secondDept?.name ?? secondMajor,
            secondDept?.school ?? "",
            secondDept?.field ?? "",
          ),
        ].filter(Boolean),
      ),
    ];
    if (actualMajors.length === 0) {
      add("need", `대상 학과(${rules.majors.join("·")}) — 학과·전공을 입력해 주세요`);
    } else {
      const collegeNormSet = new Set(collegeCandidates.map(normCollege));
      const expandedRuleTokens = rules.majors.flatMap((item) => splitMajorRuleTokens(item));
      const matchedCollege = expandedRuleTokens.find((item) => {
        const needle = normCollege(item);
        return needle.length > 0 && collegeNormSet.has(needle);
      });
      const matchedMajor =
        matchedCollege ??
        majorCandidates.find((candidate) => {
          const actual = normDept(candidate);
          const actualCanonicals = new Set(expandDeptCanonical(candidate));
          return expandedRuleTokens.some((item) => {
            const needle = normDept(item);
            if (!needle || !actual) return false;
            if (actual === needle) return true;
            const needleCanonicals = expandDeptCanonical(item);
            // 학과·학부·전공·계열 접미사를 뗀 원형(한 글자 어간은 '학' 보존)과 경기대 약칭이 정확히 같을 때 일치 처리.
            return needleCanonicals.some(
              (nc) => nc.length >= 2 && actualCanonicals.has(nc),
            );
          });
        });
      if (matchedMajor) {
        add("pass", `학과 일치 (${matchedMajor})`);
      } else {
        add("fail", `대상 학과: ${rules.majors.join("·")} (지금: ${actualMajors.join(", ")})`);
      }
    }
  }

  if (rules.fields && rules.fields.length > 0) {
    const secondField = findKguDepartment(secondMajorOf(profile))?.field ?? "";
    const actualFields = [
      ...new Set([profile.field.trim(), secondField].filter(Boolean)),
    ];
    if (actualFields.length === 0) {
      add("need", `대상 계열(${rules.fields.join("·")}) — 학과를 경기대 목록에서 고르면 자동 입력돼요`);
    } else {
      const wanted = wantedFields(rules.fields);
      const matchedField = actualFields.find((field) => (wanted.fields as readonly string[]).includes(field));
      if (matchedField) {
        add("pass", `계열 일치 (${matchedField})`);
      } else if (wanted.unclear) {
        add("need", `대상 계열(${rules.fields.join("·")})에 내 학과가 드는지 공고에서 확인해 주세요`);
      } else {
        add("fail", `대상 계열: ${rules.fields.join("·")} (지금: ${actualFields.join(", ")})`);
      }
    }
  }

  if (rules.minGpaRatio !== undefined || rules.minGpa !== undefined) {
    if (rules.exemptFirst && profile.firstSem) {
      add("pass", "입학 후 첫 학기는 성적 기준 면제 (공고 확인)");
    } else {
      const gpa = num(profile.gpa);
      const max = num(profile.gpaMax) ?? 4.5;
      if (gpa === null) {
        add("need", "직전학기 평점을 입력해 주세요");
      } else if (rules.minGpa !== undefined) {
        if (rules.minGpaScale) {
          const scale = Number(rules.minGpaScale);
          const ratioOk = gpa / max >= rules.minGpa / scale - 1e-9;
          if (max === scale) {
            if (ratioOk) {
              add("pass", `성적 ${gpa}/${max} (기준 ${rules.minGpa}/${scale} 이상)`);
            } else {
              add("fail", `성적 ${rules.minGpa}/${scale} 이상 필요 (지금 ${gpa}/${max})`);
            }
          } else {
            const converted = formatGpa((rules.minGpa / scale) * max);
            if (ratioOk) {
              add("pass", `성적 ${gpa}/${max} (환산 기준 ${rules.minGpa}/${scale} 이상, 약 ${converted}/${max})`);
            } else {
              add("fail", `환산 성적 ${rules.minGpa}/${scale} 이상 필요 (약 ${converted}/${max}, 지금 ${gpa}/${max})`);
            }
          }
        } else if (gpa >= rules.minGpa) {
          add("pass", `성적 ${gpa} (기준 ${rules.minGpa} 이상)`);
        } else {
          add("fail", `성적 ${rules.minGpa} 이상 필요 (지금 ${gpa})`);
        }
      } else if (rules.minGpaRatio !== undefined) {
        const need = rules.minGpaRatio * max;
        if (gpa >= need - 1e-9) {
          add("pass", `성적 ${gpa}/${max} (기준 약 ${formatGpa(need)} 이상)`);
        } else {
          add("fail", `성적 약 ${formatGpa(need)}/${max} 이상 필요 (지금 ${gpa})`);
        }
      }
    }
  }

  const gradeExempt = rules.minPercentile !== undefined && profile.disabled;
  if (rules.minPercentile !== undefined) {
    const gpa = num(profile.gpa);
    const max = num(profile.gpaMax) ?? 4.5;
    const bracket = effectiveBracket(profile);
    const target = bracket === 0 ? rules.minPercentile.lowIncome : rules.minPercentile.base;
    if (gradeExempt) {
      add("pass", "장애 학생은 성적 기준을 적용하지 않아요 (공고 확인)", undefined, false, "");
    } else if (rules.exemptFirst && profile.firstSem) {
      add("pass", "입학 후 첫 학기는 성적 기준 면제 (공고 확인)");
    } else if (gpa === null) {
      add("need", "직전학기 평점을 입력해 주세요");
    } else {
      const on45 = (gpa / max) * 4.5;
      if (on45 < GPA_AT_70) {
        add("fail", `직전학기 백분위 ${target}점 이상 필요 (평점 ${gpa}/${max}은 70점이 안 돼요)`, undefined, false, `성적 기준에 못 미쳐요 (평점 ${gpa}/${max})`);
      } else if (target <= 70 || on45 >= GPA_AT_80 - 1e-9) {
        // 70점은 기초·차상위에게만 적용하는 기준이라 점수를 적으면 그 사실이 드러난다
        add("pass", `성적 ${gpa}/${max} (기준 백분위 ${target}점 이상)`, undefined, false, `성적 기준 충족 (평점 ${gpa}/${max})`);
      } else {
        const warned = bracket !== null && bracket <= 3 ? " · 1~3구간은 70점대여도 2회까지 받을 수 있어요" : "";
        add("need", `직전학기 백분위 ${target}점 이상인지 성적증명서에서 확인해 주세요 (평점 ${gpa}/${max}, 경기대는 ${GPA_AT_80}부터 80점)${warned}`);
      }
    }
  }

  if (rules.averageGpa) {
    const { semesters, min, scale } = rules.averageGpa;
    const gpa = num(profile.gpa);
    const max = num(profile.gpaMax) ?? 4.5;
    const label = `최근 ${semesters}개 학기 평균 ${formatGpa(min)}/${scale} 이상`;
    if (gpa === null) {
      add("need", `${label}인지 확인해 주세요`);
    } else if ((gpa / max + semesters - 1) / semesters < min / Number(scale) - 1e-9) {
      // 나머지 학기가 만점이어도 평균이 모자란다
      add("fail", `${label} 필요 (직전 학기 ${gpa}/${max})`);
    } else {
      add("need", `${label}인지 확인해 주세요 (직전 학기는 ${gpa}/${max})`);
    }
  }

  const creditsExemptNow = rules.exemptLastCredits === true && (profile.status === "졸업예정" || overRegular);
  if (rules.minCreditsByGrade !== undefined && !gradeExempt) {
    if (rules.exemptFirst && profile.firstSem) {
      add("pass", "첫 학기는 이수학점 기준 면제 (공고 확인)");
    } else {
      const year = num(profile.year);
      const credits = num(profile.credits);
      if (year === null) {
        add("need", "학년을 입력하면 1~3학년 17학점·4학년 11학점 기준을 확인해요");
      } else {
        const needed = rules.minCreditsByGrade[year] ?? rules.minCredits ?? 17;
        if (credits === null) {
          add("need", `직전학기 이수학점을 입력해 주세요 (${year}학년 기준 ${needed}학점 이상)`);
        } else if (credits >= needed) {
          add("pass", `${year}학년 이수학점 ${credits} (기준 ${needed}학점 이상)`);
        } else {
          add("fail", `${year}학년은 직전학기 ${needed}학점 이상 필요 (지금 ${credits})`);
        }
      }
    }
  } else if (rules.minCredits !== undefined && !gradeExempt) {
    const credits = num(profile.credits);
    if (rules.exemptFirst && profile.firstSem) {
      add("pass", "첫 학기는 이수학점 기준 면제 (공고 확인)");
    } else if (creditsExemptNow) {
      add("pass", "졸업·초과학기 학생은 이수학점 기준을 보지 않아요 (공고 확인)");
    } else if (credits === null) {
      add("need", "직전학기 이수학점을 입력해 주세요");
    } else if (credits >= rules.minCredits) {
      add("pass", `이수학점 ${credits} (기준 ${rules.minCredits} 이상)`);
    } else if (rules.exemptLastCredits && (num(profile.year) ?? 0) >= 4) {
      // 마지막 학기라 적게 들은 4학년을 탈락시키지 않는다
      add("need", `직전학기 ${rules.minCredits}학점이 기준이지만 졸업하는 학기면 보지 않아요. 졸업예정이면 학적을 바꿔 주세요 (지금 ${credits}학점)`);
    } else {
      add("fail", `직전학기 ${rules.minCredits}학점 이상 이수 필요 (지금 ${credits})`);
    }
  }

  if (rules.maxBracket !== undefined) {
    const bracket = effectiveBracket(profile);
    if (bracket === null) {
      add("need", "소득분위를 몰라요 — 한국장학재단에서 확인 후 입력");
    } else if (bracket <= rules.maxBracket) {
      add("pass", `소득 ${bracketLabel(bracket)} (기준 ${rules.maxBracket}구간 이하)`, undefined, false, `소득 기준 충족 (기준 ${rules.maxBracket}구간 이하)`);
    } else {
      add("fail", `소득 ${rules.maxBracket}구간 이하 대상 (지금 ${bracket}구간)`);
    }
  }

  if (rules.minChildren !== undefined) {
    const children = num(profile.children);
    if (children === null) {
      add("need", "가구 내 자녀 수를 입력해 주세요");
    } else if (children >= rules.minChildren) {
      add("pass", `자녀 ${children}명 (기준 ${rules.minChildren}명 이상)`);
    } else {
      add("fail", `자녀 ${rules.minChildren}명 이상 가구 대상 (지금 ${children}명)`);
    }
  }

  if (rules.needAny) {
    const have = rules.needAny.filter((key) => profile[key]);
    const lowIncome = rules.needAny.filter((key) => key === "basic" || key === "nearPoor");
    if (have.length > 0) {
      add("pass", `해당 자격 있음: ${have.map((key) => FLAG_LABELS[key]).join(", ")}`, undefined, false, "");
    } else if (lowIncome.length === 2 && profile.bracket === "0") {
      add("pass", "해당 자격 있음: 기초·차상위(0구간)", undefined, false, "");
    } else if (lowIncome[0] && profile.bracket === "0") {
      add("need", `${FLAG_LABELS[lowIncome[0]]}인지 내 정보에서 골라 주세요 (지금: 0구간)`, undefined, false, "");
    } else {
      add("fail", `필요한 자격: ${rules.needAny.map((key) => FLAG_LABELS[key]).join(" / ")}`, undefined, false, "");
    }
  }

  if (rules.needCertOrLang) {
    const { tone, text } = type1Check(profile);
    add(tone, text, undefined, true);
  }

  if (rules.minVolunteer !== undefined) {
    const hours = num(profile.volunteer);
    if (hours === null) {
      add("need", "누적 봉사활동 시간을 입력해 주세요");
    } else if (hours >= rules.minVolunteer) {
      add("pass", `봉사 ${hours}시간 (기준 ${rules.minVolunteer}시간 이상)`);
    } else {
      add("fail", `봉사 ${rules.minVolunteer}시간 이상 필요 (지금 ${hours}시간)`);
    }
  }

  if (rules.regions && rules.regions.length > 0) {
    if (!profile.region) {
      add("need", `대상 지역(${rules.regions.join("·")}) — 거주지를 입력해 주세요`);
    } else {
      const keys = rules.regions.map(toRegionKey);
      const hasSubRegion = keys.some((key) => key === null);
      const matched = keys.some((key) => key === profile.region);
      if (matched) {
        add("pass", `거주지 일치 (${profile.region})`);
      } else if (hasSubRegion) {
        add("need", `거주지 세부 조건(${rules.regions.join("·")})을 공고 원문에서 확인해 주세요`);
      } else {
        add("fail", `대상 지역: ${rules.regions.join("·")} (지금: ${profile.region})`);
      }
    }
  }

  if (rules.regionCheck) {
    if (profile.region) {
      add("info", `거주지(${profile.region}) 지자체·장학재단 공고에서 세부 요건 확인`);
    } else {
      add("need", "거주지를 입력해 주세요");
    }
  }

  if (rules.unverifiedCriteria) {
    // 앱이 판정하지 못하는 조건은 무엇인지 그대로 적는다. "확인하세요"만 있으면 부산 고교 출신 전용인지 알 수 없다
    add("need", scholarship.confirm ? `공고 조건: ${scholarship.confirm}` : "공고의 세부 자격 조건을 아직 정리하지 못했어요. 원문에서 대상 조건을 확인해 주세요");
  }

  if (scholarship.kguPlus) {
    const { points, reached, received, next, certPoints, withCerts } = estimateType2(profile);
    if (points === null) {
      add("need", "KGU+ 포인트를 입력하거나 BARUN에서 확인하세요", { href: KGU_PLUS_URL, label: "미래잡끼 열기" });
    } else if (reached && !(received && received.minPoints >= reached.minPoints)) {
      add("pass", `KGU+ 포인트 ${points}점: ${reached.grade}등급까지 닿아요`);
    } else if (received) {
      add("fail", `이미 ${received.grade}등급을 받았어요. 더 높은 등급에 닿아야 해요`);
    } else if (next) {
      add("fail", `KGU+ 포인트 ${points}점: ${next.tier.grade}등급(${next.tier.minPoints}점)까지 ${next.need}점 남았어요`, undefined, true);
    }
    // 이미 신청했는지는 앱이 모르므로 받을 수 있다고만 말한다
    if (certPoints > 0) {
      add("info", `내 자격증으로 ${certPoints}점을 더 신청할 수 있어요${withCerts ? `. 받으면 ${withCerts.grade}등급이에요` : ""} (아직 신청 안 했다면)`);
    }
  }

  if (scholarship.varies) {
    add("info", "재단·지역마다 조건과 금액이 달라요 — 지금 모집 중인 공고에서 확인해 주세요");
  } else if (scholarship.generic) {
    add("need", scholarship.confirm ?? "올해 공고에서 세부 조건을 확인해 주세요");
  }
  for (const { note } of scholarship.exclusiveWith ?? []) {
    add("info", note);
  }
  for (const note of scholarship.notes ?? []) {
    add("info", note);
  }

  const needs = checks.filter((check) => check.tone === "need").length;
  const passes = checks.filter((check) => check.tone === "pass").length;
  const eligible = hardFails === 0 && preparableFails === 0;
  const preparable = hardFails === 0 && preparableFails > 0;
  if (preparable) {
    add("info", "지금 미리 준비하면 다음 신청 기간에 도전할 수 있어요");
  }
  const fit: Fit | null = !eligible || scholarship.varies ? null : needs === 0 ? "상" : needs === 1 ? "중" : "하";

  return {
    scholarship,
    eligible,
    preparable,
    fit,
    checks,
    gaps: checks.filter((check) => check.tone === "fail" || check.tone === "need"),
    score: passes * 2 - needs,
  };
}

/** 경기대 교내장학금 안내에 적힌 환산: 백분율 70점 = 평균평점 1.81(4.5 만점) */
const GPA_AT_70 = 1.81;
/**
 * 경기대 국가장학금 안내에 적힌 환산: 백분위 80점 = 평균평점 2.71(docs/sources.md 14절).
 * 학교는 KUTIS 확인용 성적(처음 성적)으로 센다. 학생이 넣은 평점이 그것과 다를 수 있어, 모자라면 탈락이 아니라 확인으로 남긴다.
 */
const GPA_AT_80 = 2.71;

const FIT_ORDER: Readonly<Record<Fit, number>> = { 상: 0, 중: 1, 하: 2 };

function kstDateStr(nowMs: number): string {
  return new Date(nowMs + 9 * 3_600_000).toISOString().slice(0, 10);
}

/** 마감까지 남은 날(KST 날짜 기준). 마감 당일이라도 deadlineTime이 지났으면 -1을 돌려준다. */
export function daysUntil(
  deadline: string | null,
  nowMs: number,
  deadlineTime?: string | null,
): number | null {
  if (!deadline || !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
    return null;
  }
  const deadlineDayMs = Date.parse(`${deadline}T00:00:00Z`);
  if (Number.isNaN(deadlineDayMs) || new Date(deadlineDayMs).toISOString().slice(0, 10) !== deadline) {
    return null;
  }
  const todayDayMs = Date.parse(`${kstDateStr(nowMs)}T00:00:00Z`);
  const diffDays = Math.round((deadlineDayMs - todayDayMs) / 86_400_000);
  if (diffDays === 0 && deadlineTime && /^\d{2}:\d{2}$/.test(deadlineTime)) {
    const exactEnd = Date.parse(`${deadline}T${deadlineTime}:00+09:00`);
    if (!Number.isNaN(exactEnd) && nowMs > exactEnd) {
      return -1;
    }
  }
  return diffDays;
}

export function ddayLabel(
  deadline: string | null,
  nowMs: number,
  deadlineTime?: string | null,
): string | null {
  const days = daysUntil(deadline, nowMs, deadlineTime);
  if (days === null) {
    return null;
  }
  if (days < 0) {
    return "마감 지남";
  }
  return days === 0 ? "오늘 마감" : `${days}일 남음`;
}

export type NextCycleGuidance = {
  readonly badge: string;
  readonly summary: string;
  readonly prepTip: string;
};

const DEFAULT_PREP_TIP =
  "지금 준비함에 담아 필요 서류를 미리 모아 두면 다음 공고 때 바로 신청할 수 있어요.";

/**
 * 마감일이 지난 반복 장학금에는 다음 회차 안내를, 마감일이 미정(`null`)인 반복 장학금에는 정기 모집 안내를 돌려준다.
 * 마감 전 고정 날짜가 있거나 일회성 장학금은 null.
 */
export function nextCycleGuidance(
  scholarship: Pick<Scholarship, "deadline" | "deadlineTime" | "recurring" | "nextCycleHint" | "prepHint">,
  nowMs: number,
): NextCycleGuidance | null {
  const prepTip = scholarship.prepHint?.trim() || DEFAULT_PREP_TIP;
  if (scholarship.deadline === null) {
    if (scholarship.nextCycleHint?.trim()) {
      return {
        badge: "정기 모집",
        summary: scholarship.nextCycleHint.trim(),
        prepTip,
      };
    }
    if (scholarship.recurring === "semester") {
      return {
        badge: "매 학기 모집",
        summary: "매 학기 반복 모집하는 장학금이에요. 이번 학기 공고 일정은 원문에서 확인해 주세요.",
        prepTip,
      };
    }
    if (scholarship.recurring === "annual") {
      return {
        badge: "매년 모집",
        summary: "매년 반복 모집하는 장학금이에요. 올해 모집 공고 일정은 원문에서 확인해 주세요.",
        prepTip,
      };
    }
    return null;
  }
  const days = daysUntil(scholarship.deadline, nowMs, scholarship.deadlineTime);
  if (days === null || days >= 0) {
    return null;
  }
  if (scholarship.nextCycleHint?.trim()) {
    return {
      badge: "다음 회차 예정",
      summary: scholarship.nextCycleHint.trim(),
      prepTip,
    };
  }
  if (scholarship.recurring === "semester") {
    return {
      badge: "다음 학기 예정",
      summary: "매 학기 반복 모집하는 장학금이에요. 다음 학기 공고 일정은 원문에서 확인해 주세요.",
      prepTip,
    };
  }
  if (scholarship.recurring === "annual") {
    return {
      badge: "내년 모집 예정",
      summary: "매년 반복 모집하는 장학금이에요. 다음 모집 공고 일정은 원문에서 확인해 주세요.",
      prepTip,
    };
  }
  return null;
}

/**
 * 목록에서 놓을 자리.
 * now: 마감이 남아 지금 신청할 수 있다 · notice: 날짜를 몰라 공고를 기다린다 · type: 공고마다 조건이 다른 유형
 * next: 이번 신청이 끝났거나 준비하면 가능하다 · no: 조건이 맞지 않는다
 */
export type Place = "now" | "notice" | "type" | "next" | "no";
const PLACE_ORDER: Readonly<Record<Place, number>> = { now: 0, notice: 1, type: 2, next: 3, no: 4 };

export function placeOf(evaluation: Evaluation, nowMs: number): Place {
  const { scholarship, eligible, preparable } = evaluation;
  if (!eligible) return preparable ? "next" : "no";
  if (scholarship.varies) return "type";
  const days = daysUntil(scholarship.deadline, nowMs, scholarship.deadlineTime);
  if (days === null) return "notice";
  return days < 0 ? "next" : "now";
}

/** 추천 순서: 지금 신청 → 공고 대기 → 유형 → 다음 준비 → 제외. 같은 자리에서는 상→중→하, 마감 가까운 것부터 */
export function analyze(
  scholarships: readonly Scholarship[],
  profile: ManagerProfile,
  nowMs: number,
): Evaluation[] {
  return scholarships
    .map((scholarship) => {
      const evaluation = evaluateScholarship(scholarship, profile);
      return {
        evaluation,
        place: PLACE_ORDER[placeOf(evaluation, nowMs)],
        fit: evaluation.fit ? FIT_ORDER[evaluation.fit] : 0,
        days: daysUntil(scholarship.deadline, nowMs, scholarship.deadlineTime) ?? 0,
      };
    })
    .sort((a, b) => a.place - b.place || a.fit - b.fit || a.days - b.days || b.evaluation.score - a.evaluation.score)
    .map((item) => item.evaluation);
}

/** 걸리는 조건은 없는데 판정에 쓸 내 정보가 비어 있는 것. 채우면 등급이 달라지므로 아직 "적합도 중·하"라고 하지 않는다 */
export function needsInfo({ fit, gaps }: Evaluation): boolean {
  return fit !== null && fit !== "상" && gaps.some((gap) => fieldFor(gap.text) !== null);
}

export type FitSummary = { 상: number; 중: number; 하: number; 정보: number; 유형: number; 준비: number; 제외: number };

/** 상·중·하는 아직 신청할 수 있는 것만 센다. 마감된 것은 준비로, 내 정보가 비어 모르는 것은 정보로 센다. */
export function summarize(evaluations: readonly Evaluation[], nowMs: number): FitSummary {
  const summary: FitSummary = { 상: 0, 중: 0, 하: 0, 정보: 0, 유형: 0, 준비: 0, 제외: 0 };
  for (const evaluation of evaluations) {
    const place = placeOf(evaluation, nowMs);
    if (place === "no") summary.제외 += 1;
    else if (place === "next") summary.준비 += 1;
    else if (needsInfo(evaluation)) summary.정보 += 1;
    else if (evaluation.fit) summary[evaluation.fit] += 1;
    else summary.유형 += 1;
  }
  return summary;
}

/** 카드에 보여 줄 근거: 맞은 조건과 아직 확인할 것. "재학"은 다른 근거가 있으면 뺀다. */
export function evidenceOf(evaluation: Evaluation): { readonly met: readonly string[]; readonly left: readonly string[] } {
  const passes = evaluation.checks.filter((check) => check.tone === "pass");
  const telling = passes.filter((check) => !check.minor);
  return {
    met: (telling.length > 0 ? telling : passes).map((check) => check.text),
    left: evaluation.gaps.map((gap) => gap.text),
  };
}

/** 다음 단계(추천)를 열기 전에 꼭 필요한 항목. 첫 학기면 평점·이수학점은 건너뛴다. */
export function missingFields(profile: ManagerProfile): string[] {
  return INFO_SECTIONS.flatMap((section) => sectionMissing(profile, section));
}

/** 내 정보 화면의 탭. 탭마다 따로 채우고 저장할 수 있다(일부만 채워도 추천은 볼 수 있다). */
export type InfoSection = "academic" | "grades" | "family";

export const INFO_SECTIONS: readonly InfoSection[] = ["academic", "grades", "family"];

/** 그 탭에서 추천 정확도에 꼭 필요한데 아직 비어 있는 항목 */
export function sectionMissing(profile: ManagerProfile, section: InfoSection): string[] {
  const missing: string[] = [];
  if (section === "academic") {
    if (!profile.major.trim()) missing.push("학과·전공");
    if (!profile.year) missing.push("현재 학년");
  } else if (section === "grades") {
    if (!profile.firstSem) {
      if (profile.gpa.trim() === "") missing.push("직전학기 평점");
      if (profile.credits.trim() === "") missing.push("직전학기 이수학점");
    }
  } else if (!profile.region) {
    missing.push("거주지");
  }
  return missing;
}

/**
 * 지금 받았다고 말하면 어느 학기 것인지. 마감이 남았으면 그 신청의 학기, 지났으면 오늘 신청한다면 낼 학기다.
 * 마감일로만 적으면, 2월에 "받았어요"를 누른 국가장학금이 6월의 새 신청까지 숨기거나 같은 학기 2차에 다시 재촉한다.
 */
function receivedRound(scholarship: Pick<Scholarship, "deadline">, nowMs: number): string {
  const today = kstDateStr(nowMs);
  if (scholarship.deadline) return applyTerm(scholarship.deadline >= today ? scholarship.deadline : today);
  return `${today.slice(0, 4)}-${today.slice(5) <= "06-30" ? 1 : 2}`;
}

/** 예전에는 언제까지 숨길지를 날짜로 적었다. 학기 말(6월 30일·12월 31일)이면 그 학기, 아니면 그날 마감한 신청의 학기다 */
function roundOfReceived(suffix: string): string | null {
  if (/^\d{4}-[12]$/.test(suffix)) return suffix;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(suffix)) return null;
  if (suffix.endsWith("-06-30")) return `${suffix.slice(0, 4)}-1`;
  return suffix.endsWith("-12-31") ? `${suffix.slice(0, 4)}-2` : applyTerm(suffix);
}

/** 학기 반복 장학금은 받은 학기, 연간 반복은 연말, 1회성은 영구 키를 만든다. */
export function receivedKey(
  scholarship: Pick<Scholarship, "id" | "recurring" | "deadline" | "oncePerStudent">,
  nowMs: number,
): string {
  if (scholarship.oncePerStudent) return scholarship.id;
  if (scholarship.recurring === "semester") {
    const today = kstDateStr(nowMs);
    const round = receivedRound(scholarship, nowMs);
    // 지난 신청과 다음 신청 사이에 누른 "받았어요"는 지난 것을 말한다. 다음 학기로 적으면 아직 하지 않은 신청이 숨는다. 학기 말까지만 숨긴다
    const between = scholarship.deadline !== null && round !== applyTerm(scholarship.deadline);
    return `${scholarship.id}__${between ? `${today.slice(0, 4)}-${today.slice(5) <= "06-30" ? "06-30" : "12-31"}` : round}`;
  }
  if (scholarship.recurring === "annual") {
    const year = kstDateStr(nowMs).slice(0, 4);
    return `${scholarship.id}__${year}-12-31`;
  }
  return scholarship.id;
}

/** 해당 장학금이 현재 시점에 "이미 받은 제외 상태"인지 확인한다(만료된 학기 반복 키는 자동 해제). */
export function isReceivedActive(
  scholarship: Pick<Scholarship, "id" | "recurring" | "deadline" | "oncePerStudent">,
  received: readonly string[],
  nowMs: number = Date.now(),
): boolean {
  if (received.length === 0) return false;
  if (received.includes(scholarship.id)) return true;
  const prefix = `${scholarship.id}__`;
  if (scholarship.oncePerStudent) return received.some((entry) => entry.startsWith(prefix));
  if (scholarship.recurring === "semester") {
    const today = kstDateStr(nowMs);
    const round = receivedRound(scholarship, nowMs);
    const open = scholarship.deadline !== null && scholarship.deadline >= today;
    return received.some((entry) => {
      if (!entry.startsWith(prefix)) return false;
      const suffix = entry.slice(prefix.length);
      // 받고 있는 신청이 없으면 날짜로 적은 것은 그날까지 숨긴다. 새 신청이 열리면 학기만 견준다
      return roundOfReceived(suffix) === round || (!open && suffix.length === 10 && roundOfReceived(suffix) !== null && today <= suffix);
    });
  }
  if (scholarship.recurring === "annual") {
    const today = kstDateStr(nowMs);
    return received.some((entry) => {
      if (!entry.startsWith(prefix)) return false;
      const expiry = entry.slice(prefix.length);
      return /^\d{4}-\d{2}-\d{2}$/.test(expiry) && today <= expiry;
    });
  }
  return false;
}

/** 이미 받은 장학금은 추천·보고서에서 뺀다(만료된 학기·연간 반복 장학금은 다시 노출). */
export function withoutReceived(
  scholarships: readonly Scholarship[],
  received: readonly string[],
  nowMs: number = Date.now(),
): Scholarship[] {
  if (received.length === 0) return [...scholarships];
  const got = new Set(scholarships.filter((item) => isReceivedActive(item, received, nowMs)).map((item) => item.id));
  // 함께 받을 수 없는 짝을 이미 받았으면 그것도 뺀다
  return scholarships.filter((item) => !got.has(item.id) && !item.exclusiveWith?.some((other) => got.has(other.id)));
}

/** 입력 완성도(%) */
export function completeness(profile: ManagerProfile): number {
  // 첫 학기 학생은 성적이 없는 것이 맞다. 빼지 않으면 다 채워도 100%가 되지 않는다
  const keys = (["major", "year", "semesters", "gpa", "credits", "region", "children"] as const).filter(
    (key) => !(profile.firstSem && (key === "gpa" || key === "credits")),
  );
  let filled = keys.filter((key) => profile[key].trim() !== "").length;
  if (profile.bracket !== "" || profile.basic || profile.nearPoor) {
    filled += 1;
  }
  return Math.round((filled / (keys.length + 1)) * 100);
}

export type Report = {
  readonly picks: readonly Evaluation[];
  readonly missingInfo: readonly string[];
  readonly missingDocs: readonly { readonly name: string; readonly count: number }[];
};

/** 규칙으로 만든 요약(합계 금액은 만들지 않는다). */
export function buildReport(
  evaluations: readonly Evaluation[],
  profile: ManagerProfile,
  files: readonly Pick<VaultFileMeta, "cat" | "docType">[],
  nowMs: number,
): Report {
  // 마감된 것과 공고마다 조건이 다른 유형은 먼저 볼 장학금·필요한 서류에 넣지 않는다
  const open = evaluations.filter((evaluation) => ["now", "notice"].includes(placeOf(evaluation, nowMs)));
  const picks = open.filter((evaluation) => evaluation.fit !== "하").slice(0, 4);

  const missingInfo: string[] = [];
  if (profile.bracket === "" && !profile.basic && !profile.nearPoor) {
    missingInfo.push("소득분위(학자금지원구간)");
  }
  if (!profile.firstSem && profile.gpa.trim() === "") missingInfo.push("직전학기 평점");
  if (!profile.firstSem && profile.credits.trim() === "") missingInfo.push("직전학기 이수학점");
  if (profile.semesters.trim() === "") missingInfo.push("재학 학기 수");
  if (profile.children.trim() === "") missingInfo.push("가구 내 자녀 수");
  if (profile.volunteer.trim() === "") missingInfo.push("누적 봉사활동 시간");

  const need = new Map<string, number>();
  for (const evaluation of open) {
    for (const required of evaluation.scholarship.docs) {
      if (!files.some((file) => fileMatchesDoc(file, required))) {
        need.set(required.name, (need.get(required.name) ?? 0) + 1);
      }
    }
  }
  const missingDocs = [...need]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"));

  return { picks, missingInfo, missingDocs };
}

// ── 신청 준비함 ─────────────────────────────────────────────────────────────

export type PrepStatus = "준비중" | "서류 완료" | "제출 완료";
export const PREP_STATUSES: readonly PrepStatus[] = ["준비중", "서류 완료", "제출 완료"];

export type PreparedDoc = {
  readonly id: string;
  readonly name: string;
  readonly cats: readonly string[];
  readonly fileId: string;
};

export type Prepared = {
  readonly id: string;
  readonly sid: string;
  readonly status: PrepStatus;
  readonly memo: string;
  readonly deadline: string;
  readonly docs: readonly PreparedDoc[];
  /** 제출 완료로 바꾼 신청이 어느 학기 것인지("2027-1"). 다음 학기 신청이 열리면 다시 할 일이 된다 */
  readonly sentTerm?: string;
  /** "이미 받았어요"가 제출 완료로 바꾸기 전의 상태. 되돌릴 때 쓴다 */
  readonly statusBefore?: PrepStatus;
};

/** 학기나 해마다 새로 신청하는 장학금 */
function repeats(scholarship: Pick<Scholarship, "recurring">): boolean {
  return scholarship.recurring === "semester" || scholarship.recurring === "annual";
}

/** 지금 회차의 신청을 냈는지. 지난 회차에 낸 것은 세지 않는다(1월에 낸 국가장학금 때문에 6월의 새 신청이 숨지 않게) */
export function isSubmitted(
  item: Pick<Prepared, "status" | "deadline" | "sentTerm"> | undefined,
  scholarship: Pick<Scholarship, "deadline" | "recurring">,
): boolean {
  if (item?.status !== "제출 완료") return false;
  const sent = item.sentTerm ?? (item.deadline ? applyTerm(item.deadline) : null);
  if (sent === null || !scholarship.deadline || !repeats(scholarship)) return true;
  return sent === applyTerm(scholarship.deadline);
}

/** 장학금을 준비함에 담을 때 서류 칸을 만들고, 서류함에서 가장 최근에 올린 맞는 파일을 미리 골라 둔다. */
export function createPrepared(
  scholarship: Scholarship,
  files: readonly VaultFileMeta[],
  makeId: () => string,
): Prepared {
  const docs = scholarship.docs.map((required) => {
    const candidate = [...files]
      .filter((file) => fileMatchesDoc(file, required))
      .sort((a, b) => {
        const exactA = a.docType === required.name ? 1 : 0;
        const exactB = b.docType === required.name ? 1 : 0;
        return exactB - exactA || b.added - a.added;
      })[0];
    return {
      id: makeId(),
      name: required.name,
      cats: required.cats,
      fileId: candidate?.id ?? "",
    };
  });
  return {
    id: makeId(),
    sid: scholarship.id,
    status: "준비중",
    memo: "",
    deadline: scholarship.deadline ?? "",
    docs,
  };
}

export function checklistText(
  title: string,
  deadline: string,
  rows: readonly { readonly name: string; readonly fileName: string | null }[],
): string {
  const head = `[${title}] 제출 서류 체크리스트${deadline ? ` (마감 ${deadline})` : ""}`;
  const lines = rows.map(
    (row) => `${row.fileName ? "☑" : "☐"} ${row.name}${row.fileName ? ` — ${row.fileName}` : ""}`,
  );
  return [head, ...lines].join("\n");
}

/** 구글 캘린더 일정 추가 링크(로그인·OAuth 없이 구글 캘린더 화면을 미리 채워 연다). 종일 일정 하루. */
export function googleCalendarUrl(title: string, date: string, details: string): string | null {
  return googleCalendarLink({ title: `[마감] ${title}`, start: date, end: null, description: details, url: null });
}

// ── 저장된 상태 읽기 ────────────────────────────────────────────────────────

export type ManagerState = {
  readonly profile: ManagerProfile;
  readonly cats: readonly DocCategory[];
  readonly custom: readonly Scholarship[];
  readonly prepared: readonly Prepared[];
  /** 이미 받은 장학금 id. 추천·보고서에서 뺀다. */
  readonly received: readonly string[];
  /** 내가 캘린더에 넣은 일정과 메모 */
  readonly entries: readonly CalendarEntry[];
};

export const DEFAULT_STATE: ManagerState = {
  profile: DEFAULT_PROFILE,
  cats: DEFAULT_CATEGORIES,
  custom: [],
  prepared: [],
  received: [],
  entries: [],
};

/** 받은 장학금 목록의 최대 길이와 id 길이(저장 크기를 묶어 둔다) */
export const RECEIVED_MAX = 200;
const RECEIVED_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
/** 미래잡끼 유형Ⅱ는 등급마다 한 번씩 받아서 여기에 두지 않고 받은 등급(profile.type2Received)으로만 적는다 */
const GRADED_ID = /^mj2(__|$)/;

/** 받은 장학금 id 목록을 검사한다. 형식이 틀린 값과 중복은 버린다. */
export function parseReceived(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === "string" && RECEIVED_ID_PATTERN.test(item) && !GRADED_ID.test(item)) seen.add(item);
    if (seen.size >= RECEIVED_MAX) break;
  }
  return [...seen];
}

// ── 내 캘린더(직접 넣은 일정·메모) ─────────────────────────────────────────

/**
 * 캘린더에 직접 넣은 일정이나 메모. 장학금 카드의 "캘린더에 넣기", 달력 날짜의 "메모 추가"로 만든다.
 * ref는 무엇에서 왔는지 적어 같은 장학금을 두 번 넣지 않게 한다(예: sch:nat1, sched:<일정 id>).
 */
export type GoogleSyncState = "synced" | "pending_upsert" | "pending_delete" | "off";

export type CalendarEntry = {
  readonly id: string;
  /** 날짜(시작일) YYYY-MM-DD, 한국 시간 */
  readonly date: string;
  /** 끝나는 날 YYYY-MM-DD(포함). 하루짜리면 null */
  readonly end: string | null;
  readonly title: string;
  readonly memo: string;
  readonly url: string | null;
  readonly ref: string | null;
  /** 알림 일수(0~60). 미지정이면 기본 [7, 3, 1]. */
  readonly reminderDays?: readonly number[];
  /** 연동된 Google Calendar 이벤트 id */
  readonly googleEventId?: string | null;
  /** Google Calendar 동기화 상태. off는 학생이 구글에는 넣지 않겠다고 한 것이라 한꺼번에 보낼 때도 뺀다 */
  readonly googleSync?: GoogleSyncState | null;
  /** 구글 삭제 동기화 대기 중인 논리 삭제 항목 */
  readonly deleted?: boolean;
};

export const ENTRY_MAX = 300;
export const ENTRY_TITLE_MAX = 80;
export const ENTRY_MEMO_MAX = 500;
const ENTRY_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const ENTRY_REF_PATTERN = /^[a-z]+:[A-Za-z0-9_.:-]{1,80}$/;
const ENTRY_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SYNC_STATES: readonly GoogleSyncState[] = ["synced", "pending_upsert", "pending_delete", "off"];

function validDate(value: unknown): value is string {
  return typeof value === "string" && ENTRY_DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

/** 저장된 일정 하나를 검사한다. 날짜가 틀리거나 제목·메모가 모두 비면 null */
export function parseEntry(raw: unknown): CalendarEntry | null {
  if (!isRecord(raw)) return null;
  const id = raw["id"];
  if (typeof id !== "string" || !ENTRY_ID_PATTERN.test(id) || !validDate(raw["date"])) return null;
  const date = raw["date"];
  const title = str(raw["title"]).trim().slice(0, ENTRY_TITLE_MAX);
  const memo = str(raw["memo"]).trim().slice(0, ENTRY_MEMO_MAX);
  if (!title && !memo) return null;
  const end = validDate(raw["end"]) && raw["end"] > date ? raw["end"] : null;
  const url = str(raw["url"]).trim();
  const ref = str(raw["ref"]);
  const reminderRaw = raw["reminderDays"];
  const reminderDays = Array.isArray(reminderRaw)
    ? normalizeReminderDays(reminderRaw.filter((item): item is number => typeof item === "number"))
    : undefined;
  const googleEventIdRaw = typeof raw["googleEventId"] === "string" ? raw["googleEventId"].trim() : "";
  const googleSyncRaw = raw["googleSync"];
  const googleSync =
    typeof googleSyncRaw === "string" && (SYNC_STATES as readonly string[]).includes(googleSyncRaw)
      ? (googleSyncRaw as GoogleSyncState)
      : undefined;
  const deleted = raw["deleted"] === true ? true : undefined;
  return {
    id,
    date,
    end,
    title,
    memo,
    url: /^https?:\/\/\S+$/i.test(url) ? url.slice(0, 500) : null,
    ref: ENTRY_REF_PATTERN.test(ref) ? ref : null,
    ...(reminderDays !== undefined ? { reminderDays } : {}),
    ...(googleEventIdRaw && googleEventIdRaw.length <= 160 ? { googleEventId: googleEventIdRaw } : {}),
    ...(googleSync ? { googleSync } : {}),
    ...(deleted ? { deleted } : {}),
  };
}

/** 삭제 대기 항목을 제외한 활성 일정 목록. */
export function activeEntries(entries: readonly CalendarEntry[]): CalendarEntry[] {
  return entries.filter((entry) => entry.deleted !== true);
}

/** 같은 장학금의 같은 회차 일정인지 견줄 때 쓰는 이름. 두 기기나 계정을 합칠 때 겹친 것을 고른다 */
export function entryRound(entry: Pick<CalendarEntry, "ref" | "date">): string {
  return `${entry.ref} ${applyTerm(entry.date)}`;
}

/** 달력의 공고에서 넣은 일정의 이름표 */
export function scheduleRef(scheduleId: string): string {
  return `sched:${scheduleId}`.slice(0, 86);
}

/**
 * 같은 장학금을 가리키는 이름표를 모두 준다. 장학금 카드에서 넣은 것(sch:)과 달력의 공고에서 넣은 것(sched:)은 하나다.
 * 한쪽만 보면 같은 마감이 달력에 두 번 들어간다.
 */
export function linkedRefs(ref: string | null | undefined, catalog: readonly Scholarship[]): readonly string[] {
  if (!ref) return [];
  const refsOf = (card: Scholarship): string[] => [`sch:${card.id}`, ...(card.scheduleIds ?? []).map(scheduleRef)];
  const card = catalog.find((item) => refsOf(item).includes(ref));
  return card ? refsOf(card) : [ref];
}

/** 이 장학금·공고로 이미 넣은 일정. 지난 회차에 넣어 이미 지나간 일정은 새 회차를 넣는 데 방해하지 않는다 */
export function findLinkedEntry(
  entries: readonly CalendarEntry[],
  ref: string | null | undefined,
  catalog: readonly Scholarship[],
  nowMs: number = Date.now(),
): CalendarEntry | null {
  const refs = linkedRefs(ref, catalog);
  const today = kstDateStr(nowMs);
  return entries.find((entry) => entry.deleted !== true && entry.ref !== null && refs.includes(entry.ref) && (entry.end ?? entry.date) >= today) ?? null;
}

/** 저장된 일정 목록. 틀린 값과 같은 id는 버리고 날짜순으로 둔다. */
export function parseEntries(raw: unknown): CalendarEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const entries: CalendarEntry[] = [];
  for (const item of raw) {
    const entry = parseEntry(item);
    if (!entry || seen.has(entry.id)) continue;
    seen.add(entry.id);
    entries.push(entry);
    if (entries.length >= ENTRY_MAX) break;
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

/**
 * 장학금을 캘린더에 넣을 때 기본값: 마감일이 남았으면 그날, 없으면 null(사용자가 날짜를 고른다).
 * 마감이 지났으면 지난 날짜를 넣지 않고 "다음 공고 확인"으로 바꾼다. 신청하는 달을 아는 장학금만 그 2주 전을 채운다.
 */
export function entryDraftFor(scholarship: Scholarship, nowMs: number = Date.now()): {
  readonly title: string;
  readonly date: string | null;
  readonly memo: string;
  readonly url: string | null;
  readonly ref: string;
  readonly reminderDays: readonly number[];
} {
  if ((daysUntil(scholarship.deadline, nowMs, scholarship.deadlineTime) ?? 0) < 0) {
    return {
      title: `${scholarship.name} 다음 공고 확인`,
      date: nextNoticeCheck(scholarship.applyMonths ?? [], nowMs),
      memo: scholarship.nextCycleHint ?? "",
      url: scholarship.sourceUrl,
      ref: `sch:${scholarship.id}`,
      reminderDays: [0],
    };
  }
  return {
    title: scholarship.deadline ? `${scholarship.name} 마감` : scholarship.name,
    date: scholarship.deadline,
    memo: [
      scholarship.deadlineTime ? `마감 시각: ${scholarship.deadlineTime} (한국 시간)` : "",
      scholarship.amount ? `금액: ${scholarship.amount}` : "",
      scholarship.period ? `기간: ${scholarship.period}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    url: scholarship.sourceUrl,
    ref: `sch:${scholarship.id}`,
    reminderDays: [7, 3, 1],
  };
}

/** 다음 신청 달이 시작하기 2주 전(그 전에 공고가 나온다). 신청하는 달을 모르면 null */
function nextNoticeCheck(months: readonly number[], nowMs: number): string | null {
  const today = kstDateStr(nowMs);
  const year = Number(today.slice(0, 4));
  return (
    [year, year + 1]
      .flatMap((y) => months.map((month) => new Date(Date.UTC(y, month - 1, 1) - 14 * 86_400_000).toISOString().slice(0, 10)))
      .sort()
      .find((day) => day > today) ?? null
  );
}

/** 공고에 적힌 대상 조건을 판정 규칙으로 바꾼다. 적히지 않은 조건은 넣지 않는다. */
function rulesFromTarget(target: CalendarScheduleItem["target"]): ScholarshipRules {
  return {
    ...(target.grades?.length ? { years: target.grades } : {}),
    ...(target.minSemester !== undefined ? { minSemesters: target.minSemester } : {}),
    ...(target.maxSemester !== undefined ? { maxSemesters: target.maxSemester } : {}),
    ...(target.majors?.length ? { majors: target.majors } : {}),
    ...(target.fields?.length ? { fields: target.fields } : {}),
    ...(target.requiresParttimeJob === true ? { requiresParttimeJob: true } : {}),
    ...(target.maxIncomeBand !== undefined ? { maxBracket: target.maxIncomeBand } : {}),
    ...(target.minGpa !== undefined ? { minGpa: target.minGpa } : {}),
    ...(target.gpaScale !== undefined ? { minGpaScale: target.gpaScale } : {}),
    ...(target.minCredits !== undefined ? { minCredits: target.minCredits } : {}),
    ...(target.regions?.length ? { regions: target.regions } : {}),
    ...(target.needAny?.length ? { needAny: target.needAny } : {}),
  };
}

/** 공고에 적힌 학자금 지원구간 이름: 가(1~3) · 나(4~6) · 다(7~8) · 라(9) */
const BRACKET_LETTERS: Readonly<Record<string, number>> = { 가: 3, 나: 6, 다: 8, 라: 9 };

/**
 * 검수한 공고의 자격 문장에서 소득·성적 기준을 읽는다. 조건 칸(target)에 옮긴 값이 있으면 그 값이 먼저다.
 * 문장에는 있는데 칸에 없던 조건 때문에, 대상이 아닌 학생에게 '적합도 중'을 준 적이 있다(2026-12-24 운영에서 확인).
 * 우대·우선·제외 문장과 "또는"으로 다른 길을 열어 둔 문장은 읽지 않는다. 받을 수 있는 학생을 빼는 쪽이 더 나쁘다.
 */
export function rulesFromEligibility(
  lines: readonly string[],
  target: CalendarScheduleItem["target"],
): Pick<ScholarshipRules, "maxBracket" | "minPercentile" | "averageGpa"> {
  const out: { -readonly [K in "maxBracket" | "minPercentile" | "averageGpa"]?: ScholarshipRules[K] } = {};
  for (const line of lines) {
    if (/우대|우선|가점|제외|또는/.test(line)) continue;
    const bracket = line.match(/(?:지원\s*구간|소득)[^0-9가나다라]*(?:([가나다라])\s*구간|(\d{1,2})\s*(?:구간|분위))['"’”]?\s*이하/);
    if (bracket && target.maxIncomeBand === undefined) {
      const value = bracket[1] ? BRACKET_LETTERS[bracket[1]] : Number(bracket[2]);
      if (value !== undefined && value <= 10) out.maxBracket = value;
    }
    const average = line.match(/(?:직전|최근)\s*(\d)\s*개?\s*학기\D*평[점균]\D*?(\d(?:\.\d+)?)\s*(?:\/\s*4\.[35]\s*)?이상/);
    const scale = line.match(/\/\s*(4\.[35])|(4\.[35])\s*만점/);
    if (average && scale && Number(average[1]) > 1) {
      out.averageGpa = { semesters: Number(average[1]), min: Number(average[2]), scale: (scale[1] ?? scale[2]) as GpaScale };
    }
    const percentile = line.match(/직전\s*(?:정규\s*)?학기[^0-9]*백분위\s*(\d{2,3})\s*점/);
    // 80점을 넘는 기준은 평점만으로 확실히 판정할 수 없어 읽지 않는다
    if (percentile && target.minGpa === undefined && Number(percentile[1]) <= 80) {
      out.minPercentile = { base: Number(percentile[1]), lowIncome: Number(percentile[1]) };
    }
  }
  return out;
}

/**
 * 장학팀이 대표 카드에 직접 연결해 승인한 공고(catalogKey)의 내용을 카드에 덮어쓴다.
 * 공고에 적힌 것만 바꾸고 나머지는 카드의 공식 기준을 그대로 쓴다. 이름으로 짐작해 이은 공고에는 쓰지 않는다.
 */
function withNoticeDetails(card: Scholarship, item: CalendarScheduleItem): Scholarship {
  const notice = rulesFromTarget(item.target);
  const { minGpaRatio, minPercentile, minGpa, minGpaScale, minCredits, minCreditsByGrade, ...rest } = card.rules;
  const rules: ScholarshipRules = {
    ...rest,
    // 같은 조건의 옛 기준과 새 기준이 함께 남지 않게 성적과 이수학점은 통째로 바꾼다
    ...(notice.minGpa === undefined ? { minGpaRatio, minPercentile, minGpa, minGpaScale } : {}),
    ...(notice.minCredits === undefined ? { minCredits, minCreditsByGrade } : {}),
    ...notice,
  };
  return {
    ...card,
    rules: Object.fromEntries(Object.entries(rules).filter(([, value]) => value !== undefined)),
    ...(item.amount ? { amount: item.amount } : {}),
    ...(item.requiredDocuments?.length ? { docs: item.requiredDocuments.map((name) => doc(name)) } : {}),
    ...(item.eligibility?.length ? { eligibilityLines: item.eligibility } : {}),
    ...(item.howToApply ? { howToApply: item.howToApply } : {}),
  };
}

/**
 * 공고 글이 휴학생·졸업예정자를 뺀다고 적었는지 본다. 적혀 있을 때만 제외하고, 말이 없으면 확인으로 남긴다.
 * 예전에는 모든 공고에 "재학생만"을 붙여, 휴학증명서를 받는 장학금까지 휴학생에게 숨겼다(2026-12-23 운영에서 확인).
 */
function statusRuleOf(item: CalendarScheduleItem): Pick<ScholarshipRules, "status" | "askStatus"> {
  const lines = [...(item.eligibility ?? []), item.target.note ?? ""];
  const excluded = (who: RegExp): boolean => lines.some((line) => who.test(line) && /제외|불가|안 돼|받을 수 없/.test(line));
  const ask: AcademicStatus[] = [];
  if (!excluded(/휴학/)) ask.push("휴학");
  if (!excluded(/졸업\s*예정/)) ask.push("졸업예정");
  return { status: ["재학"], ...(ask.length > 0 ? { askStatus: ask } : {}) };
}

/** 서버에서 검수 완료된 일정(CalendarScheduleItem)을 추천 탐색용 Scholarship으로 바꾼다. */
export function scheduleToScholarship(item: CalendarScheduleItem): Scholarship {
  const deadline = item.endsAt ? item.endsAt.slice(0, 10) : null;
  const timeMatch = item.endsAt?.match(/T(\d{2}:\d{2})/);
  const startLabel = item.startsAt ? item.startsAt.slice(0, 10) : "";
  const endLabel = item.endsAt ? item.endsAt.slice(0, 10) : "";
  const period =
    startLabel && endLabel
      ? `${startLabel} ~ ${endLabel}${timeMatch?.[1] ? ` ${timeMatch[1]}` : ""}`
      : endLabel
        ? `${endLabel}까지`
        : startLabel
          ? `${startLabel}부터`
          : item.recurringLabel ?? "공지 원문 확인";
  const { target } = item;
  const structuredCount = [
    target.grades?.length,
    target.minSemester !== undefined,
    target.maxSemester !== undefined,
    target.majors?.length,
    target.fields?.length,
    target.requiresParttimeJob === true,
    target.maxIncomeBand !== undefined,
    target.minGpa !== undefined,
    target.minCredits !== undefined,
    target.regions?.length,
    target.needAny?.length,
  ].filter(Boolean).length;
  // 글로 적힌 자격이 규칙보다 많거나, 규칙 칸에 못 넣은 조건(note)이 있으면 앱이 아직 판정하지 못하는 조건이 남아 있다
  const criteriaKnown = structuredCount > 0 && (item.eligibility?.length ?? 0) <= structuredCount && !target.note?.trim();
  return {
    id: `sched_${item.id}`,
    scheduleIds: [item.id],
    // 재단 장학금도 저장할 때는 scholarship이라, 판정 AI가 공고문을 보고 학교 밖 장학금이라고 한 것은 교외로 보여 준다
    kind:
      (item.kind === "scholarship" && item.aiCheck?.scope?.choice !== "교외") || item.kind === "extracurricular" ? "교내" : "교외",
    org: item.sourceLabel || "검수 완료 공지",
    name: item.title,
    amount: item.amount ?? "공고 원문 확인",
    period,
    deadline: deadline && /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null,
    deadlineTime: timeMatch?.[1] ?? null,
    recurring: item.kind === "national_scholarship" ? "semester" : "once",
    verifiedNotice: true,
    desc: item.summary,
    sourceUrl: item.sourceUrl,
    sourceLabel: item.sourceLabel || "공식 공지 원문",
    generic: false,
    ...(target.note?.trim() ? { confirm: target.note.trim() } : {}),
    rules: {
      ...statusRuleOf(item),
      ...rulesFromEligibility(item.eligibility ?? [], target),
      ...rulesFromTarget(target),
      ...(criteriaKnown ? {} : { unverifiedCriteria: true }),
    },
    docs: (item.requiredDocuments ?? []).map((name) => doc(name)),
    ...(item.eligibility?.length ? { eligibilityLines: item.eligibility } : {}),
    ...(item.howToApply ? { howToApply: item.howToApply } : {}),
  };
}

const CATALOG_TO_SCHEDULE_ID: Readonly<Record<string, string>> = {
  nat1: "kosaf-national-2027-1",
  natwork: "kosaf-work-2027-1",
  mj1: "kgu-miraejobkki-1-2026-2",
  mj2: "kgu-miraejobkki-2-2026-2",
};

/**
 * 대표 카드와 이어지지 않은(catalogKey가 빈) 국가장학금 공고의 짝. 잇지 않으면 같은 장학금이 두 장 뜨고,
 * 공고 쪽 카드는 소득만 보고 '상'이 된다(2026-12-22 운영에서 확인).
 */
const NATIONAL_NOTICE_TITLES: readonly (readonly [string, RegExp])[] = [
  ["natwork", /국가근로/],
  ["nat3", /다자녀/],
  ["natbest", /국가우수|인문100년/],
  ["nat1", /국가장학금/],
];

function catalogKeyOf(item: CalendarScheduleItem): string | null {
  if (item.catalogKey) return item.catalogKey;
  if (item.kind !== "national_scholarship") return null;
  return NATIONAL_NOTICE_TITLES.find(([, title]) => title.test(item.title))?.[0] ?? null;
}

/** 공고가 장학금 목록의 어느 카드인지 후보를 돌려준다(앞의 것이 먼저). 세금·장려금은 목록에 없어 비어 있다. */
export function scheduleCardIds(item: CalendarScheduleItem): readonly string[] {
  if (item.kind === "tax") return [];
  const key = catalogKeyOf(item) ?? Object.keys(CATALOG_TO_SCHEDULE_ID).find((id) => CATALOG_TO_SCHEDULE_ID[id] === item.id);
  return [...(key ? [key] : []), `sched_${item.id}`];
}

function scheduleSortStamp(item: CalendarScheduleItem): number {
  return Date.parse(item.verifiedAt ?? item.updatedAt ?? item.endsAt ?? item.startsAt ?? "") || 0;
}

/** 기본 카탈로그와 서버 검수 완료 일정을 합친다(catalogKey 우선, 없으면 고정 ID 매핑으로 중복 카드 방지). */
export function mergeCatalogWithSchedules(
  catalog: readonly Scholarship[],
  schedules: readonly CalendarScheduleItem[],
): Scholarship[] {
  const byScheduleId = new Map(schedules.map((item) => [item.id, item]));
  const byCatalogKey = new Map<string, CalendarScheduleItem[]>();
  for (const sched of schedules) {
    const key = catalogKeyOf(sched);
    if (key) {
      const bucket = byCatalogKey.get(key) ?? [];
      bucket.push(sched);
      byCatalogKey.set(key, bucket);
    }
  }
  const consumed = new Set<string>();
  const merged = catalog.map((item) => {
    const keyMatches = byCatalogKey.get(item.id);
    let match: CalendarScheduleItem | undefined;
    if (keyMatches && keyMatches.length > 0) {
      for (const candidate of keyMatches) consumed.add(candidate.id);
      match = [...keyMatches].sort((a, b) => scheduleSortStamp(b) - scheduleSortStamp(a))[0];
    } else {
      const mappedId = CATALOG_TO_SCHEDULE_ID[item.id];
      match = mappedId ? byScheduleId.get(mappedId) : undefined;
      if (match) consumed.add(match.id);
    }
    if (!match) return item;
    const deadline = match.endsAt ? match.endsAt.slice(0, 10) : item.deadline;
    const timeMatch = match.endsAt?.match(/T(\d{2}:\d{2})/);
    const nextPeriod =
      match.startsAt || match.endsAt
        ? formatKstPeriod(match.startsAt, match.endsAt, match.recurringLabel)
        : item.period;
    return {
      ...(match.catalogKey ? withNoticeDetails(item, match) : item),
      period: nextPeriod,
      deadline: deadline && /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : item.deadline,
      deadlineTime: timeMatch?.[1] ?? item.deadlineTime ?? null,
      sourceUrl: match.sourceUrl || item.sourceUrl,
      verifiedNotice: true,
      scheduleIds: keyMatches && keyMatches.length > 0 ? keyMatches.map((notice) => notice.id) : [match.id],
    };
  });
  const extras = schedules
    .filter((item) => !consumed.has(item.id) && item.kind !== "tax")
    .map(scheduleToScholarship);
  return [...merged, ...extras];
}

export type UrgentDeadline = {
  readonly key: string;
  readonly title: string;
  readonly deadline: string;
  readonly deadlineTime: string | null;
  readonly daysLeft: number;
  readonly label: string;
  readonly source: "scholarship" | "entry";
  readonly scholarship?: Scholarship;
  readonly entry?: CalendarEntry;
};

/** 7일 안에 끝나는 미제출·미수령 마감 임박 항목을 가까운 순으로 추출한다. */
export function urgentDeadlines(options: {
  readonly evaluations: readonly Evaluation[];
  readonly prepared: readonly Prepared[];
  readonly entries: readonly CalendarEntry[];
  readonly nowMs: number;
  readonly withinDays?: number;
  /** 이미 받은 장학금까지 든 전체 목록. 받은 장학금을 달력에 넣어 두었어도 재촉하지 않는다 */
  readonly catalog: readonly Scholarship[];
}): UrgentDeadline[] {
  const within = options.withinDays ?? 7;
  const boxes = new Map(options.prepared.map((item) => [item.sid, item]));
  const out: UrgentDeadline[] = [];
  /** 달력에 넣어 두었어도 따로 올리지 않을 날: 위에 이미 올린 마감과 같은 날이거나, 이미 냈거나 받았거나 지난 신청의 것이다 */
  const settled = new Map<string, (day: string) => boolean>();
  const settle = (card: Scholarship, covers: (day: string) => boolean): void => linkedRefs(`sch:${card.id}`, options.catalog).forEach((ref) => settled.set(ref, covers));
  /** 끝난 신청. 마감 뒤로 넣어 둔 "다음 공고 확인"은 다음 신청의 일이라 그대로 알린다 */
  const over = (card: Scholarship) => (day: string): boolean => !card.deadline || day <= card.deadline;
  const listed = new Set(options.evaluations.map((ev) => ev.scholarship.id));
  options.catalog.filter((card) => !listed.has(card.id)).forEach((card) => settle(card, over(card)));

  for (const ev of options.evaluations) {
    const item = ev.scholarship;
    const days = daysUntil(item.deadline, options.nowMs, item.deadlineTime);
    const box = boxes.get(item.id);
    if (isSubmitted(box, item)) {
      settle(item, over(item));
      continue;
    }
    // 마감일이 없는 장학금에 학생이 적은 마감일과, 공고와 다르게 고친 마감일. 할 일에도 따로 나온다
    // 공고보다 늦은 날은 공고가 당겨진 것일 수 있다. 이미 끝난 신청을 남았다고 알리지 않게 뺀다
    const boxDays = box && (!item.deadline || box.deadline < item.deadline) ? daysUntil(box.deadline || null, options.nowMs) : null;
    if (box && boxDays !== null && boxDays >= 0 && boxDays <= within) {
      out.push({
        key: `prep:${box.id}`,
        title: item.name,
        deadline: box.deadline,
        deadlineTime: null,
        daysLeft: boxDays,
        label: boxDays === 0 ? "오늘 마감" : `${boxDays}일 남음`,
        source: "scholarship",
        scholarship: item,
      });
    }
    if (days !== null && days < 0) {
      settle(item, over(item));
      continue;
    }
    if (!ev.eligible && !box) continue;
    if (days === null || days > within || !item.deadline) continue;
    settle(item, (day) => day === item.deadline);
    out.push({
      key: `sch:${item.id}`,
      title: item.name,
      deadline: item.deadline,
      deadlineTime: item.deadlineTime ?? null,
      daysLeft: days,
      label: days === 0 ? "오늘 마감" : `${days}일 남음`,
      source: "scholarship",
      scholarship: item,
    });
  }

  for (const entry of activeEntries(options.entries)) {
    const targetDate = entry.end ?? entry.date;
    if (entry.ref && settled.get(entry.ref)?.(targetDate)) continue;
    const days = daysUntil(targetDate, options.nowMs);
    if (days === null || days < 0 || days > within) continue;
    out.push({
      key: `entry:${entry.id}`,
      title: entry.title || entry.memo.split("\n")[0]?.slice(0, 30) || "일정",
      deadline: targetDate,
      deadlineTime: null,
      daysLeft: days,
      label: days === 0 ? "오늘 마감" : `${days}일 남음`,
      source: "entry",
      entry,
    });
  }

  return out.sort((a, b) => a.daysLeft - b.daysLeft || a.deadline.localeCompare(b.deadline));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : fallback;
}

function bool(value: unknown): boolean {
  return value === true;
}

function oneOf<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === "string" && (options as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** 출생연도("2004")로부터 현재 한국 연도 기준 참고 나이를 계산한다. 없거나 범위 밖이면 null. */
export function ageFromBirthYear(birthYear: string, nowMs: number = Date.now()): number | null {
  const trimmed = birthYear.trim();
  if (!/^\d{4}$/.test(trimmed)) return null;
  const born = Number(trimmed);
  const currentYear = new Date(nowMs + 9 * 3_600_000).getUTCFullYear();
  const age = currentYear - born;
  return age >= 14 && age <= 70 ? age : null;
}

/** 출생연도 기준 가능한 만 나이 범위([생일 전, 생일 후]). 예: 2026년 기준 2004년생 -> [21, 22]. */
export function ageRangeFromBirthYear(
  birthYear: string,
  nowMs: number = Date.now(),
): readonly [number, number] | null {
  const age = ageFromBirthYear(birthYear, nowMs);
  if (age === null) return null;
  return [age - 1, age];
}

/** 목록표의 같은 자격증인지. "컴활 1급"과 "컴퓨터활용능력 1급"은 같다 */
function sameCertificate(a: string, b: string): boolean {
  return a.trim() === b.trim() || (findCertificate(a)?.label ?? a) === (findCertificate(b)?.label ?? b);
}

/** 이미 넣은 자격증인지. 줄임말로 적었어도 같은 것으로 본다 */
export function hasCertificate(profile: ManagerProfile, name: string): boolean {
  return profile.certs.some((mine) => sameCertificate(mine, name));
}

/** 내 자격증에 더한다. 내 정보, 서류함, 전공 자격증 안내가 모두 이것으로 넣어 한 곳에 모인다. 이미 있으면 그대로 */
export function withCertificate(profile: ManagerProfile, name: string): Partial<ManagerProfile> {
  const typed = name.trim().slice(0, 80);
  if (!typed) return {};
  if (hasCertificate(profile, typed)) return profile.hasCert ? {} : { hasCert: true };
  if (profile.certs.length >= CERTS_MAX) return {};
  return { certs: [...profile.certs, findCertificate(typed)?.label ?? typed], hasCert: true };
}

/** 내 자격증에서 뺀다. 마지막 하나를 빼면 "자격증이 있어요"도 끈다 */
export function withoutCertificate(profile: ManagerProfile, name: string): Partial<ManagerProfile> {
  const certs = profile.certs.filter((mine) => !sameCertificate(mine, name));
  return { certs, ...(certs.length === 0 ? { hasCert: false } : {}) };
}

/** 학과·입학년도를 알 때 어학 지급표의 계열 그룹. 모르면 빈 값 */
function langGroupFor(major: string, admissionYear: string): string {
  const dept = findKguDepartment(major);
  return (dept && inferLangGroupForDepartment(dept, admissionYear)) ?? "";
}

/**
 * 학과를 바꿀 때 같이 바뀌는 값(단과대·계열·캠퍼스·어학 그룹).
 * 시작 질문, 내 정보, 인턴·취업이 모두 이 함수를 쓴다. 한 곳이라도 빠지면 그 화면으로 들어온 학생은 토익을 넣어도 0원이 된다.
 */
export function withMajor(profile: ManagerProfile, major: string): Partial<ManagerProfile> {
  const dept = findKguDepartment(major);
  const before = findKguDepartment(profile.major);
  // 학생이 직접 고른 값은 두고, 전 학과에서 저절로 들어간 값만 새 학과 것으로 바꾼다
  const autoField = before !== null && profile.field === before.field;
  const autoCampus = !profile.campus || profile.campus === before?.campus;
  return {
    major,
    college: dept?.college ?? "",
    ...(dept?.field ? { field: dept.field } : autoField ? { field: "" } : {}),
    ...(autoCampus ? { campus: dept?.campus ?? "" } : {}),
    ...(dept ? { langGroup: langGroupFor(major, profile.admissionYear) } : {}),
  };
}

/** 입학년도를 바꿀 때 같이 바뀌는 값. 어학 지급표가 학번마다 다르다 */
export function withAdmissionYear(profile: ManagerProfile, admissionYear: string): Partial<ManagerProfile> {
  return { admissionYear, langGroup: langGroupFor(profile.major, admissionYear) };
}

export function parseProfile(raw: unknown): ManagerProfile {
  const record = isRecord(raw) ? raw : {};
  const base = DEFAULT_PROFILE;
  const major = str(record["major"]);
  const matchedDept = findKguDepartment(major);
  const admissionYear = /^\d{4}$/.test(str(record["admissionYear"])) ? str(record["admissionYear"]) : "";
  const certs = [...new Set(strings(record["certs"]).map((name) => name.trim().slice(0, 80)).filter(Boolean))].slice(0, CERTS_MAX);
  const langScores = parseLangScores(record["langScores"]);
  const term = (value: unknown): string => (/^\d{4}-[12]$/.test(str(value)) ? str(value) : "");
  return settleProfile({
    school: str(record["school"], base.school),
    college: matchedDept?.college || str(record["college"]).trim().slice(0, 60),
    major,
    doubleMajor: bool(record["doubleMajor"]),
    major2: bool(record["doubleMajor"]) ? str(record["major2"]).trim().slice(0, 60) : "",
    field: matchedDept?.field || str(record["field"]),
    year: str(record["year"]),
    semesters: str(record["semesters"]),
    status: oneOf(record["status"], STATUSES, "재학"),
    firstSem: bool(record["firstSem"]),
    gpa: str(record["gpa"]),
    gpaMax: oneOf(record["gpaMax"], GPA_SCALES, "4.5"),
    credits: str(record["credits"]),
    gradesTerm: term(record["gradesTerm"]),
    standingTerm: term(record["standingTerm"]),
    volunteer: str(record["volunteer"]),
    // 이름만 있고 표시가 없는 예전 값은 "있어요"로 읽는다. 학생이 끈 것(false)은 그대로 둔다
    hasCert: record["hasCert"] === undefined ? certs.length > 0 : bool(record["hasCert"]),
    hasLang: record["hasLang"] === undefined ? langScores.length > 0 : bool(record["hasLang"]),
    admissionYear,
    birthYear: (() => {
      const y = str(record["birthYear"]).trim();
      if (!/^\d{4}$/.test(y)) return "";
      const n = Number(y);
      return n >= 1960 && n <= 2015 ? y : "";
    })(),
    certs,
    langScores,
    // 시작 질문으로 학과만 넣은 학생은 비어 있다. 학과와 학번으로 채운다
    langGroup: oneOf(record["langGroup"], LANG_GROUPS, "") || langGroupFor(major, admissionYear),
    kguPoints: str(record["kguPoints"]).replace(/\D/g, "").slice(0, 5),
    type2Received: oneOf(record["type2Received"], ["", "A", "B", "C"] as const, ""),
    type1Used: [...new Set(strings(record["type1Used"]).map((name) => name.trim().slice(0, 80)).filter(Boolean))].slice(0, CERTS_MAX + LANG_SCORES_MAX),
    type1Latest: Array.isArray(record["type1Latest"]) ? strings(record["type1Latest"]).slice(0, CERTS_MAX + LANG_SCORES_MAX) : null,
    realName: str(record["realName"]).trim().slice(0, 30),
    studentId: str(record["studentId"]).replace(/\D/g, "").slice(0, 12),
    phone: str(record["phone"]).replace(/[^0-9-]/g, "").slice(0, 15),
    campus: oneOf(record["campus"], ["", ...CAMPUSES] as const, ""),
    aiExplainConsent: oneOf(
      record["aiExplainConsent"],
      ["", "with_profile", "notice_only"] as const,
      "",
    ),
    // 예전에는 체크 하나였다. 꺼져 있던 것은 "없다"가 아니라 아직 묻지 않은 것이다
    partTime: oneOf(record["partTime"], ["", "yes", "no"] as const, record["hasJob"] === true ? "yes" : ""),
    bracket: str(record["bracket"]),
    region: oneOf(record["region"], REGIONS, ""),
    children: str(record["children"]),
    basic: bool(record["basic"]),
    nearPoor: bool(record["nearPoor"]),
    disabled: bool(record["disabled"]),
    veteran: bool(record["veteran"]),
    singleParent: bool(record["singleParent"]),
    sibling: bool(record["sibling"]),
    plan: parsePlan(record["plan"]),
  });
}

function parseLangScores(raw: unknown): LangScore[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((item): LangScore[] => {
      if (!isRecord(item)) return [];
      const test = str(item["test"]).trim().slice(0, 40);
      const score = str(item["score"]).trim().slice(0, 20);
      return test && score ? [{ test, score }] : [];
    })
    .slice(0, LANG_SCORES_MAX);
}

function parseCustom(raw: unknown): Scholarship | null {
  if (!isRecord(raw)) return null;
  const id = str(raw["id"]);
  const name = str(raw["name"]).trim();
  if (!id.startsWith("c_") || !name) return null;
  const rulesRaw = isRecord(raw["rules"]) ? raw["rules"] : {};
  // 학생이 적지 않은 조건은 만들지 않는다. 예전에는 "재학생만"을 붙여 휴학생이 직접 넣은 것까지 탈락했다
  const rules: { -readonly [K in keyof ScholarshipRules]: ScholarshipRules[K] } = {};
  for (const key of ["minGpa", "maxBracket", "minCredits"] as const) {
    const value = rulesRaw[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      rules[key] = value;
    }
  }
  const docs = Array.isArray(raw["docs"])
    ? raw["docs"].flatMap((item): RequiredDoc[] => {
        if (!isRecord(item)) return [];
        const docName = str(item["name"]).trim();
        const cats = strings(item["cats"]);
        return docName ? [{ name: docName, cats: cats.length > 0 ? cats : [categoryForDocName(docName)] }] : [];
      })
    : [];
  const deadline = str(raw["deadline"]);
  const sourceUrl = str(raw["sourceUrl"]);
  return {
    id,
    kind: oneOf(raw["kind"], ["교내", "교외"] as const, "교내"),
    org: str(raw["org"], "-") || "-",
    name,
    amount: str(raw["amount"]),
    period: str(raw["period"]),
    deadline: /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null,
    desc: str(raw["desc"]),
    sourceUrl: /^https?:\/\/\S+$/i.test(sourceUrl) ? sourceUrl : null,
    sourceLabel: "직접 추가한 장학금",
    generic: false,
    custom: true,
    rules,
    docs,
  };
}

function parsePrepared(raw: unknown): Prepared | null {
  if (!isRecord(raw)) return null;
  const id = str(raw["id"]);
  const sid = str(raw["sid"]);
  if (!id || !sid) return null;
  const docs = Array.isArray(raw["docs"])
    ? raw["docs"].flatMap((item): PreparedDoc[] => {
        if (!isRecord(item)) return [];
        const docId = str(item["id"]);
        const name = str(item["name"]).trim();
        if (!docId || !name) return [];
        const cats = strings(item["cats"]);
        return [{
          id: docId,
          name,
          cats: cats.length > 0 ? cats : [categoryForDocName(name)],
          fileId: str(item["fileId"]),
        }];
      })
    : [];
  const deadline = str(raw["deadline"]);
  const sentTerm = str(raw["sentTerm"]);
  const statusBefore = PREP_STATUSES.find((status) => status === raw["statusBefore"]);
  return {
    id,
    sid,
    status: oneOf(raw["status"], PREP_STATUSES, "준비중"),
    memo: str(raw["memo"]),
    deadline: /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : "",
    docs,
    ...(/^\d{4}-[12]$/.test(sentTerm) ? { sentTerm } : {}),
    ...(statusBefore ? { statusBefore } : {}),
  };
}

/** 번호가 같은 것이 둘이면 앞의 것만 둔다. 하나를 고치거나 지울 때 둘 다 바뀌고, 화면에도 두 번 나온다 */
function uniqueById<T extends { readonly id: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter(({ id }) => !seen.has(id) && seen.add(id));
}

/** localStorage·백업 파일에서 읽은 값을 검사해 안전한 상태로 만든다. 모르는 값은 버린다. */
export function parseManagerState(raw: unknown): ManagerState {
  if (!isRecord(raw)) {
    return DEFAULT_STATE;
  }
  const extraCats = Array.isArray(raw["cats"])
    ? raw["cats"].flatMap((item): DocCategory[] => {
        if (!isRecord(item)) return [];
        const id = str(item["id"]);
        const name = str(item["name"]).trim();
        return id.startsWith("u_") && name ? [{ id, name }] : [];
      })
    : [];
  return {
    profile: parseProfile(raw["profile"]),
    cats: [...DEFAULT_CATEGORIES, ...extraCats],
    custom: Array.isArray(raw["custom"]) ? uniqueById(raw["custom"].flatMap((item) => parseCustom(item) ?? [])) : [],
    prepared: Array.isArray(raw["prepared"]) ? uniqueById(raw["prepared"].flatMap((item) => parsePrepared(item) ?? [])) : [],
    received: parseReceived(raw["received"]),
    entries: parseEntries(raw["entries"]),
  };
}

export function parseFileMeta(raw: unknown): VaultFileMeta | null {
  if (!isRecord(raw)) return null;
  const id = str(raw["id"]);
  const name = str(raw["name"]).trim();
  if (!id || !name) return null;
  const size = typeof raw["size"] === "number" && raw["size"] >= 0 ? raw["size"] : 0;
  const added = typeof raw["added"] === "number" ? raw["added"] : 0;
  const issued = str(raw["issued"]);
  return {
    id,
    name,
    size,
    type: str(raw["type"]),
    cat: str(raw["cat"], "etc") || "etc",
    docType: str(raw["docType"]),
    issued: /^\d{4}-\d{2}-\d{2}$/.test(issued) ? issued : "",
    added,
    certName: str(raw["certName"]),
    sample: bool(raw["sample"]),
  };
}

/** 교내 일정 캘린더의 학생 정보(학년·학기·소득분위·근로 여부)로 바꾼다. */
export function toCalendarProfile(profile: ManagerProfile): {
  grade: number | null;
  semesterCount: number | null;
  major: string;
  field: string;
  hasParttimeJob: boolean | null;
  incomeBand: number | null;
} {
  return {
    grade: num(profile.year),
    semesterCount: num(profile.semesters),
    major: profile.major,
    field: profile.field,
    hasParttimeJob: profile.partTime === "" ? null : profile.partTime === "yes",
    incomeBand: effectiveBracket(profile),
  };
}

export function formatSize(bytes: number): string {
  return bytes > 1_048_576
    ? `${(bytes / 1_048_576).toFixed(1)}MB`
    : `${Math.max(1, Math.round(bytes / 1024))}KB`;
}
