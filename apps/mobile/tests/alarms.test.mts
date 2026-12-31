import assert from "node:assert/strict";
import { test } from "node:test";

import "./setup.mts";

const { SCHOLARSHIP_CATALOG } = await import("../../app/src/content/scholarship-catalog.ts");
const { DEFAULT_PROFILE, DEFAULT_STATE } = await import("../../app/src/lib/manager-engine.ts");
const { hasApplied, markApplied, togglePrepared } = await import("../src/lib/actions.ts");
const { ALARM_MAX, laterAlarm, planAlarms } = await import("../src/lib/alarms.ts");

type State = typeof DEFAULT_STATE;
const at = (time: string): number => Date.parse(`${time}+09:00`);
const NOW = at("2026-12-20T10:00:00");
const base = SCHOLARSHIP_CATALOG.find((item) => item.id === "nat1");
assert.ok(base);
const card = { ...base, deadline: "2027-01-07", deadlineTime: "18:00" };
const state = (patch: Partial<State> = {}): State => ({ ...DEFAULT_STATE, profile: { ...DEFAULT_PROFILE, major: "컴퓨터공학부", year: "3", semesters: "5", gpa: "3.6", credits: "18", bracket: "4" }, ...patch });
const exam = (day: number) => ({ id: `e${day}`, date: `2027-02-${String(day).padStart(2, "0")}`, end: null, title: `시험 ${day}`, memo: "", url: null, ref: null });
const shown = (now: State, cards = [card], nowMs = NOW, hour = 9) => planAlarms(now, cards, hour, nowMs).map((alarm) => [new Date(alarm.at + 9 * 3_600_000).toISOString().slice(0, 16), alarm.title.split(":")[0]]);

test("마감 7·3·1일 전과 당일 아침, 그리고 마지막 두 시간 전에 울린다", () => {
  assert.deepEqual(shown(state()), [
    ["2026-12-31T09:00", "7일 남음"], ["2027-01-04T09:00", "3일 남음"], ["2027-01-06T09:00", "내일 마감"], ["2027-01-07T09:00", "오늘 마감"], ["2027-01-07T16:00", "2시간 뒤 마감"],
  ]);
  assert.equal(planAlarms(state(), [card], 9, NOW)[0]?.body, "1월 7일 18시까지");
});

test("고른 시각을 따르고, 이미 지난 알림이나 마감 뒤에 울릴 알림은 넣지 않는다", () => {
  assert.deepEqual(shown(state(), [card], at("2027-01-06T20:00:00"), 19), [["2027-01-07T16:00", "2시간 뒤 마감"]]);
});

test("알림에서 '신청했어요'를 누르면 그 장학금의 알림이 모두 멈추고, 되돌리면 다시 울린다", () => {
  const boxed = togglePrepared(state(), card, () => "p1");
  const done = markApplied(boxed, card, true, NOW);
  assert.equal(hasApplied(done, card), true);
  assert.equal(done.prepared[0]?.status, "제출 완료");
  assert.deepEqual(shown(done), []);
  assert.equal(shown(markApplied(done, card, false, NOW)).length, 5);
});

test("직접 넣은 일정은 마감이라고 하지 않고, 알림을 끈 일정은 울리지 않는다", () => {
  const one = (reminderDays?: number[]) => state({ entries: [{ ...exam(10), ...(reminderDays ? { reminderDays } : {}) }] });
  assert.deepEqual(shown(one([1]), []), [["2027-02-09T09:00", "내일"]]);
  assert.deepEqual(shown(one([]), []), []);
});

test("아이폰이 예약해 주는 수를 넘지 않게 가까운 것부터 넣는다", () => {
  const daily = Array.from({ length: 80 }, (_, i) => ({ ...exam(1), id: `d${i}`, title: `일정 ${i}`, date: new Date(Date.UTC(2027, 0, 10 + i)).toISOString().slice(0, 10), reminderDays: [1] }));
  const many = planAlarms(state({ entries: daily }), [card], 9, NOW);
  assert.equal(many.length, ALARM_MAX);
  assert.ok(many.every((alarm, i) => i === 0 || alarm.at >= (many[i - 1]?.at ?? 0)));
  assert.equal(new Set(many.map((alarm) => alarm.id)).size, ALARM_MAX);
});

test("같은 아침에 셋 이상 겹치면 하나로 묶고, 무엇인지 모르니 '신청했어요' 단추는 붙이지 않는다", () => {
  const same = (count: number) => planAlarms(state({ entries: Array.from({ length: count }, (_, i) => ({ ...exam(10), id: `s${i}`, title: `시험 ${i + 1}`, reminderDays: [1] })) }), [], 9, NOW);
  assert.equal(same(2).length, 2);
  assert.deepEqual(same(3).map(({ title, body, sid }) => [title, body, sid]), [["내일: 시험 1 외 2개", "시험 2, 시험 3", null]]);
});

test("같은 신청서로 신청하는 다자녀 장학금은 따로 알리지 않고, 국가장학금을 신청한 뒤에도 울리지 않는다", () => {
  const children = SCHOLARSHIP_CATALOG.find((item) => item.id === "nat3");
  assert.ok(children);
  const pair = [card, { ...children, deadline: card.deadline, deadlineTime: card.deadlineTime }];
  const family = state({ profile: { ...state().profile, children: "3" } });
  const names = (now: State) => [...new Set(planAlarms(now, pair, 9, NOW).map(({ title }) => title.split(": ")[1]))];
  assert.deepEqual(names(family), ["국가장학금 1유형"]);
  assert.deepEqual(names(markApplied(family, card, true, NOW)), [], "국가장학금 신청서로 이미 같이 신청했다");
});

const later = (nowMs: number, one: typeof base = card, hour = 9) => {
  const next = laterAlarm({ id: "nat1:3", at: nowMs, title: "3일 남음: 국가장학금 1유형", body: "1월 7일 18시까지", sid: "nat1" }, state(), [one], hour, nowMs);
  return next && [new Date(next.at + 9 * 3_600_000).toISOString().slice(0, 16), next.title];
};

test("'내일 다시'는 누른 시각이 아니라 내일 고른 시각에 울리고, 남은 날도 새로 센다", () => {
  assert.deepEqual(later(at("2027-01-04T23:10:00")), ["2027-01-05T09:00", "2일 남음: 국가장학금 1유형"]);
  assert.equal(later(at("2027-01-05T00:10:00"), card, 20), null, "내일 저녁 8시에는 하루 전 알림이 이미 있다");
  assert.deepEqual(later(at("2026-12-31T09:05:00")), ["2027-01-01T09:00", "6일 남음: 국가장학금 1유형"]);
});

test("'내일 다시'가 마감 뒤로 밀리지 않는다", () => {
  assert.equal(later(at("2027-01-06T09:05:00")), null, "내일 아침에는 당일 알림이 이미 있다");
  assert.equal(later(at("2027-01-07T09:05:00")), null, "마감 두 시간 전 알림이 이미 있다");
  assert.deepEqual(later(at("2027-01-07T16:05:00")), ["2027-01-07T17:02", "오늘 마감: 국가장학금 1유형"]);
  assert.equal(later(at("2027-01-07T17:50:00")), null, "알릴 틈이 없다");
  assert.deepEqual(later(at("2027-01-07T09:05:00"), { ...card, deadlineTime: null }), ["2027-01-07T21:59", "오늘 마감: 국가장학금 1유형"]);
});

test("'내일 다시'는 학생이 적은 마감일도 넘기지 않는다", () => {
  const open = { ...card, deadline: null, deadlineTime: null };
  const alarm = { id: "nat1@2027-01-05:0", at: 0, title: "오늘 마감: 교내 장학금", body: "1월 5일까지", sid: "nat1", end: "2027-01-05", endTime: null };
  const next = laterAlarm(alarm, state(), [open], 9, at("2027-01-05T09:05:00"));
  assert.ok(next && next.at < at("2027-01-05T23:59:00") && next.title.startsWith("오늘 마감"));
});
