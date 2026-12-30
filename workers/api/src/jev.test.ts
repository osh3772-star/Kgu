import assert from "node:assert/strict";
import { test } from "node:test";

import { JEV_API_URL } from "@kgu/shared";

import { checkDraftWithJev, checkStudentExplainWithJev, classifyJobsWithJev, readJevConfig } from "./jev.ts";
import worker, { resetCachesForTests, resetRateLimitsForTests, type Env } from "./index.ts";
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

test("checkStudentExplainWithJev는 키 없으면 off, 성공/실패를 안전하게 반환한다", async () => {
  const explainInput = {
    scholarship: {
      name: "신규 교외 장학금",
      org: "OO재단",
      kind: "교외" as const,
      amount: "100만원",
      period: "2027-01-01 ~ 2027-01-10",
      desc: "대학생 지원",
      sourceUrl: "https://example.org",
      docs: ["재학증명서"],
    },
    eligible: true,
    fit: "상" as const,
    checks: [{ tone: "pass" as const, text: "재학 중" }],
    gaps: [],
  };

  assert.deepEqual(await checkStudentExplainWithJev(explainInput, null), { status: "off" });

  const okOutcome = await checkStudentExplainWithJev(
    explainInput,
    config,
    fakeFetch(
      [
        json({
          model: "jev-1.16.0",
          answers: {
            worth_applying: { type: "noul", noul: 0.91 },
            needs_extra_check: { type: "noul", noul: 0.25 },
            priority: { type: "choice", choice: "바로신청", confidence: 0.85 },
          },
        }),
      ],
      [],
    ),
    () => new Date("2026-12-20T05:00:00Z"),
  );
  assert.equal(okOutcome.status, "ok");
  if (okOutcome.status === "ok") {
    assert.equal(okOutcome.check.priority?.choice, "바로신청");
    assert.equal(okOutcome.check.verdictLabel, "지금 조건으로 도전해 볼 만해요");
  }

  const failOutcome = await checkStudentExplainWithJev(
    explainInput,
    config,
    fakeFetch([json({ err: "down" }, 500)], []),
  );
  assert.deepEqual(failOutcome, { status: "failed", reason: "http_500" });
});

test("POST /api/explain은 Gemini와 Jev를 병렬 호출하고 24시간 캐시로 재호출을 막는다", async () => {
  resetCachesForTests();
  resetRateLimitsForTests();
  const realFetch = globalThis.fetch;
  let geminiCalls = 0;
  let jevCalls = 0;
  let budgetCalls = 0;
  const env: Env = {
    SUPABASE_URL: "https://proj.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    AI_API_KEY: "ai-key",
    JEV_API_KEY: "jev-key",
  };
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) {
      return json({ id: "22222222-2222-4222-8222-222222222222" });
    }
    if (url.endsWith("/rest/v1/rpc/consume_ai_daily_budget")) {
      budgetCalls += 1;
      return json([{ allowed: true, reason: "ok", user_count: budgetCalls, global_count: budgetCalls }]);
    }
    if (url === JEV_API_URL) {
      jevCalls += 1;
      return json({
        model: "jev-1.16.0",
        answers: {
          worth_applying: { type: "noul", noul: 0.84 },
          needs_extra_check: { type: "noul", noul: 0.65 },
          priority: { type: "choice", choice: "조건확인", confidence: 0.72 },
        },
      });
    }
    geminiCalls += 1;
    return json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  summary: "쉬운 요약입니다.",
                  steps: ["공고 원문을 확인해요."],
                  caution: "마감 시각을 꼭 확인해요.",
                }),
              },
            ],
          },
        },
      ],
    });
  }) as typeof fetch;

  try {
    const payload = {
      scholarship: {
        name: "통합 테스트 장학금",
        org: "OO재단",
        kind: "교외",
        amount: "150만원",
        period: "2027-02-01까지",
        desc: "신규 공고",
        sourceUrl: "https://example.org/1",
        docs: ["재학증명서"],
      },
      eligible: true,
      fit: "중",
      checks: [],
      gaps: [],
    };
    const r1 = await worker.fetch(
      new Request("https://api.test/api/explain", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer s-jwt" },
        body: JSON.stringify(payload),
      }),
      env,
      { waitUntil: () => undefined } as unknown as ExecutionContext,
    );
    assert.equal(r1.status, 200);
    const d1 = (await r1.json()) as {
      status: string;
      explanation: { summary: string };
      jevCheck?: { priority?: { choice: string }; verdictLabel: string };
    };
    assert.equal(d1.status, "ok");
    assert.equal(d1.explanation.summary, "쉬운 요약입니다.");
    assert.equal(d1.jevCheck?.priority?.choice, "조건확인");
    assert.equal(d1.jevCheck?.verdictLabel, "도전해 볼 만해요 · 원문 조건 재확인 권장");

    const r2 = await worker.fetch(
      new Request("https://api.test/api/explain", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer s-jwt" },
        body: JSON.stringify(payload),
      }),
      env,
      { waitUntil: () => undefined } as unknown as ExecutionContext,
    );
    assert.equal(r2.status, 200);
    const d2 = (await r2.json()) as { cached?: boolean; jevCheck?: { priority?: { choice: string } } };
    assert.equal(d2.cached, true);
    assert.equal(d2.jevCheck?.priority?.choice, "조건확인");
    assert.equal(geminiCalls, 1);
    assert.equal(jevCalls, 1);
    assert.equal(budgetCalls, 1);
  } finally {
    globalThis.fetch = realFetch;
    resetCachesForTests();
    resetRateLimitsForTests();
  }
});

test("공고 직무: Jev 확률로 1~2개 고르고, 실패하면 원래 값을 둔다", async () => {
  const jobs = [
    { title: "회계팀 신입", company: "A공사", jobCategories: ["public_admin"] as const },
    { title: "간호직", company: "B병원", jobCategories: ["public_admin"] as const },
  ];
  const fake = (async () =>
    new Response(
      JSON.stringify({
        model: "jev-1.16.0",
        answers: {
          job_0: { type: "choice", choice: "business_finance", confidence: 0.9, probabilities: { business_finance: 0.7, public_admin: 0.28 } },
          job_1: { type: "noul", noul: 0.5 },
        },
      }),
      { status: 200 },
    )) as unknown as typeof fetch;
  const out = await classifyJobsWithJev(jobs, { apiKey: "test", model: "jev-1.16.0" }, fake);
  assert.deepEqual(out[0]?.jobCategories, ["business_finance", "public_admin"]);
  assert.deepEqual(out[1]?.jobCategories, ["public_admin"]);
  const off = await classifyJobsWithJev(jobs, null, fake);
  assert.deepEqual(off[0]?.jobCategories, ["public_admin"]);
  const broken = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
  const kept = await classifyJobsWithJev(jobs, { apiKey: "test", model: "jev-1.16.0" }, broken);
  assert.deepEqual(kept[0]?.jobCategories, ["public_admin"]);
});
