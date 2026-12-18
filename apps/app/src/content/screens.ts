/** 화면별 문구와 구조를 한곳에 모은다. 컴포넌트는 이 데이터만 받아 그린다. */

export type ScreenKey = "login" | "calendar" | "profile";

export type ScreenPath = "/login" | "/calendar" | "/profile";

export type ArtVariant = "brand" | "calendar" | "profile";

export type NextStep = {
  readonly title: string;
  readonly detail: string;
};

export type ScreenSpec = {
  readonly key: ScreenKey;
  readonly path: ScreenPath;
  readonly step: string;
  readonly navLabel: string;
  readonly eyebrow: string;
  readonly title: string;
  readonly description: string;
  readonly emptyTitle: string;
  readonly emptyBody: string;
  readonly art: ArtVariant;
  readonly artLabel: string;
  readonly nextSteps: readonly NextStep[];
};

export const SCREEN_ORDER: readonly ScreenKey[] = [
  "login",
  "calendar",
  "profile",
];

export const TOTAL_SCREENS = String(SCREEN_ORDER.length).padStart(2, "0");

export const SCREENS: Readonly<Record<ScreenKey, ScreenSpec>> = {
  login: {
    key: "login",
    path: "/login",
    step: "01",
    navLabel: "로그인",
    eyebrow: "시작하기",
    title: "로그인",
    description:
      "구글·카카오 계정으로 시작해요. 학교 포털 계정은 받지 않아요.",
    emptyTitle: "로그인 화면은 아직 비어 있어요.",
    emptyBody:
      "이번 단계에서는 화면과 이동 경로만 만들었어요. 로그인 기능은 다음 단계에서 연결해요.",
    art: "brand",
    artLabel: "시작하기",
    nextSteps: [
      {
        title: "구글·카카오 로그인 연결",
        detail: "학교 포털 계정 없이 시작해요.",
      },
      {
        title: "로그인 후 캘린더로 이동",
        detail: "이번 학기 일정을 바로 확인해요.",
      },
    ],
  },
  calendar: {
    key: "calendar",
    path: "/calendar",
    step: "02",
    navLabel: "캘린더",
    eyebrow: "데모 목표",
    title: "장학금 일정",
    description:
      "이번 학기 신청 일정을 한눈에 보고, 원문 링크로 바로 확인해요.",
    emptyTitle: "장학금 일정은 아직 비어 있어요.",
    emptyBody:
      "검수된 일정만 캘린더에 표시할 예정이에요. 지금은 화면 구조만 확인할 수 있어요.",
    art: "calendar",
    artLabel: "이번 학기",
    nextSteps: [
      {
        title: "검수된 일정만 캘린더에 표시",
        detail: "사람이 확인한 일정만 보여 줘요.",
      },
      {
        title: "원문 링크와 쉬운 설명",
        detail: "일정마다 근거를 바로 확인해요.",
      },
    ],
  },
  profile: {
    key: "profile",
    path: "/profile",
    step: "03",
    navLabel: "프로필",
    eyebrow: "나에게 맞추기",
    title: "프로필",
    description:
      "학년·학기 수·알바 여부를 입력하면 맞는 장학금을 골라 드려요.",
    emptyTitle: "프로필 화면은 아직 비어 있어요.",
    emptyBody:
      "입력한 내용은 맞는 일정을 고르는 데만 써요. 소득분위는 비워 두어도 괜찮아요.",
    art: "profile",
    artLabel: "나에게 맞추기",
    nextSteps: [
      {
        title: "학년·학기 수·알바 여부 입력",
        detail: "조건에 맞는 장학금을 골라 드려요.",
      },
      {
        title: "소득분위는 선택 입력",
        detail: "비워 두어도 앱은 그대로 동작해요.",
      },
    ],
  },
};
