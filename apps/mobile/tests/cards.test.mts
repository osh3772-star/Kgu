import assert from "node:assert/strict";
import { test } from "node:test";

import "./setup.mts";

const { SCHOLARSHIP_CATALOG } = await import("../../app/src/content/scholarship-catalog.ts");
const { todoIdsOf } = await import("../../app/src/lib/campus.ts");
const { DEFAULT_PROFILE, DEFAULT_STATE, evaluateScholarship } = await import("../../app/src/lib/manager-engine.ts");
const { attachFile, detachFile, finishTodo, putEntry, removeEntry, togglePrepared } = await import("../src/lib/actions.ts");
const { buildOverview } = await import("../src/lib/build-overview.ts");
const { applyLink, cardsOf, dayItems, docChoices, itemsOn, missingDocs, PLACES, upcoming } = await import("../src/lib/cards.ts");

type State = typeof DEFAULT_STATE;
const at = (time: string): number => Date.parse(`${time}+09:00`);
const NOW = at("2026-12-31T10:00:00");
const STUDENT = { ...DEFAULT_PROFILE, major: "컴퓨터공학전공", year: "3", semesters: "5", gpa: "3.85", credits: "18", bracket: "5", region: "경기" };
const state = (patch: Partial<State> = {}): State => ({ ...DEFAULT_STATE, profile: STUDENT, ...patch });
/** 서버가 주는 공고 하나(GET /api/schedules의 모양) */
const national = {
  id: "7f0c", kind: "national_scholarship", title: "국가장학금 1차 신청 (2027년 1학기)", startsAt: "2026-11-24T09:00:00+09:00", endsAt: "2027-01-07T18:00:00+09:00", amount: null, summary: "재학생은 1차에 신청해요",
  evidenceQuote: "2026. 11. 24. ~ 2027. 1. 7.", sourceUrl: "https://www.kosaf.go.kr/ko/notice.do", sourceLabel: "한국장학재단", status: "verified", target: { maxIncomeBand: 9 }, confidenceNote: "",
};

const overview = (now: State, schedules: readonly object[] = [], nowMs = NOW) => buildOverview(now, { schedules }, nowMs);
const pdf = (id: string) => ({ id, name: "재학.pdf", size: 1, type: "application/pdf", cat: "enrollment", docType: "재학증명서", issued: "", added: 1, certName: "", sample: false });
const find = (id: string) => {
  const item = SCHOLARSHIP_CATALOG.find((card) => card.id === id);
  assert.ok(item, id);
  return item;
};

test("목록에는 받을 수 없는 장학금이 나오지 않고, 지금 신청할 것부터 나온다", () => {
  const all = overview(state({ profile: { ...STUDENT, bracket: "10" } }));
  const cards = cardsOf(all);
  assert.ok(cards.length > 0);
  for (const { id } of cards) {
    const { eligible, preparable } = evaluateScholarship(find(id), all.state.profile);
    assert.ok(eligible || preparable, `${id}은 받을 수 없다`);
  }
  assert.ok(!cards.some(({ id }) => id === "nat1"), "10구간은 국가장학금 대상이 아니다");
  const mine = cardsOf(overview(state()));
  assert.equal(mine[0]?.id, "nat1");
  const order = mine.map(({ place }) => place);
  assert.deepEqual(order, [...order].sort((a, b) => order.indexOf(a) - order.indexOf(b)), "같은 자리끼리 모여 있다");
  assert.ok(mine.every(({ place }) => PLACES.some((section) => section.place === place)), "놓일 칸이 없는 카드가 없다");
});

test("금액은 내 구간의 것이고, 구간이 바뀌면 같이 바뀐다", () => {
  const amount = (bracket: string) => cardsOf(overview(state({ profile: { ...STUDENT, bracket } }))).find(({ id }) => id === "nat1");
  assert.equal(amount("5")?.amount, "연 440만원");
  assert.equal(amount("5")?.amountNote, "내 5구간 금액이에요");
  assert.equal(amount("2")?.amount, "연 600만원");
});

test("이미 받은 장학금은 목록에서 빠지고, 마감이 지나면 '남음'을 붙이지 않는다", () => {
  assert.ok(!cardsOf(overview(state({ received: ["nat1"] }))).some(({ id }) => id === "nat1"));
  const [before, after] = ["2027-01-07T17:00:00", "2027-01-07T18:30:00"].map((time) => cardsOf(overview(state(), [], at(time))).find(({ id }) => id === "nat1"));
  assert.deepEqual([before?.place, before?.dday, before?.hot], ["now", "오늘 마감", true]);
  assert.deepEqual([after?.place, after?.dday, after?.hot], ["next", null, false]);
});

test("신청하러 가기는 할 일의 단추와 같은 곳을 연다", () => {
  const all = overview(state(), [national]);
  const card = all.catalog.find(({ id }) => id === "nat1");
  assert.ok(card);
  const todo = all.todos.now.find(({ id }) => todoIdsOf(card).includes(id));
  assert.ok(todo?.action);
  assert.deepEqual(applyLink(card, all.todos), todo.action);
});

test("더 모을 서류는 담은 장학금에 필요한데 서류함에 없는 것이고, 여러 곳에 쓰이는 것이 먼저다", () => {
  let id = 0;
  const makeId = () => `p${(id += 1)}`;
  const boxed = ["nat1", "nat3"].reduce((now, sid) => togglePrepared(now, find(sid), makeId), state());
  const names = (files: readonly ReturnType<typeof pdf>[]) => missingDocs(boxed, SCHOLARSHIP_CATALOG, files).map(({ name, wantedBy }) => [name, wantedBy.length]);
  assert.deepEqual(missingDocs(state(), SCHOLARSHIP_CATALOG, []), []);
  const before = names([]);
  assert.ok(before.some(([name]) => name === "재학증명서"));
  assert.deepEqual([...before].sort((a, b) => Number(b[1]) - Number(a[1])), before);
  assert.ok(!names([pdf("f1")]).some(([name]) => name === "재학증명서"));
  const sent = { ...boxed, prepared: boxed.prepared.map((item) => ({ ...item, status: "제출 완료" as const, sentTerm: "2027-1" })) };
  assert.deepEqual(missingDocs(sent, SCHOLARSHIP_CATALOG, []), [], "이미 낸 장학금의 서류는 더 모으라고 하지 않는다");
});

test("달력에는 시작하는 날과 끝나는 날에만 보이고, 사이의 날에는 없다", () => {
  const items = dayItems(overview(state(), [national]));
  const on = (day: string) => itemsOn(items, day).filter(({ sid }) => sid === "nat1").length;
  assert.deepEqual([on("2026-11-24"), on("2026-12-15"), on("2027-01-07")], [1, 0, 1]);
});

test("공고로 올라오지 않은 장학금의 마감도 달력에 나오고, 같은 장학금이 두 번 나오지 않는다", () => {
  const plain = dayItems(overview(state()));
  assert.equal(itemsOn(plain, "2027-01-07").filter(({ sid }) => sid === "nat1").length, 1);
  for (const items of [plain, dayItems(overview(state(), [national]))]) {
    const ids = items.flatMap(({ sid, to }) => (sid ? [`${sid} ${to}`] : []));
    assert.equal(new Set(ids).size, ids.length, "같은 날 같은 장학금이 두 줄이다");
  }
});

test("직접 넣은 일정은 달력에 나오고, 지운 일정은 나오지 않는다", () => {
  const entry = { id: "e1", date: "2027-01-10", end: null, title: "면접", memo: "", url: null, ref: null };
  // 그날에 학교 일정이 있어도 흔들리지 않게, 내가 넣은 것만 본다
  const shown = (deleted: boolean) => itemsOn(dayItems(overview(state({ entries: [{ ...entry, ...(deleted ? { deleted } : {}) }] }))), "2027-01-10").filter(({ kind }) => kind === "mine").map(({ title }) => title);
  assert.deepEqual([shown(false), shown(true)], [["면접"], []]);
});

test("다가오는 날은 오늘부터 가까운 순서다", () => {
  const list = upcoming(dayItems(overview(state(), [national])), NOW, 20);
  assert.ok(list.length > 0 && list.every(({ days }, index) => days >= 0 && days >= (list[index - 1]?.days ?? 0)));
  assert.equal(list.find(({ item }) => item.sid === "nat1")?.days, 7);
});

test("할 일을 끝내면 준비함도 제출 완료가 되고, 되돌리면 둘 다 원래대로다", () => {
  const card = find("nat1");
  const before = togglePrepared(state(), card, () => "p1");
  const [todoId = ""] = todoIdsOf(card);
  const done = finishTodo(before, SCHOLARSHIP_CATALOG, todoId, true, NOW);
  assert.equal(done.prepared[0]?.status, "제출 완료");
  assert.ok(done.profile.plan.done.includes(todoId));
  assert.deepEqual(finishTodo(done, SCHOLARSHIP_CATALOG, todoId, false, NOW), before);
  // 장학금이 아닌 할 일
  const other = finishTodo(before, SCHOLARSHIP_CATALOG, "bracket", true, NOW);
  assert.deepEqual(finishTodo(other, SCHOLARSHIP_CATALOG, "bracket", false, NOW), before);
});

test("새 서류는 준비함의 빈자리에만 붙고, 지우면 떨어진다", () => {
  const slot = (now: State) => now.prepared[0]?.docs.find(({ name }) => name === "재학증명서")?.fileId;
  const boxed = togglePrepared(state(), find("nat1"), () => "p1");
  assert.equal(slot(togglePrepared(state(), find("nat1"), () => "p1", [pdf("f1")])), "f1", "담을 때 서류함에 있으면 바로 붙는다");
  const attached = attachFile(boxed, pdf("f1"));
  assert.equal(slot(attached), "f1");
  assert.equal(slot(attachFile(attached, pdf("f2"))), "f1", "이미 고른 서류를 바꾸지 않는다");
  assert.equal(slot(detachFile(attached, "f1")), "");
  assert.equal(attached.prepared[0]?.docs.filter(({ fileId }) => fileId === "f1").length, 1, "다른 서류 칸에는 붙지 않는다");
});

test("내 일정을 고치면 그 일정만 바뀌고, 구글 캘린더에도 있던 것은 웹이 맞추도록 표시한다", () => {
  const draft = { date: "2027-02-01", title: "면접", memo: "", reminderDays: [1] };
  const one = putEntry(state(), draft, () => "e1");
  assert.deepEqual(one.entries.map(({ id, date, title }) => [id, date, title]), [["e1", "2027-02-01", "면접"]]);
  const linked = { ...one, entries: one.entries.map((entry) => ({ ...entry, googleEventId: "g1", googleSync: "synced" as const })) };
  const moved = putEntry(linked, { ...draft, id: "e1", date: "2027-02-03" }, () => "x");
  assert.deepEqual(moved.entries.map(({ date, googleEventId, googleSync }) => [date, googleEventId, googleSync]), [["2027-02-03", "g1", "pending_upsert"]]);
  const removed = removeEntry(moved, "e1");
  assert.deepEqual(removed.entries.map(({ deleted, googleSync }) => [deleted, googleSync]), [[true, "pending_delete"]]);
  assert.deepEqual(removeEntry(one, "e1").entries, [], "구글에 없는 것은 바로 지운다");
});

test("마감 시각의 분을 버리지 않고, 밤 11시 59분은 그날까지라고 말한다", () => {
  const when = (deadlineTime: string) => {
    const custom = { ...find("nat1"), id: "c_1", name: "직접 넣은 장학금", deadline: "2027-01-20", deadlineTime, custom: true };
    return dayItems(overview(state({ custom: [custom] }))).find(({ sid }) => sid === "c_1")?.when;
  };
  assert.deepEqual(["18:00", "18:30", "23:59"].map(when), ["1월 20일 18시까지", "1월 20일 18시 30분까지", "1월 20일까지"]);
});

test("찍을 서류를 고르는 줄에는 담은 장학금에 모자란 것이 먼저고, 같은 이름이 두 번 나오지 않는다", () => {
  const boxed = togglePrepared(state(), find("natwork"), () => "p1");
  const missing = missingDocs(boxed, SCHOLARSHIP_CATALOG, []).map(({ name }) => name);
  const choices = docChoices(boxed, SCHOLARSHIP_CATALOG, []);
  assert.ok(missing.length > 0);
  assert.deepEqual(choices.slice(0, missing.length), missing);
  assert.equal(new Set(choices).size, choices.length);
  assert.ok(!docChoices(boxed, SCHOLARSHIP_CATALOG, [pdf("f1")]).slice(0, missing.length - 1).includes("재학증명서"), "이미 있는 서류는 앞에 두지 않는다");
});
