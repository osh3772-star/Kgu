import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { DECISION_API_URL, DECISION_DAILY_TOKENS } from "@kgu/shared";

import { decisionReply, FAKE_DECISION, fakeKv } from "./decision-fake.ts";
import { createKvMeter, postDecision, readDecisionConfig, resetDecisionMeterForTests, type DecisionConfig } from "./decision.ts";

afterEach(resetDecisionMeterForTests);

const REQUEST = { model: "gemini-decision-2", state: "공고문", questions: { q: { type: "noul", instructions: "장학 공고인가?" } } };
const NOON = () => new Date("2027-01-02T03:00:00Z");

test("열쇠가 없으면 null, 모델은 gemini-decision-으로 시작할 때만 받는다", () => {
  assert.equal(readDecisionConfig({}, "public"), null);
  assert.equal(readDecisionConfig({ DECISION_API_KEY: "  " }, "public"), null);
  assert.equal(readDecisionConfig({ DECISION_API_KEY: "k" }, "public")?.model, "gemini-decision-2");
  assert.equal(readDecisionConfig({ DECISION_API_KEY: "k", DECISION_MODEL_ID: "gemini-decision-1" }, "public")?.model, "gemini-decision-1");
  assert.equal(readDecisionConfig({ DECISION_API_KEY: "k", DECISION_MODEL_ID: "jev-1.16.0" }, "public")?.model, "gemini-decision-2");
});

test("챗봇 질문은 보내고, 다른 학생 것은 on이라고 적었을 때만 보낸다", () => {
  assert.ok(readDecisionConfig({ DECISION_API_KEY: "k" }, "chat"));
  for (const value of [undefined, "", "true", "ON"]) {
    assert.equal(readDecisionConfig({ DECISION_API_KEY: "k", ...(value === undefined ? {} : { DECISION_STUDENT_DATA: value }) }, "student"), null);
  }
  assert.ok(readDecisionConfig({ DECISION_API_KEY: "k", DECISION_STUDENT_DATA: "on" }, "student"));
});

test("디시전 2의 모양으로 보내고, 그림은 따로 붙인다", async () => {
  const sent: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    return decisionReply({ q: { type: "noul", noul: 0.9 } });
  }) as typeof fetch;
  const response = await postDecision(REQUEST, FAKE_DECISION, fetchFn);
  assert.deepEqual(await response.json(), { model: "gemini-decision-2", answers: { q: { type: "noul", noul: 0.9 } } });
  assert.deepEqual([sent[0]?.url, sent[0]?.headers.get("x-goog-api-key")], [DECISION_API_URL, "decision-test"]);
  assert.deepEqual(sent[0]?.body, { model: "gemini-decision-2", input: "공고문", questions: REQUEST.questions });
  await postDecision(REQUEST, FAKE_DECISION, fetchFn, { image: { data: "AAAA", mimeType: "image/jpeg" } });
  assert.deepEqual(sent[1]?.body["input"], [{ type: "text", text: "공고문" }, { type: "image", data: "AAAA", mime_type: "image/jpeg" }]);
});

test("한꺼번에 불러도 하루 한도를 넘지 않고, 날이 바뀌면 다시 부른다", async () => {
  const { kv, saved } = fakeKv();
  let calls = 0;
  let now = NOON();
  const fetchFn = (async () => {
    calls += 1;
    return decisionReply({ q: { type: "noul", noul: 1 } }, 60);
  }) as typeof fetch;
  const config = (): DecisionConfig => ({ ...FAKE_DECISION, meter: createKvMeter(kv, 1_000, () => now) });
  const burst = async () => (await Promise.all(Array.from({ length: 20 }, () => postDecision(REQUEST, config(), fetchFn)))).filter((one) => one.ok).length;
  const done = await burst();
  assert.ok(done >= 1 && done === calls && calls * 60 <= 1_000, String(calls));
  for (let at = 0; at < 30; at += 1) await postDecision(REQUEST, config(), fetchFn);
  const spent = Number(saved.get("decision-tokens:2027-01-02"));
  assert.ok(spent === calls * 60 && spent > 500 && spent <= 1_000, `${spent} ${calls}`);

  // 다른 서버가 이어받아도 적힌 것부터 센다
  resetDecisionMeterForTests();
  const before = calls;
  assert.equal((await postDecision(REQUEST, config(), fetchFn)).status, 402);
  assert.equal(calls, before);

  // 한국 시간으로 자정을 넘기면 새로 센다
  now = new Date("2027-01-02T15:00:00Z");
  assert.equal((await postDecision(REQUEST, config(), fetchFn)).status, 200);
});

test("적는 것을 기다리지 않아도 한도는 바로 지키고, 잠시 뒤 모두 적는다", async () => {
  const { kv, saved } = fakeKv();
  let puts = 0;
  let refuse = 1;
  const slowKv = {
    get: kv.get.bind(kv) as (key: string) => Promise<string | null>,
    put: async (key: string, value: string) => {
      puts += 1;
      if (refuse-- > 0) throw new Error("1초에 한 번만");
      await kv.put(key, value);
    },
  };
  const work: Promise<unknown>[] = [];
  let calls = 0;
  const fetchFn = (async () => {
    calls += 1;
    return decisionReply({ q: { type: "noul", noul: 1 } }, 60);
  }) as typeof fetch;
  const config = { ...FAKE_DECISION, meter: createKvMeter(slowKv, 1_000, NOON, (one) => void work.push(one), 5) };
  for (let at = 0; at < 30; at += 1) await postDecision(REQUEST, config, fetchFn);
  assert.ok(calls * 60 > 500 && calls * 60 <= 1_000, String(calls));
  await Promise.all(work);
  // 첫 저장이 거절돼도 다시 적고, 물을 때마다 적지는 않는다
  assert.equal(Number(saved.get("decision-tokens:2027-01-02")), calls * 60);
  assert.ok(puts < calls, `${puts} ${calls}`);
});

test("쓴 양을 적을 곳이 없거나 읽을 수 없으면 보내지 않는다", async () => {
  const fetchFn = (() => assert.fail("부르면 안 된다")) as unknown as typeof fetch;
  const broken = { get: async () => Promise.reject(new Error("down")), put: async () => undefined } as unknown as KVNamespace;
  const odd = fakeKv();
  odd.saved.set("decision-tokens:2027-01-02", "깨짐");
  for (const kv of [undefined, broken, odd.kv]) {
    assert.equal((await postDecision(REQUEST, { ...FAKE_DECISION, meter: createKvMeter(kv, DECISION_DAILY_TOKENS, NOON) }, fetchFn)).status, 402);
  }
});

test("거절당한 것은 쓴 것으로 세지 않고, 모양이 틀린 답은 쓰지 않는다", async () => {
  const { kv } = fakeKv();
  const meter = createKvMeter(kv, 200, NOON);
  for (let at = 0; at < 10; at += 1) {
    assert.equal((await postDecision(REQUEST, { ...FAKE_DECISION, meter }, (async () => new Response(null, { status: 429 })) as typeof fetch)).status, 429);
  }
  const odd = await postDecision(REQUEST, { ...FAKE_DECISION, meter }, (async () => Response.json({ answers: { q: { type: "noul", noul: 1 } } })) as typeof fetch);
  assert.equal(odd.status, 502);
});
