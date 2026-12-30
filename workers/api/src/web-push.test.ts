import assert from "node:assert/strict";
import { test } from "node:test";

import { encryptPush, fromBase64Url, isPushEndpoint, pushSender, signPush, toBase64Url } from "./web-push.ts";

/** RFC 8291 5절과 부록 A의 예시 값. 결과가 한 글자라도 다르면 브라우저가 풀지 못한다 */
const RFC = {
  message: "When I grow up, I want to be a watermelon",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  browser: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  server: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  serverPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  sealed: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};
const TARGET = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: RFC.browser, auth: RFC.auth };
const NOW = Date.parse("2026-12-31T00:00:00Z");
const KEYS = { publicKey: RFC.server, privateKey: RFC.serverPrivate };

function jwk(publicKey: string, privateKey?: string): JsonWebKey {
  const raw = fromBase64Url(publicKey);
  return { kty: "EC", crv: "P-256", x: toBase64Url(raw.subarray(1, 33)), y: toBase64Url(raw.subarray(33)), ...(privateKey ? { d: privateKey } : {}) };
}

test("알림 내용을 공식 예시(RFC 8291)와 똑같이 암호화한다", async () => {
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const keys = {
    publicKey: await crypto.subtle.importKey("jwk", jwk(RFC.server), curve, true, []),
    privateKey: await crypto.subtle.importKey("jwk", jwk(RFC.server, RFC.serverPrivate), curve, true, ["deriveBits"]),
  } as CryptoKeyPair;
  assert.equal(toBase64Url(await encryptPush(TARGET, RFC.message, { salt: fromBase64Url(RFC.salt), keys })), RFC.sealed);
});

test("보낼 때마다 새 열쇠를 써서, 같은 내용도 매번 다르게 잠긴다", async () => {
  const [one, two] = await Promise.all([encryptPush(TARGET, "같은 말"), encryptPush(TARGET, "같은 말")]);
  assert.notEqual(toBase64Url(one), toBase64Url(two));
});

test("서명은 우리 공개 열쇠로 확인되고, 받는 알림 서버와 끝나는 때가 들어 있다", async () => {
  const header = await signPush("https://fcm.googleapis.com", KEYS, "mailto:dev@example.com", NOW);
  const [, token = "", key] = /^vapid t=(.+), k=(.+)$/.exec(header) ?? [];
  assert.equal(key, RFC.server);
  const [head = "", body = "", signature = ""] = token.split(".");
  const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as Record<string, unknown>;
  assert.deepEqual(claims, { aud: "https://fcm.googleapis.com", exp: NOW / 1000 + 12 * 3600, sub: "mailto:dev@example.com" });
  const verifier = await crypto.subtle.importKey("jwk", jwk(RFC.server), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verifier, fromBase64Url(signature), new TextEncoder().encode(`${head}.${body}`)));
});

test("알림 서버가 아닌 주소로는 보내지 않는다", async () => {
  for (const ok of [TARGET.endpoint, "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://wns2-se1p.notify.windows.com/w/?token=x"]) assert.ok(isPushEndpoint(ok), ok);
  const wrong = ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.kr/x", "https://127.0.0.1/x", "https://fcm.googleapis.com:8443/x", "https://evil.kr/fcm.googleapis.com", "글자"];
  for (const endpoint of wrong) assert.ok(!isPushEndpoint(endpoint), endpoint);
  let called = 0;
  const send = pushSender(KEYS, "mailto:dev@example.com", (async () => Response.json({}, { status: 201 + 0 * (called += 1) })) as typeof fetch, NOW);
  assert.equal(await send({ ...TARGET, endpoint: "https://evil.kr/x" }, "x"), "gone");
  assert.equal(called, 0);
});

test("꺼진 기기는 gone, 잠깐 막힌 것은 failed로 나눈다", async () => {
  const answer = (status: number) => pushSender(KEYS, "mailto:dev@example.com", (async () => new Response(null, { status })) as typeof fetch, NOW)(TARGET, "x");
  assert.deepEqual(await Promise.all([201, 404, 410, 429, 500].map(answer)), ["sent", "gone", "gone", "failed", "failed"]);
  const broken = pushSender(KEYS, "mailto:dev@example.com", (async () => { throw new TypeError("network"); }) as typeof fetch, NOW);
  assert.equal(await broken(TARGET, "x"), "failed");
});
