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

export const SITE_NAME = "장학닷컴";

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
    lead: "학년·성적·소득분위를 넣으면 신청할 수 있는 장학금만 골라 드려요.",
    description: "학년·성적·소득분위를 넣으면 신청할 수 있는 장학금만 골라 드려요.",
  },
  recommend: {
    key: "recommend",
    path: "/recommend",
    step: 2,
    navLabel: "장학금 추천",
    shape: "t",
    title: "장학금 추천",
    lead: "조건을 못 채운 장학금은 빼고, 남은 장학금을 상·중·하로 나눴어요. 이유도 함께 보여 드려요.",
    description: "내 조건에 맞는 교내·교외 장학금을 적합도 상·중·하와 이유로 보여 줘요.",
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
    lead: "자기소개서·성적증명서·자격증·어학 성적을 한 번 올려 두고 여러 장학금에 다시 써요.",
    description: "장학금 서류를 카테고리별로 모아 두고 여러 장학금에 다시 써요.",
  },
  calendar: {
    key: "calendar",
    path: "/calendar",
    step: null,
    navLabel: "일정 캘린더",
    shape: "t",
    title: "일정 캘린더",
    lead: "검수를 마친 교내·국가장학금·근로장려금 일정만 보여 드려요. 원문 링크로 바로 확인해요.",
    description: "검수를 마친 교내·국가장학금·근로장려금 신청 일정과 원문 링크를 한눈에 봐요.",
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
  title: `${SITE_NAME} · 장학금 AI 매니저`,
  description: "내 조건에 맞는 장학금을 찾고, 서류까지 한 번에 준비해요. 경기대학교 학생을 위한 장학금 매니저.",
} as const;

export const NOT_FOUND_META = {
  title: `페이지를 찾을 수 없어요 · ${SITE_NAME}`,
  description: "주소가 바뀌었거나 없는 화면이에요. 처음 화면에서 다시 시작해 주세요.",
} as const;

export function pageTitle(key: ScreenKey): string {
  return `${SCREENS[key].title} · ${SITE_NAME}`;
}
