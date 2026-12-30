import assert from "node:assert/strict";
import { test } from "node:test";

import { clientErrorSchema } from "@kgu/shared";

import { errorReport } from "../src/lib/error-report.ts";

const from = (stack: string): Error => Object.assign(new TypeError("Cannot read properties of null"), { stack });

test("우리 코드에서 난 오류만, 누구인지 알 수 없게 신고한다", () => {
  const ours = from("TypeError: x\n    at h (https://kgu-calendar.pages.dev/_expo/static/js/web/my-abc123.js:1:2034)");
  const report = errorReport(ours, "/my", "window");
  assert.deepEqual(report, {
    message: "TypeError: Cannot read properties of null",
    path: "/my",
    where: "window",
    at: "/_expo/static/js/web/my-abc123.js:1:2034",
  });
  assert.equal(clientErrorSchema.safeParse(report).success, true);
  // 확장 프로그램의 오류는 보내지 않는다. 화면이 멈췄을 때는 자리를 몰라도 보낸다
  assert.equal(errorReport(from("at chrome-extension://abc/x.js:1:1"), "/my", "window"), null);
  assert.ok(errorReport(from("알 수 없음"), "/my", "screen"));
  assert.equal(errorReport("문자열", "/my", "screen"), null);
  assert.equal(errorReport(ours, "/calendar?code=secret", "screen")?.path, "/");
});
