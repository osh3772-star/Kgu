import assert from "node:assert/strict";
import { test } from "node:test";

import { pushDueRowsSchema, reminderMessage, reminderTitle, type ReminderItem } from "./reminders.ts";

const TODAY = "2027-01-04";
const item = (end: string, title: string, event = false): ReminderItem => ({ day: TODAY, end, title, event });

test("하나면 무엇이 며칠 남았는지 제목에 바로 적는다", () => {
  assert.equal(reminderMessage([item("2027-01-07", "국가장학금 2차 신청")], TODAY).title, "3일 남음: 국가장학금 2차 신청");
  assert.equal(reminderMessage([item("2027-01-05", "협성장학")], TODAY).title, "내일 마감: 협성장학");
  assert.equal(reminderMessage([item(TODAY, "협성장학")], TODAY).title, "오늘 마감: 협성장학");
  // 직접 넣은 일정은 마감이 아닐 수 있다
  assert.deepEqual([TODAY, "2027-01-05", "2027-01-07"].map((end) => reminderMessage([item(end, "토익 시험", true)], TODAY).title), ["오늘: 토익 시험", "내일: 토익 시험", "3일 뒤: 토익 시험"]);
});

test("여럿이면 하나로 묶고 마감이 가까운 것부터 넷까지 적는다", () => {
  const message = reminderMessage([item("2027-01-11", "다"), item("2027-01-05", "가"), item("2027-01-07", "나"), item("2027-01-11", "라"), item("2027-01-12", "마")], TODAY);
  assert.equal(message.title, "챙길 일이 5개 있어요");
  assert.deepEqual(message.body.split("\n"), ["내일 마감 · 가", "3일 남음 · 나", "7일 남음 · 다", "7일 남음 · 라"]);
});

test("긴 이름은 줄이고 줄바꿈은 없앤다", () => {
  assert.equal(reminderTitle(" 국가\n장학금 "), "국가 장학금");
  assert.equal(reminderTitle("가".repeat(80)).length, 60);
});

test("한 줄이 틀려도 다른 줄과 다른 기기는 그대로 읽는다", () => {
  const row = { device_id: "11111111-1111-4111-8111-111111111111", endpoint: "x", p256dh: "x", auth: "x" };
  const rows = pushDueRowsSchema.parse([{ ...row, items: [{ day: "내일" }, item("2027-01-07", "가")] }, { ...row, items: [null] }]);
  assert.deepEqual(rows.map((each) => each.items.length), [1, 0]);
});
