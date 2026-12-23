import assert from "node:assert/strict";
import { test } from "node:test";

import { installChunkRetry, withRetry } from "../src/lib/chunk-retry.ts";

/** fails번 실패한 뒤 성공하는 가짜 받기 함수 */
function loader(fails: number) {
  const calls: unknown[] = [];
  const load = async (path: string | readonly string[]) => {
    calls.push(path);
    if (calls.length <= fails) throw new Error("끊김");
  };
  return { calls, load };
}

test("화면 코드를 받다 끊기면 기다렸다가 두 번까지 다시 받는다", async () => {
  const waits: number[] = [];
  const wait = async (ms: number) => void waits.push(ms);
  const once = loader(0);
  await withRetry(once.load, wait)("my.js");
  assert.deepEqual([once.calls, waits], [["my.js"], []]);

  const twice = loader(2);
  await withRetry(twice.load, wait)(["a.js", "b.js"]);
  assert.deepEqual([twice.calls.length, waits], [3, [400, 1200]]);

  const down = loader(9);
  await assert.rejects(withRetry(down.load, wait)("my.js"), /끊김/);
  assert.equal(down.calls.length, 3);
});

test("브라우저에서만 감싸고, 이미 받은 파일인지 묻는 함수는 그대로 둔다", async () => {
  const isReady = () => true;
  const load = Object.assign(async () => {}, { isReady });
  const browser: Record<string, unknown> = { document: {}, __METRO_GLOBAL_PREFIX__: "x", x__loadBundleAsync: load };
  installChunkRetry(browser);
  assert.notEqual(browser["x__loadBundleAsync"], load);
  assert.equal((browser["x__loadBundleAsync"] as typeof load).isReady, isReady);

  const server: Record<string, unknown> = { __loadBundleAsync: load };
  installChunkRetry(server);
  assert.equal(server["__loadBundleAsync"], load);
  installChunkRetry({ document: {} });
});
