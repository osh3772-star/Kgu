import assert from "node:assert/strict";
import { test } from "node:test";

import { snapClassTime } from "@kgu/shared";

import { findTimetable, type FoundTimetable, type Pixels } from "../src/lib/timetable-vision.ts";

type Rgb = readonly [number, number, number];
/** [요일 열, 시작(분), 끝(분), 색] */
type Lesson = readonly [col: number, start: number, end: number, color: Rgb];

const at = (hour: number, minute = 0): number => hour * 60 + minute;
const RED: Rgb = [242, 134, 117];
const BLUE: Rgb = [120, 163, 232];
const GREEN: Rgb = [167, 202, 112];
/** 에브리타임 웹의 옅은 칸. 바탕(248)과 16밖에 차이 나지 않는다 */
const FAINT: Rgb = [242, 232, 232];

type Look = {
  readonly lessons: readonly Lesson[];
  readonly page?: Rgb;
  readonly cell?: Rgb;
  readonly line?: Rgb;
  /** 한 시간 높이(px) */
  readonly hour?: number;
  readonly hours?: readonly [number, number];
  readonly left?: number;
  readonly top?: number;
  /** 칸이 세로줄까지 덮어 옆 요일 칸과 맞닿는다 */
  readonly touching?: boolean;
  /** 압축 잡음처럼 흔드는 정도 */
  readonly noise?: number;
  readonly extra?: (fill: (x0: number, y0: number, x1: number, y1: number, color: Rgb) => void) => void;
};

/** 시간표 화면을 픽셀로 그린다: 머리글, 시각 줄, 색칠한 칸, 칸 속 흰 글자 */
function draw(look: Look): Pixels {
  const { lessons, page = [255, 255, 255], cell = page, line = [236, 236, 236], hour = 60, hours = [9, 18], left = 40, top = 70, noise = 0 } = look;
  const colWidth = 70;
  const labels = 24;
  const width = left * 2 + labels + colWidth * 5 + 1;
  const height = top + 24 + hour * (hours[1] - hours[0]) + 80;
  const data = new Uint8ClampedArray(width * height * 4);
  const fill = (x0: number, y0: number, x1: number, y1: number, [r, g, b]: Rgb): void => {
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(height, Math.round(y1)); y += 1) {
      for (let x = Math.max(0, x0); x < Math.min(width, x1); x += 1) {
        data.set([r, g, b, 255], (y * width + x) * 4);
      }
    }
  };
  fill(0, 0, width, height, page);
  const body = top + 24;
  const bottom = body + hour * (hours[1] - hours[0]);
  fill(left, top, left + labels + colWidth * 5 + 1, bottom, cell);
  for (let h = 0; h <= hours[1] - hours[0]; h += 1) fill(left, body + h * hour, left + labels + colWidth * 5 + 1, body + h * hour + 1, line);
  fill(left, top, left + labels + colWidth * 5 + 1, top + 1, line);
  for (let c = 0; c <= 5; c += 1) fill(left + labels + c * colWidth, top, left + labels + c * colWidth + 1, bottom, line);
  for (const [col, start, end, color] of lessons) {
    const x0 = left + labels + col * colWidth + (look.touching && col > 0 ? 0 : 1);
    const y0 = body + ((start - hours[0] * 60) / 60) * hour;
    const y1 = body + ((end - hours[0] * 60) / 60) * hour;
    fill(x0, y0, left + labels + (col + 1) * colWidth, y1, color);
    // 글자 두 줄: 세로 획을 촘촘히 세워 흉내 낸다. 첫 줄은 칸 끝까지 찬다
    for (const [row, long] of [[5, colWidth - 8], [19, 34]] as const) {
      for (let x = 4; x < long; x += 5) fill(x0 + x, y0 + row, x0 + x + 3, Math.min(y1 - 2, y0 + row + 10), [255, 255, 255]);
    }
  }
  look.extra?.(fill);
  if (noise > 0) {
    let seed = 7;
    for (let i = 0; i < data.length; i += 1) {
      if (i % 4 === 3) continue;
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      data[i] = (data[i] ?? 0) + ((seed >> 16) % (noise * 2 + 1)) - noise;
    }
  }
  return { data, width, height };
}

/** 첫 칸의 요일·시각을 아는 값에 맞춰 나머지를 요일·시각으로 바꾼다(실제로는 AI가 대략 읽은 시각으로 맞춘다) */
function times(found: FoundTimetable | null, lessons: readonly Lesson[]): string[] {
  assert.ok(found, "시간표를 찾지 못했습니다.");
  const sorted = [...lessons].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const [first] = sorted;
  const [block] = found.blocks;
  assert.ok(first && block);
  const base = Math.round((first[1] - block.from * 60) / 60) * 60;
  return found.blocks.map((item) => {
    const [start, end] = snapClassTime(base + item.from * 60, base + item.to * 60, (60 / found.lineGap) * 3);
    return `${item.col - block.col + first[0]} ${start}-${end}`;
  });
}
const answer = (lessons: readonly Lesson[]): string[] =>
  [...lessons].sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([col, start, end]) => `${col} ${start}-${end}`);

const WEEK: readonly Lesson[] = [
  [0, at(10, 30), at(11, 45), RED],
  [2, at(10, 30), at(11, 45), RED],
  [1, at(9), at(10, 15), GREEN],
  [3, at(9), at(10, 15), GREEN],
  [1, at(16, 30), at(17, 45), BLUE],
  [4, at(12), at(14, 50), BLUE],
];

test("75분 수업까지 칸 위치로 시각을 잰다", () => {
  assert.deepEqual(times(findTimetable(draw({ lessons: WEEK })), WEEK), answer(WEEK));
});

test("어두운 화면·작은 화면·압축 잡음에서도 같은 시각이 나온다", () => {
  const looks: readonly Omit<Look, "lessons">[] = [
    { page: [17, 17, 17], line: [44, 44, 46] },
    { hour: 42 },
    { noise: 4 },
    { hour: 48, noise: 6 },
  ];
  for (const look of looks) {
    assert.deepEqual(times(findTimetable(draw({ lessons: WEEK, ...look })), WEEK), answer(WEEK), JSON.stringify(look));
  }
});

test("바탕과 거의 같은 옅은 칸, 화면 바탕과 표 바탕이 다른 경우도 찾는다", () => {
  const faint: readonly Lesson[] = [
    [1, at(9), at(11, 50), FAINT],
    [4, at(12), at(14, 50), [222, 232, 246]],
  ];
  assert.deepEqual(times(findTimetable(draw({ lessons: faint, page: [248, 248, 248], line: [225, 225, 225] })), faint), answer(faint));
  assert.deepEqual(times(findTimetable(draw({ lessons: WEEK, page: [230, 230, 235], cell: [255, 255, 255] })), WEEK), answer(WEEK));
});

test("이웃 요일의 같은 색 칸은 나누고, 바로 이어진 다른 수업은 합치지 않는다", () => {
  const lessons: readonly Lesson[] = [
    [0, at(9), at(10, 15), RED],
    [1, at(9), at(10, 15), RED],
    [2, at(9), at(10, 30), RED],
    [2, at(10, 30), at(12), BLUE],
  ];
  assert.deepEqual(times(findTimetable(draw({ lessons, touching: true })), lessons), answer(lessons));
});

test("이름이 찍힌 옆 메뉴와 위쪽 단추는 표 밖으로 잘라 낸다", () => {
  const found = findTimetable(
    draw({
      lessons: WEEK,
      left: 220,
      top: 90,
      extra: (fill) => {
        fill(10, 90, 200, 130, [255, 236, 200]);
        fill(10, 140, 200, 400, [240, 244, 250]);
        fill(700, 20, 790, 60, [249, 31, 21]);
      },
    }),
  );
  assert.ok(found);
  assert.equal(found.blocks.length, WEEK.length);
  assert.ok(found.table.x0 >= 215 && found.table.x0 <= 222, `왼쪽 ${found.table.x0}`);
  assert.ok(found.table.y0 >= 80 && found.table.y0 <= 91, `위 ${found.table.y0}`);
  assert.ok(found.table.x1 <= 220 + 24 + 350 + 4, `오른쪽 ${found.table.x1}`);
});

test("색칠된 요일 머리글은 수업으로 세지 않는다", () => {
  const header = (fill: (x0: number, y0: number, x1: number, y1: number, color: Rgb) => void): void => {
    for (let c = 0; c < 5; c += 1) fill(65 + c * 70, 71, 134 + c * 70, 94, [214, 224, 240]);
  };
  assert.deepEqual(times(findTimetable(draw({ lessons: WEEK, extra: header })), WEEK), answer(WEEK));
  // 머리글만 색이 있고 수업 칸에 색이 없는 표는 칸을 못 찾은 것으로 본다(이미지 전체를 AI에 맡긴다)
  assert.equal(findTimetable(draw({ lessons: [], extra: header })), null);
  // 다섯 요일 모두 같은 시각에 시작해도, 색이 다르면 머리글이 아니라 수업이다
  const busy: readonly Lesson[] = [RED, GREEN, RED, GREEN, BLUE].map((color, col): Lesson => [col, at(9), at(10, 15), color]);
  assert.deepEqual(times(findTimetable(draw({ lessons: busy })), busy), answer(busy));
});

test("시간표가 아니면 null이다", () => {
  assert.equal(findTimetable(draw({ lessons: [] })), null);
  const blank = new Uint8ClampedArray(200 * 200 * 4).fill(255);
  assert.equal(findTimetable({ data: blank, width: 200, height: 200 }), null);
});
