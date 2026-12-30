import assert from "node:assert/strict";
import { test } from "node:test";

import worker, {
  resetCachesForTests,
  resetDemoStoreForTests,
  resetRateLimitsForTests,
  type Env,
} from "./index.ts";
import { createScheduleStore, extractHashOf } from "./store.ts";

/** 시스템 설계 2장: 반려(사유 필수)와 같은 공고 재추출 방지. */

const ADMIN_TOKEN = "test-admin-token";
const adminEnv: Env = { ADMIN_API_TOKEN: ADMIN_TOKEN, ALLOW_DEMO_STORE: "true" };
const ADMIN_AUTH = { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" };
const ctx = { waitUntil: () => undefined } as unknown as ExecutionContext;

const NOTICE = {
  title: "2027-1 경기대 성적향상 장학금",
  sourceUrl: "https://www.kosaf.go.kr/ko/notice.do?id=1",
  rawText: "신청 기간: 2026.12.22 09:00 ~ 2027.01.05 17:00\n2학년 재학생 최대 100만원 지급",
};

async function extract(body: unknown): Promise<{ engine: string; duplicate?: boolean; draft: { id: string; status: string } }> {
  const response = await worker.fetch(
    new Request("https://api.test/api/extract", { method: "POST", headers: ADMIN_AUTH, body: JSON.stringify(body) }),
    adminEnv,
    ctx,
  );
  assert.equal(response.status, 200);
  return (await response.json()) as { engine: string; duplicate?: boolean; draft: { id: string; status: string } };
}

async function reject(id: string, body: unknown): Promise<Response> {
  return worker.fetch(
    new Request(`https://api.test/api/admin/drafts/${id}/reject`, {
      method: "POST",
      headers: ADMIN_AUTH,
      body: JSON.stringify(body),
    }),
    adminEnv,
    ctx,
  );
}

test("원문 해시는 공백 차이를 무시하고 주소가 다르면 달라진다", async () => {
  const a = await extractHashOf(NOTICE.sourceUrl, NOTICE.rawText);
  const b = await extractHashOf(` ${NOTICE.sourceUrl} `, NOTICE.rawText.replace(/\n/g, "   \n "));
  const c = await extractHashOf("https://www.kosaf.go.kr/ko/notice.do?id=2", NOTICE.rawText);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test("같은 공고를 다시 넣으면 AI를 다시 부르지 않고 같은 초안을 돌려준다", async () => {
  resetDemoStoreForTests();
  resetCachesForTests();
  resetRateLimitsForTests();
  const first = await extract(NOTICE);
  assert.notEqual(first.engine, "duplicate");
  const second = await extract({ ...NOTICE, rawText: `${NOTICE.rawText}  ` });
  assert.equal(second.engine, "duplicate");
  assert.equal(second.duplicate, true);
  assert.equal(second.draft.id, first.draft.id);
  const store = createScheduleStore({ ALLOW_DEMO_STORE: "true" });
  assert.ok(store);
  assert.equal((await store.list("draft")).length, 1);
});

test("반려는 사유가 꼭 있어야 하고, 반려하면 숨김이 되고 다시 추출할 수 있다", async () => {
  resetDemoStoreForTests();
  resetCachesForTests();
  resetRateLimitsForTests();
  const first = await extract(NOTICE);

  const noReason = await reject(first.draft.id, { reason: "   " });
  assert.equal(noReason.status, 400);
  assert.equal(((await noReason.json()) as { error: string }).error, "reason_required");
  const tooLong = await reject(first.draft.id, { reason: "가".repeat(501) });
  assert.equal(tooLong.status, 400);

  const ok = await reject(first.draft.id, { reason: "마감일이 원문과 달라요" });
  assert.equal(ok.status, 200);
  const rejected = (await ok.json()) as { schedule: { status: string; confidenceNote: string } };
  assert.equal(rejected.schedule.status, "hidden");
  assert.match(rejected.schedule.confidenceNote, /마감일이 원문과 달라요/);
  const store = createScheduleStore({ ALLOW_DEMO_STORE: "true" });
  assert.ok(store);
  assert.equal((await store.list("draft")).length, 0);

  // 이미 반려한 초안은 다시 반려할 수 없다.
  assert.equal((await reject(first.draft.id, { reason: "또" })).status, 404);

  // 반려된 공고는 같은 원문이어도 새로 추출한다(고친 뒤 다시 검토).
  const again = await extract(NOTICE);
  assert.notEqual(again.engine, "duplicate");
  assert.notEqual(again.draft.id, first.draft.id);
});

test("반려는 관리자 키가 없으면 401, GET은 405", async () => {
  resetDemoStoreForTests();
  const noAuth = await worker.fetch(
    new Request("https://api.test/api/admin/drafts/x/reject", {
      method: "POST",
      body: JSON.stringify({ reason: "사유" }),
    }),
    adminEnv,
    ctx,
  );
  assert.equal(noAuth.status, 401);
  const get = await worker.fetch(new Request("https://api.test/api/admin/drafts/x/reject"), adminEnv, ctx);
  assert.equal(get.status, 405);
});
