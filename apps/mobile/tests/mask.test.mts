import assert from "node:assert/strict";
import { test } from "node:test";

import "./setup.mts";
import type { Box } from "../src/lib/mask.ts";

const { cutAround, toPixels } = await import("../src/lib/mask.ts");

const [WIDTH, HEIGHT] = [40, 60];
const has = ({ x, y, w, h }: Box, px: number, py: number): boolean => px >= x && px < x + w && py >= y && py < y + h;

/** 모든 픽셀을 하나씩 본다: 가린 곳은 어느 조각에도 없고, 나머지는 꼭 한 조각에만 있다 */
function check(hidden: readonly Box[]): void {
  const pieces = cutAround(hidden, WIDTH, HEIGHT);
  for (const { x, y, w, h } of pieces) assert.ok(w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= WIDTH && y + h <= HEIGHT);
  for (let py = 0; py < HEIGHT; py += 1) {
    for (let px = 0; px < WIDTH; px += 1) {
      const masked = hidden.some((box) => has(box, px, py));
      assert.equal(pieces.filter((piece) => has(piece, px, py)).length, masked ? 0 : 1, `(${px}, ${py})`);
    }
  }
}

test("가린 곳은 한 픽셀도 조각에 들어가지 않고, 나머지는 빠짐없이 한 번씩 들어간다", () => {
  check([{ x: 10, y: 20, w: 15, h: 8 }]);
  check([{ x: 5, y: 5, w: 10, h: 10 }, { x: 22, y: 9, w: 12, h: 20 }, { x: 0, y: 50, w: 40, h: 4 }]);
});

test("겹치거나 끝에 걸친 칸, 전부 가린 장도 같다", () => {
  check([{ x: 8, y: 10, w: 20, h: 20 }, { x: 18, y: 20, w: 20, h: 20 }, { x: 12, y: 14, w: 4, h: 4 }]);
  check([{ x: 0, y: 0, w: 12, h: 6 }, { x: 28, y: 54, w: 12, h: 6 }]);
  assert.deepEqual(cutAround([{ x: 0, y: 0, w: WIDTH, h: HEIGHT }], WIDTH, HEIGHT), []);
});

test("가리지 않은 장은 통째로 한 조각이다", () => {
  assert.deepEqual(cutAround([], WIDTH, HEIGHT), [{ x: 0, y: 0, w: WIDTH, h: HEIGHT }]);
});

test("픽셀로 바꿀 때 바깥쪽으로 넓혀 글자 끝이 남지 않고, 사진 밖으로 나간 칸은 잘라 낸다", () => {
  assert.deepEqual(toPixels({ x: 0.101, y: 0.101, w: 0.1, h: 0.1 }, 100, 100), { x: 10, y: 10, w: 11, h: 11 });
  assert.deepEqual(toPixels({ x: -0.2, y: 0.9, w: 0.5, h: 0.4 }, 100, 100), { x: 0, y: 90, w: 30, h: 10 });
});
