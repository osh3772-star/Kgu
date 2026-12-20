/**
 * 지퍼 그림의 모양 계산. 화면에 그리는 일은 부르는 쪽이 한다.
 * 브라우저에 기대지 않는 순수 함수만 둔다.
 */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** x 자리에서 위·아래로 벌어진 정도(px) */
export type Gape = (x: number) => readonly [number, number];

/** 지퍼 윗줄과 아랫줄의 SVG 경로. offset만큼 바깥으로 민다. extra는 꼭 지나야 하는 x */
export function zipRails(
  width: number,
  y: number,
  gape: Gape,
  offset: number,
  extra: readonly number[],
): readonly [string, string] {
  const xs = [...extra];
  const steps = clamp(Math.round(width / 9), 56, 120);
  for (let index = 0; index <= steps; index += 1) xs.push(-20 + ((width + 40) * index) / steps);
  xs.sort((a, b) => a - b);
  const upper: string[] = [];
  const lower: string[] = [];
  for (const x of xs) {
    const [up, down] = gape(x);
    upper.push(`${x.toFixed(1)} ${(y - up - 3 - offset).toFixed(1)}`);
    lower.push(`${x.toFixed(1)} ${(y + down + 3 + offset).toFixed(1)}`);
  }
  return [`M${upper.join("L")}`, `M${lower.join("L")}`];
}

/** 윗줄과 아랫줄 사이를 채우는 경로 */
export function zipInside(upper: string, lower: string): string {
  return `${upper}L${lower.slice(1).split("L").reverse().join("L")}Z`;
}

export type MouthShape = {
  /** 부드럽게 바꾼 열린 정도 */
  readonly ease: number;
  readonly y: number;
  readonly up: number;
  readonly down: number;
  /** 손잡이 x */
  readonly puller: number;
  readonly start: number;
  readonly power: number;
};

export const SMALL_WIDTH = 820;

/**
 * 화면을 덮은 천의 지퍼. slider는 손잡이 자리(화면 비율), progress는 스크롤로 열린 정도(0~1).
 * 손으로 닫아 둔 상태(slider가 작음)여도 progress가 1이면 손잡이는 반드시 화면 밖에 있다.
 */
export function mouthShape(width: number, height: number, slider: number, progress: number): MouthShape {
  const small = width <= SMALL_WIDTH;
  const y = height * (small ? 0.735 : 0.725);
  const ease = progress * progress * (3 - 2 * progress);
  const up = height * (small ? 0.135 : 0.185);
  const down = height * (small ? 0.125 : 0.17);
  return {
    ease,
    y,
    up: up + (y + 110 - up) * ease,
    down: down + (height - y + 110 - down) * ease,
    puller: slider * width + (width * 1.7 - slider * width) * ease,
    start: -width * 0.22 - ease * width * 0.6,
    power: 0.62 - 0.5 * ease,
  };
}

/** 손을 뗐을 때 지퍼를 마저 열지. dx는 오른쪽으로 당긴 거리(px), speed는 손을 떼는 순간의 빠르기(px/ms) */
export function pullOpens(dx: number, speed: number, width: number): boolean {
  return dx > clamp(width * 0.1, 40, 90) || (dx > 14 && speed > 0.45);
}

/** 학점 지퍼를 민 거리만큼 바뀐 학점 */
export function draggedCredits(from: number, dx: number, track: number, total: number): number {
  return Math.round(clamp(from + (dx / Math.max(1, track)) * total, 0, total));
}

/** x 자리가 벌어진 비율(0~1) */
export function mouthGap(shape: MouthShape, x: number): number {
  if (x >= shape.puller) return 0;
  const t = clamp((x - shape.start) / (shape.puller - shape.start), 0, 1);
  return Math.sin(Math.PI * t) ** shape.power;
}

/** 채운 학점만큼 잠긴 지퍼: 손잡이 뒤로 벌어진 깊이(px) */
export function openAfter(x: number, puller: number, span: number, depth: number, power: number): number {
  return x <= puller ? 0 : Math.sin((Math.PI / 2) * clamp((x - puller) / span, 0, 1)) ** power * depth;
}
