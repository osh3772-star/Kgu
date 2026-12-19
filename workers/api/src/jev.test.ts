import assert from "node:assert/strict";
import { test } from "node:test";

import { JEV_API_URL } from "@kgu/shared";

import { checkDraftWithJev, readJevConfig } from "./jev.ts";
import { rowToSchedule } from "./store.ts";

const draft = {
  title: "2027 희망 장학금",
  startsAt: null,
  endsAt: "2027-01-07T18:00:00+09:00",
  amount: "100만원",
};

const goodBody = {
  model: "jev-1.16.0",
  answers: {
    notice: { type: "noul", noul: 0.96 },
    scope: { type: "choice", choice: "교외", confidence: 0.82 },
    category: { type: "choice", choice: "소득", confidence: 0.61 },
    fact_title: { type: "noul", noul: 0.93 },
    fact_endsAt: { type: "noul", noul: 0.31 },
    fact_amount: { type: "noul", noul: 0.9 },
  },
  usage: { input_tokens: 500, output_tokens: 10 },
};

type Call = { url: string; init: RequestInit | undefined };

function fakeFetch(responses: Response[], calls: Call[]): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    return next;
  }) as typeof fetch;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const config = { apiKey: "test-key", model: "jev-1.16.0" };

test("readJevConfig는 키가 없으면 null, 모델은 jev-로 시작할 때만 받는다", () => {
  assert.equal(readJevConfig({}), null);
  assert.equal(readJevConfig({ JEV_API_KEY: "  " }), null);
  assert.deepEqual(readJevConfig({ JEV_API_KEY: "k" }), { apiKey: "k", model: "jev-1.16.0" });
  assert.equal(readJevConfig({ JEV_API_KEY: "k", JEV_MODEL_ID: "jev-1.14.0" })?.model, "jev-1.14.0");
  assert.equal(readJevConfig({ JEV_API_KEY: "k", JEV_MODEL_ID: "gpt-x" })?.model, "jev-1.16.0");
});

test("키가 없으면 부르지 않는다", async () => {
  const calls: Call[] = [];
  const outcome = await checkDraftWithJev(draft, "본문", null, fakeFetch([], calls));
  assert.deepEqual(outcome, { status: "off" });
  assert.equal(calls.length, 0);
});

test("공식 주소에 Bearer 키로 보내고, 낮은 확률은 빨간 표시가 된다", async () => {
  const calls: Call[] = [];
  const outcome = await checkDraftWithJev(
    draft,
    "2027 희망 장학금 모집 공고",
    config,
    fakeFetch([json(goodBody)], calls),
    () => new Date("2026-12-19T09:00:00Z"),
  );
  assert.equal(calls[0]?.url, JEV_API_URL);
  assert.equal(new Headers(calls[0]?.init?.headers).get("authorization"), "Bearer test-key");
  const sent = JSON.parse(String(calls[0]?.init?.body)) as { model: string; questions: Record<string, unknown> };
  assert.equal(sent.model, "jev-1.16.0");
  assert.ok(sent.questions["fact_endsAt"]);
  assert.equal(outcome.status, "ok");
  if (outcome.status === "ok") {
    assert.equal(outcome.check.flagged, true);
    assert.match(outcome.check.reasons[0] ?? "", /신청 마감/);
    assert.equal(outcome.check.checkedAt, "2026-12-19T09:00:00.000Z");
  }
});

test("429면 한 번 다시 묻는다", async () => {
  const calls: Call[] = [];
  const outcome = await checkDraftWithJev(
    draft,
    "본문",
    config,
    fakeFetch([json({ detail: "slow down" }, 429), json(goodBody)], calls),
    undefined,
    0,
  );
  assert.equal(calls.length, 2);
  assert.equal(outcome.status, "ok");
});

test("키가 틀리거나 응답 형식이 다르면 실패로 돌려주고 본문은 남기지 않는다", async () => {
  const bad = await checkDraftWithJev(draft, "본문", config, fakeFetch([json({ detail: "secret" }, 401)], []));
  assert.deepEqual(bad, { status: "failed", reason: "http_401" });
  const odd = await checkDraftWithJev(draft, "본문", config, fakeFetch([json({ hello: 1 })], []));
  assert.deepEqual(odd, { status: "failed", reason: "bad_response" });
  const broken = await checkDraftWithJev(draft, "본문", config, (async () => {
    throw new TypeError("network down");
  }) as typeof fetch);
  assert.deepEqual(broken, { status: "failed", reason: "network" });
});

test("rowToSchedule은 target.review.aiCheck를 읽고, 모양이 틀리면 null로 둔다", () => {
  const row = (aiCheck: unknown) => ({
    id: "11111111-1111-4111-8111-111111111111",
    kind: "scholarship",
    title: "희망 장학금",
    starts_at: null,
    ends_at: "2027-01-07T09:00:00Z",
    target: { review: { summary: "s", aiCheck } },
    source_url: "https://example.test",
    status: "draft",
    verified_at: null,
  });
  const check = {
    engine: "jev",
    model: "jev-1.16.0",
    checkedAt: "2026-12-19T09:00:00Z",
    notice: 0.9,
    scope: { choice: "교외", confidence: 0.8 },
    category: null,
    facts: [{ key: "endsAt", label: "신청 마감", claim: "2027년 1월 7일", yes: 0.3 }],
    flagged: true,
    reasons: ["신청 마감이 원문과 다를 수 있어요"],
  };
  assert.deepEqual(rowToSchedule(row(check))?.aiCheck, check);
  assert.equal(rowToSchedule(row({ engine: "other" }))?.aiCheck, null);
});
