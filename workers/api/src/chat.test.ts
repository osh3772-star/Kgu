import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { chatReplySchema, type ChatReply, type WikiTopic } from "@kgu/shared";

import { DEFAULT_GUEST_LIMIT_CHAT, DEFAULT_USER_LIMIT_CHAT, resetAiBudgetForTests } from "./ai-budget.ts";
import { answerChat } from "./chat.ts";
import { decisionReply, FAKE_DECISION, fakeKv } from "./decision-fake.ts";
import { resetRateLimitsForTests } from "./guard.ts";
import worker, { type Env } from "./index.ts";

const SITE = "https://kgu-calendar.pages.dev";
const BASE = "https://proj.supabase.test";
const JEV = FAKE_DECISION;
const CHOICES = [
  { id: "date:nat1", about: "국가장학금을 언제까지 신청하는지" },
  { id: "card:natwork", about: "국가근로장학금의 금액과 대상" },
];
const WIKI: readonly WikiTopic[] = [
  {
    slug: "scholarship/work",
    title: "국가근로 하는 법",
    questions: ["국가근로 어디서 일해?"],
    pieces: [{ id: "1", slug: "scholarship/work", title: "국가근로 하는 법", appliesTo: "재학생", role: "answer", heading: null, body: "뽑히면 학교가 일할 곳을 정해 알려 준다.", status: "verified", expiresOn: null, sources: [{ kind: "official", title: "안내", url: "https://work.example/a", seen: "original", checkedOn: "2027-01-01" }] }],
  },
];

type Plan = { readonly choice?: readonly [number, number, number]; readonly urgent?: number; readonly topic?: number; readonly pick?: number; readonly down?: boolean; /** 글 쓰는 AI의 답 */ readonly write?: string; /** Jev가 멈췄을 때 글 쓰는 AI가 고른 것 */ readonly pickedBySolar?: unknown };
const SOLAR = { apiKey: "up_test", modelId: "solar-mini-4-5", fallbackModelId: null };
/** Jev를 흉내 낸다. 보낸 것을 모두 적어 둔다 */
function jev({ choice = [0, 0, 1], urgent = 0, topic = 0, pick = 1, down, write, pickedBySolar }: Plan) {
  const sent: string[] = [];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const body = String(init?.body ?? "");
    sent.push(`${String(input)} ${body}`);
    if (pickedBySolar !== undefined && !String(input).includes("/decisions")) return Response.json({ choices: [{ message: { role: "assistant", content: JSON.stringify(pickedBySolar) }, finish_reason: "stop" }] });
    if (down) return new Response("{}", { status: pickedBySolar === undefined ? 503 : 402 });
    if (!String(input).includes("/decisions")) {
      if (write === undefined) return new Response("{}", { status: 500 });
      return Response.json({ choices: [{ message: { role: "assistant", content: JSON.stringify({ evidence: [{ piece: 1, quote: "뽑히면 학교가 일할 곳을 정해 알려 준다." }], missing: "", answer: write }) }, finish_reason: "stop" }] });
    }
    const pickOne = (probabilities: object) => ({ type: "choice", probabilities });
    const noul = (value: number) => ({ type: "noul", noul: value });
    const answers = body.includes('"urgent"')
      ? { choice: pickOne({ c1: choice[0], c2: choice[1], none: choice[2] }), urgent: noul(urgent), topic: pickOne({ scholarship__work: topic, none: 1 - topic }) }
      : { piece: pickOne({ p1: pick, none: 1 - pick }), near: pickOne({ p1: 1 }), grounded: noul(1), fits: noul(1), clash: noul(0) };
    return decisionReply(answers);
  }) as typeof fetch;
  return { fetchFn, sent };
}
const answer = async (plan: Plan, question = "근로 어디서 해", topics: readonly WikiTopic[] = [], config: typeof JEV | null = JEV) => {
  const fake = jev(plan);
  return { reply: await answerChat({ question, choices: [...CHOICES] }, topics, { ai: plan.write === undefined && plan.pickedBySolar === undefined ? null : SOLAR, jev: config, nowMs: Date.parse("2027-01-02T03:00:00Z") }, fake.fetchFn), sent: fake.sent };
};

test("고른 것의 이름만 돌려준다. 날짜와 금액은 브라우저가 데이터에서 꺼낸다", async () => {
  const { reply, sent } = await answer({ choice: [0.95, 0.03, 0.02] }, "국장 신청 언제 끝나더라");
  assert.deepEqual(reply, { kind: "choice", id: "date:nat1", worried: false });
  assert.equal(sent.length, 1);
});

test("자료에 없으면 없다고 하고, 비슷한 것만 권한다", async () => {
  assert.deepEqual((await answer({ choice: [0.02, 0.03, 0.95] }, "학식 메뉴 뭐야")).reply, { kind: "none", near: [], worried: false });
  assert.deepEqual((await answer({ choice: [0.3, 0.4, 0.3] })).reply, { kind: "none", near: ["card:natwork", "date:nat1"], worried: false });
});

test("위급한 말은 AI가 멈춰도 놓치지 않고, 그 밖에는 AI가 멈추면 답을 지어내지 않는다", async () => {
  const plain = await answer({ down: true }, "죽고 싶어");
  assert.deepEqual([plain.reply, plain.sent.length], [{ kind: "urgent" }, 0]);
  assert.deepEqual((await answer({ urgent: 0.9 }, "다 끝내고 싶다")).reply, { kind: "urgent" });
  assert.equal((await answer({ down: true })).reply, null);
  assert.equal((await answer({}, "근로 어디서 해", [], null)).reply, null);
});

test("Jev가 한 번 멈춰도 다시 물어 답한다. 잘못 보낸 것은 다시 묻지 않는다", async () => {
  const good = jev({ choice: [0.95, 0.03, 0.02] });
  const ask = async (first: () => Promise<Response>) => {
    let count = 0;
    const fetchFn = ((input: string | URL | Request, init?: RequestInit) => ((count += 1) === 1 ? first() : good.fetchFn(input, init))) as typeof fetch;
    const reply = await answerChat({ question: "국장 언제까지더라", choices: [...CHOICES] }, [], { ai: null, jev: JEV, nowMs: 0 }, fetchFn);
    return [reply?.kind ?? null, count];
  };
  assert.deepEqual(await ask(async () => new Response("{}", { status: 529 })), ["choice", 2]);
  assert.deepEqual(await ask(() => Promise.reject(new DOMException("늦음", "TimeoutError"))), ["choice", 2]);
  assert.deepEqual(await ask(async () => new Response("{}", { status: 401 })), [null, 1]);
});

test("전화번호와 학번은 지우고 보낸다", async () => {
  const { sent } = await answer({}, "010-1234-5678 학번 202412345인데 근로 돼?");
  assert.ok(!/1234|202412345/.test(sent.join()) && sent.join().includes("(전화번호)"));
});

test("검수한 위키가 있으면 장학금 설명보다 꼭 맞는 글을 먼저 찾고, 날짜는 데이터로 답한다", async () => {
  // 글 쓰는 AI가 없으면 사람이 쓴 조각을 그대로 보여 준다. 고른 장학금이 있으면 그쪽이 먼저다
  const none = (await answer({ topic: 0.98 }, "근로 뽑히면 어디서 일해", WIKI)).reply;
  assert.ok(none?.kind === "wiki" && !none.written && none.pieces[0]?.body.includes("일할 곳"));
  assert.deepEqual((await answer({ choice: [0.1, 0.88, 0.02], topic: 0.98 }, "근로 어디서 해", WIKI)).reply, { kind: "choice", id: "card:natwork", worried: false });
  const date = await answer({ choice: [0.95, 0.03, 0.02], topic: 0.9 }, "국장 언제까지더라", WIKI);
  assert.deepEqual([date.reply, date.sent.length], [{ kind: "choice", id: "date:nat1", worried: false }, 1]);
});

test("날짜를 고른 것이 확실하지 않으면 검수한 글에서 먼저 찾고, 글에 답이 없으면 날짜로 답한다", async () => {
  const unsure = { choice: [0.77, 0.03, 0.2], topic: 0.9 } as const;
  const found = (await answer({ ...unsure, write: "뽑히면 학교가 일할 곳을 정해 알려 줘요." }, "안 뽑히면 국장도 못 받아?", WIKI)).reply;
  // 고른 날짜도 같이 돌려준다. 브라우저가 이어서 볼 것으로 권한다
  assert.ok(found?.kind === "wiki" && found.written && found.choice === "date:nat1", JSON.stringify(found));
  assert.deepEqual((await answer({ ...unsure, pick: 0 }, "안 뽑히면 국장도 못 받아?", WIKI)).reply, { kind: "choice", id: "date:nat1", worried: false });
  // 맞는 주제가 없으면 위키를 뒤지지 않는다
  assert.equal((await answer({ ...unsure, topic: 0.2 }, "안 뽑히면 국장도 못 받아?", WIKI)).sent.length, 1);
});

test("Jev가 답하지 않으면 글 쓰는 AI가 고르기만 하고, 그 AI가 쓴 글은 내보내지 않는다", async () => {
  const ask = async (pickedBySolar: unknown, topics: readonly WikiTopic[] = WIKI, config: typeof JEV | null = JEV) => answer({ down: true, pickedBySolar }, "근로 뽑히면 어디서 일해", topics, config);
  const piece = await ask({ pick: "p1", danger: false });
  assert.ok(piece.reply?.kind === "wiki" && !piece.reply.written && piece.reply.pieces[0]?.body === WIKI[0]?.pieces[0]?.body, JSON.stringify(piece.reply));
  // 크레딧이 떨어진 것(402)은 다시 물어도 같으니 한 번만 묻고 넘어간다
  assert.deepEqual(piece.sent.map((one) => one.includes("/decisions")), [true, false]);
  assert.deepEqual((await ask({ pick: "c2", danger: false })).reply, { kind: "choice", id: "card:natwork", worried: false });
  assert.deepEqual((await ask({ pick: "none", danger: false })).reply, { kind: "none", near: [], worried: false });
  assert.deepEqual((await ask({ pick: "none", danger: true })).reply, { kind: "urgent" });
  // 돌려 말한 위급한 말은 AI에 묻기 전에 잡는다
  const worried = await answer({ down: true, pickedBySolar: { pick: "none", danger: false } }, "요즘 다 끝내고 싶다는 생각만 들어", WIKI);
  assert.deepEqual([worried.reply, worried.sent.length], [{ kind: "urgent" }, 1]);
  // 열쇠가 없을 때도 같다
  assert.deepEqual((await ask({ pick: "c1", danger: false }, WIKI, null)).reply, { kind: "choice", id: "date:nat1", worried: false });
  // 목록에 없는 번호를 지어내면 쓰지 않고 한 번 더 묻는다
  const made = await ask({ pick: "p9", danger: false });
  assert.deepEqual([made.reply, made.sent.length], [null, 3]);
});

// ── 주소 ─────────────────────────────────────────────────────────────────────

const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
const ENV: Env = { ALLOW_DEMO_STORE: "true", ALLOWED_ORIGIN: SITE, DECISION_API_KEY: "jev-secret", KV: fakeKv().kv, ADMIN_API_TOKEN: "owner-token-for-tests" };
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://api.test/api/chat", { method: "POST", headers: { "content-type": "application/json", origin: SITE, "cf-connecting-ip": "203.0.113.7", ...headers }, body: JSON.stringify(body) });
const QUESTION = { question: "국장 신청 언제 끝나더라", choices: CHOICES, google: true };

afterEach(() => {
  resetAiBudgetForTests();
  resetRateLimitsForTests();
});

test("로그인하지 않아도 주소마다 정한 만큼 묻고, 넘으면 로그인을 권한다", async (t) => {
  const fake = jev({ choice: [0.95, 0.03, 0.02] });
  t.mock.method(globalThis, "fetch", fake.fetchFn);
  for (let at = 0; at < DEFAULT_GUEST_LIMIT_CHAT; at += 1) {
    const ok = await worker.fetch(post(QUESTION), ENV, ctx);
    assert.equal(ok.status, 200);
    assert.deepEqual(chatReplySchema.parse(await ok.json()), { kind: "choice", id: "date:nat1", worried: false } satisfies ChatReply);
  }
  const over = await worker.fetch(post(QUESTION), ENV, ctx);
  assert.equal(over.status, 429);
  assert.match(((await over.json()) as { message: string }).message, new RegExp(`횟수\\(${DEFAULT_GUEST_LIMIT_CHAT}번\\)를 다 썼어요\\. 로그인하면 하루 ${DEFAULT_USER_LIMIT_CHAT}번`));
  assert.ok(Number(over.headers.get("retry-after")) > 0);
  assert.equal(fake.sent.length, DEFAULT_GUEST_LIMIT_CHAT);
  // 다른 곳에서 온 학생은 그대로 쓴다
  assert.equal((await worker.fetch(post(QUESTION, { "cf-connecting-ip": "198.51.100.9" }), ENV, ctx)).status, 200);
});

test("구글로 보낸다는 문구에 동의한 표시가 없으면 구글로 보내지 않고 Solar가 고른다", async (t) => {
  const fake = jev({ choice: [0.95, 0.03, 0.02], pickedBySolar: { pick: "c1", danger: false } });
  t.mock.method(globalThis, "fetch", fake.fetchFn);
  const env: Env = { ...ENV, AI_API_KEY: "up_test", AI_MODEL_ID: "solar-mini-4-5" };
  const old = await worker.fetch(post({ question: QUESTION.question, choices: CHOICES }), env, ctx);
  assert.deepEqual(await old.json(), { kind: "choice", id: "date:nat1", worried: false });
  assert.ok(fake.sent.length > 0 && fake.sent.every((one) => !one.includes("/decisions")), fake.sent.join("\n").slice(0, 200));
  await worker.fetch(post(QUESTION), env, ctx);
  assert.ok(fake.sent.some((one) => one.includes("/decisions")));
});

test("실패한 질문은 횟수에서 돌려주고, 질문을 로그와 오류에 남기지 않는다", async (t) => {
  const logs: string[] = [];
  for (const level of ["log", "warn", "error", "info"] as const) t.mock.method(console, level, (...args: unknown[]) => void logs.push(args.map(String).join(" ")));
  let down = true;
  t.mock.method(globalThis, "fetch", ((input: string | URL | Request, init?: RequestInit) => jev({ choice: [0.95, 0.03, 0.02], down }).fetchFn(input, init)) as typeof fetch);
  const secret = { ...QUESTION, question: "비밀스러운 고민인데 국장 언제까지더라" };
  for (let at = 0; at < 6; at += 1) {
    const failed = await worker.fetch(post(secret), ENV, ctx);
    assert.equal(failed.status, 502);
    assert.ok(!(await failed.text()).includes("비밀스러운"));
  }
  down = false;
  assert.equal((await worker.fetch(post(secret), ENV, ctx)).status, 200);
  assert.ok(!logs.join("\n").includes("비밀스러운"), logs.join("\n"));
});

test("모양이 틀린 것, 다른 사이트, 너무 큰 것은 AI를 부르기 전에 막는다", async (t) => {
  const fake = jev({});
  t.mock.method(globalThis, "fetch", fake.fetchFn);
  const status = async (request: Request, env: Env = ENV) => (await worker.fetch(request, env, ctx)).status;
  assert.equal(await status(post({ question: "국장" })), 400);
  assert.equal(await status(post({ ...QUESTION, choices: Array.from({ length: 121 }, () => CHOICES[0]) })), 400);
  assert.equal(await status(post(QUESTION, { origin: "https://evil.example" })), 403);
  assert.equal(await status(post(QUESTION, { "content-length": "99999" })), 413);
  assert.equal(await status(new Request("https://api.test/api/chat", { headers: { origin: SITE } })), 405);
  assert.equal(await status(post(QUESTION), { ...ENV, DECISION_API_KEY: "" }), 503);
  assert.equal(fake.sent.length, 0);
});

test("검수 전 글은 총괄만 읽는다. 학생이 달라고 하면 거절한다", async (t) => {
  const urls: string[] = [];
  const fake = jev({ choice: [0.95, 0.03, 0.02] });
  t.mock.method(globalThis, "fetch", (async (input: string | URL | Request, init?: RequestInit) => {
    urls.push(String(input));
    return String(input).includes("/rest/v1/") ? Response.json([]) : fake.fetchFn(input, init);
  }) as typeof fetch);
  const env: Env = { ...ENV, ALLOW_DEMO_STORE: "", SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "service" };
  assert.equal((await worker.fetch(post({ ...QUESTION, drafts: true }), env, ctx)).status, 401);
  assert.equal(urls.length, 0);
  assert.equal((await worker.fetch(post({ ...QUESTION, drafts: true }, { authorization: "Bearer owner-token-for-tests" }), env, ctx)).status, 200);
  const wiki = urls.find((url) => url.includes("wiki_docs")) ?? "";
  assert.ok(wiki && !wiki.includes("eq.verified"));
});
