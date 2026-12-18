/**
 * 디자인 토큰. 장학닷컴(장학금 AI 매니저) 디자인에서 가져온 연두·진초록 색이다.
 *
 * 색 대비는 WCAG AA(본문 4.5:1 이상)를 기준으로 잡았다.
 *   - ink / paper: 8.99:1, inkSoft / paper: 7.22:1, muted / paper: 5.67:1
 *   - inverse / primary: 8.52:1, accentInk / accentSoft: 6.21:1
 * 서체는 받은 디자인 그대로 배스킨라빈스 R(굵기 한 가지)을 쓴다. 그래서 굵기 대신 크기·색으로 위계를 만든다.
 */
export const colors = {
  paper: "#D6F0A0",
  surface: "#FBFFF0",
  surfaceMuted: "#F1F9DE",
  ink: "#0F4423",
  inkSoft: "#1D5330",
  muted: "#2C6340",
  line: "#C9E2A0",
  lineStrong: "#9CC46A",
  primary: "#14532D",
  primaryPressed: "#0E3F22",
  primarySoft: "#E4F5C3",
  accent: "#9FD35F",
  accentSoft: "#FFEEB0",
  accentBorder: "#D9A400",
  accentInk: "#7A4E00",
  inverse: "#EAFFC9",
  artCell: "#C2E57D",
  ok: "#14703F",
  okSoft: "#D2F2D8",
  no: "#B42318",
  noSoft: "#FDDCD8",
} as const;

/** 받은 디자인의 글꼴. public/fonts에 원본 OTF를 그대로 둔다. */
export const fonts = {
  family:
    "'BRR', 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', system-ui, sans-serif",
  file: "/fonts/baskinrobbins-r.otf",
} as const;

export const radii = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 30,
  pill: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const layout = {
  maxWidth: 1080,
  compactBreakpoint: 880,
  desktopPadding: 40,
  mobilePadding: 20,
} as const;

/** 터치 목표 최소 크기(px). 주요 버튼은 이보다 작아지지 않게 한다. */
export const touchTarget = 44;
