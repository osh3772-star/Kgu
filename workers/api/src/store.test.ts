import assert from "node:assert/strict";
import { test } from "node:test";

import type { ExtractedDraft } from "./extract.ts";
import worker, { type Env } from "./index.ts";
import {
  createScheduleStore,
  rowToSchedule,
  StoreError,
  toKstIso,
} from "./store.ts";

const SUPABASE_URL = "https://example-project.supabase.co";
const SERVICE_KEY = "service-role-key-for-tests";
const DB_ENV = { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY };
const SCHEDULE_ID = "3f2b8c1e-5d4a-4b6f-9a7e-1c2d3e4f5a6b";
const ctx = { waitUntil: () => undefined } as unknown as ExecutionContext;

const draft: ExtractedDraft = {
  kind: "scholarship",
  title: "2027-1 성적향상 장학금",
  startsAt: "2026-12-22T09:00:00+09:00",
  endsAt: "2027-01-05T17:00:00+09:00",
  amount: "최대 100만원",
  summary: "신청 기간을 추출했어요.",
  evidenceQuote: "신청 기간: 2026.12.22 09:00 ~ 2027.01.05 17:00",
  sourceUrl: "https://www.kyonggi.ac.kr/scholarship/index.do",
  target: { grades: [2, 3] },
  confidenceNote: "관리자 원문 대조 후 승인 필요",
};

function dbRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: SCHEDULE_ID,
    kind: "scholarship",
    title: draft.title,
    starts_at: "2026-12-22T00:00:00+00:00",
    ends_at: "2027-01-05T08:00:00+00:00",
    target: {
      grades: [2, 3],
      review: {
        amount: draft.amount,
        summary: draft.summary,
        evidenceQuote: draft.evidenceQuote,
        confidenceNote: draft.confidenceNote,
      },
    },
    source_url: draft.sourceUrl,
    status: "draft",
    verified_at: null,
    ...overrides,
  };
}

type Call = { url: string; init: RequestInit };

/** fetch를 가짜로 바꿔 호출을 기록한다. 끝나면 반드시 원래대로 돌려놓는다. */
async function withFetch(
  responder: (call: Call) => Response | Promise<Response>,
  run: (calls: Call[]) => Promise<void>,
): Promise<void> {
  const original = globalThis.fetch;
  const calls: Call[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return responder(call);
  }) as typeof fetch;
  try {
    await run(calls);
  } finally {
    globalThis.fetch = original;
  }
}

function header(call: Call, name: string): string | null {
  return new Headers(call.init.headers).get(name);
}

test("toKstIso는 UTC 시각을 한국 시간(+09:00)으로 바꾸고 이상한 값은 null로 둔다", () => {
  assert.equal(toKstIso("2027-01-07T09:00:00+00:00"), "2027-01-07T18:00:00+09:00");
  assert.equal(toKstIso("2026-12-31T20:00:00Z"), "2027-01-01T05:00:00+09:00");
  assert.equal(toKstIso(null), null);
  assert.equal(toKstIso("날짜 아님"), null);
});

test("rowToSchedule은 DB 행을 일정으로 풀고 target.review를 되돌린다", () => {
  const schedule = rowToSchedule(dbRow());
  assert.ok(schedule);
  assert.equal(schedule.startsAt, "2026-12-22T09:00:00+09:00");
  assert.equal(schedule.endsAt, "2027-01-05T17:00:00+09:00");
  assert.equal(schedule.amount, "최대 100만원");
  assert.equal(schedule.evidenceQuote, draft.evidenceQuote);
  assert.deepEqual(schedule.target, { grades: [2, 3] });
  assert.equal(schedule.status, "draft");
  assert.equal(schedule.verifiedAt, null);
});

test("rowToSchedule은 모양이 틀린 행을 거부한다", () => {
  assert.equal(rowToSchedule(null), null);
  assert.equal(rowToSchedule(dbRow({ kind: "unknown" })), null);
  assert.equal(rowToSchedule(dbRow({ status: "published" })), null);
  assert.equal(rowToSchedule(dbRow({ target: [] })), null);
  assert.equal(rowToSchedule(dbRow({ source_url: 3 })), null);
});

test("review가 없는 행도 비어 있는 값으로 읽는다", () => {
  const schedule = rowToSchedule(dbRow({ target: { note: "직접 입력" } }));
  assert.ok(schedule);
  assert.equal(schedule.amount, null);
  assert.equal(schedule.summary, "");
  assert.deepEqual(schedule.target, { note: "직접 입력" });
});

test("주소나 서비스 키가 하나라도 없거나 주소가 안전하지 않으면 ALLOW_DEMO_STORE 없이는 null", () => {
  assert.equal(createScheduleStore({}), null);
  assert.equal(createScheduleStore({ SUPABASE_URL }), null);
  assert.equal(createScheduleStore({ SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY }), null);
  assert.equal(
    createScheduleStore({ SUPABASE_URL: "   ", SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY }),
    null,
  );
  assert.equal(
    createScheduleStore({
      SUPABASE_URL: "http://example-project.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    }),
    null,
  );
  assert.equal(createScheduleStore({ ALLOW_DEMO_STORE: "true" })?.kind, "demo");
  assert.equal(createScheduleStore(DB_ENV)?.kind, "supabase");
  assert.equal(
    createScheduleStore({
      SUPABASE_URL: "http://127.0.0.1:54321",
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    })?.kind,
    "supabase",
  );
});

test("Supabase 저장소는 verified만 요청하고 서비스 키를 헤더로만 보낸다", async () => {
  await withFetch(
    () => Response.json([dbRow({ status: "verified", verified_at: "2026-12-18T01:00:00+00:00" })]),
    async (calls) => {
      const store = createScheduleStore(DB_ENV);
      assert.ok(store);
      const list = await store.list("verified");
      assert.equal(list.length, 1);
      assert.equal(list[0]?.verifiedAt, "2026-12-18T10:00:00+09:00");

      const [call] = calls;
      assert.ok(call);
      const url = new URL(call.url);
      assert.equal(url.origin, SUPABASE_URL);
      assert.equal(url.pathname, "/rest/v1/schedules");
      assert.equal(url.searchParams.get("status"), "eq.verified");
      assert.equal(call.init.method, "GET");
      assert.equal(header(call, "apikey"), SERVICE_KEY);
      assert.equal(header(call, "authorization"), `Bearer ${SERVICE_KEY}`);
      assert.ok(!call.url.includes(SERVICE_KEY), "키가 주소에 들어가면 안 된다");
    },
  );
});

test("Supabase 저장소는 초안을 status=draft로만 저장하고 review를 target에 담는다", async () => {
  await withFetch(
    () => Response.json([dbRow()], { status: 201 }),
    async (calls) => {
      const store = createScheduleStore(DB_ENV);
      assert.ok(store);
      const created = await store.addDraft(draft);
      assert.equal(created.id, SCHEDULE_ID);
      assert.equal(created.status, "draft");

      const [call] = calls;
      assert.ok(call);
      assert.equal(call.init.method, "POST");
      const body = JSON.parse(String(call.init.body)) as Record<string, unknown>;
      assert.equal(body["status"], "draft");
      assert.equal(body["source_url"], draft.sourceUrl);
      assert.equal(body["starts_at"], draft.startsAt);
      assert.deepEqual(body["target"], {
        grades: [2, 3],
        review: {
          amount: draft.amount,
          summary: draft.summary,
          evidenceQuote: draft.evidenceQuote,
          confidenceNote: draft.confidenceNote,
        },
      });
      assert.equal("verified_at" in body, false);
    },
  );
});

test("승인은 uuid가 아니면 DB를 부르지 않고, 없는 행이면 null을 돌려준다", async () => {
  await withFetch(
    () => Response.json([]),
    async (calls) => {
      const store = createScheduleStore(DB_ENV);
      assert.ok(store);
      assert.equal(await store.approve("draft-1234abcd"), null);
      assert.equal(await store.approve("x=1&status=eq.hidden"), null);
      assert.equal(calls.length, 0);

      assert.equal(await store.approve(SCHEDULE_ID), null);
      const [call] = calls;
      assert.ok(call);
      assert.equal(call.init.method, "PATCH");
      assert.equal(new URL(call.url).searchParams.get("id"), `eq.${SCHEDULE_ID}`);
      const body = JSON.parse(String(call.init.body)) as Record<string, unknown>;
      assert.equal(body["status"], "verified");
      assert.equal(typeof body["verified_at"], "string");
    },
  );
});

test("DB가 400을 주면 rejected 오류, 연결 실패나 500은 일반 오류로 던진다", async () => {
  await withFetch(
    () => new Response('{"message":"내부 정보"}', { status: 400 }),
    async () => {
      const store = createScheduleStore(DB_ENV);
      assert.ok(store);
      await assert.rejects(
        store.addDraft(draft),
        (error: unknown) =>
          error instanceof StoreError &&
          error.rejected &&
          !error.message.includes("내부 정보"),
      );
    },
  );
  await withFetch(
    () => new Response("oops", { status: 500 }),
    async () => {
      const store = createScheduleStore(DB_ENV);
      assert.ok(store);
      await assert.rejects(
        store.list("verified"),
        (error: unknown) => error instanceof StoreError && !error.rejected,
      );
    },
  );
  await withFetch(
    () => {
      throw new TypeError("network down");
    },
    async () => {
      const store = createScheduleStore(DB_ENV);
      assert.ok(store);
      await assert.rejects(
        store.list("draft"),
        (error: unknown) => error instanceof StoreError && !error.rejected,
      );
    },
  );
});

test("DB 행 모양이 틀리면 전체를 실패로 처리한다", async () => {
  await withFetch(
    () => Response.json([dbRow(), { id: 1 }]),
    async () => {
      const store = createScheduleStore(DB_ENV);
      assert.ok(store);
      await assert.rejects(store.list("verified"), StoreError);
    },
  );
});

test("GET /api/schedules는 DB가 실패하면 502를 돌려주고 키나 내부 내용을 싣지 않는다", async () => {
  const env: Env = { ...DB_ENV };
  await withFetch(
    () => new Response("secret internal detail", { status: 500 }),
    async () => {
      const response = await worker.fetch(
        new Request("https://api.test/api/schedules"),
        env,
        ctx,
      );
      assert.equal(response.status, 502);
      const text = await response.text();
      assert.ok(text.includes("store_unavailable"));
      assert.ok(!text.includes(SERVICE_KEY));
      assert.ok(!text.includes("secret internal detail"));
    },
  );
});

test("POST /api/extract는 DB가 초안을 거부하면 422로 알린다", async () => {
  const env: Env = { ...DB_ENV, ADMIN_API_TOKEN: "admin-token-for-tests" };
  await withFetch(
    () => new Response("{}", { status: 400 }),
    async () => {
      const response = await worker.fetch(
        new Request("https://api.test/api/extract", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: "Bearer admin-token-for-tests",
          },
          body: JSON.stringify({
            sourceUrl: draft.sourceUrl,
            rawText: "신청 기간: 2026.12.22 09:00 ~ 2027.01.05 17:00 장학금 안내",
          }),
        }),
        env,
        ctx,
      );
      assert.equal(response.status, 422);
      const data = (await response.json()) as { error: string };
      assert.equal(data.error, "draft_rejected");
    },
  );
});

test("관리자 승인은 DB의 없는 행에 404를 돌려준다", async () => {
  const env: Env = { ...DB_ENV, ADMIN_API_TOKEN: "admin-token-for-tests" };
  await withFetch(
    () => Response.json([]),
    async () => {
      const response = await worker.fetch(
        new Request(`https://api.test/api/admin/drafts/${SCHEDULE_ID}/approve`, {
          method: "POST",
          headers: { authorization: "Bearer admin-token-for-tests" },
        }),
        env,
        ctx,
      );
      assert.equal(response.status, 404);
    },
  );
});

test("requiredDocuments·eligibility·howToApply는 addDraft·rowToSchedule·updateSchedule 왕복으로 보존되고 비울 수 있다", async () => {
  const richDraft: ExtractedDraft = {
    ...draft,
    requiredDocuments: ["성적증명서", " 재학증명서 ", "성적증명서"],
    eligibility: ["평점 3.5 이상"],
    howToApply: "이메일 제출",
  };
  let storedTarget: Record<string, unknown> = {};
  await withFetch(
    (call) => {
      if (call.init.method === "POST") {
        const body = JSON.parse(String(call.init.body)) as { target: Record<string, unknown> };
        storedTarget = body.target;
        return Response.json([dbRow({ target: storedTarget })], { status: 201 });
      }
      if (call.init.method === "GET") {
        return Response.json([dbRow({ target: storedTarget })]);
      }
      const body = JSON.parse(String(call.init.body)) as { target: Record<string, unknown> };
      storedTarget = body.target;
      return Response.json([dbRow({ target: storedTarget })]);
    },
    async () => {
      const store = createScheduleStore(DB_ENV);
      assert.ok(store);
      const created = await store.addDraft(richDraft);
      assert.deepEqual(created.requiredDocuments, ["성적증명서", "재학증명서"]);
      assert.deepEqual(created.eligibility, ["평점 3.5 이상"]);
      assert.equal(created.howToApply, "이메일 제출");

      const updated = await store.updateSchedule(SCHEDULE_ID, {
        requiredDocuments: ["통장 사본"],
        eligibility: [],
        howToApply: null,
      });
      assert.ok(updated);
      assert.deepEqual(updated.requiredDocuments, ["통장 사본"]);
      assert.equal(updated.eligibility, undefined);
      assert.equal(updated.howToApply, undefined);
    },
  );
});
