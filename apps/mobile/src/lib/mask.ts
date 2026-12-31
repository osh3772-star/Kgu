/** 사진 위의 네모. 사진 크기에 대한 비율(0~1) */
export type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };

const clamp = (value: number, max: number): number => Math.min(max, Math.max(0, value));

/** 비율을 픽셀로. 가린 칸은 바깥쪽으로 반올림해 글자 끝이 한 줄도 남지 않게 한다 */
export function toPixels({ x, y, w, h }: Box, width: number, height: number): Box {
  const left = Math.floor(clamp(x, 1) * width);
  const top = Math.floor(clamp(y, 1) * height);
  return { x: left, y: top, w: Math.ceil(clamp(x + w, 1) * width) - left, h: Math.ceil(clamp(y + h, 1) * height) - top };
}

/**
 * 가린 칸(픽셀)을 뺀 나머지를 네모 조각으로 나눈다. PDF에는 이 조각만 넣는다.
 * 사진 위에 검은 칸을 덮기만 하면 받은 사람이 칸을 치우고 아래 글자를 볼 수 있다.
 */
export function cutAround(hidden: readonly Box[], width: number, height: number): Box[] {
  const lines = [...new Set([0, height, ...hidden.flatMap(({ y, h }) => [y, y + h])])].sort((a, b) => a - b);
  return lines.slice(1).flatMap((bottom, at) => {
    const top = lines[at] ?? 0;
    const pieces: Box[] = [];
    let x = 0;
    for (const box of hidden.filter(({ y, h }) => y < bottom && y + h > top).sort((a, b) => a.x - b.x)) {
      if (box.x > x) pieces.push({ x, y: top, w: box.x - x, h: bottom - top });
      x = Math.max(x, box.x + box.w);
    }
    if (x < width) pieces.push({ x, y: top, w: width - x, h: bottom - top });
    return pieces;
  });
}
