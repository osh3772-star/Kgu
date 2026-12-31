import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { inquirySubject } from "./contact.ts";
import worker, { resetRateLimitsForTests, type Env } from "./index.ts";

const ctx = { waitUntil: () => undefined } as unknown as ExecutionContext;
const realFetch = globalThis.fetch;
const SUPABASE_URL = "https://proj.supabase.test";
const INQUIRY_ID = "33333333-3333-4333-8333-333333333333";

afterEach(() => {
  globalThis.fetch = realFetch;
  resetRateLimitsForTests();
});

type Call = { readonly url: string; readonly method: string; readonly body: Record<string, unknown> | null };

function mockFetch(calls: Call[], resendOk = true): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    calls.push({ url, method: init?.method ?? "GET", body });
    if (url.includes("/rest/v1/inquiries") && init?.method === "POST") return Response.json([{ id: INQUIRY_ID }], { status: 201 });
    if (url.includes("/rest/v1/inquiries")) return new Response(null, { status: 204 });
    if (url.startsWith("https://api.resend.com/")) {
      return resendOk ? Response.json({ id: "email-1" }) : new Response("bad", { status: 500 });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
}

const post = (body: unknown, env: Env, ip = "1.2.3.4") =>
  worker.fetch(
    new Request("https://api.test/api/contact", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://kgu-calendar.pages.dev", "cf-connecting-ip": ip },
      body: JSON.stringify(body),
    }),
    env,
    ctx,
  );

const env: Env = {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: "service-key-test",
  RESEND_API_KEY: "re_test",
  CONTACT_TO: "owner@example.com",
  ALLOWED_ORIGIN: "https://kgu-calendar.pages.dev",
};

test("문의는 로그인 없이 저장되고 운영자 메일로 알린다(답장 메일은 reply_to로)", async () => {
  const calls: Call[] = [];
  mockFetch(calls);
  const res = await post({ message: "장학금 마감일이 공지와 달라요.\n확인 부탁해요", replyEmail: "student@example.com", page: "/recommend" }, env);
  assert.equal(res.status, 201);
  const insert = calls.find((call) => call.url.includes("/rest/v1/inquiries") && call.method === "POST");
  assert.deepEqual(insert?.body, {
    user_id: null,
    message: "장학금 마감일이 공지와 달라요.\n확인 부탁해요",
    reply_email: "student@example.com",
    page: "/recommend",
  });
  const mail = calls.find((call) => call.url.startsWith("https://api.resend.com/"));
  assert.deepEqual(mail?.body?.["to"], ["owner@example.com"]);
  assert.equal(mail?.body?.["reply_to"], "student@example.com");
  assert.equal(mail?.body?.["subject"], "[대학생zip 문의] 장학금 마감일이 공지와 달라요.");
  assert.ok(calls.some((call) => call.method === "PATCH" && call.body?.["notified"] === true));
});

test("메일 알림이 실패하거나 키가 없어도 저장됐으면 성공으로 답한다", async () => {
  const calls: Call[] = [];
  mockFetch(calls, false);
  assert.equal((await post({ message: "문의 내용입니다" }, env)).status, 201);
  assert.ok(!calls.some((call) => call.method === "PATCH"));
  const noKey: Env = { ...env, RESEND_API_KEY: undefined };
  const calls2: Call[] = [];
  mockFetch(calls2);
  assert.equal((await post({ message: "문의 내용입니다" }, noKey, "5.6.7.8")).status, 201);
  assert.ok(!calls2.some((call) => call.url.startsWith("https://api.resend.com/")));
});

test("짧거나 메일이 틀리면 400, 봇 칸이 채워지면 저장하지 않고, 한 시간에 5건까지만 받는다", async () => {
  const calls: Call[] = [];
  mockFetch(calls);
  assert.equal((await post({ message: "짧음" }, env)).status, 400);
  assert.equal((await post({ message: "충분히 긴 문의예요", replyEmail: "not-mail" }, env)).status, 400);
  assert.equal((await post({ message: "충분히 긴 문의예요", website: "http://spam" }, env)).status, 201);
  assert.equal(calls.length, 0);
  for (let index = 0; index < 2; index += 1) assert.equal((await post({ message: "충분히 긴 문의예요" }, env)).status, 201);
  assert.equal((await post({ message: "충분히 긴 문의예요" }, env)).status, 429);
});

test("Supabase 설정이 없으면 503", async () => {
  mockFetch([]);
  assert.equal((await post({ message: "충분히 긴 문의예요" }, { ALLOWED_ORIGIN: env.ALLOWED_ORIGIN })).status, 503);
  assert.equal(inquirySubject("a".repeat(50)).endsWith("…"), true);
});

test("/api/contact는 JSON 외 Content-Type(415), 비허용 Origin(403), 폭 없는 문자(400), 제어문자 제목을 차단·정리한다", async () => {
  const calls: Call[] = [];
  mockFetch(calls);

  const plainRes = await worker.fetch(
    new Request("https://api.test/api/contact", {
      method: "POST",
      headers: { "content-type": "text/plain", origin: "https://kgu-calendar.pages.dev", "cf-connecting-ip": "9.9.9.1" },
      body: JSON.stringify({ message: "충분히 긴 문의예요" }),
    }),
    env,
    ctx,
  );
  assert.equal(plainRes.status, 415);

  const evilOriginRes = await worker.fetch(
    new Request("https://api.test/api/contact", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example", "cf-connecting-ip": "9.9.9.2" },
      body: JSON.stringify({ message: "충분히 긴 문의예요" }),
    }),
    env,
    ctx,
  );
  assert.equal(evilOriginRes.status, 403);

  const zwRes = await post({ message: "\u200b\u200b\u200b\u200b\u200b" }, env, "9.9.9.3");
  assert.equal(zwRes.status, 400);
  assert.equal(calls.length, 0);

  const subject = inquirySubject("안녕\r\n\u2028테스트\x07");
  assert.equal(/[\r\n\u2028\u2029\x07]/.test(subject), false);
  assert.equal(subject, "[대학생zip 문의] 안녕");
});
