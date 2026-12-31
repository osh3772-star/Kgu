import assert from "node:assert/strict";
import { test } from "node:test";

import { saved } from "./setup.mts";

const { createStore } = await import("../src/lib/store.ts");
const { dayTitle, hotCount, nextDays, whenText } = await import("../src/lib/today.ts");

const numbers = (raw: unknown): readonly number[] => (Array.isArray(raw) ? raw.filter((item) => typeof item === "number") : []);
const kst = (time: string): number => Date.parse(`${time}+09:00`);

test("고친 값은 바로 휴대폰에 적히고, 다시 켜면 그대로 읽힌다", () => {
  const store = createStore("a", numbers);
  let told = 0;
  const stop = store.subscribe(() => (told += 1));
  store.set((now) => [...now, 1]);
  store.set((now) => now);
  stop();
  store.set((now) => [...now, 2]);
  assert.equal(told, 1, "바뀌지 않았거나 그만 듣기로 했으면 알리지 않는다");
  assert.deepEqual(createStore("a", numbers).get(), [1, 2]);
});

test("저장된 글이 깨졌거나 모양이 틀려도 앱은 빈 값으로 켜진다", () => {
  saved.set("b", "{깨진 글");
  saved.set("c", JSON.stringify(["글자", 3]));
  assert.deepEqual(createStore("b", numbers).get(), []);
  assert.deepEqual(createStore("c", numbers).get(), [3]);
});

test("날짜와 시각은 휴대폰이 어디에 있든 한국 시간으로 말한다", () => {
  const now = kst("2026-12-31T23:30:00");
  assert.deepEqual(nextDays(now, 2), ["2026-12-31", "2027-01-01"]);
  assert.equal(dayTitle("2027-01-07"), "1월 7일 (목)");
  assert.equal(whenText(kst("2026-12-31T09:00:00"), now), "오늘 아침 9시");
  assert.equal(whenText(kst("2027-01-01T12:00:00"), now), "내일 낮 12시");
  assert.equal(whenText(kst("2027-01-07T16:00:00"), now), "1월 7일 낮 4시");
  assert.equal(whenText(kst("2027-01-07T21:00:00"), now), "1월 7일 저녁 9시");
});

test("앱 아이콘의 숫자는 지금 할 일 중 급한 것만 세고, 첫 질문에 답하기 전에는 세지 않는다", () => {
  type Given = Parameters<typeof hotCount>[0];
  const todo = (hot: boolean) => ({ hot }) as Given["todos"]["now"][number];
  const todos = { now: [todo(true), todo(false), todo(true)], soon: [todo(true)], prep: [], done: [] };
  assert.deepEqual([hotCount({ started: true, todos }), hotCount({ started: false, todos })], [2, 0]);
});
