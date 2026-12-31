import assert from "node:assert/strict";
import { test } from "node:test";

import "./setup.mts";

const { needsUpdate } = await import("../src/lib/update.ts");

test("서버가 알려 준 가장 낮은 번호보다 옛 앱만 막는다", () => {
  assert.equal(needsUpdate({ minApp: "1.2.0" }, "1.1.9"), true);
  assert.equal(needsUpdate({ minApp: "1.10" }, "1.9.3"), true, "글자가 아니라 숫자로 견준다");
  assert.equal(needsUpdate({ minApp: "1.2.0" }, "1.2.0"), false);
  assert.equal(needsUpdate({ minApp: "1.2.0" }, "2.0.0"), false);
});

test("알 수 없으면 막지 않는다", () => {
  for (const notices of [null, {}, { minApp: "" }, { minApp: 2 }, { minApp: "latest" }]) assert.equal(needsUpdate(notices, "0.1.0"), false);
  assert.equal(needsUpdate({ minApp: "9.0.0" }, undefined), false);
});
