import { miraeJobkkiCertificates } from "@kgu/scholarship-data/certificates";
import { kguPlusScholarship } from "@kgu/scholarship-data/kgu-plus";
import { miraeJobkkiLanguage } from "@kgu/scholarship-data/language";
import { MIRAE_JOBKKI_TYPE1_NOTICE_URL } from "@kgu/scholarship-data/sources";

import { formatKstPeriod, SEED_SCHEDULES } from "../lib/calendar-engine.ts";
import { doc, type Scholarship } from "../lib/manager-engine.ts";

/**
 * 추천에 쓰는 장학금 목록.
 *
 * - 경기대 미래잡끼(유형Ⅰ·Ⅱ)는 packages/scholarship-data의 공지 원문 데이터(금액·등급·대상)와
 *   일정 캘린더의 검수 완료 일정(기간)을 그대로 쓴다.
 * - 국가장학금 Ⅰ유형·다자녀·국가근로는 한국장학재단 "지원대상" 화면의 기준을 그대로 옮겼다(2026-12-22 확인).
 * - 교내 장학금의 조건과 금액은 경기대 장학지원팀 "교내장학금" 화면, 신청 시기와 서류는 2026학년도 공지가 기준이다
 *   (2027-01-01 확인, docs/sources.md 14절). 그 화면이 "2023학년도 지급 기준"이라 올해 공고를 확인해야 해서
 *   generic: true로 둔다. 그러면 적합도 '상'이 되지 않는다.
 * - varies: true는 장학금 하나가 아니라 재단·지역마다 조건이 다른 유형이다. 적합도를 매기지 않는다.
 * - 확인한 원문과 날짜는 docs/sources.md 10절에 있다. 원문에 없는 기준(구간·평점)은 넣지 않는다.
 * - 2026-12-19 금액 보강("금액이나 날짜 다 안나오는거야"): 출처가 있는 값만 넣었다. 출처는 각 항목 위 주석.
 *   공지에 없는 값은 지어내지 않고 "공고 확인"으로 둔다(AGENTS.md 4-5 추측 금지).
 */

const KOSAF_URL = "https://www.kosaf.go.kr";
/** 한국장학재단 "지원대상" 화면. 심사 기준(학점·백분위·구간)이 적혀 있다 */
const KOSAF_TYPE1_URL = "https://www.kosaf.go.kr/ko/scholar.do?pg=scholarship05_12_01_01&tab=1";
const KOSAF_MULTICHILD_URL = "https://www.kosaf.go.kr/ko/scholar.do?pg=scholarship05_12_10";
/** 대통령과학·국가우수(이공계)·인문100년을 모아 둔 "국가우수 장학금" 안내 */
const KOSAF_MERIT_URL = "https://www.kosaf.go.kr/ko/scholar.do?pg=scholarship_submain03&naviParam=JH,04,00,00";
const KOSAF_WORK_URL = "https://www.kosaf.go.kr/ko/scholar.do?pg=scholarship05_04_01";
/** 경기대 장학지원팀 교내장학금 안내(선발 기준·지급액 표) */
const KGU_SCHOLARSHIP_URL = "https://www.kyonggi.ac.kr/scholarship/contents.do?key=3067";
/** 2026학년도 신청 공지. 신청 시기와 서류가 여기에 있다 */
const KGU_IMPROVE_NOTICE_URL = "https://www.kyonggi.ac.kr/scholarship/selectBbsNttView.do?key=8862&bbsNo=1073&nttNo=625492";
const KGU_FAMILY_NOTICE_URL = "https://www.kyonggi.ac.kr/scholarship/selectBbsNttView.do?key=8862&bbsNo=1073&nttNo=626253";
const KGU_VOLUNTEER_NOTICE_URL = "https://www.kyonggi.ac.kr/www/selectBbsNttView.do?key=7520&bbsNo=1073&nttNo=626367";
const MPVA_URL = "https://www.mpva.go.kr";

/**
 * 국가장학금 Ⅰ유형·다자녀 심사 기준: 직전학기 12학점, 백분위 80점(기초·차상위 70점). 신·편입생 첫 학기와 장애 학생은 면제.
 * 졸업·초과학기 학생은 이수학점을 보지 않는다(재단 지원대상 화면, 2026-12-30 확인).
 */
const NATIONAL_GRADE = {
  minCredits: 12,
  minPercentile: { base: 80, lowIncome: 70 },
  exemptFirst: true,
  exemptLastCredits: true,
} as const;
/** 받을 수 있는 횟수(4년제 8번, 5년제 10번)와 등록휴학. 같은 화면 */
const NATIONAL_LIMITS = {
  timesPerRegularTerm: true,
  leaveNote: "국가장학금을 받은 학기에 등록휴학했으면 복학한 첫 학기에는 받을 수 없어요",
} as const;
/** 재단 지원대상 화면: 재학생은 1차 신청이 원칙이고, 2차 신청은 재학 중 두 번까지만 구제한다 */
const NATIONAL_FIRST_ROUND = "재학생은 1차 신청이 원칙이에요. 2차에 신청하면 재학 중 두 번까지만 받아 줘요";
const NATIONAL_NEXT_ROUND =
  "재학생은 1차에 신청해야 해요. 1차는 보통 5~6월(2학기)과 11~12월(1학기)에 열려요. 2차에 신청하면 재학 중 두 번까지만 받아 줘요. 날짜는 한국장학재단 공지에서 확인해 주세요.";
const KGU_CONFIRM = "학교 안내가 2023학년도 기준이에요. 올해 장학공지에서 대상과 금액을 확인해 주세요";
/** 교내 장학금 이수학점: 1~3학년 17학점, 4학년부터 11학점 */
const KGU_CREDITS = { 1: 17, 2: 17, 3: 17, 4: 11, 5: 11, 6: 11 } as const;

function man(won: number): string {
  return `${won / 10_000}만`;
}

function seedPeriod(id: string): { period: string; deadline: string | null; deadlineTime: string | null } {
  const item = SEED_SCHEDULES.find((schedule) => schedule.id === id);
  if (!item) {
    return { period: "공고 확인", deadline: null, deadlineTime: null };
  }
  const timeMatch = item.endsAt?.match(/T(\d{2}:\d{2})/);
  return {
    period: formatKstPeriod(item.startsAt, item.endsAt, item.recurringLabel),
    deadline: item.endsAt ? item.endsAt.slice(0, 10) : null,
    deadlineTime: timeMatch?.[1] ?? null,
  };
}

const certAmount = miraeJobkkiCertificates.amount_krw;
const langAmount = miraeJobkkiLanguage.amount_krw;
const type1 = seedPeriod("kgu-miraejobkki-1-2026-2");
const type2 = seedPeriod("kgu-miraejobkki-2-2026-2");
const national1 = seedPeriod("kosaf-national-2027-1");
const nationalWork = seedPeriod("kosaf-work-2027-1");

const kguPlusTiers = kguPlusScholarship.tiers
  .map((tier) => `${tier.grade} ${tier.min_points}점 ${man(tier.amount_krw)}`)
  .join(" · ");

const INCOME_NOTICE = doc("소득분위(학자금지원구간) 통지서");
const FAMILY = doc("가족관계증명서");
const RESIDENT = doc("주민등록등본");
const ENROLLMENT = doc("재학증명서");
const TRANSCRIPT = doc("성적증명서");
const ESSAY = doc("자기소개서·학업계획서", ["essay"]);
const RECOMMEND = doc("추천서");
const BANK = doc("통장 사본");
const VOLUNTEER = doc("봉사활동 확인서");

const CATALOG: readonly Scholarship[] = [
  // ── 교외 ──
  {
    id: "nat1",
    kind: "교외",
    org: "한국장학재단",
    name: "국가장학금 Ⅰ유형 (학생직접지원형)",
    // 2027년 정부 예산안 기준(한국장학재단 지원금액 안내, 2026-11 보도). 구간은 가~마로 바뀌었다(가=옛 1~3구간 … 라=9구간).
    amount: "기초·차상위 등록금 전액 · 가구간(옛 1~3) 연 600만 · 나(4~6) 440만 · 다(7~8) 360만 · 라(9) 100만원 (2027 예산안)",
    period: `2027년 1학기 1차 ${national1.period}`,
    deadline: national1.deadline,
    deadlineTime: national1.deadlineTime,
    recurring: "semester",
    nextCycleHint: NATIONAL_NEXT_ROUND,
    prepHint:
      "가구원 정보제공 동의와 가족관계증명서를 미리 챙겨 두면 다음 회차 신청이 빨라져요.",
    desc: "소득 9구간 이하(기초·차상위 포함) 대학생에게 소득구간에 따라 차등 지원해요. 직전학기에 12학점 이상 이수하고 백분위 80점(기초·차상위는 70점) 이상이어야 해요. 신입생·편입생 첫 학기와 장애 학생은 성적 기준이 없고, 복학 예정이어도 지금 신청해요.",
    sourceUrl: KOSAF_TYPE1_URL,
    sourceLabel: "한국장학재단 지원대상",
    generic: false,
    notes: [NATIONAL_FIRST_ROUND],
    rules: { status: ["재학"], enrolledNextTerm: true, maxBracket: 9, ...NATIONAL_GRADE, ...NATIONAL_LIMITS },
    docs: [INCOME_NOTICE, FAMILY, ENROLLMENT],
  },
  {
    id: "nat3",
    kind: "교외",
    org: "한국장학재단",
    name: "국가장학금 다자녀 장학금",
    // 2027년 정부 예산안 기준(연간). 국가장학금과 같은 신청서로 함께 신청한다.
    amount: "첫째·둘째 가구간 연 610만 · 나 505만 · 다 465만 · 라 135만 / 셋째부터 다구간까지 등록금 전액 · 라 200만원 (2027 예산안)",
    period: `2027년 1학기 1차 ${national1.period} (국가장학금과 함께 신청)`,
    deadline: national1.deadline,
    deadlineTime: national1.deadlineTime,
    recurring: "semester",
    nextCycleHint: NATIONAL_NEXT_ROUND,
    prepHint:
      "가족관계증명서·주민등록등본을 서류함에 미리 담아 두면 국가장학금과 함께 바로 신청할 수 있어요.",
    desc: "소득 9구간 이하이고 자녀가 3명 이상인 집의 미혼 대학생이 받아요. 국가장학금 신청서로 같이 신청하고, 성적 기준은 국가장학금 Ⅰ유형과 같아요(12학점·백분위 80점, 기초·차상위 70점).",
    sourceUrl: KOSAF_MULTICHILD_URL,
    sourceLabel: "한국장학재단 지원대상",
    generic: false,
    notes: ["미혼 학생만 받을 수 있어요", NATIONAL_FIRST_ROUND],
    appliedWith: "nat1",
    rules: { status: ["재학"], enrolledNextTerm: true, minChildren: 3, maxBracket: 9, ...NATIONAL_GRADE, ...NATIONAL_LIMITS },
    docs: [FAMILY, RESIDENT, ENROLLMENT],
  },
  {
    id: "natwork",
    kind: "교외",
    org: "한국장학재단",
    name: "국가근로장학금",
    // 2026학년도 대학생 근로장학사업 시행계획 기준 시급
    amount: "시급 교내 10,320원 · 교외 12,790원 × 근로시간 (2026년 기준)",
    period: `2027년 1학기 1차 ${nationalWork.period}`,
    deadline: nationalWork.deadline,
    deadlineTime: nationalWork.deadlineTime,
    recurring: "semester",
    nextCycleHint:
      "이번 차수가 마감돼도 2차(보통 2~3월)와 다음 학기 1차(보통 5~6월·11~12월)에 다시 열려요. 정확한 날짜는 한국장학재단 공지에서 확인해 주세요.",
    prepHint:
      "소득분위 통지서·재학증명서·통장 사본을 미리 준비해 두면 다음 회차 모집 때 바로 신청할 수 있어요.",
    desc: "소득 9구간 이하 학생이 교내·외 기관에서 일하고 받는 장학금이에요. 직전학기 성적이 C0(백분위 70점) 이상이어야 하고, 학교가 예산 안에서 뽑아요.",
    sourceUrl: KOSAF_WORK_URL,
    sourceLabel: "한국장학재단 신청대상",
    generic: false,
    notes: ["자격이 맞아도 학교가 예산과 우선순위에 따라 뽑아요"],
    rules: {
      status: ["재학"],
      enrolledNextTerm: true,
      maxBracket: 9,
      minPercentile: { base: 70, lowIncome: 70 },
      exemptFirst: true,
    },
    docs: [INCOME_NOTICE, ENROLLMENT, BANK],
  },
  {
    id: "natbest",
    kind: "교외",
    org: "한국장학재단",
    name: "국가우수장학금 (이공계·인문사회 유형)",
    // 2026년 국가우수장학금(이공계) 대학 안내 기준. 기초생활수급자 생활비는 학기당 250만원.
    amount: "등록금 전액 (기초생활수급자는 생활비 학기당 250만원 추가)",
    period: "학교 추천 후 재단 신청 · 2026년은 인문100년 3월, 이공계 5월 (올해 공고 확인)",
    deadline: null,
    recurring: "annual",
    nextCycleHint:
      "매년 반복 모집하는 유형이에요. 정확한 신청·추천 일정은 한국장학재단과 학교 공지에서 확인해 주세요.",
    prepHint:
      "성적증명서·자기소개서·추천서 초안을 미리 정리해 두면 학교 추천 마감에 맞추기 쉬워요.",
    desc: "성적이 우수한 학생을 학교가 추천하고 재단이 뽑아요. 이공계는 신입생과 3학년, 인문·사회계열(인문100년장학금)은 1학년과 3학년이 대상이에요. 인문100년 3학년은 총 평균 3.6/4.5 이상이 기준이에요.",
    sourceUrl: KOSAF_MERIT_URL,
    sourceLabel: "한국장학재단",
    generic: true,
    confirm: "학교 추천을 받아야 해요. 올해 공고에서 성적 기준과 추천 일정을 확인해 주세요",
    rules: { status: ["재학"], years: [1, 3], fields: ["이공·자연", "인문·사회"] },
    docs: [TRANSCRIPT, INCOME_NOTICE, ESSAY, RECOMMEND],
  },
  {
    id: "lowinc",
    kind: "교외",
    org: "한국장학재단 등 공익재단",
    name: "저소득층 대학생 지원 장학 (기초·차상위·낮은 소득구간)",
    amount: "재단마다 달라요",
    period: "수시 · 연 1~2회",
    deadline: null,
    desc: "기초생활수급·차상위 또는 소득이 낮은 구간 학생 대상인 민간·공익 재단 장학 유형이에요.",
    sourceUrl: KOSAF_URL,
    sourceLabel: "한국장학재단",
    generic: true,
    varies: true,
    rules: { status: ["재학"], maxBracket: 3 },
    docs: [doc("기초·차상위 증명서"), INCOME_NOTICE, TRANSCRIPT, ESSAY],
  },
  {
    id: "vet",
    kind: "교외",
    org: "국가보훈부 등",
    name: "보훈대상자 자녀 교육지원",
    // 국가유공자 등 예우 및 지원에 관한 법률 교육지원. 학습보조비는 2026년 대학생 학기당 금액.
    amount: "대학 수업료·입학금 면제(전액 또는 반액) + 학습보조비 학기당 23만 6천원 (2026)",
    period: "입학·재학 중 보훈(지)청에 신청",
    deadline: null,
    desc: "국가유공자 등 보훈 대상자 본인·자녀를 위한 교육 지원이에요. 학습보조비는 재학이 확인되면 학기마다 받아요. 경기대 안내로는 본인은 성적 기준이 없고, 자녀는 직전학기 백분율 70점(평점 1.81) 이상이어야 해요.",
    sourceUrl: MPVA_URL,
    sourceLabel: "국가보훈부",
    generic: true,
    confirm: "올해 기준으로 교육지원 대상인지 보훈(지)청에서 확인해 주세요",
    rules: { status: ["재학"], needAny: ["veteran"] },
    docs: [doc("국가유공자(보훈) 증명서"), FAMILY, ENROLLMENT],
  },
  {
    id: "dis",
    kind: "교외",
    org: "공공기관·장학재단",
    name: "장애 대학생 장학금",
    amount: "재단마다 달라요",
    period: "수시 · 연 1회",
    deadline: null,
    desc: "장애인으로 등록된 대학생의 학업을 돕는 장학 유형이에요.",
    sourceUrl: KOSAF_URL,
    sourceLabel: "한국장학재단",
    generic: true,
    varies: true,
    rules: { status: ["재학"], needAny: ["disabled"] },
    docs: [doc("장애인 증명서"), TRANSCRIPT, ENROLLMENT],
  },
  {
    id: "single",
    kind: "교외",
    org: "지자체·복지재단",
    name: "한부모가족 자녀 장학금",
    amount: "재단마다 달라요",
    period: "수시 · 연 1회",
    deadline: null,
    desc: "한부모가족 자녀인 대학생을 지원하는 장학 유형이에요.",
    sourceUrl: null,
    sourceLabel: "거주지 지자체·복지재단 공고",
    generic: true,
    varies: true,
    rules: { status: ["재학"], needAny: ["singleParent"] },
    docs: [doc("한부모가족 증명서"), FAMILY, ENROLLMENT],
  },
  {
    id: "local",
    kind: "교외",
    org: "거주지 지자체·장학재단",
    name: "거주지 지역 인재 장학금",
    amount: "지역마다 달라요",
    period: "지역별 상이",
    deadline: null,
    recurring: "annual",
    nextCycleHint:
      "매년 반복 모집하는 유형이에요. 거주지 지자체·장학재단 공고에서 다음 회차 일정을 확인해 주세요.",
    prepHint:
      "주민등록등본과 성적증명서를 미리 준비해 두면 지자체별 짧은 접수 기간을 놓치지 않아요.",
    desc: "거주 지역에서 주는 장학 유형이에요. 지역·소득·성적 기준이 지자체마다 달라 직접 공고를 확인해야 해요.",
    sourceUrl: null,
    sourceLabel: "거주지 지자체·장학재단 공고",
    generic: true,
    varies: true,
    rules: { status: ["재학"], regionCheck: true },
    docs: [RESIDENT, INCOME_NOTICE, TRANSCRIPT, ENROLLMENT],
  },
  {
    id: "corp",
    kind: "교외",
    org: "민간 기업·재단",
    name: "민간 재단 성적우수·인재 장학금",
    amount: "재단마다 달라요",
    period: "연 1회 내외",
    deadline: null,
    recurring: "annual",
    nextCycleHint:
      "매년 반복 모집하는 유형이에요. 재단별 모집 공고에서 정확한 신청 기간을 확인해 주세요.",
    prepHint:
      "공통 자기소개서와 성적증명서를 서류함에 정리해 두면 여러 재단에 빠르게 지원할 수 있어요.",
    desc: "기업·재단의 성적우수·리더십형 장학 유형이에요. 학점 상위권과 자기소개서·추천서를 요구하는 경우가 많아요.",
    sourceUrl: KOSAF_URL,
    sourceLabel: "한국장학재단",
    generic: true,
    varies: true,
    rules: { status: ["재학"] },
    docs: [TRANSCRIPT, ENROLLMENT, ESSAY, RECOMMEND],
  },
  // ── 교내(경기대) ──
  {
    id: "mj1",
    kind: "교내",
    org: "경기대 인재개발처",
    name: "미래잡끼 장학금 유형Ⅰ (어학·자격증)",
    amount: `자격증 A ${man(certAmount.A)} · B ${man(certAmount.B)} · C ${man(certAmount.C)}원 / 어학 A ${man(langAmount.A)} · B ${man(langAmount.B)} · C ${man(langAmount.C)}원`,
    period: `2026년 2학기 ${type1.period}`,
    deadline: type1.deadline,
    deadlineTime: type1.deadlineTime,
    // 새로 딴 자격증·어학으로 학기마다 다시 신청한다. "한 번만"으로 두면 "이미 받았어요"를 누른 학생에게 영영 안 보인다
    recurring: "semester",
    // 대학일자리플러스센터 연간 안내: 유형Ⅰ은 6월·12월 첫째 주, 유형Ⅱ는 6월·12월(docs/sources.md 4절)
    applyMonths: [6, 12],
    nextCycleHint:
      "매 학기 말(보통 6월·12월경) 공지되는 교내 장학금이에요. 다음 회차 공고의 자격증·어학 인정 기간을 원문에서 확인해 주세요.",
    prepHint:
      "취득한 자격증 사본과 어학 성적표를 서류함에 미리 담아 두면 다음 회차 공고 직후 바로 제출할 수 있어요.",
    desc: "어학 성적이나 국가·공인 자격증을 딴 재학생이 신청해요. 자격증은 미래잡끼 자격증 목록표 등급(A·B·C)에 따라, 어학은 학번·계열별 표에 따라 금액이 정해져요.",
    sourceUrl: MIRAE_JOBKKI_TYPE1_NOTICE_URL,
    sourceLabel: "경기대 인재개발처 공지",
    generic: false,
    // 공지 38402: 휴학생·추가 학기 재학생·수료생은 안 된다. 졸업예정자는 연간 안내에 된다고 적혀 있어 확인으로 남긴다
    rules: { status: ["재학"], askStatus: ["졸업예정"], regularTermsOnly: true, needCertOrLang: true, preparable: true },
    // 공지 38402: 셋 중 하나라도 빠지면 접수되지 않는다
    docs: [doc("KUTIS에서 출력한 신청서", ["form"]), doc("자격증 사본 또는 어학 성적표", ["cert", "lang"]), BANK],
  },
  {
    id: "mj2",
    kind: "교내",
    org: "경기대 전공설계융합지원센터",
    name: "미래잡끼 장학금 유형Ⅱ (KGU+ 포인트)",
    amount: kguPlusTiers,
    period: `2026년 2학기 ${type2.period}`,
    deadline: type2.deadline,
    deadlineTime: type2.deadlineTime,
    // 등급마다 한 번씩, 더 높은 등급에 닿으면 차액을 또 받는다
    recurring: "semester",
    applyMonths: [6, 12],
    nextCycleHint:
      "매 학기 말(보통 6월·12월경) 공지되는 교내 장학금이에요. 정확한 신청 일정은 학교 공지에서 확인해 주세요.",
    prepHint:
      "BARUN 비교과 활동으로 KGU+ 포인트를 300·400·500점 구간에 맞춰 미리 모아 두세요.",
    desc: `모은 KGU+ 비교과 포인트로 받는 장학금이에요. ${kguPlusScholarship.eligibility[0] ?? "재학생"} 대상이고, 서류 없이 시스템에서 신청해요.`,
    sourceUrl: kguPlusScholarship.sources[0]?.url ?? null,
    sourceLabel: "경기대 미래잡끼 안내",
    generic: false,
    kguPlus: true,
    // 대학일자리플러스센터 안내(2026-12-03 수정): "KGU 포인트 및 교육이수 분야 장학금은 등록금 초과지급 가능"
    notes: ["등록금을 넘어서도 받을 수 있어요"],
    // 공지 627153: 휴학생·수료생·초과학기생은 안 되고 조기졸업예정자는 문의해야 한다
    rules: { status: ["재학"], askStatus: ["졸업예정"], minSemesters: 7, regularTermsOnly: true, preparable: true },
    docs: [],
  },
  {
    id: "cmerit",
    kind: "교내",
    org: "경기대 (학교 규정)",
    name: "교내 성적우수장학금 (진·성·애)",
    // 경기대 장학지원팀 교내장학금 안내: 평점 3.0 이상, 17학점(4학년 11학점) 이상, 수업료 진 100%·성 60%·애 30%
    amount: "수업료 진 100% · 성 60% · 애 30%",
    period: "매 학기 성적 확정 후 학과 추천 (신청 없음)",
    deadline: null,
    recurring: "semester",
    nextCycleHint: "신청하지 않아요. 학기를 마치면 학교가 석차 순으로 뽑아 다음 학기 등록금 고지서에서 깎아 줘요.",
    prepHint: "낼 서류는 없어요. 직전학기 평점과 이수학점이 기준을 넘는지만 확인해 두세요.",
    desc: "직전학기 평점 3.0 이상, 17학점(4학년은 11학점) 이상 이수한 학생 중에서 단과대학이 석차 순으로 추천해요.",
    sourceUrl: KGU_SCHOLARSHIP_URL,
    sourceLabel: "경기대 장학지원팀",
    generic: true,
    confirm: "기준을 넘은 학생 중 석차 순으로 뽑아요. 올해 기준과 내 석차를 학과에서 확인해 주세요",
    rules: { status: ["재학"], minGpa: 3.0, minCreditsByGrade: KGU_CREDITS, regularTermsOnly: true },
    // 학교가 뽑으므로 낼 서류가 없다
    docs: [],
  },
  {
    id: "cimprove",
    kind: "교내",
    org: "경기대 (학교 규정)",
    name: "교내 성적향상 장학금 (A·B·C)",
    // 2026-2 성적향상장학금 공지(625492): A 100만·B 70만·C 50만원, 두 학기 모두 17학점(4학년 11학점) 이상, 평점 기준 없음.
    // 1차에 뽑히면 인재개발처 취업 프로그램을 1개 마쳐야 하고, 안 마치면 선발이 취소된다. 낼 서류는 없다
    amount: "A 100만 · B 70만 · C 50만원",
    period: "학기 초 (2026년은 3월 9~20일, 9월 7~18일)",
    deadline: null,
    recurring: "semester",
    nextCycleHint:
      "매 학기 초에 받는 교내 장학금이에요. 2026년은 3월 9~20일과 9월 7~18일이었어요. 올해 날짜는 경기대 장학공지에서 확인해 주세요.",
    prepHint: "낼 서류는 없어요. 재수강으로 고치기 전 성적(KUTIS 확인용 성적)으로 두 학기 평점과 이수학점을 확인해 두세요.",
    desc: "직전학기 성적이 그 앞 학기보다 많이 오른 학생을 예산 안에서 뽑아요. 두 학기 모두 17학점(4학년은 11학점) 이상 이수해야 해요. 1차에 뽑히면 인재개발처의 취업 프로그램이나 상담을 하나 마쳐야 하고, 안 마치면 취소돼요. 직전학기에 휴학했거나 그 학기 전액 장학금을 받으면 신청할 수 없어요.",
    sourceUrl: KGU_IMPROVE_NOTICE_URL,
    sourceLabel: "경기대 장학지원팀 2026년 2학기 공지",
    generic: true,
    confirm: "직전학기 성적이 그 앞 학기보다 얼마나 올랐는지로 뽑아요. 올해 공고에서 점수 기준을 확인해 주세요",
    rules: { status: ["재학"], minCreditsByGrade: KGU_CREDITS, regularTermsOnly: true },
    docs: [],
  },
  {
    id: "cneed",
    kind: "교내",
    org: "경기대 (학교 규정)",
    name: "교내 다솜장학금 (소득연계)",
    // 경기대 장학지원팀 교내장학금 안내: 다솜장학금. 소득구간 0~8구간, 성적 기준은 국가장학금과 같다.
    // 예전 항목 "학업지원 장학금(수업료 50%)"은 이 안내에 없어서 2026-12-22에 바꿨다(저장된 준비함·받은 장학금 때문에 id는 그대로 둔다).
    amount: "소득구간별 차등 (국가장학금 연계)",
    period: "매 학기 (국가장학금 연계 지급)",
    deadline: null,
    recurring: "semester",
    // 장학지원팀 FAQ: 국가장학금을 신청해 확정되면 Ⅰ유형·Ⅱ유형·다솜이 함께 나온다
    nextCycleHint: "따로 신청하지 않아요. 국가장학금을 신청하면 함께 심사하니 국가장학금 신청 기간을 놓치지 마세요.",
    prepHint: "낼 서류는 없어요. 국가장학금을 신청해 두면 돼요.",
    desc: "국가장학금 Ⅰ·Ⅱ유형에 맞춰 학교가 소득 0~8구간 학생에게 구간별로 다르게 주는 장학금이에요. 국가장학금을 신청해 받기로 정해지면 함께 나오고, 성적 기준도 국가장학금과 같아요.",
    sourceUrl: KGU_SCHOLARSHIP_URL,
    sourceLabel: "경기대 장학지원팀",
    generic: true,
    confirm: KGU_CONFIRM,
    rules: { status: ["재학"], maxBracket: 8, ...NATIONAL_GRADE },
    docs: [],
  },
  {
    id: "cwork",
    kind: "교내",
    org: "경기대 (학교 규정)",
    name: "교내 행정근로 장학금",
    // 경기대 장학지원팀 교내장학금 안내: 120만원 내외, 9구간 이하. 부서 공고(625335, 627347): 120시간에 1,250,000원·1,284,000원.
    // 예전에 적었던 "주 20시간·학기 520시간"은 국가근로장학금의 한도다(교외장학금 안내 표)
    amount: "1학기 기준 120만원 내외 (교내 시급 × 근로시간)",
    period: "학기와 방학 전에 부서마다 모집",
    deadline: null,
    recurring: "semester",
    nextCycleHint:
      "부서마다 따로 뽑는 교내 장학금이에요. 경기대 통합 공지에서 '행정근로'를 찾아 모집 기간을 확인해 주세요.",
    desc: "소득 9구간 이하 학생이 단과대학 교학팀·행정부서에서 일하며 받아요. 하루 8시간까지, 한 학기에 120시간쯤 일해요. 다른 부서 행정근로나 국가근로와 함께 할 수 없어요.",
    sourceUrl: KGU_SCHOLARSHIP_URL,
    sourceLabel: "경기대 장학지원팀",
    generic: true,
    confirm: "경기대 통합 공지에서 모집하는 부서와 기간, 서류를 확인해 주세요",
    rules: { status: ["재학"], maxBracket: 9, regularTermsOnly: true },
    // 부서 공고 두 건이 함께 받은 서류. 시간표나 통장 사본을 더 받는 부서도 있다
    docs: [doc("부서 지원서"), INCOME_NOTICE, doc("서약서")],
  },
  {
    id: "cserve",
    kind: "교내",
    org: "경기대 (학교 규정)",
    name: "교내 사회봉사 장학금",
    // 2026학년도 사회봉사장학금 공지(626367): 개인 20명 내외 70만원, 단체 6곳 내외 100만원, 평점 2.5·17학점(4학년 11학점) 이상.
    // 장학지원팀 안내의 "300만원 이내"는 2023학년도 기준이다
    amount: "개인 70만원 · 단체 100만원 (2026학년도)",
    period: "연 1회 (2026년은 10월 31일~11월 14일)",
    deadline: null,
    recurring: "annual",
    // 장학지원팀 안내: 재학 중 1회(docs/sources.md 10절)
    oncePerStudent: true,
    nextCycleHint:
      "해마다 11월 초에 받는 교내 장학금이에요. 2026년은 10월 31일~11월 14일이었어요. 올해 날짜는 사회봉사센터 공지에서 확인해 주세요.",
    prepHint:
      "1365나 VMS의 봉사활동 확인서를 미리 발급받아 모아 두면 접수 기간에 바로 제출할 수 있어요.",
    desc: "직전학기 평점 2.5 이상, 17학점(4학년 11학점) 이상이고 전년도 2학기와 올해 1학기 봉사를 합쳐 70시간을 채운 학생을 뽑아요. 재학 중 한 번만 받을 수 있어요.",
    sourceUrl: KGU_VOLUNTEER_NOTICE_URL,
    sourceLabel: "경기대 사회봉사센터 2026학년도 공지",
    generic: true,
    confirm: "2026학년도 공고 기준이에요. 올해 공고에서 기간과 봉사 인정 기간을 확인해 주세요",
    notes: ["등록금을 넘어서도 받을 수 있어요"],
    rules: { status: ["재학"], minVolunteer: 70, minGpa: 2.5, minCreditsByGrade: KGU_CREDITS, regularTermsOnly: true },
    docs: [doc("사회봉사장학금 신청서"), doc("봉사 활동내역서와 사진"), VOLUNTEER, TRANSCRIPT, BANK],
  },
  {
    id: "csib",
    kind: "교내",
    org: "경기대 (학교 규정)",
    name: "교내 가족장학금 (가족 2명 이상 동시 재학)",
    // 경기대 장학지원팀 교내장학금 안내: 가족장학금 100만원, 평점 2.5 이상, 17학점(4학년 11학점) 이상.
    // 신청 시기와 서류는 2026학년도 공지 세 건(621638, 623594, 626253)
    amount: "100만원",
    period: "학기별 (2026년 2학기는 10월 26일~11월 13일)",
    deadline: null,
    recurring: "semester",
    nextCycleHint:
      "2026년은 2월 2일~3월 13일, 5월 7일~6월 4일, 10월 26일~11월 13일에 받았어요. 올해 날짜는 경기대 장학공지에서 확인해 주세요.",
    desc: "가족(부모·자녀·형제자매·부부)이 경기대에 2명 이상 함께 다니면 학부생 1명에게 줘요. 직전학기 평점 2.5 이상, 17학점(4학년은 11학점) 이상이고, 나와 가족 모두 그 학기 등록을 마쳐야 해요.",
    sourceUrl: KGU_FAMILY_NOTICE_URL,
    sourceLabel: "경기대 장학지원팀 2026년 2학기 공지",
    generic: true,
    confirm: KGU_CONFIRM,
    rules: { status: ["재학"], needAny: ["sibling"], minGpa: 2.5, minCreditsByGrade: KGU_CREDITS, regularTermsOnly: true },
    docs: [doc("KUTIS에서 출력한 신청서"), TRANSCRIPT, BANK, FAMILY, doc("가족의 재학증명서")],
  },
];

/**
 * 함께 받을 수 없는 짝. 한 번만 적고 두 카드에 모두 붙인다(한쪽에만 적히는 일이 없게).
 * 근거: 한국장학재단 국가장학금 FAQ "국가장학금 I유형과 중복 수혜 불가", "I유형에서는 다자녀가구 중 미혼인 자녀에 대해서
 * 다자녀 장학금을 지급"(scholarnf.do?pg=scholarship05_12_08 4·5쪽, 2026-12-30 확인).
 */
const EXCLUSIVE_PAIRS: readonly (readonly [string, string])[] = [["nat1", "nat3"]];
const EXCLUSIVE_NOTES: Readonly<Record<string, string>> = {
  nat1: "다자녀 장학금과 함께 받을 수 없어요. 자녀가 셋 이상인 집의 미혼 학생은 1유형 대신 다자녀 장학금을 받아요. 신청서는 하나예요",
  nat3: "국가장학금 1유형과 함께 받을 수 없어요. 1유형 대신 이 장학금을 받아요. 신청서는 하나예요",
};

/**
 * 등록금을 지원하는 장학금은 국가·교내·교외를 모두 합쳐 그 학기 등록금까지만 받을 수 있다.
 * 근거: 한국장학재단 학자금 중복지원방지 제도 안내(tuition.do?pg=tuition11_01_01, 2026-12-30 확인). 일한 대가로 받는 근로장학금은 빠진다.
 * 사회봉사(cserve)와 미래잡끼 유형Ⅱ(mj2)는 학교 안내에 "등록금 초과 수혜 가능"이라고 적혀 있어 넣지 않는다.
 */
const TUITION_CAP = "등록금을 지원하는 장학금은 모두 합쳐 그 학기 등록금까지만 받을 수 있어요. 근로장학금은 빼고 계산해요";
const COUNTS_TO_TUITION = new Set(["nat1", "nat3", "natbest", "vet", "mj1", "cmerit", "cimprove", "cneed", "csib"]);

export const SCHOLARSHIP_CATALOG: readonly Scholarship[] = CATALOG.map((item) => {
  const others = EXCLUSIVE_PAIRS.flatMap(([a, b]) => (a === item.id ? [b] : b === item.id ? [a] : []));
  const note = EXCLUSIVE_NOTES[item.id];
  return {
    ...item,
    ...(others.length > 0 && note ? { exclusiveWith: others.map((id) => ({ id, note })) } : {}),
    ...(COUNTS_TO_TUITION.has(item.id) ? { notes: [...(item.notes ?? []), TUITION_CAP] } : {}),
  };
});

/** 관리자 콘솔에서 공고를 기존 대표 카탈로그와 연결할 때 쓰는 선택 목록(중복 카드 방지). */
export const CATALOG_LINK_OPTIONS: readonly { readonly value: string; readonly label: string }[] = [
  { value: "", label: "연결 안 함 (새 카드로 표시)" },
  ...SCHOLARSHIP_CATALOG.map((item) => ({
    value: item.id,
    label: `${item.name} (${item.id})`,
  })),
];
