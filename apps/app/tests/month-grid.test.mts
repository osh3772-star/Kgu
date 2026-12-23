import assert from "node:assert/strict";
import { test } from "node:test";

import { lookupAdmin } from "../src/lib/admin-access.ts";
import {
  buildMonth,
  countInMonth,
  eventsOn,
  nextDeadline,
  formatDayTitle,
  kstDay,
  kstTime,
  shiftMonth,
  todayKst,
  type CalendarEvent,
} from "../src/lib/month-grid.ts";

const event = (patch: Partial<CalendarEvent> & Pick<CalendarEvent, "id">): CalendarEvent => ({
  title: patch.id,
  label: "국가장학금",
  start: null,
  end: null,
  href: "https://www.kosaf.go.kr",
  ...patch,
});

test("한국 시간으로 날짜를 자른다(UTC 밤 시간은 다음 날)", () => {
  assert.equal(kstDay("2026-12-31T15:30:00Z"), "2027-01-01");
  assert.equal(kstDay("2027-01-07T18:00:00+09:00"), "2027-01-07");
  assert.equal(kstDay("2026-12-19"), "2026-12-19");
  assert.equal(kstDay(null), null);
  assert.equal(kstDay("날짜 아님"), null);
  assert.equal(todayKst(Date.parse("2026-12-19T16:00:00Z")), "2026-12-20");
});

test("마감 시각은 한국 시간으로 읽고, 시각을 모르는 일정은 비워 둔다", () => {
  assert.equal(kstTime("2027-01-07T18:00:00+09:00"), "18:00");
  assert.equal(kstTime("2027-01-07T09:00:00Z"), "18:00");
  assert.equal(kstTime("2027-01-07"), null);
  assert.equal(kstTime("2027-01-07T00:00:00+09:00"), null);
  assert.equal(kstTime("날짜 아님"), null);
  assert.equal(kstTime(null), null);
});

test("달은 일요일부터 주 단위로, 앞뒤 달 날짜로 빈칸을 채운다", () => {
  const weeks = buildMonth(2026, 12);
  // 2026-12-01은 화요일 → 첫 주는 11/29(일)부터
  assert.equal(weeks[0]?.[0]?.date, "2026-11-29");
  assert.equal(weeks[0]?.[0]?.inMonth, false);
  assert.equal(weeks[0]?.[2]?.date, "2026-12-01");
  assert.ok(weeks.every((week) => week.length === 7));
  const days = weeks.flat().filter((day) => day.inMonth);
  assert.equal(days.length, 31);
  assert.equal(days.at(-1)?.date, "2026-12-31");
  // 2월(평년)은 4~5주
  assert.ok(buildMonth(2027, 2).length >= 4);
});

test("달을 넘기면 해가 바뀐다", () => {
  assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth(2027, 1, -1), { year: 2026, month: 12 });
  assert.deepEqual(shiftMonth(2026, 5, 12), { year: 2027, month: 5 });
});

test("그날 일정: 시작하는 날과 마감하는 날만 뜨고, 신청 기간 사이의 날에는 뜨지 않는다", () => {
  const events = [
    event({ id: "national", start: "2026-11-24", end: "2027-01-07" }),
    event({ id: "dream", start: "2026-12-19", end: "2026-12-30" }),
    event({ id: "close", start: "2026-12-01", end: "2026-12-19" }),
    event({ id: "undated" }),
  ];
  const on = eventsOn(events, "2026-12-19").map((item) => [item.event.id, item.mark]);
  assert.deepEqual(on, [
    ["close", "end"],
    ["dream", "start"],
  ]);
  assert.deepEqual(eventsOn(events, "2026-12-25"), []);
  assert.deepEqual(eventsOn(events, "2027-01-08"), []);
  assert.equal(nextDeadline(events, "2026-12-25")?.id, "dream");
  assert.equal(nextDeadline(events, "2027-01-07"), null);
  // 시작일만 있거나 마감일만 있으면 그날만 표시한다.
  assert.deepEqual(
    eventsOn([event({ id: "only-end", end: "2027-03-15" })], "2027-03-14"),
    [],
  );
  assert.equal(eventsOn([event({ id: "same", start: "2027-03-15", end: "2027-03-15" })], "2027-03-15")[0]?.mark, "end");
});

test("이번 달에 시작하거나 마감하는 일정 수", () => {
  const events = [
    event({ id: "a", start: "2026-11-24", end: "2027-01-07" }),
    event({ id: "b", start: "2026-12-09", end: "2026-12-11" }),
    event({ id: "c", start: "2027-03-01", end: "2027-03-15" }),
  ];
  assert.equal(countInMonth(events, 2026, 12), 1);
  assert.equal(countInMonth(events, 2027, 1), 1);
  assert.equal(countInMonth(events, 2027, 2), 0);
});

test("날짜 제목은 월·일·요일", () => {
  assert.equal(formatDayTitle("2026-12-19"), "12월 19일 (토)");
  assert.equal(formatDayTitle("2027-01-07"), "1월 7일 (목)");
});

test("관리자 확인: 내 줄이 admins에 보이면 관리자, 아니면 아니다", async () => {
  const client = (result: { data: unknown; error: unknown }) => {
    const calls: unknown[][] = [];
    const chain = {
      select: (...args: unknown[]) => {
        calls.push(["select", ...args]);
        return chain;
      },
      eq: (...args: unknown[]) => {
        calls.push(["eq", ...args]);
        return chain;
      },
      maybeSingle: async () => result,
    };
    return {
      calls,
      from: (table: string) => {
        calls.push(["from", table]);
        return chain;
      },
    };
  };
  const yes = client({ data: { user_id: "u1" }, error: null });
  assert.equal(await lookupAdmin(yes as never, "u1"), true);
  assert.deepEqual(yes.calls, [["from", "admins"], ["select", "user_id, role"], ["eq", "user_id", "u1"]]);
  assert.equal(await lookupAdmin(client({ data: null, error: null }) as never, "u1"), false);
  assert.equal(await lookupAdmin(client({ data: { user_id: "u2" }, error: null }) as never, "u1"), false);
  assert.equal(await lookupAdmin(client({ data: null, error: { message: "denied" } }) as never, "u1"), false);
});
