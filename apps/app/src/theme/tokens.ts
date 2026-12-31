/**
 * 대학생zip 통합 디자인 토큰 (패브릭 베이지 · 딥네이비 · 오렌지 포인트).
 * (이전 장학닷컴 연두·진초록 원본은 archive/jangak-legacy/tokens-green.ts에 보관)
 *
 * 색 대비는 WCAG AA(4.5:1 이상)·주요 본문 AAA(7:1 이상)를 모두 충족한다.
 *   - ink / paper: 11.7:1, inkSoft / paper: 9.2:1, muted / paper: 6.5:1
 *   - inverse / primary: 11.2:1, accent / ink: 6.3:1, accentInk / accentSoft: 7.9:1
 * 서체는 배스킨라빈스 R(굵기 한 가지)과 Wanted Sans를 함께 써 크기·색으로 위계를 만든다.
 */
export const colors = {
  paper: "#F3E8D2",
  surface: "#FFFDFA",
  surfaceMuted: "#F5EFE3",
  ink: "#102A46",
  inkSoft: "#1D3C5E",
  muted: "#3B516A",
  line: "#DFD3BD",
  lineStrong: "#B9A98D",
  primary: "#163B63",
  primaryPressed: "#0E2845",
  primarySoft: "#E3ECF5",
  accent: "#F29F3D",
  accentSoft: "#FFF1CE",
  accentBorder: "#D48A1C",
  accentInk: "#6B3F00",
  inverse: "#FFFDF8",
  artCell: "#E7D9BE",
  ok: "#146C3B",
  okSoft: "#DCF2E4",
  no: "#B42318",
  noSoft: "#FDDCD8",
} as const;

/** 제목·숫자용 글꼴. public/fonts에 원본 OTF를 그대로 둔다. */
export const fonts = {
  family:
    "'BRR', 'Wanted Sans Variable', 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', system-ui, sans-serif",
  file: "/fonts/baskinrobbins-r.otf",
  /** 본문과 작은 글씨용. 굵기가 여러 가지라 작은 글자도 또렷하고 강조가 보인다 */
  body: "'Wanted Sans Variable', 'Pretendard', 'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif",
  bodyFile: "/fonts/wanted-sans-common.woff2",
  /** 자주 안 쓰는 한글 8,822자. 그 글자가 화면에 있을 때만 받는다 */
  bodyRareFile: "/fonts/wanted-sans-rare.woff2",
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
