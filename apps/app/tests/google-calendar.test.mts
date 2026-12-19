import assert from "node:assert/strict";
import { test } from "node:test";

import { PRIVACY } from "../src/content/legal.ts";
import {
  GOOGLE_CALENDAR_EVENTS_ENDPOINT,
  GOOGLE_CALENDAR_EVENTS_SCOPE,
  insertGoogleCalendarEvent,
  insertGoogleCalendarEvents,
  nextDayIso,
  toGoogleCalendarEventBody,
} from "../src/lib/google-calendar.ts";

const sampleEvent = {
  uid: "entry-1@jangak-mine",
  title: "국가장학금 1차 마감",
  start: "2027-01-07",
  end: null,
  description: "가족관계증명서 준비",
  url: "https://www.kosaf.go.kr",
} as const;

test("최소 권한 스코프(calendar.events)만 사용한다", () => {
  assert.equal(
    GOOGLE_CALENDAR_EVENTS_SCOPE,
    "https://www.googleapis.com/auth/calendar.events",
  );
});

test("nextDayIso는 월말·연말·윤년을 정확히 넘기고 없는 날짜는 거부한다", () => {
  assert.equal(nextDayIso("2027-01-07"), "2027-01-08");
  assert.equal(nextDayIso("2026-12-31"), "2027-01-01");
  assert.equal(nextDayIso("2028-02-28"), "2028-02-29");
  assert.equal(nextDayIso("2028-02-29"), "2028-03-01");
  assert.equal(nextDayIso("2026-02-30"), null);
  assert.equal(nextDayIso("bad"), null);
});

test("toGoogleCalendarEventBody는 하루·기간 종일 일정을 Google Calendar API 형식으로 만든다", () => {
  const single = toGoogleCalendarEventBody(sampleEvent);
  assert.deepEqual(single, {
    summary: "국가장학금 1차 마감",
    description: "가족관계증명서 준비\n\n원문: https://www.kosaf.go.kr",
    start: { date: "2027-01-07" },
    end: { date: "2027-01-08" },
    extendedProperties: { private: { jangakUid: "entry-1@jangak-mine" } },
  });

  const ranged = toGoogleCalendarEventBody({
    ...sampleEvent,
    start: "2027-01-07",
    end: "2027-01-10",
    description: "",
    url: null,
  });
  assert.deepEqual(ranged, {
    summary: "국가장학금 1차 마감",
    start: { date: "2027-01-07" },
    end: { date: "2027-01-11" },
    extendedProperties: { private: { jangakUid: "entry-1@jangak-mine" } },
  });

  assert.equal(
    toGoogleCalendarEventBody({ ...sampleEvent, start: "invalid" }),
    null,
  );
});

test("insertGoogleCalendarEvent는 성공·권한만료·오류를 구분한다", async () => {
  let calledUrl = "";
  let calledAuth = "";
  const okFetch: typeof fetch = async (input, init) => {
    calledUrl = String(input);
    const headers = init?.headers as Record<string, string>;
    calledAuth = headers["Authorization"] ?? "";
    return new Response(
      JSON.stringify({ id: "gcal-123", htmlLink: "https://calendar.google.com/event?eid=123" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const created = await insertGoogleCalendarEvent("token-abc", sampleEvent, okFetch);
  assert.equal(calledUrl, GOOGLE_CALENDAR_EVENTS_ENDPOINT);
  assert.equal(calledAuth, "Bearer token-abc");
  assert.deepEqual(created, {
    status: "created",
    id: "gcal-123",
    htmlLink: "https://calendar.google.com/event?eid=123",
  });

  const missingToken = await insertGoogleCalendarEvent("   ", sampleEvent, okFetch);
  assert.equal(missingToken.status, "auth_required");

  const unauthFetch: typeof fetch = async () => new Response("{}", { status: 401 });
  const expired = await insertGoogleCalendarEvent("token-abc", sampleEvent, unauthFetch);
  assert.equal(expired.status, "auth_required");

  const errFetch: typeof fetch = async () => new Response("{}", { status: 500 });
  const failed = await insertGoogleCalendarEvent("token-abc", sampleEvent, errFetch);
  assert.equal(failed.status, "error");
});

test("insertGoogleCalendarEvents는 권한 만료 시 즉시 중단한다", async () => {
  let calls = 0;
  const fetchMock: typeof fetch = async () => {
    calls += 1;
    if (calls === 1) {
      return new Response(JSON.stringify({ id: "ev-1" }), { status: 200 });
    }
    return new Response("{}", { status: 403 });
  };

  const result = await insertGoogleCalendarEvents(
    "token-abc",
    [sampleEvent, { ...sampleEvent, uid: "entry-2@jangak-mine" }, { ...sampleEvent, uid: "entry-3@jangak-mine" }],
    fetchMock,
  );
  assert.deepEqual(result, { created: 1, failed: 0, authRequired: true });
  assert.equal(calls, 2);
});

test("개인정보처리방침에 Google Calendar API(calendar.events) 사용 고지가 들어 있다", () => {
  const joined = PRIVACY.sections.map((section) => `${section.heading} ${section.body}`).join("\n");
  assert.ok(joined.includes("calendar.events"));
  assert.ok(joined.includes("myaccount.google.com/permissions"));
});
