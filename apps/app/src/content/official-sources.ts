/**
 * 캘린더 화면의 공식 사이트 바로가기.
 * 2026-12-18(KST)에 실제 브라우저로 직접 열어 주소와 화면을 확인했다.
 * 주소가 바뀌면 이 파일과 docs/sources.md를 같이 고친다.
 */
export const OFFICIAL_SOURCES_CHECKED_AT = "2026-12-18";

export type OfficialSourceGroup = "school" | "national" | "tax";

export type OfficialSource = {
  readonly id: string;
  readonly group: OfficialSourceGroup;
  readonly groupLabel: string;
  readonly title: string;
  readonly detail: string;
  readonly url: string;
};

export const OFFICIAL_SOURCES: readonly OfficialSource[] = [
  {
    id: "kgu-scholarship",
    group: "school",
    groupLabel: "학교",
    title: "경기대 장학지원팀",
    detail: "교내·교외 장학금 공지와 문의처",
    url: "https://www.kyonggi.ac.kr/scholarship/index.do",
  },
  {
    id: "kgu-academic-calendar",
    group: "school",
    groupLabel: "학교",
    title: "경기대 학사일정",
    detail: "개강·수강신청·성적 기간",
    url: "https://www.kyonggi.ac.kr/www/selectTnSchafsSchdulListUS.do?key=5695&sc1=10",
  },
  {
    id: "kgu-plus",
    group: "school",
    groupLabel: "학교",
    title: "경기대 KGU+ · 미래잡끼",
    detail: "비교과 포인트와 유형Ⅱ 장학금 안내",
    url: "https://www.kyonggi.ac.kr/CEP/index.do",
  },
  {
    id: "kgu-job-center-notice",
    group: "school",
    groupLabel: "학교",
    title: "경기대 인재개발처 공지",
    detail: "미래잡끼 유형Ⅰ 신청 안내",
    url: "https://job.kyonggi.ac.kr/ko/intro/notice",
  },
  {
    id: "kosaf",
    group: "national",
    groupLabel: "국가",
    title: "한국장학재단",
    detail: "국가장학금·국가근로 신청",
    url: "https://www.kosaf.go.kr",
  },
  {
    id: "kosaf-notice",
    group: "national",
    groupLabel: "국가",
    title: "한국장학재단 공지",
    detail: "국가장학금·국가근로 신청 안내",
    url: "https://www.kosaf.go.kr/ko/notice.do",
  },
  {
    id: "nts-work-child-tax-credit",
    group: "tax",
    groupLabel: "세금",
    title: "국세청 근로·자녀장려금",
    detail: "신청 기간과 신청 방법",
    url: "https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=40397&cntntsId=238977",
  },
  {
    id: "hometax",
    group: "tax",
    groupLabel: "세금",
    title: "국세청 홈택스",
    detail: "장려금 신청·종합소득세 신고",
    url: "https://www.hometax.go.kr",
  },
];
