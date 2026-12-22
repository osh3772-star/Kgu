import assert from "node:assert/strict";
import { test } from "node:test";

import {
  appleSubscribeLink,
  buildIcs,
  DEFAULT_REMINDER_DAYS,
  escapeIcsText,
  eventRange,
  foldIcsLine,
  googleCalendarLink,
  googleSubscribeLink,
  normalizeReminderDays,
} from "./ics.ts";

const encoder = new TextEncoder();

test("eventRange는 날짜를 검사하고 끝이 앞서면 하루짜리로 본다", () => {
  assert.deepEqual(eventRange("2027-01-07", null), { start: "2027-01-07", end: "2027-01-07" });
  assert.deepEqual(eventRange("2026-11-24", "2027-01-07"), { start: "2026-11-24", end: "2027-01-07" });
  assert.deepEqual(eventRange("2027-01-07", "2027-01-01"), { start: "2027-01-07", end: "2027-01-07" });
  assert.equal(eventRange("2027-13-40", null), null);
  assert.equal(eventRange("내일", null), null);
});

test("구글 캘린더 링크는 종일 일정으로, 끝 날짜는 다음 날로 넣는다", () => {
  const link = googleCalendarLink({
    title: "국가장학금 마감",
    start: "2027-01-07",
    end: null,
    description: "서류 챙기기",
    url: "https://www.kosaf.go.kr",
  });
  assert.ok(link);
  const url = new URL(link);
  assert.equal(url.hostname, "calendar.google.com");
  assert.equal(url.searchParams.get("dates"), "20270107/20270108");
  assert.equal(url.searchParams.get("text"), "국가장학금 마감");
  assert.equal(url.searchParams.get("ctz"), "Asia/Seoul");
  assert.match(url.searchParams.get("details") ?? "", /서류 챙기기\n\n원문: https:\/\/www\.kosaf\.go\.kr/);
  assert.equal(googleCalendarLink({ title: "x", start: "bad", end: null, description: "", url: null }), null);
});

test("구독 링크는 webcal 주소를 cid로 넘긴다", () => {
  const link = googleSubscribeLink("https://kgu-api.example.dev/api/calendar.ics");
  assert.equal(new URL(link).searchParams.get("cid"), "webcal://kgu-api.example.dev/api/calendar.ics");
  assert.equal(
    appleSubscribeLink("https://kgu-api.example.dev/api/calendar.ics"),
    "webcal://kgu-api.example.dev/api/calendar.ics",
  );
});

test("ICS 글자는 쉼표·세미콜론·줄바꿈을 이스케이프한다", () => {
  assert.equal(escapeIcsText("a,b;c\\d\ne"), "a\\,b\\;c\\\\d\\ne");
});

test("긴 줄은 75바이트마다 접고 한글을 자르지 않는다", () => {
  const source = `SUMMARY:${"장학금".repeat(40)}`;
  const folded = foldIcsLine(source);
  for (const line of folded.split("\r\n")) {
    assert.ok(encoder.encode(line).length <= 75);
  }
  const unfolded = folded
    .split("\r\n")
    .map((line, index) => (index === 0 ? line : line.slice(1)))
    .join("");
  assert.equal(unfolded, source);
});

test("buildIcs는 날짜가 맞는 일정만 VEVENT로 넣는다", () => {
  const ics = buildIcs({
    name: "장학닷컴 일정",
    nowMs: Date.parse("2026-12-19T00:00:00Z"),
    events: [
      {
        uid: "a@jangak",
        title: "국가장학금 1차",
        start: "2026-11-24",
        end: "2027-01-07",
        description: "",
        url: "https://www.kosaf.go.kr",
      },
      { uid: "b@jangak", title: "날짜 없음", start: "", end: null, description: "", url: null },
    ],
  });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 1);
  assert.match(ics, /DTSTART;VALUE=DATE:20261124\r\n/);
  assert.match(ics, /DTEND;VALUE=DATE:20270108\r\n/);
  assert.match(ics, /DTSTAMP:20261219T000000Z/);
  assert.match(ics, /URL:https:\/\/www\.kosaf\.go\.kr/);
  assert.match(ics, /BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER;VALUE=DATE-TIME:20261231T000000Z\r\n/);
  assert.match(ics, /TRIGGER;VALUE=DATE-TIME:20270104T000000Z\r\n/);
  assert.match(ics, /TRIGGER;VALUE=DATE-TIME:20270106T000000Z\r\n/);
  assert.doesNotMatch(ics, /날짜 없음/);
});

test("기간 일정의 마감 알림은 시작일이 아니라 마감일 기준으로 울린다", () => {
  const ics = buildIcs({
    name: "대학생zip",
    nowMs: Date.parse("2026-12-22T00:00:00Z"),
    events: [
      { uid: "nat", title: "국가장학금 1차", start: "2026-11-24", end: "2027-01-07", description: "", url: null, reminderDays: [7, 0] },
    ],
  });
  // 1월 7일 마감의 7일 전(12월 31일)과 당일, 한국 시간 오전 9시
  assert.match(ics, /TRIGGER;VALUE=DATE-TIME:20261231T000000Z\r\n/);
  assert.match(ics, /TRIGGER;VALUE=DATE-TIME:20270107T000000Z\r\n/);
  assert.doesNotMatch(ics, /TRIGGER:-P/);
});

test("buildIcs는 reminderDays와 마감 시각을 반영하고 빈 배열이면 알림을 생략한다", () => {
  assert.deepEqual(normalizeReminderDays(undefined), [...DEFAULT_REMINDER_DAYS]);
  assert.deepEqual(normalizeReminderDays([1, 7, 1, -2, 61, 0]), [7, 1, 0]);

  const withTime = buildIcs({
    name: "장학닷컴",
    nowMs: Date.parse("2026-12-19T00:00:00Z"),
    events: [
      {
        uid: "t@jangak",
        title: "국가장학금",
        start: "2027-01-07",
        end: null,
        description: "서류 제출",
        url: null,
        endTimeKst: "18:00",
        reminderDays: [3, 0],
      },
      {
        uid: "n@jangak",
        title: "알림 없음",
        start: "2027-01-10",
        end: null,
        description: "",
        url: null,
        reminderDays: [],
      },
    ],
  });
  assert.match(withTime, /마감 시각: 18:00 \(한국 시간\)/);
  assert.equal(withTime.match(/BEGIN:VALARM/g)?.length, 2);
  assert.match(withTime, /TRIGGER:-P3D\r\n/);
  assert.match(withTime, /TRIGGER:PT9H\r\n/);
  assert.equal(withTime.match(/BEGIN:VEVENT/g)?.length, 2);
});
