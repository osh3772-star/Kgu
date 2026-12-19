import assert from "node:assert/strict";
import { test } from "node:test";

import { buildIcs, escapeIcsText, eventRange, foldIcsLine, googleCalendarLink, googleSubscribeLink } from "./ics.ts";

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
  assert.doesNotMatch(ics, /날짜 없음/);
});
