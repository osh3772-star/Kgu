import assert from "node:assert/strict";
import { test } from "node:test";

import { PHONE_QR } from "../src/content/phone-qr.ts";
import { CALENDAR_FILES, guessCalendarApp, phoneEvents } from "../src/lib/calendar-file.ts";
import { marksToExport } from "../src/lib/calendar-mine.ts";

const event = (uid: string) => ({ uid, title: uid, start: "2027-01-07", end: null, description: "", url: null });

test("휴대폰이면 그 휴대폰의 캘린더를, 컴퓨터면 고르지 않은 채로 둔다", () => {
  assert.equal(guessCalendarApp("Mozilla/5.0 (Linux; Android 16; SM-S911N) AppleWebKit/537.36 SamsungBrowser/29.0 Chrome/138 Mobile Safari/537.36"), "galaxy");
  assert.equal(guessCalendarApp("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36"), "galaxy");
  assert.equal(guessCalendarApp("Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"), "iphone");
  assert.equal(guessCalendarApp("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0 Safari/537.36"), null);
  assert.equal(guessCalendarApp("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15"), null);
});

test("갤럭시 파일은 구글 캘린더가 받지 않는 형식이어야 한다", () => {
  // text/calendar나 .ics로 바꾸면 앱 고르기 창에 "캘린더"가 두 개 나오고 구글 쪽은 열리지 않는다
  assert.equal(CALENDAR_FILES.galaxy.type, "text/x-vcalendar");
  assert.match(CALENDAR_FILES.galaxy.name, /\.vcs$/);
  assert.match(CALENDAR_FILES.other.name, /\.ics$/);
});

test("이미 내 일정으로 담은 공식 일정은 두 번 넣지 않는다", () => {
  const mine = [
    { refs: ["sch:nat1", "sched:a"], event: event("m1") },
    { refs: [], event: event("m2") },
  ];
  const uids = phoneEvents(mine, [event("a@jangak"), event("b@jangak")]).map((item) => item.uid);
  assert.deepEqual(uids, ["m1", "m2", "b@jangak"]);
});

test("시작하는 날에 메모만 남겼으면 마감일은 그대로 넣는다", () => {
  const memo = { refs: ["sched:a"], event: { ...event("m1"), start: "2026-12-14" } };
  assert.deepEqual(phoneEvents([memo], [event("a@jangak")]).map((item) => item.uid), ["m1", "a@jangak"]);
});

test("QR은 배포 주소의 캘린더 안내를 연다", () => {
  assert.equal(PHONE_QR.url, "https://kgu-calendar.pages.dev/calendar#phone");
  assert.equal((PHONE_QR.size - 17) % 4, 0);
});

test("휴대폰에는 신청 기간 전체가 아니라 시작하는 날과 마감하는 날만 넣는다", () => {
  const base = { label: "국가장학금", href: "https://a.kr/1", endTime: "18:00" };
  const rows = marksToExport(
    [
      { ...base, id: "a", title: "국가장학금 1차 신청 (2027년 1학기)", start: "2026-11-24", end: "2027-01-07" },
      { ...base, id: "b", title: "지난 공고", start: "2026-11-01", end: "2026-12-01" },
      { ...base, id: "d", title: "전과 신청", start: "2027-01-11", end: "2027-01-22" },
      { ...base, id: "c", title: "2027년도 혜안재단 제2기 미래장학생(Ⅱ) 선발", start: null, end: "2027-01-20" },
    ],
    "2026-12-23",
  );
  assert.deepEqual(
    rows.map((row) => [row.title, row.start, row.end]),
    [
      ["국가장학금 1차 마감", "2027-01-07", null],
      ["전과 시작", "2027-01-11", null],
      ["전과 마감", "2027-01-22", null],
      ["혜안재단 제2기 미래장학생(2) 마감", "2027-01-20", null],
    ],
  );
  assert.match(rows[0]?.description ?? "", /신청 기간: 2026-11-24 ~ 2027-01-07/);
  // 마감 시각은 마감하는 날에만 적는다
  assert.deepEqual(rows.map((row) => row.endTimeKst), ["18:00", undefined, "18:00", "18:00"]);
});
