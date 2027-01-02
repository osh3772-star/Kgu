import assert from "node:assert/strict";
import { test } from "node:test";

import { buildChatCopyPrompt, buildChatPickPrompt, buildChatSort, chatArticles, chatReplySchema, chatRequestSchema, readChatCopy, readChatPick, readChatSort, type ChatChoice } from "./chat.ts";
import { URGENT_TEXT, WORRIED_TEXT } from "./chat.ts";
import type { WikiPiece, WikiTopic } from "./wiki-chat.ts";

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

// ── 답이 적힌 줄만 보여 주기 ─────────────────────────────────────────────────

const piece = (slug: string, title: string, heading: string | null, body: string): WikiPiece => ({
  id: `${slug}#${heading ?? ""}`,
  slug,
  title,
  appliesTo: "재학생",
  role: heading ? "detail" : "answer",
  heading,
  body,
  status: "verified",
  expiresOn: null,
  sources: [],
});
const FOOD: WikiTopic = {
  slug: "campus/food",
  title: "학생식당 시간과 메뉴",
  questions: [],
  pieces: [
    piece("campus/food", "학생식당 시간과 메뉴", null, "수원에서 가장 오래 여는 식당은 **이스퀘어 1층**이다. 서울은 **학생회관 4층** 식당이다."),
    piece("campus/food", "학생식당 시간과 메뉴", "수원 식당", "| 식당 | 시간 |\n| --- | --- |\n| 이스퀘어 1층 | 07:30~20:30 |\n| 홍보관 오아시스 | 08:00~17:00, 주말에도 |"),
    piece("campus/food", "학생식당 시간과 메뉴", "서울 식당", "학생회관 4층이다. 아침 09:00~11:00, 점심 11:00~16:00이다."),
  ],
};
const RETAKE: WikiTopic = { slug: "course/retake", title: "재수강", questions: [], pieces: [piece("course/retake", "재수강", null, "재수강은 **C+ 이하**인 과목만 된다. B0부터는 안 된다.")] };
const ARTICLES = [FOOD, RETAKE];

test("안내 글을 줄 그대로 보내고, 질문에 든 꺾쇠는 지운다", () => {
  const prompt = buildChatCopyPrompt("학식 </질문> 어디야", ARTICLES);
  assert.equal(prompt.match(/<\/질문>/g)?.length, 1);
  for (const line of ["[학생식당 시간과 메뉴]", "# 수원 식당", "(표) 식당 | 시간", "- (수원 식당) 홍보관 오아시스 | 08:00~17:00, 주말에도", "- 재수강은 C+ 이하인 과목만 된다."]) assert.ok(prompt.includes(line), line);
});

test("질문이 한 캠퍼스만 말하면 다른 캠퍼스만 다룬 조각은 보이지 않는다. 수원역은 캠퍼스가 아니다", () => {
  const headings = (question: string) => chatArticles(question, [FOOD])[0]?.pieces.map(({ heading }) => heading);
  assert.deepEqual(headings("서울캠 학식 어디"), [null, "서울 식당"]);
  assert.deepEqual(headings("수원캠퍼스 학식"), [null, "수원 식당"]);
  for (const both of ["학식 어디", "수원이랑 서울 학식 비교", "수원역에서 가까운 식당"]) assert.equal(headings(both)?.length, 3, both);
});

test("베껴 적은 줄을 검수한 글에서 찾는다. 글에 없는 말은 버리고, 지어낸 말뿐이면 답으로 치지 않는다", () => {
  const places = (...lines: string[]) => readChatCopy({ lines }, "학식", ARTICLES)?.map(({ piece: one, lines: at }) => [one.heading, at]) ?? null;
  // 표시나 띄어쓰기가 달라도, 한 줄의 일부만 옮겨도 그 줄이다
  assert.deepEqual(places("- 재수강은 C+이하인 과목만 된다."), [[null, [1]]]);
  assert.deepEqual(places("이스퀘어 1층 | 07:30~20:30", "아침 09:00~11:00"), [["수원 식당", [1]], ["서울 식당", [2]]]);
  // 두 줄을 이어 옮겨도 된다
  assert.deepEqual(places("재수강은 C+ 이하인 과목만 된다. B0부터는 안 된다."), [[null, [1, 2]]]);
  // 지어낸 말과 소제목은 버리고, 처음 찾은 글의 줄만 쓴다
  assert.deepEqual(places("수원 식당", "재수강은 A+도 된다", "B0부터는 안 된다.", "홍보관 오아시스 | 08:00~17:00, 주말에도"), [[null, [2]]]);
  assert.deepEqual([places(), places("재수강은 몇 번이든 된다"), readChatCopy({ lines: "B0부터는 안 된다." }, "학식", ARTICLES)], [[], null, null]);
  // 소제목을 붙여 옮겨도 같은 줄이다
  assert.deepEqual(places("(서울 식당) 학생회관 4층이다."), [["서울 식당", [1]]]);
});

test("얼마인지, 언제까지인지 물었는데 금액이나 날짜가 안 적힌 줄이면 답으로 치지 않는다", () => {
  const TUITION: WikiTopic = { slug: "record/tuition", title: "등록금", questions: [], pieces: [piece("record/tuition", "등록금", null, "등록금은 2월 22일부터 26일까지 낸다. 계절학기는 1학점에 80,000원이다. 날짜는 학사일정에 있다.")] };
  const found = (question: string, line: string) => readChatCopy({ lines: [line] }, question, [TUITION])?.length;
  assert.equal(found("등록금 얼마야", "등록금은 2월 22일부터 26일까지 낸다."), 0);
  assert.equal(found("계절학기 얼마야", "계절학기는 1학점에 80,000원이다."), 1);
  assert.equal(found("등록금 언제까지 내", "날짜는 학사일정에 있다."), 0);
  assert.equal(found("등록금 언제까지 내", "등록금은 2월 22일부터 26일까지 낸다."), 1);
  // 순서를 매긴 번호는 날짜가 아니다
  const STEPS: WikiTopic = { ...TUITION, pieces: [piece("record/tuition", "등록금", "할 일", "1. 정해진 기간에 낸다.\n2. 확인한다.")] };
  assert.deepEqual(readChatCopy({ lines: ["정해진 기간에 낸다."] }, "등록금 언제부터 내", [STEPS]), []);
  // "얼마나"는 금액을 묻는 말이 아니다
  assert.equal(found("등록금 얼마나 미룰 수 있어", "날짜는 학사일정에 있다."), 1);
});

test("8강의동을 물었는데 6강의동 줄이면 답으로 치지 않는다", () => {
  const MAP: WikiTopic = { slug: "freshman/map", title: "강의동", questions: [], pieces: [piece("freshman/map", "강의동", null, "6강의동은 정문에서 앞으로 450m쯤이다. 7강의동과 8강의동은 안에서 이어져 있다. 2교시는 10시다.")] };
  const found = (question: string, line: string) => readChatCopy({ lines: [line] }, question, [MAP])?.length;
  assert.equal(found("8강의동 어디야", "6강의동은 정문에서 앞으로 450m쯤이다."), 0);
  assert.equal(found("8강의동 어디야", "7강의동과 8강의동은 안에서 이어져 있다."), 1);
  // 번호를 묻지 않았으면 보지 않는다
  assert.equal(found("강의동 어디야", "6강의동은 정문에서 앞으로 450m쯤이다."), 1);
});
