import type { KguPlusPointRules, KguPlusScholarship, ScholarshipGuide } from "./schema.ts";
import { kguPlusPointSource, kguPlusScholarshipSources } from "./sources.ts";

/**
 * 자격증·공모전 수상으로 받는 KGU+ 포인트(인재개발처 공지 38382).
 * 교내 비교과 프로그램 이수로 받는 포인트는 프로그램마다 따로 정해지며,
 * 활동별 점수를 한데 모은 공식 표는 찾지 못했다.
 */
export const kguPlusPointRules: KguPlusPointRules = {
  title: "2026학년도 2학기 자격증 취득 & 공모전 수상 실적을 통한 KGU+포인트",
  source: kguPlusPointSource,
  application_period: {
    starts_at: "2026-11-30T00:00:00+09:00",
    ends_at: "2026-12-04T15:00:00+09:00",
  },
  certificate_points: { A: 30, B: 20, C: 10 },
  contest_award_points: 10,
  language_scores_eligible: false,
  notes: [
    "신청 가능 자격증은 '붙임1. 2026학년도 2학기 미래잡끼장학금 유형1 자격증 목록표'에 적힌 자격증이다.",
    "어학 성적은 미래잡끼장학금 지급 대상이지만 포인트 지급 대상은 아니다.",
    "공모전은 대·내외 공모전 수상 실적에 대해 상훈과 관계없이 일괄 10포인트를 준다. 포인트 중복 지급과 단순 참가 내역은 지급하지 않는다.",
    "KGU+포인트가 이미 지급된 경기대학교 교내 프로젝트·공모전은 포인트를 주지 않는다.",
    "신청 방법: BARUN시스템 → 비교과활동 → 자율비교과활동 → 입력 후 제출하기.",
    "처음 공지한 마감(12.11.)을 12.04.(금) 15시로 앞당겼다.",
    "2023학년도부터 자격증·공모전 포인트가 2022학년도보다 낮아졌다고 공지에 적혀 있다.",
    "자격증 증빙은 자격증, 자격증서, 자격취득확인서 등 공식 문서 스캔본만 인정한다(화면 촬영·캡처 불가).",
  ],
};

/** 미래잡끼 유형Ⅱ: 모은 KGU+ 포인트로 받는 장학금(전공설계융합팀). */
export const kguPlusScholarship: KguPlusScholarship = {
  title: "2026학년도 2학기 미래잡끼 장학금 유형Ⅱ (KGU+ 포인트)",
  sources: kguPlusScholarshipSources,
  tiers: [
    { grade: "A", min_points: 500, amount_krw: 700_000 },
    { grade: "B", min_points: 400, amount_krw: 500_000 },
    { grade: "C", min_points: 300, amount_krw: 300_000 },
  ],
  eligibility: [
    "정규학기 7학기 이상 재학생",
    "휴학생·수료생·초과학기생·졸업유예생은 신청 불가, 조기졸업예정자는 문의 필요",
    "신청 기간 이전에 지급된 KGU+ 포인트로만 신청 가능",
  ],
  notes: [
    "등급마다 1회만 지급하고, 이미 받은 등급보다 높은 등급을 신청하면 차액만 지급한다.",
    "2026-2 신청 기간: 2026-12-09(수) 10:00 ~ 2026-12-11(금) 23:59",
    "TODO(확인 필요): 지급 시기 표기가 안내 페이지(2학기 차년도 2월 중)와 대학일자리플러스센터 페이지(2학기 1월 중)에서 다르다.",
  ],
};

/**
 * 미래잡끼 유형Ⅱ 받는 법(docs/sources.md 3절에 기록한 공지 627153·안내 페이지 9890 내용).
 * 포인트 조회 경로는 유형Ⅰ 신청 매뉴얼 9쪽에 적힌 BARUN 경로다.
 */
export const kguPlusType2Guide: ScholarshipGuide = {
  title: "2026학년도 2학기 미래잡끼 장학금 유형Ⅱ 신청 안내",
  source: kguPlusScholarshipSources[0] ?? kguPlusPointSource,
  term: "2026-2",
  windows: [
    {
      who: "정규학기 7학기 이상 재학생",
      starts_at: "2026-12-09T10:00:00+09:00",
      ends_at: "2026-12-11T23:59:00+09:00",
    },
  ],
  steps: [
    "BARUN 시스템 > 비교과활동 > 나의 비교과내역 > KGU+포인트에서 내 포인트를 확인해요.",
    "KUTIS > 신청마당 > 미래잡끼장학금 신청 > 유형2(KGU+포인트) 신청으로 들어가요.",
    "신청할 포인트를 고르고 신청해요. 신청서 출력과 이메일 제출은 필요 없어요.",
  ],
  eligibility: [
    "정규학기 7학기 이상 재학생",
    "휴학생·수료생·초과학기생·졸업유예생은 신청할 수 없고, 조기졸업예정자는 문의가 필요해요",
    "신청 기간 이전에 지급된 KGU+ 포인트로만 신청할 수 있어요",
  ],
  rules: [
    "등급마다 한 번만 받아요.",
    "이미 받은 등급보다 높은 등급을 신청하면 차액만 받아요(예: C 30만원 받은 뒤 A 신청 시 40만원).",
    "신청 화면의 통장 계좌는 KUTIS에 등록된 계좌와 같아야 해요.",
  ],
  documents: ["없음(시스템에서 포인트를 골라 신청)"],
  payment: "확인 필요: 유형Ⅱ 안내 페이지는 '2학기 차년도 2월 중', 대학일자리플러스센터 페이지는 '2학기 1월 중'이라고 달라요",
  contact: "전공설계융합지원센터(진리관 1층 1102호) 031-249-9543·9545",
  unknowns: [
    "교내 비교과 프로그램마다 주는 포인트는 프로그램별로 따로 정해져서, 한데 모은 공식 표를 찾지 못했어요.",
    "지급 시기는 안내 페이지마다 달라 담당 부서 확인이 필요해요.",
  ],
};
export type { ScholarshipGuide } from "./schema.ts";
