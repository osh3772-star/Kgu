import assert from "node:assert/strict";
import { test } from "node:test";

import { PRIVACY } from "../src/content/legal.ts";
import {
  checkGoogleCalendarAccess,
  deleteGoogleCalendarEvent,
  findGoogleEventByJangakUid,
  GOOGLE_CALENDAR_EVENTS_ENDPOINT,
  googleSaveOutcome,
  googleSyncMessage,
  GOOGLE_CALENDAR_EVENTS_SCOPE,
  insertGoogleCalendarEvent,
  insertGoogleCalendarEvents,
  nextDayIso,
  syncGoogleCalendarEntries,
  toGoogleCalendarEventBody,
  upsertGoogleCalendarEvent,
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
    // 메모를 지웠으면 구글에서도 지워지게 빈 글을 보낸다
    description: "",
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

test("toGoogleCalendarEventBody는 reminderDays와 endTimeKst를 반영한다", () => {
  const body = toGoogleCalendarEventBody({
    ...sampleEvent,
    reminderDays: [7, 0],
    endTimeKst: "18:00",
  });
  assert.ok(body?.description?.includes("마감 시각: 18:00 (한국 시간)"));
  assert.deepEqual(body?.reminders, {
    useDefault: false,
    overrides: [
      { method: "popup", minutes: 10080 },
      { method: "popup", minutes: 60 },
    ],
  });
  // 알림을 모두 끄면 구글의 옛 알림도 지운다
  assert.deepEqual(toGoogleCalendarEventBody({ ...sampleEvent, reminderDays: [] })?.reminders, { useDefault: false, overrides: [] });
});

/** 구글 공식 오류 문서의 403 본문 모양 */
function forbidden(reason: string): Response {
  return new Response(JSON.stringify({ error: { code: 403, errors: [{ domain: "usageLimits", reason }] } }), { status: 403 });
}

test("checkGoogleCalendarAccess는 권한 없음과 지금 확인 못 함을 나누고, 일정 내용은 읽지 않는다", async () => {
  let asked = "";
  const granted = await checkGoogleCalendarAccess("tok", async (input) => {
    asked = String(input);
    return new Response("{}", { status: 200 });
  });
  assert.equal(granted, "granted");
  assert.equal(new URL(asked).searchParams.get("fields"), "kind");
  assert.equal(await checkGoogleCalendarAccess("tok", async () => new Response("{}", { status: 401 })), "denied");
  assert.equal(await checkGoogleCalendarAccess("tok", async () => forbidden("insufficientPermissions")), "denied");
  assert.equal(await checkGoogleCalendarAccess("  ", async () => new Response("{}", { status: 200 })), "denied");
  assert.equal(await checkGoogleCalendarAccess("tok", async () => forbidden("rateLimitExceeded")), "unreachable");
  assert.equal(await checkGoogleCalendarAccess("tok", async () => new Response("{}", { status: 503 })), "unreachable");
  assert.equal(
    await checkGoogleCalendarAccess("tok", async () => {
      throw new TypeError("Failed to fetch");
    }),
    "unreachable",
  );
});

test("구글이 요청이 많아 잠시 막은 403은 권한 만료로 보지 않아 연결을 풀지 않는다", async () => {
  const limited: typeof fetch = async () => forbidden("userRateLimitExceeded");
  assert.equal((await insertGoogleCalendarEvent("tok", sampleEvent, limited)).status, "error");
  assert.equal((await upsertGoogleCalendarEvent("tok", sampleEvent, "g-1", limited)).status, "error");
  assert.equal((await deleteGoogleCalendarEvent("tok", "g-1", limited)).status, "error");
  assert.equal((await findGoogleEventByJangakUid("tok", sampleEvent.uid, limited)).status, "error");
  const denied: typeof fetch = async () => forbidden("insufficientPermissions");
  assert.equal((await upsertGoogleCalendarEvent("tok", sampleEvent, "g-1", denied)).status, "auth_required");
});

test("같은 일정을 동시에 두 번 저장해도 구글에는 하나만 생긴다", async () => {
  const stored: string[] = [];
  const fetchMock: typeof fetch = async (_input, init) => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    const method = init?.method ?? "GET";
    if (method === "GET") {
      return new Response(JSON.stringify({ items: stored.map((id) => ({ id, status: "confirmed" })) }), { status: 200 });
    }
    if (method === "POST") stored.push(`g-${stored.length + 1}`);
    return new Response(JSON.stringify({ id: stored[0] }), { status: 200 });
  };
  const results = await Promise.all([
    upsertGoogleCalendarEvent("tok", sampleEvent, null, fetchMock),
    upsertGoogleCalendarEvent("tok", sampleEvent, null, fetchMock),
  ]);
  assert.deepEqual(stored, ["g-1"]);
  assert.deepEqual(results.map((result) => result.status), ["created", "updated"]);
});

test("googleSyncMessage는 넣은 수·실패·권한 만료를 구분해 알린다", () => {
  const base = { created: 0, updated: 0, deleted: 0, failed: 0, authRequired: false, syncedIds: {}, removedIds: [], failedIds: [] };
  assert.equal(googleSyncMessage({ ...base, created: 2, updated: 1 }, true), "연결했어요. 일정 3개를 구글 캘린더에 넣었어요.");
  assert.match(googleSyncMessage({ ...base, created: 1, failed: 2 }, false), /1개를 .*2개는 맞추지 못했어요/);
  assert.match(googleSyncMessage({ ...base, deleted: 1 }, false), /지운 일정 1개/);
  assert.match(googleSyncMessage(base, false), /이미 모두/);
  assert.match(googleSyncMessage({ ...base, created: 1, authRequired: true }, true), /다시 연결/);
});

test("findGoogleEventByJangakUid는 취소된 일정을 건너뛴다", async () => {

  const found = await findGoogleEventByJangakUid("tok", "entry-1@jangak-mine", async () =>
    new Response(JSON.stringify({ items: [{ id: "old", status: "cancelled" }, { id: "live-1", status: "confirmed" }] }), { status: 200 }),
  );
  assert.deepEqual(found, { status: "found", id: "live-1" });
});

test("upsertGoogleCalendarEvent는 PATCH 우선, 404면 uid 조회 후 POST로 폴백한다", async () => {
  const calls: string[] = [];
  const fetchMock: typeof fetch = async (input, init) => {
    const method = init?.method ?? "GET";
    const url = String(input);
    calls.push(`${method} ${url}`);
    if (method === "PATCH" && url.endsWith("/gcal-1")) {
      return new Response("{}", { status: 404 });
    }
    if (method === "GET") {
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    }
    if (method === "POST") {
      return new Response(JSON.stringify({ id: "gcal-new", htmlLink: "https://calendar.google.com/new" }), { status: 200 });
    }
    return new Response("{}", { status: 500 });
  };

  const res = await upsertGoogleCalendarEvent("tok", sampleEvent, "gcal-1", fetchMock);
  assert.equal(res.status, "created");
  assert.equal(res.status === "created" ? res.id : null, "gcal-new");
  assert.equal(calls.length, 3);
  assert.ok(calls[0]?.startsWith("PATCH "));
  assert.ok(calls[1]?.startsWith("GET "));
  assert.ok(calls[2]?.startsWith("POST "));

  const updated = await upsertGoogleCalendarEvent("tok", sampleEvent, "gcal-ok", async () =>
    new Response(JSON.stringify({ id: "gcal-ok" }), { status: 200 }),
  );
  assert.equal(updated.status, "updated");
});

test("deleteGoogleCalendarEvent와 syncGoogleCalendarEntries는 삭제·업서트를 구분한다", async () => {
  assert.deepEqual(await deleteGoogleCalendarEvent("tok", "ev1", async () => new Response(null, { status: 204 })), { status: "deleted" });
  assert.deepEqual(await deleteGoogleCalendarEvent("tok", "ev1", async () => new Response(null, { status: 404 })), { status: "not_found" });
  assert.equal((await deleteGoogleCalendarEvent("tok", "ev1", async () => new Response(null, { status: 401 }))).status, "auth_required");

  const syncRes = await syncGoogleCalendarEntries(
    "tok",
    [
      { id: "e-new", event: sampleEvent, googleEventId: null },
      { id: "e-upd", event: { ...sampleEvent, uid: "e-upd@jangak-mine" }, googleEventId: "g-upd" },
      { id: "e-del", event: { ...sampleEvent, uid: "e-del@jangak-mine" }, googleEventId: "g-del", deleted: true },
    ],
    async (input, init) => {
      const m = init?.method ?? "GET";
      if (m === "GET") return new Response(JSON.stringify({ items: [] }), { status: 200 });
      if (m === "POST") return new Response(JSON.stringify({ id: "g-new" }), { status: 200 });
      if (m === "PATCH") return new Response(JSON.stringify({ id: "g-upd" }), { status: 200 });
      if (m === "DELETE") return new Response(null, { status: 204 });
      return new Response(String(input), { status: 500 });
    },
  );
  assert.equal(syncRes.created, 1);
  assert.equal(syncRes.updated, 1);
  assert.equal(syncRes.deleted, 1);
  assert.equal(syncRes.failed, 0);
  assert.equal(syncRes.authRequired, false);
  assert.deepEqual(syncRes.syncedIds, { "e-new": "g-new", "e-upd": "g-upd" });
  assert.deepEqual(syncRes.removedIds, ["e-del"]);
});

test("개인정보처리방침에 데이터 보호 조치와 구글 사용자 데이터 영어 요약이 있다(구글 OAuth 심사 지적 대응)", () => {
  const joined = PRIVACY.sections.map((section) => `${section.heading} ${section.body}`).join("\n");
  for (const phrase of ["개인정보 보호 조치", "HTTPS", "암호화", "RLS", "Limited Use", "encrypted in transit", "at rest"]) {
    assert.ok(joined.includes(phrase), `방침에 '${phrase}'가 없어요`);
  }
});

test("목록 버튼 바로 저장: 새로 넣거나 고치면 저장됨으로 알리고 구글 일정 id를 돌려준다", () => {
  const created = googleSaveOutcome({ status: "created", id: "g-1", htmlLink: null }, "국가장학금 1차 마감");
  assert.equal(created.saved, true);
  assert.equal(created.googleEventId, "g-1");
  assert.equal(created.clearToken, false);
  assert.equal(created.fallbackToLink, false);
  assert.match(created.message, /바로 넣었어요/);

  const updated = googleSaveOutcome({ status: "updated", id: "g-1", htmlLink: null }, "국가장학금 1차 마감");
  assert.equal(updated.saved, true);
  assert.match(updated.message, /고쳤어요/);
});

test("목록 버튼 바로 저장: 권한이 만료되면 새 탭 링크 대신 다시 연결하게 한다", () => {
  const outcome = googleSaveOutcome({ status: "auth_required", message: "만료" }, "메모");
  assert.equal(outcome.saved, false);
  assert.equal(outcome.clearToken, true);
  // 새 탭에서 직접 넣은 일정은 다시 연결했을 때 같은 일정인지 알 수 없어 두 번 들어간다
  assert.equal(outcome.fallbackToLink, false);
  assert.match(outcome.message, /다시 연결/);
  assert.doesNotMatch(outcome.message, /새 탭/);
});

test("목록 버튼 바로 저장: 다른 오류면 연결은 두고 새 탭 링크를 보여 준다", () => {
  const outcome = googleSaveOutcome({ status: "error", message: "구글 캘린더 서버에 연결하지 못했어요." }, " ");
  assert.equal(outcome.saved, false);
  assert.equal(outcome.clearToken, false);
  assert.equal(outcome.fallbackToLink, true);
  assert.match(outcome.message, /새 탭에서 넣기/);
});

test("목록 버튼 바로 저장: 같은 일정을 다시 누르면 jangakUid로 찾아 고치고 새로 만들지 않는다", async () => {
  const calls: { method: string; url: string }[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? "GET", url });
    if ((init?.method ?? "GET") === "GET") {
      return new Response(JSON.stringify({ items: [{ id: "g-9", status: "confirmed" }] }), { status: 200 });
    }
    return new Response(JSON.stringify({ id: "g-9", htmlLink: null }), { status: 200 });
  }) as typeof fetch;
  const result = await upsertGoogleCalendarEvent("token", sampleEvent, null, fetchImpl);
  const outcome = googleSaveOutcome(result, sampleEvent.title);
  assert.equal(outcome.saved, true);
  assert.equal(outcome.googleEventId, "g-9");
  assert.deepEqual(
    calls.map((call) => call.method),
    ["GET", "PATCH"],
  );
});

test("한꺼번에 보내는 사이 고친 일정은 고친 대로 보내고, 지운 일정은 보내지 않는다", async () => {
  const titles: string[] = [];
  const items = ["a", "b", "c"].map((id) => ({ id, event: { ...sampleEvent, uid: `${id}@jangak-mine`, title: id }, googleEventId: null }));
  const now = new Map(items.map((item) => [item.id, item]));
  const result = await syncGoogleCalendarEntries(
    "tok",
    items,
    async (_input, init) => {
      if (init?.method !== "POST") return new Response(JSON.stringify({ items: [] }));
      titles.push((JSON.parse(String(init.body)) as { summary: string }).summary);
      // 첫 일정을 보내는 동안 b를 고치고 c를 지웠다
      const b = now.get("b");
      if (b) now.set("b", { ...b, event: { ...b.event, title: "고친 b" } });
      now.delete("c");
      return new Response(JSON.stringify({ id: `g-${titles.length}` }));
    },
    (item) => now.get(item.id) ?? null,
  );
  assert.deepEqual(titles, ["a", "고친 b"]);
  assert.deepEqual(Object.keys(result.syncedIds), ["a", "b"]);
});
