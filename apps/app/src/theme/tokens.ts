/**
 * 디자인 토큰.
 *
 * 색 대비는 WCAG AA(본문 4.5:1 이상)를 기준으로 잡았다.
 *   - ink / paper: 15.74:1, inkSoft / paper: 6.82:1, muted / paper: 5.45:1
 *   - inverse / primary: 6.50:1, accentInk / accentSoft: 6.53:1
 * 서체는 기기 기본 산세리프를 쓴다. 웹폰트 다운로드·깜빡임 없이 한글 가독성을 유지하기 위해서다.
 */
export const colors = {
  paper: "#F5F1E8",
  surface: "#FFFDF8",
  surfaceMuted: "#FAF7F0",
  ink: "#101828",
  inkSoft: "#475467",
  muted: "#596273",
  line: "#E7E1D5",
  lineStrong: "#D5CCB9",
  primary: "#1B4DE4",
  primaryPressed: "#153BB3",
  primarySoft: "#E9EEFF",
  accent: "#F2B33D",
  accentSoft: "#FFF3D6",
  accentBorder: "#F0DBA8",
  accentInk: "#7A4E00",
  inverse: "#FFFFFF",
  artCell: "#F0EBE1",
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
