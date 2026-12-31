/** 이만큼 넓으면 칸을 두 줄로 놓는다(세로로 든 태블릿). 더 좁은데 나누면 칸 하나가 휴대폰보다 좁아진다 */
const TWO = 700;
/** 이만큼 넓으면 목록 옆에 고른 것을 바로 펼친다(가로로 든 태블릿) */
const SIDE = 1000;
/** 글자는 이 배수까지만 커진다(ui.tsx의 Txt) */
const MOST_ZOOM = 1.5;

export type Size = { readonly two: boolean; readonly side: boolean; readonly landscape: boolean };

/**
 * 화면의 모양은 기기가 아니라 지금 창의 크기로 정한다. 태블릿도 화면을 나누면 휴대폰만큼 좁아지고, 접는 폰은 펴면 넓어진다.
 * 글자를 키워 쓰는 학생에게는 그만큼 좁은 화면으로 친다. 나누면 한 줄에 몇 글자밖에 안 들어간다.
 */
export function sizeOf({ width, height, fontScale }: { readonly width: number; readonly height: number; readonly fontScale: number }): Size {
  const room = width / Math.min(Math.max(fontScale, 1), MOST_ZOOM);
  return { two: room >= TWO, side: room >= SIDE, landscape: width >= TWO && width > height };
}
