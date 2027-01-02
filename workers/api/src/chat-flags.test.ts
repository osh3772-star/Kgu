import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { chatFlagListSchema } from "@kgu/shared";

import { resetRateLimitsForTests } from "./guard.ts";
import worker, { type Env } from "./index.ts";

/** 챗봇 답의 "틀렸어요". 질문과 누른 사람이 어디에도 남지 않는지와, 총괄만 보고 숨길 수 있는지를 본다 */

const SITE = "https://kgu-calendar.pages.dev";
const BASE = "https://proj.supabase.test";
const TOKEN = "owner-token-for-tests";
const BLOCK = "11111111-1111-4111-8111-111111111111";
const ENV: Env = { ALLOWED_ORIGIN: SITE, SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "service", ADMIN_API_TOKEN: TOKEN };
const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;

type Call = { readonly method: string; readonly path: string; readonly body: unknown };
function database(answer: (call: Call) => Response) {
  const calls: Call[] = [];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const call = { method: init?.method ?? "GET", path: decodeURIComponent(String(input).replace(`${BASE}/rest/v1/`, "")), body: init?.body ? (JSON.parse(String(init.body)) as unknown) : null };
    calls.push(call);
    // 학생의 로그인 확인. 총괄이 아니다
    return String(input).includes("/auth/v1/") ? new Response("{}", { status: 401 }) : answer(call);
  }) as typeof fetch;
  return { calls, fetchFn };
}
const press = (body: unknown, headers: Record<string, string> = {}) =>
  worker.fetch(
    new Request("https://api.test/api/chat/flag", { method: "POST", headers: { origin: SITE, "content-type": "application/json", "cf-connecting-ip": "203.0.113.7", ...headers }, body: JSON.stringify(body) }),
    ENV,
    ctx,
  );
const owner = (method: string, body?: unknown, token = TOKEN) =>
  worker.fetch(
    new Request("https://api.test/api/owner/chat-flags", { method, headers: { origin: SITE, "content-type": "application/json", authorization: `Bearer ${token}` }, ...(body ? { body: JSON.stringify(body) } : {}) }),
    ENV,
    ctx,
  );

afterEach(() => resetRateLimitsForTests());

test("어떤 안내였는지와 까닭만 저장한다. 누른 사람과 접속 주소는 넣지 않는다", async (t) => {
  const db = database(() => new Response(null, { status: 201 }));
  t.mock.method(globalThis, "fetch", db.fetchFn);
  assert.equal((await press({ blocks: [BLOCK, BLOCK], written: true, reason: "date" }, { authorization: "Bearer student-jwt" })).status, 201);
  assert.equal((await press({ answer: "day:transfer", ask: "when", reason: "off" })).status, 201);
  assert.deepEqual(db.calls, [
    { method: "POST", path: "chat_flags", body: [{ block_id: BLOCK, reason: "date", written: true }] },
    { method: "POST", path: "chat_flags", body: [{ answer_id: "day:transfer", ask: "when", reason: "off", written: false }] },
  ]);
});

test("질문을 끼워 넣거나 다른 사이트에서 보낸 것은 DB에 닿기 전에 막고, 한 곳에서 너무 많이 누르면 멈춘다", async (t) => {
  const db = database(() => new Response(null, { status: 201 }));
  t.mock.method(globalThis, "fetch", db.fetchFn);
  assert.equal((await press({ answer: "credits", reason: "other", question: "나 몇 학점이야" })).status, 400);
  assert.equal((await press({ answer: "credits", reason: "직접 쓴 말" })).status, 400);
  assert.equal((await press({ answer: "credits", reason: "off" }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await press({ answer: "credits", reason: "off" }, { origin: "" })).status, 403);
  assert.equal(db.calls.length, 0);
  for (let at = 0; at < 18; at += 1) assert.equal((await press({ answer: "credits", reason: "off" })).status, 201);
  assert.equal((await press({ answer: "credits", reason: "off" })).status, 429);
  assert.equal((await press({ answer: "credits", reason: "off" }, { "cf-connecting-ip": "198.51.100.9" })).status, 201);
});

test("그사이 지워진 글이면 그렇다고 하고, DB가 멈추면 받은 척하지 않는다", async (t) => {
  let status = 409;
  const db = database(() => new Response("{}", { status }));
  t.mock.method(globalThis, "fetch", db.fetchFn);
  assert.equal((await press({ blocks: [BLOCK], reason: "date" })).status, 404);
  status = 500;
  assert.equal((await press({ blocks: [BLOCK], reason: "date" })).status, 502);
});

test("총괄만 모아 보고, 닫고, 숨기고, 다시 보일 수 있다", async (t) => {
  const row = {
    block_id: BLOCK,
    answer_id: null,
    ask: null,
    reason: "date",
    written: false,
    created_at: "2027-01-02T09:00:00Z",
    wiki_blocks: { heading: null, body_md: "글", status: "verified", wiki_docs: { title: "학생식당" }, wiki_block_sources: [{ ord: 1, source_docs: { title: "안내", url: "https://a.example/b" } }] },
  };
  let found = true;
  const db = database(({ method }) => Response.json(method === "GET" ? [row] : found ? [{ id: BLOCK }] : []));
  t.mock.method(globalThis, "fetch", db.fetchFn);

  const list = chatFlagListSchema.parse(await (await owner("GET")).json());
  assert.deepEqual(list.flags.map(({ target, count, block }) => [target, count, block?.title]), [[BLOCK, 1, "학생식당"]]);
  assert.match(db.calls[0]?.path ?? "", /^chat_flags\?.*status=eq\.new/);

  const change = async (body: unknown) => {
    db.calls.length = 0;
    const { status } = await owner("PATCH", body);
    return [status, db.calls[0]?.method === "PATCH" ? db.calls[0].path : null];
  };
  assert.deepEqual(await change({ target: BLOCK, action: "close" }), [200, `chat_flags?block_id=eq.${BLOCK}&status=eq.new&select=id`]);
  assert.deepEqual(await change({ target: "cert:컴활 1급", action: "close" }), [200, "chat_flags?answer_id=eq.cert:컴활 1급&status=eq.new&select=id"]);
  assert.deepEqual(await change({ target: BLOCK, action: "hide" }), [200, `wiki_blocks?id=eq.${BLOCK}&status=eq.verified&select=id`]);
  assert.deepEqual(await change({ target: BLOCK, action: "show" }), [200, `wiki_blocks?id=eq.${BLOCK}&status=eq.hidden&select=id`]);
  // 사이트 자료로 답한 것은 숨길 글이 없다
  assert.deepEqual(await change({ target: "credits", action: "hide" }), [400, null]);
  assert.deepEqual(await change({ target: BLOCK, action: "delete" }), [400, null]);
  found = false;
  assert.equal((await change({ target: BLOCK, action: "close" }))[0], 404);

  db.calls.length = 0;
  for (const method of ["GET", "PATCH"]) assert.ok([401, 403].includes((await owner(method, method === "PATCH" ? { target: BLOCK, action: "hide" } : undefined, "student-jwt")).status), method);
  assert.ok(!db.calls.some(({ path }) => /chat_flags|wiki_blocks/.test(path)), "총괄인지 확인하기 전에 읽거나 고치면 안 된다");
});
