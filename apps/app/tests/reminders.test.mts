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
