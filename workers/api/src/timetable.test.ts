import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import type { TimetableReadResponse } from "@kgu/shared";

import worker, { resetAiBudgetForTests, resetRateLimitsForTests, type Env } from "./index.ts";
import { readTimetableAiConfig } from "./timetable-ai.ts";

const ctx = {} as ExecutionContext;
const SITE = "https://kgu-calendar.pages.dev";
const AI_URL = "https://vision.example/v1/chat/completions";
const JEV_URL = "https://api.typesafe.ai/v1/systemone";
const env: Env = {
  ALLOW_DEMO_STORE: "true",
  ALLOWED_ORIGIN: SITE,
  TIMETABLE_AI_API_KEY: "vision-secret",
  TIMETABLE_AI_URL: AI_URL,
  TIMETABLE_AI_MODEL_ID: "vision-model",
  JEV_API_KEY: "jev-secret",
};
const TABLE = `data:image/jpeg;base64,/9j/${"T".repeat(40)}`;
const SHEET = `data:image/jpeg;base64,/9j/${"S".repeat(40)}`;
const REQUEST = {
  table: TABLE,
  sheet: SHEET,
  blocks: [
    { col: 0, from: 1.51, to: 2.756 },
    { col: 1, from: 0.009, to: 1.255 },
  ],
  lineGap: 110,
};
const cls = (day: string, start: string, end: string, name: string, room: string, professor = "") => ({ day, start, end, name, professor, room });
const TABLE_ANSWER = {
  isTimetable: true,
  semester: { year: 2026, term: "2" },
  classes: [cls("월", "10:30", "11:50", "증급회계2", "이세철 5103", "이세철"), cls("화", "09:00", "10:50", "사고와표현", "종합102호")],
};
const SHEET_ANSWER = {
  items: [
    { no: 1, name: "중급회계2", professor: "이세철", room: "5103" },
    { no: 2, name: "사고와표현", professor: "", room: "종합102호" },
  ],
};

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  resetAiBudgetForTests();
  resetRateLimitsForTests();
});

type Call = { readonly url: string; readonly image: "table" | "sheet" | null; readonly body: string; readonly headers: Headers };

/** AI·Jev 대신 정해 둔 답을 돌려주고, 보낸 요청을 적어 둔다. 답이 여럿이면 부를 때마다 다음 것을 쓴다. */
function fakeServices(answers: { readonly table: readonly unknown[]; readonly sheet?: readonly unknown[]; readonly jev?: unknown }): Call[] {
  const calls: Call[] = [];
  const next = (list: readonly unknown[], used: number): Response => {
    const answer = list[Math.min(used, list.length - 1)];
    return answer instanceof Response ? answer.clone() : Response.json({ choices: [{ message: { content: JSON.stringify(answer) }, finish_reason: "stop" }] });
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = String(init?.body ?? "");
    const image = url !== AI_URL ? null : body.includes(TABLE) ? "table" : "sheet";
    const used = calls.filter((call) => call.url === url && call.image === image).length;
    calls.push({ url, image, body, headers: new Headers(init?.headers) });
    if (url === JEV_URL) return Response.json(answers.jev ?? { answers: {} });
    assert.equal(url, AI_URL);
    return next(image === "table" ? answers.table : (answers.sheet ?? [SHEET_ANSWER]), used);
  }) as typeof fetch;
  return calls;
}

async function read(body: unknown = REQUEST, overrides: Partial<Env> = {}, headers: Record<string, string> = {}) {
  const response = await worker.fetch(
    new Request("https://api.example/api/timetable/read", {
      method: "POST",
      headers: { "content-type": "application/json", origin: SITE, "cf-connecting-ip": "203.0.113.7", ...headers },
      body: JSON.stringify(body),
    }),
    { ...env, ...overrides },
    ctx,
  );
  return { status: response.status, body: (await response.json()) as TimetableReadResponse };
}

test("잰 시각과 두 번 읽은 글자를 합치고, 갈린 강의명은 Jev가 그림을 보고 고른다", async () => {
  const calls = fakeServices({
    table: [TABLE_ANSWER],
    jev: { answers: { name_0: { type: "choice", choice: "a", confidence: 0.98 }, room_0: { type: "noul", noul: 0.97 }, room_1: { type: "noul", noul: 0.95 } } },
  });
  const { status, body } = await read();
  assert.equal(status, 200);
  assert.ok(body.status === "ok");
  assert.deepEqual(body.classes, [
    { name: "중급회계2", room: "5103", day: 0, start: "10:30", end: "11:45", check: [], cell: 1 },
    { name: "사고와표현", room: "종합102호", day: 1, start: "09:00", end: "10:15", check: [], cell: 2 },
  ]);
  assert.deepEqual([body.semester, body.measured], [{ year: 2026, term: "2" }, true]);
  assert.deepEqual(calls.map((call) => call.image), ["table", "sheet", null]);
  assert.equal(calls[0]?.headers.get("authorization"), "Bearer vision-secret");
  const jev = calls[2];
  assert.equal(jev?.headers.get("TypeSafe-Danger-Zone-Images"), "true");
  assert.ok(jev?.body.includes("/9j/SSSS") && !jev.body.includes("data:image"));
});

test("Jev가 고친 강의명으로 다시 견줘, 같은 강의인데 길이가 다르면 시각에 확인 표시를 단다", async () => {
  fakeServices({
    table: [{ isTimetable: true, classes: [cls("화", "16:30", "17:45", "마케팅원론", "5401"), cls("목", "16:30", "17:45", "마케팅원론", "5401")] }],
    sheet: [{ items: [{ no: 1, name: "케팅원론", room: "5401" }, { no: 2, name: "마케팅원론", room: "5401" }] }],
    jev: { answers: { name_0: { type: "choice", choice: "b", confidence: 0.99 } } },
  });
  const { body } = await read({ ...REQUEST, blocks: [{ col: 1, from: 7.73, to: 8.75 }, { col: 3, from: 7.51, to: 8.75 }], lineGap: 78 });
  assert.ok(body.status === "ok");
  assert.deepEqual(body.classes.map((item) => [item.name, item.start, item.check]), [["마케팅원론", "16:45", ["time"]], ["마케팅원론", "16:30", ["time"]]]);
});

test("Jev가 없거나 답하지 않아도 읽기는 되고, 갈린 글자는 두 후보로 남긴다", async () => {
  fakeServices({ table: [TABLE_ANSWER], jev: { error: "busy" } });
  for (const overrides of [{}, { JEV_API_KEY: "" }]) {
    const { body } = await read(REQUEST, overrides);
    assert.ok(body.status === "ok");
    assert.deepEqual([body.classes[0]?.name, body.classes[0]?.otherName, body.classes[0]?.check], ["중급회계2", "증급회계2", ["name"]]);
  }
});

test("형식이 틀리면 무엇이 틀렸는지 알려 주고, 칸 수가 다르면 칸 수를 알려 주고 다시 읽힌다", async () => {
  const wrongShape = fakeServices({ table: [{ isTimetable: true, classes: [cls("월요일", "10:30", "11:50", "가", "")] }, TABLE_ANSWER] });
  assert.equal((await read()).status, 200);
  assert.match(wrongShape.filter((call) => call.image === "table")[1]?.body ?? "", /앞서 읽은 답에 문제가 있었다.*classes\.0\.day/s);

  const missing = fakeServices({ table: [{ ...TABLE_ANSWER, classes: TABLE_ANSWER.classes.slice(0, 1) }, TABLE_ANSWER] });
  const { body } = await read();
  assert.match(missing.filter((call) => call.image === "table")[1]?.body ?? "", /모두 2개/);
  assert.ok(body.status === "ok");
  assert.deepEqual(body.classes[1]?.check, []);
});

test("확대 칸을 못 읽어도 표 읽기로 이어 가고, 글자에 확인 표시를 단다", async () => {
  fakeServices({ table: [TABLE_ANSWER], sheet: [new Response("busy", { status: 500 })] });
  const { body } = await read();
  assert.ok(body.status === "ok");
  assert.deepEqual(body.classes.map((item) => item.check), [["name", "room"], ["name", "room"]]);
});

test("읽기에 실패하면 센 횟수를 돌려주고, 응답에 이미지나 키를 담지 않는다", async () => {
  fakeServices({ table: [new Response("vision-secret quota", { status: 429 })] });
  for (let i = 0; i < 9; i += 1) {
    const { status, body } = await read(REQUEST);
    assert.equal(status, 503);
    assert.ok(body.status === "error" && body.error === "ai_busy");
    assert.doesNotMatch(JSON.stringify(body), /vision-secret|\/9j\//);
  }
  resetRateLimitsForTests();
  fakeServices({ table: [TABLE_ANSWER] });
  assert.equal((await read()).status, 200);
});

test("무료 하루 한도를 다 쓰면 다시 묻지 않고, 내일 다시 하라고 알린다", async () => {
  const full = Response.json({ error: { type: "rate_limit_error", code: "free_daily_limit", message: "…" } }, { status: 429 });
  const calls = fakeServices({ table: [full], sheet: [full] });
  const { status, body } = await read();
  assert.equal(status, 503);
  assert.ok(body.status === "error" && body.error === "ai_daily_limit" && body.message.includes("내일"));
  assert.equal(calls.length, 2);
});

test("첫 번째 AI가 막히면 무료 예비 AI로 읽고, 하루 25장을 넘으면 부르지 않는다", async () => {
  const full = Response.json({ error: { code: "free_daily_limit" } }, { status: 429 });
  let runs = 0;
  const AI = {
    run: async (_model: string, input: Record<string, unknown>) => {
      runs += 1;
      const answer = JSON.stringify(input).includes(TABLE) ? TABLE_ANSWER : SHEET_ANSWER;
      return { choices: [{ message: { content: JSON.stringify(answer) }, finish_reason: "stop" }] };
    },
  };
  fakeServices({ table: [full], sheet: [full] });
  const { status, body } = await read(REQUEST, { AI });
  assert.equal(status, 200);
  assert.ok(body.status === "ok" && body.model.includes("qwen") && body.classes.length === 2);
  assert.equal(runs, 2);
  for (let i = 1; i <= 26; i += 1) {
    resetRateLimitsForTests();
    await read(REQUEST, { AI }, { "cf-connecting-ip": `203.0.113.${20 + i}` });
  }
  assert.equal(runs, 50);
  // 예비까지 실패하면 첫 번째 AI의 이유를 알린다
  resetAiBudgetForTests();
  resetRateLimitsForTests();
  const broken = await read(REQUEST, { AI: { run: async () => Promise.reject(new Error("down")) } });
  assert.ok(broken.body.status === "error" && broken.body.error === "ai_daily_limit");
});

test("시간표가 아니면 422, 키가 없으면 503으로 직접 넣기를 안내한다", async () => {
  fakeServices({ table: [{ isTimetable: false, classes: [] }] });
  const other = await read();
  assert.deepEqual([other.status, other.body.status === "error" && other.body.error], [422, "not_timetable"]);
  const calls = fakeServices({ table: [TABLE_ANSWER] });
  const off = await read(REQUEST, { TIMETABLE_AI_API_KEY: "" });
  assert.equal(off.status, 503);
  assert.ok(off.body.status === "error" && off.body.message.includes("직접"));
  assert.equal(calls.length, 0);
});

test("바깥 주소·다른 사이트·너무 많은 요청은 AI를 부르기 전에 막는다", async () => {
  const calls = fakeServices({ table: [TABLE_ANSWER] });
  assert.equal((await read({ ...REQUEST, table: "https://everytime.kr/@abc" })).status, 400);
  assert.equal((await read(REQUEST, {}, { origin: "https://evil.example" })).status, 403);
  assert.equal(calls.length, 0);

  const codes: number[] = [];
  for (let i = 0; i < 21; i += 1) {
    resetRateLimitsForTests();
    codes.push((await read()).status);
  }
  assert.deepEqual(codes, [...Array.from({ length: 20 }, () => 200), 429]);
  resetRateLimitsForTests();
  const { body } = await read();
  assert.ok(body.status === "error" && body.message.includes("시간표 읽기 횟수(20회)"));
  // 다른 사람은 그대로 쓸 수 있다
  assert.equal((await read(REQUEST, {}, { "cf-connecting-ip": "203.0.113.8" })).status, 200);
});

test("설정은 https 주소만 받고, DeepSeek 본사 주소도 쓸 수 있다", () => {
  assert.equal(readTimetableAiConfig({}), null);
  assert.equal(readTimetableAiConfig({ TIMETABLE_AI_API_KEY: "k", TIMETABLE_AI_URL: "http://localhost/v1" }), null);
  assert.equal(readTimetableAiConfig({ TIMETABLE_AI_API_KEY: "k" })?.model, "deepseek/deepseek-v4.1-flash:free");
});
