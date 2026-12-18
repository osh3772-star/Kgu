import type { CalendarScheduleItem } from "./matching.ts";

/**
 * 2026-12-18(KST) 기준 공식 사이트(docs/sources.md)에서 직접 확인한 실제 일정 시드.
 * 모든 항목은 공식 sourceUrl과 검수 시각을 포함하며, 학생 캘린더 데모의 기준 데이터다.
 */
export const SEED_VERIFIED_SCHEDULES: readonly CalendarScheduleItem[] = [
  {
    id: "kosaf-national-2027-1",
    kind: "national_scholarship",
    title: "국가장학금 1차 신청 (2027년 1학기)",
    startsAt: "2026-11-24T09:00:00+09:00",
    endsAt: "2027-01-07T18:00:00+09:00",
    amount: "소득구간별 등록금 지원 (기초·차상위~9구간)",
    summary:
      "재학생은 원칙적으로 1차 신청이 필수예요. 1차를 놓치면 재학 중 구제신청을 최대 2회까지만 쓸 수 있어 미리 신청하는 편이 안전해요.",
    evidenceQuote:
      "2027년 1학기 국가장학금 1차 신청기간: 2026. 11. 24.(화) 09:00 ~ 2027. 1. 7.(목) 18:00",
    sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
    sourceLabel: "한국장학재단 공지",
    status: "verified",
    target: {
      maxIncomeBand: 9,
      note: "기초·차상위(0구간)부터 9구간까지 신청 가능",
    },
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
  {
    id: "kosaf-work-2027-1",
    kind: "national_scholarship",
    title: "국가근로장학금 1차 신청 (2027년 1학기)",
    startsAt: "2026-11-24T09:00:00+09:00",
    endsAt: "2027-01-07T18:00:00+09:00",
    amount: "교내·교외 근로 시급 지급",
    summary:
      "방학 집중근로와 학기 중 교내·교외 근로에 참여하려면 1차 통합 신청 기간 안에 먼저 신청해 두어야 해요.",
    evidenceQuote:
      "2027년 1학기 국가근로장학금 1차 학생 신청: 2026. 11. 24. 09:00 ~ 2027. 1. 7. 18:00",
    sourceUrl: "https://www.kosaf.go.kr",
    sourceLabel: "한국장학재단",
    status: "verified",
    target: {
      maxIncomeBand: 9,
      note: "학자금 지원구간 9구간 이하 재학생",
    },
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
  {
    id: "nts-eitc-half-2027",
    kind: "tax",
    title: "근로장려금 반기신청 (2026년 하반기 소득)",
    startsAt: "2027-03-01T09:00:00+09:00",
    endsAt: "2027-03-15T23:59:00+09:00",
    amount: "단독가구 기준 소득 구간별 차등 지급",
    summary:
      "아르바이트 등 근로소득이 있는 학생도 단독가구 요건을 충족하면 신청할 수 있어요. 홈택스·손택스에서 5분 내로 조회·신청해요.",
    evidenceQuote:
      "하반기분 근로장려금 반기신청 기간: 매년 3월 1일 ~ 3월 15일",
    sourceUrl:
      "https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=40397&cntntsId=238977",
    sourceLabel: "국세청 근로·자녀장려금",
    status: "verified",
    target: {
      requiresParttimeJob: true,
      note: "근로소득이 있는 학생 대상",
    },
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
  {
    id: "nts-income-tax-2027",
    kind: "tax",
    title: "종합소득세 정기신고 (알바 3.3% 환급 확인)",
    startsAt: "2027-05-01T09:00:00+09:00",
    endsAt: "2027-05-31T23:59:00+09:00",
    amount: "원천징수 3.3% 기납부세액 환급 가능",
    summary:
      "아르바이트나 과외·프리랜서로 3.3% 세금을 떼고 급여를 받았다면, 5월 종합소득세 신고로 돌려받을 세금이 있는지 홈택스에서 꼭 확인하세요.",
    evidenceQuote: "종합소득세 확정신고·납부 법정 기한: 매년 5월 1일 ~ 5월 31일",
    sourceUrl: "https://www.hometax.go.kr",
    sourceLabel: "국세청 홈택스",
    status: "verified",
    target: {
      requiresParttimeJob: true,
      note: "3.3% 사업·기타소득 원천징수 이력이 있는 학생",
    },
    verifiedAt: "2026-12-18T09:00:00+09:00",
    recurringLabel: "매년 5월",
  },
  {
    id: "kgu-miraejobkki-2-2026-2",
    kind: "extracurricular",
    title: "경기대 미래잡끼 장학금 유형Ⅱ (2026년 2학기)",
    startsAt: "2026-12-09T10:00:00+09:00",
    endsAt: "2026-12-11T23:59:00+09:00",
    amount: "KGU+ 비교과 포인트 구간별 지급",
    summary:
      "신청 기간이 단 3일뿐이라 가장 많이 놓치는 교내 비교과 장학금이에요. 이번 학기는 마감되었으니 다음 학기 KGU+ 포인트를 미리 쌓아 두세요.",
    evidenceQuote:
      "2026학년도 2학기 미래잡끼 장학금 유형Ⅱ 신청: 2026. 12. 9.(수) 10:00 ~ 12. 11.(금) 23:59",
    sourceUrl: "https://www.kyonggi.ac.kr/CEP/index.do",
    sourceLabel: "경기대 KGU+ · 미래잡끼",
    status: "verified",
    target: {
      grades: [1, 2, 3, 4],
      note: "KGU+ 비교과 포인트 보유 재학생",
    },
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
  {
    id: "kgu-miraejobkki-1-2026-2",
    kind: "scholarship",
    title: "경기대 미래잡끼 장학금 유형Ⅰ (2026년 2학기)",
    startsAt: "2026-11-30T00:00:00+09:00",
    endsAt: "2026-12-04T23:59:00+09:00",
    amount: "어학·자격증 취득 등급별 장학금",
    summary:
      "토익·오픽 등 어학 성적이나 국가·공인 자격증을 취득한 재학생이 신청하는 장학금이에요. 서류는 인재개발처 이메일로 접수해요.",
    evidenceQuote:
      "2026-2 미래잡끼 유형Ⅰ 신청 기간: 2026. 11. 30. ~ 12. 4. (서류 제출: job2@kgu.ac.kr)",
    sourceUrl: "https://job.kyonggi.ac.kr/ko/intro/notice",
    sourceLabel: "경기대 인재개발처 공지",
    status: "verified",
    target: {
      grades: [1, 2, 3, 4],
      note: "어학·자격증 취득 재학생",
    },
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
];

export type SampleNoticePreset = {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly sourceUrl: string;
  readonly rawText: string;
};

/** 경진대회 시연 시 클릭 한 번으로 AI 추출 → 검수 → 공개 흐름을 보여 주기 위한 샘플 공지. */
export const SAMPLE_NOTICE_PRESETS: readonly SampleNoticePreset[] = [
  {
    id: "sample-kgu-scholarship",
    label: "샘플 1 · 경기대 교내 장학 공지",
    title: "2027학년도 1학기 경기대 성적향상·미래역량 장학금 신청 안내",
    sourceUrl: "https://www.kyonggi.ac.kr/scholarship/index.do",
    rawText:
      "[경기대학교 장학지원팀]\n2027학년도 1학기 성적향상·미래역량 장학금 신청을 아래와 같이 안내합니다.\n1. 신청 기간: 2026.12.22 09:00 ~ 2027.01.05 17:00\n2. 지원 대상: 2학년, 3학년, 4학년 재학생 중 소득분위 8구간 이하 학생\n3. 지원 금액: 최대 100만원 지급 (등록금 범위 내)\n4. 신청 방법: 경기대 장학지원팀 공지 확인 후 KGU+ 신청서 제출",
  },
  {
    id: "sample-tax-parttime",
    label: "샘플 2 · 아르바이트 학생 장려금 안내",
    title: "2027년 상반기 아르바이트 대학생 근로장려금 신청 안내",
    sourceUrl:
      "https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=40397&cntntsId=238977",
    rawText:
      "[국세청 안내]\n아르바이트 및 단기 근로소득이 있는 대학생을 위한 근로장려금 반기신청을 안내합니다.\n신청 기간: 2027-03-01 09:00 ~ 2027-03-15 23:59\n지원 금액: 단독가구 최대 165만원 지급\n신청 대상: 2026년 하반기 아르바이트 등 근로소득이 있는 단독가구",
  },
];
