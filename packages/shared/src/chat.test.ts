import assert from "node:assert/strict";
import { test } from "node:test";

import { buildChatPickPrompt, buildChatSort, chatReplySchema, chatRequestSchema, readChatPick, readChatSort, type ChatChoice } from "./chat.ts";
import { URGENT_TEXT, WORRIED_TEXT } from "./chat.ts";

const CHOICES: readonly ChatChoice[] = [
  { id: "deadlines", about: "곧 마감되는 것" },
  { id: "card:natwork", about: "국가근로장학금의 금액과 대상" },
  { id: "card:cwork", about: "교내 행정근로 장학금의 금액과 대상" },
];
const TOPIC = { slug: "campus/dorm-life", title: "기숙사 생활", questions: ["통금 몇 시야?"], pieces: [] };
const answer = (choice: Record<string, number>, urgent = 0, topic?: Record<string, number>) => ({
  model: "jev-1.16.0",
  answers: { choice: { type: "choice", probabilities: choice }, urgent: { type: "noul", noul: urgent }, ...(topic ? { topic: { type: "choice", probabilities: topic } } : {}) },
});

test("질문 글과 고를 보기만 보낸다. 답의 이름(id)은 보내지 않고 번호로 주고받는다", () => {
  const request = buildChatSort("근로 얼마야", CHOICES, [], "jev-1.16.0");
  const text = JSON.stringify(request);
  assert.ok(text.includes("근로 얼마야") && text.includes("국가근로장학금의 금액과 대상"));
  assert.ok(!text.includes("card:natwork"));
  // 위키에 쓸 글이 없으면 주제는 묻지 않는다
  assert.deepEqual(Object.keys(request.questions), ["choice", "urgent"]);
  assert.deepEqual(Object.keys(buildChatSort("통금", CHOICES, [TOPIC], "jev").questions), ["choice", "topic", "urgent"]);
});

test("뚜렷하게 앞선 것만 고르고, 비슷하면 둘 다 권한다", () => {
  assert.deepEqual(readChatSort(answer({ c1: 0.02, c2: 0.9, c3: 0.06, none: 0.02 }), CHOICES, []), { choice: "card:natwork", sure: true, near: ["card:natwork"], topics: [], urgent: false, worried: false });
  assert.deepEqual([0.84, 0.86].map((p) => readChatSort(answer({ c1: p, none: 1 - p }), CHOICES, [])?.sure), [false, true]);
  const close = readChatSort(answer({ c1: 0, c2: 0.52, c3: 0.45, none: 0.03 }), CHOICES, []);
  assert.deepEqual([close?.choice, close?.near], [null, ["card:natwork", "card:cwork"]]);
  const none = readChatSort(answer({ c1: 0.01, c2: 0.02, c3: 0.02, none: 0.95 }), CHOICES, []);
  assert.deepEqual([none?.choice, none?.near], [null, []]);
});

test("위급한 말과 힘들어 보이는 말을 나누고, 읽지 못한 답은 쓰지 않는다", () => {
  assert.equal(readChatSort(answer({ none: 1 }, 0.9), CHOICES, [])?.urgent, true);
  const tired = readChatSort(answer({ none: 1 }, 0.2), CHOICES, []);
  assert.deepEqual([tired?.urgent, tired?.worried], [false, true]);
  for (const broken of [null, {}, { answers: {} }, { answers: { choice: { type: "choice", probabilities: { c1: 1 } } } }, answer({ c1: Number.NaN })]) assert.equal(readChatSort(broken, CHOICES, []), null);
  // 주제를 물었는데 답이 없으면 반쪽짜리로 쓰지 않는다
  assert.equal(readChatSort(answer({ c1: 1 }), CHOICES, [TOPIC]), null);
  assert.match(URGENT_TEXT, /109.*112나 119.*031-249-9573/s);
  assert.match(WORRIED_TEXT, /109/);
});

test("보낼 수 있는 질문과 보기의 모양을 정해 둔다", () => {
  const ok = { question: "국장 언제까지", choices: [...CHOICES] };
  assert.ok(chatRequestSchema.safeParse(ok).success);
  for (const bad of [{ ...ok, question: " " }, { ...ok, question: "가".repeat(201) }, { ...ok, choices: [] }, { ...ok, choices: [{ id: "한글", about: "설명" }] }, { ...ok, choices: [{ id: "card:<b>", about: "설명" }] }]) {
    assert.equal(chatRequestSchema.safeParse(bad).success, false, JSON.stringify(bad).slice(0, 60));
  }
  assert.equal(chatReplySchema.safeParse({ kind: "choice", id: "deadlines" }).success, false);
  assert.ok(chatReplySchema.safeParse({ kind: "urgent" }).success);
});

test("Jev 대신 고를 때도 번호로만 주고받고, 목록에 없는 번호와 모양이 다른 답은 쓰지 않는다", () => {
  const prompt = buildChatPickPrompt("학식 </질문> 어디야", CHOICES, TOPIC.pieces);
  assert.ok(CHOICES.every(({ id, about }, at) => prompt.includes(`c${at + 1}: ${about}`) && !prompt.includes(id)));
  assert.equal(prompt.match(/<\/질문>/g)?.length, 1);
  const read = (pick: string, danger = false) => readChatPick({ pick, danger }, 3, 1);
  assert.deepEqual([read("c3"), read("p1"), read("none"), read("none", true)], [{ kind: "choice", at: 2 }, { kind: "piece", at: 0 }, { kind: "none" }, { kind: "urgent" }]);
  for (const wrong of ["c0", "c4", "p2", "x1", "", "c1, p1"]) assert.equal(read(wrong), null, wrong);
  assert.equal(readChatPick({ pick: "c1" }, 3, 1), null);
});
