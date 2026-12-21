/** 화면별 문구와 구조를 한곳에 모은다. 컴포넌트·내보내기 검사는 이 데이터만 본다. */

export type ScreenKey = "info" | "recommend" | "prepare" | "vault" | "calendar" | "login";

export type ScreenPath = `/${ScreenKey}`;

export type ShapeKind = "c" | "t" | "s";

export type ScreenSpec = {
  readonly key: ScreenKey;
  readonly path: ScreenPath;
  /** 1·2·3 단계 화면이면 번호, 아니면 null */
  readonly step: number | null;
  readonly navLabel: string;
  readonly shape: ShapeKind;
  readonly title: string;
  readonly lead: string;
  /** 정적 HTML의 description·OG 설명 */
  readonly description: string;
};

export const SITE_NAME = "대학생zip";

/** 주요 화면 순서(내비게이션 순서와 같다) */
export const SCREEN_ORDER: readonly ScreenKey[] = [
  "info",
  "recommend",
  "prepare",
  "vault",
  "calendar",
  "login",
];

export const SCREENS: Readonly<Record<ScreenKey, ScreenSpec>> = {
  info: {
    key: "info",
    path: "/info",
    step: 1,
    navLabel: "내 정보",
    shape: "c",
    title: "내 정보",
    lead: "한 번만 넣어 두면 졸업학점·장학금·청년정책·인턴·취업·캘린더에 모두 반영돼요.",
    description: "한 번 입력해 두면 졸업학점·장학금·청년정책·인턴·취업·캘린더에 모두 반영돼요.",
  },
  recommend: {
    key: "recommend",
    path: "/recommend",
    step: 2,
    navLabel: "장학·지원금",
    shape: "t",
    title: "장학·지원금",
    lead: "내 조건에 맞는 교내·교외 장학금과 온통청년 청년정책·지원금을 한곳에서 챙겨요.",
    description: "내 조건에 맞는 교내·교외 장학금과 온통청년 청년정책·지원금을 한눈에 보여 줘요.",
  },
  prepare: {
    key: "prepare",
    path: "/prepare",
    step: 3,
    navLabel: "신청 준비함",
    shape: "s",
    title: "신청 준비함",
    lead: "담은 장학금마다 필요한 서류를 서류함 파일과 이어 두고, 마감일을 챙겨요.",
    description: "담은 장학금의 서류·마감일·진행 상태를 한곳에서 챙겨요.",
  },
  vault: {
    key: "vault",
    path: "/vault",
    step: null,
    navLabel: "서류함",
    shape: "s",
    title: "서류함",
    lead: "자기소개서·성적증명서·자격증·어학 성적을 한 번 올려 두고 장학금·취업에 다시 써요.",
    description: "자격증·어학·성적 서류를 모아 두고 장학금·취업 지원에 다시 써요.",
  },
  calendar: {
    key: "calendar",
    path: "/calendar",
    step: null,
    navLabel: "일정 캘린더",
    shape: "t",
    title: "일정 캘린더",
    lead: "검수를 마친 교내·국가장학금·청년정책·근로장려금·학사 일정을 한 달력에서 챙겨요.",
    description: "검수를 마친 장학금·청년정책·근로장려금·학사 일정과 원문 링크를 한눈에 봐요.",
  },
  login: {
    key: "login",
    path: "/login",
    step: null,
    navLabel: "로그인",
    shape: "c",
    title: "로그인",
    lead: "구글·카카오 계정으로 시작해요. 학교 포털 계정은 받지 않아요.",
    description: "구글·카카오 계정으로 시작해요. 학교 포털 계정은 받지 않아요.",
  },
};

export const HOME_META = {
  title: `${SITE_NAME} · 경기대 대학생활 통합 매니저`,
  description: "내 정보 한 번으로 졸업학점·필수과목·장학금·청년정책·인턴·취업·캘린더를 한 번에 챙겨요.",
} as const;

export const NOT_FOUND_META = {
  title: `페이지를 찾을 수 없어요 · ${SITE_NAME}`,
  description: "주소가 바뀌었거나 없는 화면이에요. 처음 화면에서 다시 시작해 주세요.",
} as const;

export function pageTitle(key: ScreenKey): string {
  return `${SCREENS[key].title} · ${SITE_NAME}`;
}
