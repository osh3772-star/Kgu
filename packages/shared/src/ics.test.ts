import assert from "node:assert/strict";
import { test } from "node:test";

import {
  appleSubscribeLink,
  buildIcs,
  cellTitle,
  DEFAULT_REMINDER_DAYS,
  escapeIcsText,
  eventRange,
  foldIcsLine,
  googleCalendarLink,
  googleSubscribeLink,
  KOSAF_FIRST_NOTICE_URL,
  normalizeReminderDays,
  scheduleMarks,
  scheduleSourceUrl,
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

test("달력 칸에는 어느 장학금인지 바로 보이는 짧은 이름을 쓴다", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["국가장학금 1차 신청 (2027년 1학기)", "국가장학금 1차"],
    ["2027년 1학기 농림축산식품부 청년창업농장학금 신청", "농림축산식품부 청년창업농장학금"],
    ["2027 에몬스 장학생 19기 모집", "에몬스 장학생 19기"],
    ["2027년 협성장학생 선발 (부산·울산·경남 고교 출신)", "협성장학생"],
    ["2027년도 혜안재단 제2기 미래장학생(Ⅱ) 선발", "혜안재단 제2기 미래장학생(Ⅱ)"],
    ["근로장려금 반기신청 (2026년 하반기 소득)", "근로장려금 반기신청"],
    ["국가장학금 1유형 (학생직접지원형) 마감", "국가장학금 1유형"],
    ["부모님 동의 받기", "부모님 동의 받기"],
    ["신청", "신청"],
  ];
  for (const [title, short] of cases) assert.equal(cellTitle(title), short);
});

test("신청 기간은 시작하는 날과 마감하는 날 하루씩으로 나눈다", () => {
  const base = { title: "2027 에몬스 장학생 19기 모집", note: "안내", url: "https://a.kr/1", endTimeKst: "18:00" };
  const rows = (over: { readonly start: string | null; readonly end: string | null }) =>
    scheduleMarks({ ...base, id: "a", ...over }).map((mark) => [mark.uid, mark.title, mark.start, mark.end, mark.endTimeKst]);
  assert.deepEqual(rows({ start: "2026-12-14", end: "2027-01-08" }), [
    ["a-start@jangak", "에몬스 장학생 19기 시작", "2026-12-14", null, undefined],
    ["a@jangak", "에몬스 장학생 19기 마감", "2027-01-08", null, "18:00"],
  ]);
  assert.deepEqual(rows({ start: null, end: "2027-01-08" }).map((row) => row[1]), ["에몬스 장학생 19기 마감"]);
  assert.deepEqual(rows({ start: "2027-01-08", end: "2027-01-08" }).map((row) => row[1]), ["에몬스 장학생 19기 마감"]);
  assert.deepEqual(rows({ start: "2027-01-08", end: null }).map((row) => row[1]), ["에몬스 장학생 19기 시작"]);
  assert.deepEqual(rows({ start: null, end: null }), []);
  assert.match(scheduleMarks({ ...base, id: "a", start: "2026-12-14", end: "2027-01-08" })[1]?.description ?? "", /2027 에몬스 장학생 19기 모집\n신청 기간: 2026-12-14 ~ 2027-01-08\n안내/);
});

test("시작하는 날의 알림에 마감이라고 쓰지 않는다", () => {
  const events = scheduleMarks({ id: "a", title: "근로장려금 반기신청", start: "2027-03-01", end: "2027-03-15", note: "", url: null });
  const alarms = [...buildIcs({ name: "대학생zip", events, nowMs: 0 }).replaceAll("\r\n ", "").matchAll(/ACTION:DISPLAY\r\n[^\r]+\r\nDESCRIPTION:([^\r]+)/g)].map((match) => match[1]);
  assert.deepEqual(alarms, ["근로장려금 반기신청 시작 (오늘)", "근로장려금 반기신청 마감 (7일 전)", "근로장려금 반기신청 마감 (3일 전)", "근로장려금 반기신청 마감 (1일 전)"]);
});

test("국가장학금 1차는 공지 목록이 아니라 그 공지로 보낸다", () => {
  assert.equal(scheduleSourceUrl("국가장학금 1차 신청 (2027년 1학기)", "https://www.kosaf.go.kr/ko/notice.do"), KOSAF_FIRST_NOTICE_URL);
  assert.equal(scheduleSourceUrl("국가장학금 2차 신청", "https://www.kosaf.go.kr/ko/notice.do"), "https://www.kosaf.go.kr/ko/notice.do");
});
