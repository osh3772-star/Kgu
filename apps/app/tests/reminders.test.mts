import assert from "node:assert/strict";
import { test } from "node:test";

import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import { createPrepared, DEFAULT_PROFILE, DEFAULT_STATE, type CalendarEntry, type ManagerState, type Scholarship } from "../src/lib/manager-engine.ts";
import { withPrepStatus } from "../src/lib/received-state.ts";
import { buildReminders } from "../src/lib/reminders.ts";

const NOW = Date.parse("2026-12-20T10:00:00+09:00");
const DEADLINE = "2027-01-07";
const nat1 = { ...(SCHOLARSHIP_CATALOG.find((item) => item.id === "nat1") as Scholarship), deadline: DEADLINE };
const state = (patch: Partial<ManagerState> = {}): ManagerState => ({
  ...DEFAULT_STATE,
  profile: { ...DEFAULT_PROFILE, major: "컴퓨터공학부", year: "3", semesters: "5", gpa: "3.6", credits: "18", bracket: "4" },
  ...patch,
});
const entry = (patch: Partial<CalendarEntry>): CalendarEntry => ({ id: "e1", date: "2027-01-10", end: null, title: "토익 시험", memo: "", url: null, ref: null, ...patch });
const days = (now: ManagerState, catalog: readonly Scholarship[] = [nat1], at = NOW): string[] => buildReminders(now, catalog, at).map((item) => `${item.day} ${item.title}`);

test("받을 수 있는 장학금은 마감 7일·3일·1일 전에 알리고, 이미 지난 날은 뺀다", () => {
  assert.deepEqual(days(state()), ["2026-12-31", "2027-01-04", "2027-01-06"].map((day) => `${day} ${nat1.name}`));
  assert.deepEqual(days(state(), [nat1], Date.parse("2027-01-05T08:00:00+09:00")), [`2027-01-06 ${nat1.name}`]);
  assert.deepEqual(days(state(), [nat1], Date.parse("2027-01-08T08:00:00+09:00")), []);
  // 아침 알림이 이미 나간 뒤에는 오늘 것을 "다음 알림"이라고 하지 않는다
  assert.equal(days(state(), [nat1], Date.parse("2027-01-04T10:59:00+09:00"))[0], `2027-01-04 ${nat1.name}`);
  assert.equal(days(state(), [nat1], Date.parse("2027-01-04T11:00:00+09:00"))[0], `2027-01-06 ${nat1.name}`);
});

test("이미 냈거나 받은 장학금은 알리지 않는다", () => {
  const box = createPrepared(nat1, [], () => "p1");
  assert.equal(days(state({ prepared: [box] })).length, 3);
  assert.deepEqual(days(state({ prepared: [withPrepStatus(box, "제출 완료", NOW)] })), []);
  assert.deepEqual(days(state({ received: [nat1.id] })), []);
});

test("할 일에서 '다 했어요'를 누른 장학금은 알리지 않고, 다음 회차에는 다시 알린다", () => {
  const ticked = (id: string) => state({ profile: { ...state().profile, plan: { ...state().profile.plan, done: [id] } } });
  assert.deepEqual(days(ticked("card:nat1@2027-1")), []);
  // 회차를 적기 전에 누른 것도 이번 회차의 것이다
  assert.deepEqual(days(ticked("card:nat1")), []);
  assert.equal(days(ticked("card:nat1@2026-2")).length, 3);
  const notice = { ...nat1, scheduleIds: ["7f0c"] };
  assert.deepEqual(days(ticked("7f0c"), [notice]), []);
});

test("같은 신청서로 신청하는 장학금은 한 번만 알린다", () => {
  const nat3 = SCHOLARSHIP_CATALOG.find((item) => item.id === "nat3");
  assert.ok(nat3);
  const together = [nat1, { ...nat3, deadline: nat1.deadline, deadlineTime: nat1.deadlineTime ?? null }];
  const family = state({ profile: { ...state().profile, children: "3" } });
  assert.equal(days(family, together).length, 3);
  // 국가장학금을 냈으면 다자녀도 낸 것이다
  assert.deepEqual(days({ ...family, prepared: [{ ...createPrepared(nat1, [], () => "p"), status: "제출 완료", sentTerm: "2027-1" }] }, together), []);
});

test("앱이 조건을 판정하지 못하는 공고는 준비함이나 캘린더에 담았을 때만 알린다", () => {
  const unsure: Scholarship = { ...nat1, id: "sched_1", name: "재단 장학금", rules: { unverifiedCriteria: true } };
  assert.deepEqual(days(state(), [unsure]), []);
  assert.equal(days(state({ prepared: [createPrepared(unsure, [], () => "p1")] }), [unsure]).length, 3);
  assert.equal(days(state({ entries: [entry({ date: DEADLINE, ref: "sch:sched_1" })] }), [unsure]).length, 3);
});

test("캘린더에 담으며 고른 알림 날을 따르고, 같은 장학금을 두 번 알리지 않는다", () => {
  const mine = entry({ date: DEADLINE, title: `${nat1.name} 마감`, ref: "sch:nat1", reminderDays: [5] });
  assert.deepEqual(days(state({ entries: [mine] })), [`2027-01-02 ${nat1.name}`]);
  assert.deepEqual(days(state({ entries: [{ ...mine, reminderDays: [] }] })), []);
});

test("직접 넣은 일정은 마감이라고 하지 않는다", () => {
  const [first, ...rest] = buildReminders(state({ entries: [entry({ reminderDays: [0] })] }), [], NOW);
  assert.deepEqual(first, { day: "2027-01-10", end: "2027-01-10", title: "토익 시험", event: true });
  assert.equal(rest.length, 0);
});

test("마감이 지난 장학금의 '다음 공고 확인'은 그날 알린다", () => {
  const closed = { ...nat1, deadline: "2026-12-04" };
  const check = entry({ date: "2027-05-18", title: "다음 공고 확인", ref: "sch:nat1", reminderDays: [0] });
  assert.deepEqual(days(state({ entries: [check] }), [closed]), ["2027-05-18 다음 공고 확인"]);
  // 이미 낸 장학금에 넣어 둔 것도 다음 신청의 일이다
  assert.deepEqual(days(state({ entries: [check], prepared: [withPrepStatus(createPrepared(nat1, [], () => "p"), "제출 완료", NOW)] })), ["2027-05-18 다음 공고 확인"]);
  // 새 공고가 떠도 그 알림 날(당일)이 새 마감의 7일·3일·1일을 바꾸지 않는다
  const opened = Date.parse("2027-05-10T09:00:00+09:00");
  assert.deepEqual(days(state({ entries: [check] }), [{ ...nat1, deadline: "2027-06-20" }], opened).map((item) => item.slice(0, 10)), ["2027-05-18", "2027-06-13", "2027-06-17", "2027-06-19"]);
});

test("마감과 다른 날로 옮긴 일정은 그날도 알리고, 진짜 마감도 알린다", () => {
  const goal = entry({ date: "2027-01-03", title: "내 목표일", ref: "sch:nat1", reminderDays: [0] });
  assert.deepEqual(days(state({ entries: [goal] })), [`2026-12-31 ${nat1.name}`, "2027-01-03 내 목표일", `2027-01-04 ${nat1.name}`, `2027-01-06 ${nat1.name}`]);
});

test("준비함에 직접 적은 마감일도 알리고, 할 일에서 끝내면 멈춘다", () => {
  const open: Scholarship = { ...nat1, deadline: null };
  const box = { ...createPrepared(open, [], () => "p1"), deadline: "2027-01-20" };
  assert.deepEqual(days(state({ prepared: [box] }), [open]).map((item) => item.slice(0, 10)), ["2027-01-13", "2027-01-17", "2027-01-19"]);
  const plan = { ...state().profile.plan, done: ["prep:p1@2027-1"] };
  assert.deepEqual(days(state({ prepared: [box], profile: { ...state().profile, plan } }), [open]), []);
  // 공고의 마감과 같으면 한 번만
  assert.equal(days(state({ prepared: [createPrepared(nat1, [], () => "p1")] })).length, 3);
});

test("담은 뒤 공고의 마감이 당겨지면 옛 마감으로 알리지 않는다", () => {
  const box = createPrepared(nat1, [], () => "p1");
  const moved = { ...nat1, deadline: "2027-01-02" };
  assert.ok(days(state({ prepared: [box] }), [moved]).every((item) => item.slice(0, 10) < "2027-01-02"));
});
