import assert from "node:assert/strict";
import { test } from "node:test";

import worker from "./index.ts";

const ID = "0f5d7c1e-1111-4222-8333-444455556666";
const FILES = { fetch: async (url: string): Promise<Response> => (new URL(url).pathname === "/manifests/0.1.0/ios.json" ? new Response(JSON.stringify({ id: ID })) : new Response("없음", { status: 404 })) };
const ask = (headers: Record<string, string>, path = "/manifest"): Promise<Response> => worker.fetch(new Request(`https://updates.test${path}`, { headers }), { FILES });
const IOS = { "expo-platform": "ios", "expo-runtime-version": "0.1.0", "expo-protocol-version": "1" };

test("새 버전이 있으면 규격대로 내려준다", async () => {
  const answer = await ask(IOS);
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get("content-type"), "application/expo+json");
  assert.equal(answer.headers.get("expo-protocol-version"), "1");
  assert.equal(answer.headers.get("expo-sfv-version"), "0");
  assert.match(answer.headers.get("cache-control") ?? "", /max-age=0/);
  assert.deepEqual(await answer.json(), { id: ID });
});

test("이미 그 버전이거나, 그 앱에 맞는 것이 없으면 새것이 없다고 답한다", async () => {
  for (const headers of [{ ...IOS, "expo-current-update-id": ID.toUpperCase() }, { ...IOS, "expo-platform": "android" }, { ...IOS, "expo-runtime-version": "0.2.0" }]) {
    const answer = await ask(headers);
    assert.equal(answer.status, 204);
    assert.equal(answer.headers.get("expo-protocol-version"), "1", "이 머리글이 없으면 앱이 오류로 안다");
  }
});

test("앱이 아닌 것이 묻거나 이상한 버전이면 파일을 찾지 않는다", async () => {
  for (const headers of [{}, { ...IOS, "expo-platform": "web" }, { ...IOS, "expo-runtime-version": "../secret" }]) assert.equal((await ask(headers)).status, 400);
});
