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
 * - 나머지는 받은 장학금 매니저 HTML의 "일반 유형" 목록을 옮겼다(generic: true). 금액·자격·일정은
 *   해마다 바뀌므로 카드마다 "공고에서 최종 확인" 안내가 붙는다.
 * - 국가장학금 Ⅰ유형·국가근로장학금의 소득 기준(9구간 이하)과 신청 기간은 검수 완료 일정에 맞췄다.
 * - 2026-12-19 금액 보강("금액이나 날짜 다 안나오는거야"): 출처가 있는 값만 넣었다. 출처는 각 항목 위 주석.
 *   공지에 없는 값은 지어내지 않고 "공고 확인"으로 둔다(AGENTS.md 4-5 추측 금지).
 */

const KOSAF_URL = "https://www.kosaf.go.kr";
const KOSAF_NOTICE_URL = "https://www.kosaf.go.kr/ko/notice.do";
/** 경기대 장학지원팀 교내장학금 안내(선발 기준·지급액 표) */
const KGU_SCHOLARSHIP_URL = "https://www.kyonggi.ac.kr/scholarship/contents.do?key=3067";
const MPVA_URL = "https://www.mpva.go.kr";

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
const APPLICATION = doc("장학금 신청서");
const VOLUNTEER = doc("봉사활동 확인서");

export const SCHOLARSHIP_CATALOG: readonly Scholarship[] = [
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
    nextCycleHint:
      "이번 차수가 마감돼도 2차(보통 2~3월)와 다음 학기 1차(보통 5~6월·11~12월)에 다시 열려요. 정확한 날짜는 한국장학재단 공지에서 확인해 주세요.",
    prepHint:
      "가구원 정보제공 동의와 가족관계증명서를 미리 챙겨 두면 다음 회차 신청이 빨라져요.",
    desc: "소득 9구간 이하(기초·차상위 포함) 대학생에게 소득구간에 따라 차등 지원해요. 직전학기 12학점 이상 이수와 성적 기준(C학점 수준)이 필요하고, 신입생 첫 학기는 성적 기준이 면제돼요.",
    sourceUrl: KOSAF_NOTICE_URL,
    sourceLabel: "한국장학재단 공지",
    generic: true,
    rules: { status: ["재학"], maxBracket: 9, minCredits: 12, minGpaRatio: 0.45, exemptFirst: true },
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
    nextCycleHint:
      "이번 차수가 마감돼도 2차(보통 2~3월)와 다음 학기 1차(보통 5~6월·11~12월)에 다시 열려요. 정확한 날짜는 한국장학재단 공지에서 확인해 주세요.",
    prepHint:
      "가족관계증명서·주민등록등본을 서류함에 미리 담아 두면 국가장학금과 함께 바로 신청할 수 있어요.",
    desc: "다자녀 가구(자녀 3명 이상)의 대학생 대상이에요. 국가장학금 신청서로 같이 신청하고, 성적·이수학점 기준이 있어요.",
    sourceUrl: KOSAF_URL,
    sourceLabel: "한국장학재단",
    generic: true,
    rules: { status: ["재학"], minChildren: 3, minCredits: 12, minGpaRatio: 0.45, exemptFirst: true },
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
    desc: "소득 9구간 이하 재학생이 교내·외 기관에서 근로하고 받는 장학금이에요. 성적·이수학점 기준이 있어요.",
    sourceUrl: KOSAF_NOTICE_URL,
    sourceLabel: "한국장학재단 공지",
    generic: true,
    rules: { status: ["재학"], maxBracket: 9, minCredits: 12, minGpaRatio: 0.45, exemptFirst: true },
    docs: [INCOME_NOTICE, ENROLLMENT, BANK],
  },
  {
    id: "natbest",
    kind: "교외",
    org: "한국장학재단",
    name: "국가우수장학금 (이공계·인문사회 유형)",
    // 2026년 국가우수장학금(이공계) 대학 안내 기준. 기초생활수급자 생활비는 학기당 250만원.
    amount: "등록금 전액 (기초생활수급자는 생활비 학기당 250만원 추가)",
    period: "학교 추천 후 재단 신청 · 2026년은 5월 (공고 확인)",
    deadline: null,
    recurring: "annual",
    nextCycleHint:
      "매년 반복 모집하는 유형이에요. 정확한 신청·추천 일정은 한국장학재단과 학교 공지에서 확인해 주세요.",
    prepHint:
      "성적증명서·자기소개서·추천서 초안을 미리 정리해 두면 학교 추천 마감에 맞추기 쉬워요.",
    desc: "성적이 우수한 재학생을 선발해요. 소득 8구간 이하와 높은 성적 기준이 필요하고, 세부 요건은 해당 연도 공고를 확인하세요.",
    sourceUrl: KOSAF_URL,
    sourceLabel: "한국장학재단",
    generic: true,
    rules: { status: ["재학"], maxBracket: 8, minCredits: 12, minGpaRatio: 0.85, years: [2, 3, 4], fields: ["이공·자연", "인문·사회"] },
    docs: [TRANSCRIPT, INCOME_NOTICE, ESSAY, RECOMMEND],
  },
  {
    id: "lowinc",
    kind: "교외",
    org: "한국장학재단 등 공익재단",
    name: "저소득층 대학생 지원 장학 (기초·차상위·낮은 소득구간)",
    amount: "재단마다 달라요 · 아래 '지금 모집 중인 공고'에서 금액 확인",
    period: "수시 · 연 1~2회",
    deadline: null,
    desc: "기초생활수급·차상위 또는 소득이 낮은 구간 학생 대상인 민간·공익 재단 장학 유형이에요.",
    sourceUrl: KOSAF_URL,
    sourceLabel: "한국장학재단",
    generic: true,
    rules: { status: ["재학"], maxBracket: 3, minGpaRatio: 0.5 },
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
    desc: "국가유공자 등 보훈 대상자 본인·자녀를 위한 교육 지원이에요. 학습보조비는 재학이 확인되면 학기마다 받아요.",
    sourceUrl: MPVA_URL,
    sourceLabel: "국가보훈부",
    generic: true,
    rules: { status: ["재학"], needAny: ["veteran"] },
    docs: [doc("국가유공자(보훈) 증명서"), FAMILY, ENROLLMENT],
  },
  {
    id: "dis",
    kind: "교외",
    org: "공공기관·장학재단",
    name: "장애 대학생 장학금",
    amount: "재단마다 달라요 · 아래 '지금 모집 중인 공고'에서 금액 확인",
    period: "수시 · 연 1회",
    deadline: null,
    desc: "장애인으로 등록된 대학생의 학업을 돕는 장학 유형이에요.",
    sourceUrl: KOSAF_URL,
    sourceLabel: "한국장학재단",
    generic: true,
    rules: { status: ["재학"], needAny: ["disabled"] },
    docs: [doc("장애인 증명서"), TRANSCRIPT, ENROLLMENT],
  },
  {
    id: "single",
    kind: "교외",
    org: "지자체·복지재단",
    name: "한부모가족 자녀 장학금",
    amount: "재단마다 달라요 · 아래 '지금 모집 중인 공고'에서 금액 확인",
    period: "수시 · 연 1회",
    deadline: null,
    desc: "한부모가족 자녀인 대학생을 지원하는 장학 유형이에요.",
    sourceUrl: null,
    sourceLabel: "거주지 지자체·복지재단 공고",
    generic: true,
    rules: { status: ["재학"], needAny: ["singleParent"] },
    docs: [doc("한부모가족 증명서"), FAMILY, ENROLLMENT],
  },
  {
    id: "local",
    kind: "교외",
    org: "거주지 지자체·장학재단",
    name: "거주지 지역 인재 장학금",
    amount: "지역마다 달라요 · 아래 '지금 모집 중인 공고'에서 금액 확인",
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
    rules: { status: ["재학"], regionCheck: true, maxBracket: 8, minGpaRatio: 0.6 },
    docs: [RESIDENT, INCOME_NOTICE, TRANSCRIPT, ENROLLMENT],
  },
  {
    id: "corp",
    kind: "교외",
    org: "민간 기업·재단",
    name: "민간 재단 성적우수·인재 장학금",
    amount: "재단마다 달라요 · 아래 '지금 모집 중인 공고'에서 금액 확인",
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
    rules: { status: ["재학"], minGpaRatio: 0.85, years: [2, 3, 4] },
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
    recurring: "once",
    nextCycleHint:
      "매 학기 말(보통 6월·12월경) 공지되는 교내 장학금이에요. 다음 회차 공고의 자격증·어학 인정 기간을 원문에서 확인해 주세요.",
    prepHint:
      "취득한 자격증 사본과 어학 성적표를 서류함에 미리 담아 두면 다음 회차 공고 직후 바로 제출할 수 있어요.",
    desc: "어학 성적이나 국가·공인 자격증을 딴 재학생이 신청해요. 자격증은 미래잡끼 자격증 목록표 등급(A·B·C)에 따라, 어학은 학번·계열별 표에 따라 금액이 정해져요.",
    sourceUrl: MIRAE_JOBKKI_TYPE1_NOTICE_URL,
    sourceLabel: "경기대 인재개발처 공지",
    generic: false,
    rules: { status: ["재학"], needCertOrLang: true, preparable: true },
    docs: [doc("자격증 사본 또는 어학 성적표", ["cert", "lang"])],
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
    recurring: "once",
    nextCycleHint:
      "매 학기 말(보통 6월·12월경) 공지되는 교내 장학금이에요. 정확한 신청 일정은 학교 공지에서 확인해 주세요.",
    prepHint:
      "BARUN 비교과 활동으로 KGU+ 포인트를 300·400·500점 구간에 맞춰 미리 모아 두세요.",
    desc: `모은 KGU+ 비교과 포인트로 받는 장학금이에요. ${kguPlusScholarship.eligibility[0] ?? "재학생"} 대상이고, 서류 없이 시스템에서 신청해요.`,
    sourceUrl: kguPlusScholarship.sources[0]?.url ?? null,
    sourceLabel: "경기대 미래잡끼 안내",
    generic: false,
    kguPlus: true,
    rules: { status: ["재학"], minSemesters: 7, preparable: true },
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
    nextCycleHint:
      "매 학기 반복 모집하는 교내 장학금이에요. 다음 학기 신청 일정은 경기대 장학공지에서 확인해 주세요.",
    desc: "직전학기 평점 3.0 이상, 17학점(4학년은 11학점) 이상 이수한 학생 중 학과 내규에 따라 추천해요.",
    sourceUrl: KGU_SCHOLARSHIP_URL,
    sourceLabel: "경기대 장학지원팀",
    generic: true,
    rules: {
      status: ["재학"],
      minGpa: 3.0,
      minCreditsByGrade: { 1: 17, 2: 17, 3: 17, 4: 11, 5: 11, 6: 11 },
    },
    docs: [TRANSCRIPT],
  },
  {
    id: "cimprove",
    kind: "교내",
    org: "경기대 (학교 규정)",
    name: "교내 학업장려·성적향상 장학금",
    amount: "학교 규정 (장학지원팀 학기 공고 확인)",
    period: "매 학기",
    deadline: null,
    recurring: "semester",
    nextCycleHint:
      "매 학기 반복 모집하는 교내 장학금이에요. 다음 학기 신청 일정은 경기대 장학공지에서 확인해 주세요.",
    desc: "직전학기보다 성적이 올랐거나 일정 기준 이상인 학생 대상 유형이에요. 금액이 공개된 안내를 찾지 못해 공고에서 확인해야 해요.",
    sourceUrl: KGU_SCHOLARSHIP_URL,
    sourceLabel: "경기대 장학지원팀",
    generic: true,
    rules: { status: ["재학"], minGpaRatio: 0.7, minCredits: 12 },
    docs: [TRANSCRIPT, APPLICATION],
  },
  {
    id: "cneed",
    kind: "교내",
    org: "경기대 (학교 규정)",
    name: "교내 학업지원 장학금 (생활·저소득)",
    // 경기대 장학지원팀 교내장학금 안내: 학업지원 장학금(기초생활수급자 등) 수업료 50%
    amount: "수업료 50% (기초생활수급자 등)",
    period: "매 학기",
    deadline: null,
    recurring: "semester",
    nextCycleHint:
      "매 학기 반복 모집하는 교내 장학금이에요. 다음 학기 신청 일정은 경기대 장학공지에서 확인해 주세요.",
    desc: "기초생활수급자 등 형편이 어려운 학생을 돕는 교내 장학금이에요. 대상 범위는 학기 공고에서 확인하세요.",
    sourceUrl: KGU_SCHOLARSHIP_URL,
    sourceLabel: "경기대 장학지원팀",
    generic: true,
    rules: { status: ["재학"], maxBracket: 6, minGpaRatio: 0.45, exemptFirst: true },
    docs: [INCOME_NOTICE, TRANSCRIPT, APPLICATION],
  },
  {
    id: "cwork",
    kind: "교내",
    org: "경기대 (학교 규정)",
    name: "교내 행정근로 장학금",
    // 경기대 장학지원팀 교내장학금 안내: 1학기 기준 120만원 내외, 하루 8시간·주 20시간·학기 520시간
    amount: "1학기 기준 120만원 내외 (교내 시급 × 근로시간)",
    period: "학기 시작 전후 모집",
    deadline: null,
    recurring: "semester",
    nextCycleHint:
      "매 학기 반복 모집하는 교내 장학금이에요. 다음 학기 신청 일정은 경기대 장학공지에서 확인해 주세요.",
    desc: "소득 구간 기준을 채운 학생이 단과대학 교학팀·행정부서에서 일하며 받아요. 하루 8시간, 주 20시간까지 일해요.",
    sourceUrl: KGU_SCHOLARSHIP_URL,
    sourceLabel: "경기대 장학지원팀",
    generic: true,
    rules: { status: ["재학"], minCredits: 9 },
    docs: [ENROLLMENT, BANK, APPLICATION],
  },
  {
    id: "cserve",
    kind: "교내",
    org: "경기대 (학교 규정)",
    name: "교내 봉사·리더십 장학금",
    // 경기대 장학지원팀 교내장학금 안내: 사회봉사 장학금, 평점 2.5 이상·17학점 이상, 300만원 이내 차등
    amount: "300만원 이내 차등 (사회봉사 장학금)",
    period: "연 1회 (전년 2학기~당해 1학기 봉사 시간 기준)",
    deadline: null,
    recurring: "annual",
    nextCycleHint:
      "매년 반복 모집하는 교내 장학금이에요. 다음 회차 신청 일정은 경기대 장학공지에서 확인해 주세요.",
    prepHint:
      "봉사활동 확인서를 미리 발급받아 모아 두면 접수 기간에 바로 제출할 수 있어요.",
    desc: "직전학기 평점 2.5 이상, 17학점(4학년 11학점) 이상이고 봉사 시간을 채운 학생을 뽑아요. 시간 기준은 공고에서 확인하세요(2021학년도 공지는 70시간).",
    sourceUrl: KGU_SCHOLARSHIP_URL,
    sourceLabel: "경기대 장학지원팀",
    generic: true,
    rules: {
      status: ["재학"],
      minVolunteer: 70,
      minGpa: 2.5,
      minCreditsByGrade: { 1: 17, 2: 17, 3: 17, 4: 11, 5: 11, 6: 11 },
    },
    docs: [VOLUNTEER, TRANSCRIPT, ESSAY],
  },
  {
    id: "csib",
    kind: "교내",
    org: "경기대 (학교 규정)",
    name: "교내 형제·자매 동시 재학 / 다자녀 감면",
    amount: "학교 규정",
    period: "학기별",
    deadline: null,
    recurring: "semester",
    nextCycleHint:
      "매 학기 반복 모집하는 교내 장학금이에요. 다음 학기 신청 일정은 경기대 장학공지에서 확인해 주세요.",
    desc: "가족 구성에 따라 주는 교내 감면·장학 유형이에요.",
    sourceUrl: KGU_SCHOLARSHIP_URL,
    sourceLabel: "경기대 장학지원팀",
    generic: true,
    rules: { status: ["재학"], needAny: ["sibling"] },
    docs: [FAMILY, ENROLLMENT],
  },
];

/** 관리자 콘솔에서 공고를 기존 대표 카탈로그와 연결할 때 쓰는 선택 목록(중복 카드 방지). */
export const CATALOG_LINK_OPTIONS: readonly { readonly value: string; readonly label: string }[] = [
  { value: "", label: "연결 안 함 (새 카드로 표시)" },
  ...SCHOLARSHIP_CATALOG.map((item) => ({
    value: item.id,
    label: `${item.name} (${item.id})`,
  })),
];
