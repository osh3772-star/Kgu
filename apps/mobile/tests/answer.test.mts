import "./setup.mts";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

const { SCHOLARSHIP_CATALOG } = await import("../../app/src/content/scholarship-catalog.ts");
const { DEFAULT_PROFILE, DEFAULT_STATE } = await import("../../app/src/lib/manager-engine.ts");
const { answerAlarm, bookAlarms } = await import("../src/lib/alarm-keeper.ts");
const { makeId, manager, settings } = await import("../src/state.ts");
const { togglePrepared } = await import("../src/lib/actions.ts");

type Booked = { readonly id: string; readonly at: number; readonly title: string; readonly body: string; readonly sid: string | null };
const booked = (): readonly Booked[] => (globalThis as unknown as { alarmBox: { alarms: Booked[] } }).alarmBox.alarms;
const soon = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
const first = SCHOLARSHIP_CATALOG.find(({ id }) => id === "nat1");
assert.ok(first);
/** 목록의 마감일은 시간이 가면 지나므로, 직접 더한 장학금으로 앞날의 마감을 만든다 */
const mine = { ...first, id: "c_test", name: "시험 장학금", deadline: soon, deadlineTime: "18:00", custom: true, rules: {} };
const alarmOf = (): Booked => {
  const alarm = booked().find(({ sid }) => sid === mine.id);
  assert.ok(alarm, "마감 알림이 예약돼 있어야 한다");
  return alarm;
};

beforeEach(async () => {
  const state = { ...DEFAULT_STATE, profile: { ...DEFAULT_PROFILE, major: "컴퓨터공학전공" }, custom: [mine] };
  manager.set(() => togglePrepared(state, mine, makeId));
  settings.set((now) => ({ ...now, alerts: true, hour: 9 }));
  await bookAlarms();
});

test("화면이 없어도 '신청했어요'가 저장되고, 미뤄 둔 것까지 그 장학금의 알림이 모두 사라진다", async () => {
  await answerAlarm({ choice: "later", alarm: alarmOf() });
  assert.ok(booked().some(({ id }) => id === `later:${mine.id}`));
  assert.equal(await answerAlarm({ choice: "applied", alarm: alarmOf() }), null);
  assert.equal(manager.get().prepared[0]?.status, "제출 완료");
  assert.deepEqual(booked().filter(({ sid }) => sid === mine.id), []);
});

test("'내일 다시'로 미룬 것은 정보를 고쳐 다시 맞춰도 남는다", async () => {
  await answerAlarm({ choice: "later", alarm: alarmOf() });
  manager.set((now) => ({ ...now, profile: { ...now.profile, region: "경기" } }));
  await bookAlarms();
  assert.ok(booked().some(({ id }) => id === `later:${mine.id}`));
});

test("알림을 누르면 그 장학금을 열고, 없어진 장학금이면 캘린더를 연다", async () => {
  const alarm = alarmOf();
  assert.deepEqual(await answerAlarm({ choice: "open", alarm }), { open: mine.id });
  assert.deepEqual(await answerAlarm({ choice: "applied", alarm: { ...alarm, sid: "없는 것" } }), { open: null });
});

test("알림을 끄면 예약과 앱 숫자가 모두 사라진다", async () => {
  await answerAlarm({ choice: "later", alarm: alarmOf() });
  settings.set((now) => ({ ...now, alerts: false }));
  await bookAlarms();
  assert.deepEqual(booked(), [], "내일로 미뤄 둔 것도 울리면 안 된다");
});

test("미뤄 둔 뒤에 받은 장학금으로 옮기거나 지우면 울리지 않는다", async () => {
  for (const change of [(now: ReturnType<typeof manager.get>) => ({ ...now, received: [mine.id] }), (now: ReturnType<typeof manager.get>) => ({ ...now, custom: [], prepared: [] })]) {
    const before = manager.get();
    await answerAlarm({ choice: "later", alarm: alarmOf() });
    manager.set(change);
    await bookAlarms();
    assert.deepEqual(booked().filter(({ sid }) => sid === mine.id), []);
    manager.set(() => before);
    await bookAlarms();
  }
});
