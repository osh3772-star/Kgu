import assert from "node:assert/strict";
import { test } from "node:test";

import worker, {
  resetCachesForTests,
  resetDemoYouthPoliciesForTests,
  resetRateLimitsForTests,
  type Env,
} from "./index.ts";
import {
  fetchYouthPolicyPage,
  listYouthPolicies,
  syncYouthPolicies,
} from "./youth-policy.ts";

const NO_SLEEP = async () => undefined;

const SAMPLE_ACTIVE = {
  plcyNo: "R202612210001",
  plcyNm: "수원시 청년 월세 지원",
  lclsfNm: "주거",
  mclsfNm: "주거비 지원",
  plcyKywdNm: "월세,대학생",
  plcyExplnCn: "수원시 청년의 주거비를 지원해요.",
  plcySprtCn: "월 20만원 최대 12개월",
  sprtTrgtMinAge: "19",
  sprtTrgtMaxAge: "34",
  sprtTrgtAgeLmtYn: "N",
  zipCd: "41117",
  aplyYmd: "20261215 ~ 20270120",
  aplyUrlAddr: "https://example.go.kr/apply/1",
  refUrlAddr1: "",
};

const SAMPLE_EXPIRED = {
  plcyNo: "R202601010099",
  plcyNm: "이미 지난 청년 사업",
  lclsfNm: "교육",
  aplyYmd: "20260101 ~ 20260201",
};

test("fetchYouthPolicyPage는 500 오류 시 재시도하고 성공 응답을 Zod로 검증한다", async () => {
  let calls = 0;
  const mockFetch = (async () => {
    calls += 1;
    if (calls < 3) {
      return new Response("internal error", { status: 500 });
    }
    return new Response(
      JSON.stringify({
        result: {
          pagging: { totCount: 1 },
          youthPolicyList: [SAMPLE_ACTIVE],
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof fetch;

  const res = await fetchYouthPolicyPage("secret-key", 1, 100, mockFetch, NO_SLEEP);
  assert.equal(calls, 3);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.totalCount, 1);
    assert.equal(res.rawItems.length, 1);
  }
});

test("fetchYouthPolicyPage는 3회 연속 500이면 실패를 돌려준다", async () => {
  let calls = 0;
  const mockFetch = (async () => {
    calls += 1;
    return new Response("down", { status: 503 });
  }) as unknown as typeof fetch;

  const res = await fetchYouthPolicyPage("secret-key", 1, 100, mockFetch, NO_SLEEP);
  assert.equal(calls, 3);
  assert.equal(res.ok, false);
});

test("syncYouthPolicies와 listYouthPolicies는 만료 정책을 거르고 활성 정책을 저장·조회한다", async () => {
  resetDemoYouthPoliciesForTests();
  const env: Env = {
    ALLOW_DEMO_STORE: "true",
    YOUTH_POLICY_API_KEY: "test-key",
  };
  const nowMs = Date.parse("2026-12-21T02:00:00Z");

  const mockFetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    assert.ok(url.includes("apiKeyNm=test-key"));
    return new Response(
      JSON.stringify({
        result: {
          pagging: { totCount: 2 },
          youthPolicyList: [SAMPLE_ACTIVE, SAMPLE_EXPIRED],
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof fetch;

  const sync = await syncYouthPolicies(env, mockFetch, {
    startPage: 1,
    maxPages: 5,
    delayMs: 0,
    nowMs,
    sleepFn: NO_SLEEP,
  });
  assert.equal(sync.status, "ok");
  assert.equal(sync.totalCount, 2);
  assert.equal(sync.activeUpserted, 1);
  assert.equal(sync.skippedExpired, 1);
  assert.equal(sync.nextPage, null);

  const listed = await listYouthPolicies(env, {}, mockFetch, nowMs, NO_SLEEP);
  assert.equal(listed.status, "ok");
  if (listed.status === "ok") {
    assert.equal(listed.data.count, 1);
    assert.equal(listed.data.items[0]?.plcyNo, "R202612210001");
    assert.equal(listed.data.items[0]?.sourceUrl, "https://example.go.kr/apply/1");
  }
});

test("POST /api/admin/youth-policies/sync는 비인증 요청을 401로 막고, GET /api/youth-policies는 공개 조회된다", async () => {
  resetCachesForTests();
  resetRateLimitsForTests();
  resetDemoYouthPoliciesForTests();

  const env: Env = {
    ALLOW_DEMO_STORE: "true",
    ADMIN_API_TOKEN: "admin-secret",
  };

  const ctx = { waitUntil: () => undefined } as unknown as ExecutionContext;
  const unauthSync = await worker.fetch(
    new Request("https://api.example.test/api/admin/youth-policies/sync", {
      method: "POST",
    }),
    env,
    ctx,
  );
  assert.equal(unauthSync.status, 401);

  const methodErr = await worker.fetch(
    new Request("https://api.example.test/api/youth-policies", {
      method: "POST",
    }),
    env,
    ctx,
  );
  assert.equal(methodErr.status, 405);

  const publicGet = await worker.fetch(
    new Request("https://api.example.test/api/youth-policies", {
      method: "GET",
    }),
    env,
    ctx,
  );
  assert.equal(publicGet.status, 200);
  const body = (await publicGet.json()) as { items: unknown[]; count: number };
  assert.equal(body.count, 0);
  assert.deepEqual(body.items, []);
});
