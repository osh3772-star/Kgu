import assert from "node:assert/strict";
import { test } from "node:test";

import { sizeOf } from "../src/lib/size.ts";

const shape = (width: number, height: number, fontScale = 1): string => {
  const { two, side, landscape } = sizeOf({ width, height, fontScale });
  return `${side ? "옆에 펼침" : two ? "두 줄" : "한 줄"}${landscape ? ", 가로" : ""}`;
};

test("모양은 기기 이름이 아니라 창의 너비로 정한다", () => {
  assert.equal(shape(390, 844), "한 줄", "휴대폰");
  assert.equal(shape(600, 960), "한 줄", "작은 태블릿은 나누면 칸이 휴대폰보다 좁다");
  assert.equal(shape(744, 1133), "두 줄", "아이패드 미니");
  assert.equal(shape(1133, 744), "옆에 펼침, 가로");
  assert.equal(shape(1024, 1366), "옆에 펼침", "13인치는 세로로 들어도 넓다");
  assert.equal(shape(507, 820), "한 줄", "태블릿을 반으로 나눈 창");
  assert.equal(shape(841, 673), "두 줄, 가로", "펼친 접는 폰");
});

test("글자를 키우면 그만큼 좁은 화면으로 친다", () => {
  assert.equal(shape(820, 1180, 1.3), "한 줄");
  assert.equal(shape(1180, 820, 1.3), "두 줄, 가로");
  assert.equal(shape(1180, 820, 3), "두 줄, 가로", "앱의 글자는 1.5배까지만 커진다");
  assert.equal(shape(820, 1180, 0.8), "두 줄", "글자를 줄였다고 더 나누지는 않는다");
});
