import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import worker, { type Env } from "./index.ts";

const env: Env = {};
const ctx = {} as ExecutionContext;

function expectCommonHeaders(response: Response): void {
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(
    response.headers.get("permissions-policy"),
    "camera=(), geolocation=(), microphone=()",
  );
}

test("GET /health는 200과 서비스 상태를 돌려준다", async () => {
  const response = await worker.fetch(new Request("https://api.test/health"), env, ctx);

  assert.equal(response.status, 200);
  expectCommonHeaders(response);
  assert.equal(response.headers.get("allow"), null);
  assert.deepEqual(await response.json(), { status: "ok", service: "kgu-api" });
});

test("GET /health?check=1도 같은 경로로 처리한다", async () => {
  const response = await worker.fetch(new Request("https://api.test/health?check=1"), env, ctx);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok", service: "kgu-api" });
});

test("POST /health는 405와 Allow: GET을 돌려준다", async () => {
  const response = await worker.fetch(
    new Request("https://api.test/health", { method: "POST" }),
    env,
    ctx,
  );

  assert.equal(response.status, 405);
  expectCommonHeaders(response);
  assert.equal(response.headers.get("allow"), "GET");
  assert.deepEqual(await response.json(), { error: "method_not_allowed" });
});

test("PUT·DELETE /health도 405로 막는다", async () => {
  for (const method of ["PUT", "DELETE", "PATCH"]) {
    const response = await worker.fetch(
      new Request("https://api.test/health", { method }),
      env,
      ctx,
    );
    assert.equal(response.status, 405, method);
    assert.equal(response.headers.get("allow"), "GET", method);
  }
});

test("모르는 경로는 404를 돌려준다", async () => {
  const response = await worker.fetch(new Request("https://api.test/nope"), env, ctx);

  assert.equal(response.status, 404);
  expectCommonHeaders(response);
  assert.deepEqual(await response.json(), { error: "not_found" });
});

test("빈 scheduled()는 예외 없이 끝난다", async () => {
  const controller = { scheduledTime: 0, cron: "0 22 * * *", noRetry: () => {} } as ScheduledController;
  await assert.doesNotReject(() => worker.scheduled(controller, env, ctx));
});

test("wrangler.jsonc 크론은 0 22 * * * (07:00 KST)다", () => {
  const configPath = join(dirname(fileURLToPath(import.meta.url)), "../wrangler.jsonc");
  const raw = readFileSync(configPath, "utf8");
  assert.match(raw, /"main"\s*:\s*"src\/index\.ts"/);
  assert.match(raw, /"crons"\s*:\s*\[\s*"0 22 \* \* \*"\s*\]/);
});
