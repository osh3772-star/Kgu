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

/** 첫 화면 가방: 화면 코드가 이보다 늦으면 CSS가 알아서 지퍼를 연다(ms) */
export const BAG_WAIT = 2400;
/** 첫 화면 가방: 손잡이를 당기기 시작해 흔들림이 멎을 때까지(ms) */
export const BAG_MOVE = 2000;

/** 이 너비 이하면 휴대폰 화면으로 본다(CSS의 max-width:820px와 같다) */
export const SMALL_WIDTH = 820;

/** 채운 학점만큼 잠긴 지퍼: 손잡이 뒤로 벌어진 깊이(px) */
export function openAfter(x: number, puller: number, span: number, depth: number, power: number): number {
  return x <= puller ? 0 : Math.sin((Math.PI / 2) * clamp((x - puller) / span, 0, 1)) ** power * depth;
}
