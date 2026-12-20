import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import type { JobPosting } from "@kgu/shared";

import { consumeAiDailyBudget, resetAiBudgetForTests } from "./ai-budget.ts";
import worker, {
  resetCachesForTests,
  resetDemoJobStoreForTests,
  resetRateLimitsForTests,
  type Env,
} from "./index.ts";

const ctx = {} as ExecutionContext;
const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";
const TOKEN_A = "aaa.bbb.ccc";
const TOKEN_B = "ddd.eee.fff";
const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  resetAiBudgetForTests();
  resetCachesForTests();
  resetDemoJobStoreForTests();
  resetRateLimitsForTests();
});

const explainPayload = (suffix: string) => ({
  scholarship: {
    name: `테스트 장학금 ${suffix}`,
    org: "한국장학재단",
    kind: "교외" as const,
    amount: "100만원",
    period: "2027-01-07까지",
    desc: "설명 테스트",
    sourceUrl: "https://www.kosaf.go.kr",
    docs: ["재학증명서"],
  },
  eligible: true,
  fit: "상" as const,
  checks: [],
  gaps: [],
});

const geminiExplainReply = () =>
  Response.json({
    candidates: [
      {
        content: {
          parts: [
            {
              text: JSON.stringify({
                summary: "요약입니다.",
                steps: ["원문을 확인해요."],
                caution: null,
              }),
            },
          ],
        },
      },
    ],
  });

const demoJob: JobPosting = {
  id: "demo-job-budget-1",
  source: "demo",
  company: "테스트기업",
  title: "백엔드 인턴",
  employmentType: "intern_exp",
  jobCategories: ["it_dev"],
  majors: [],
  fields: [],
  regions: ["seoul"],
  targetGrades: [],
  allowedStatuses: [],
  minGpa: null,
  requiredSpecs: [],
  preferredSkills: [],
  requiredCerts: [],
  requiredLang: null,
  startsAt: "2026-12-01T09:00:00+09:00",
  endsAt: "2027-03-01T18:00:00+09:00",
  deadlineType: "fixed",
  compensation: "월 200만원",
  summary: "인턴 채용",
  requirements: [],
  preferred: [],
  evidenceQuote: "인턴 채용",
  sourceUrl: "https://job.kyonggi.ac.kr/ko/intro/notice",
  status: "verified",
  verifiedAt: null,
};

test("AI 일일 예산(인메모리): /api/explain 유저 상한 초과 시 429, 캐시 적중은 예산 미소비", async () => {
  const env: Env = {
    ALLOW_DEMO_STORE: "true",
    SUPABASE_URL: "https://proj.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    AI_API_KEY: "ai-key",
    AI_DAILY_USER_LIMIT_EXPLAIN: "1",
    AI_DAILY_GLOBAL_LIMIT: "10",
  };
  let geminiCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) {
      return Response.json({ id: USER_A });
    }
    geminiCalls += 1;
    return geminiExplainReply();
  }) as typeof fetch;

  const r1 = await worker.fetch(
    new Request("https://api.test/api/explain", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN_A}` },
      body: JSON.stringify(explainPayload("A")),
    }),
    env,
    ctx,
  );
  assert.equal(r1.status, 200);
  assert.equal(geminiCalls, 1);

  // 같은 요청(캐시 적중)은 예산을 소모하지 않는다.
  const rCached = await worker.fetch(
    new Request("https://api.test/api/explain", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN_A}` },
      body: JSON.stringify(explainPayload("A")),
    }),
    env,
    ctx,
  );
  assert.equal(rCached.status, 200);
  assert.equal(((await rCached.json()) as { cached?: boolean }).cached, true);
  assert.equal(geminiCalls, 1);

  // 다른 요청(캐시 미스)은 일일 유저 상한(1회) 초과로 429.
  const rBlocked = await worker.fetch(
    new Request("https://api.test/api/explain", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN_A}` },
      body: JSON.stringify(explainPayload("B")),
    }),
    env,
    ctx,
  );
  assert.equal(rBlocked.status, 429);
  assert.ok(Number(rBlocked.headers.get("retry-after")) >= 60);
  const blockedBody = (await rBlocked.json()) as { error: string };
  assert.equal(blockedBody.error, "daily_user_limit");
  assert.equal(geminiCalls, 1);
});

test("AI 일일 예산(인메모리): /api/jobs/recommend 전체 상한 초과 시 429 daily_global_limit", async () => {
  const env: Env = {
    ALLOW_DEMO_STORE: "true",
    SUPABASE_URL: "https://proj.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    AI_API_KEY: "ai-key",
    AI_DAILY_USER_LIMIT_JOBS: "5",
    AI_DAILY_GLOBAL_LIMIT: "1",
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) {
      const auth = new Headers(init?.headers).get("authorization") ?? "";
      return Response.json({ id: auth.includes(TOKEN_A) ? USER_A : USER_B });
    }
    return Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  overallSummary: "추천 요약",
                  recommendations: [
                    {
                      jobId: demoJob.id,
                      matchGrade: "추천",
                      matchScore: 80,
                      headlineReason: "잘 맞아요",
                      strengths: [],
                      gaps: [],
                      prepTips: [],
                    },
                  ],
                  skillRoadmap: [],
                  caution: "원문을 확인해요.",
                }),
              },
            ],
          },
        },
      ],
    });
  }) as typeof fetch;

  const makeReq = (token: string) =>
    new Request("https://api.test/api/jobs/recommend", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        profile: { major: "컴퓨터공학", targetRoles: ["it_dev"] },
        candidates: [demoJob],
      }),
    });

  const first = await worker.fetch(makeReq(TOKEN_A), env, ctx);
  assert.equal(first.status, 200);

  const second = await worker.fetch(makeReq(TOKEN_B), env, ctx);
  assert.equal(second.status, 429);
  const body = (await second.json()) as { error: string };
  assert.equal(body.error, "daily_global_limit");
});

test("consumeAiDailyBudget는 프로덕션 RPC 장애 시 503 fail-closed로 차단한다", async () => {
  const result = await consumeAiDailyBudget(
    {
      SUPABASE_URL: "https://proj.supabase.test",
      SUPABASE_SERVICE_ROLE_KEY: "service-key",
    },
    { userId: USER_A, feature: "explain", nowMs: Date.parse("2026-12-23T01:00:00Z") },
    async () => new Response("db down", { status: 500 }),
  );
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 503);
    assert.equal(result.error, "budget_check_unavailable");
  }
});

test("DELETE /api/me는 메서드·비로그인·총괄 계정을 차단한다", async () => {
  const env: Env = {
    SUPABASE_URL: "https://proj.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  };

  const wrongMethod = await worker.fetch(
    new Request("https://api.test/api/me", { method: "GET" }),
    env,
    ctx,
  );
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get("allow"), "DELETE");

  const unauth = await worker.fetch(
    new Request("https://api.test/api/me", { method: "DELETE" }),
    env,
    ctx,
  );
  assert.equal(unauth.status, 401);

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) {
      return Response.json({ id: USER_A });
    }
    if (url.includes("/rest/v1/admins?")) {
      return Response.json([{ role: "owner" }]);
    }
    throw new Error(`unexpected fetch: ${url}`);
  }) as typeof fetch;

  const ownerRes = await worker.fetch(
    new Request("https://api.test/api/me", {
      method: "DELETE",
      headers: { authorization: `Bearer ${TOKEN_A}` },
    }),
    env,
    ctx,
  );
  assert.equal(ownerRes.status, 409);
  assert.equal(((await ownerRes.json()) as { error: string }).error, "owner_cannot_self_delete");
});

test("DELETE /api/me는 Storage 삭제·사용량 정리 후 Auth 사용자를 삭제한다", async () => {
  const env: Env = {
    SUPABASE_URL: "https://proj.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  };
  const calls: string[] = [];
  let deletedPrefixes: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url}`);
    if (url.endsWith("/auth/v1/user")) {
      return Response.json({ id: USER_A });
    }
    if (url.includes("/rest/v1/admins?")) {
      return Response.json([]);
    }
    if (url.includes("/rest/v1/vault_files?")) {
      return Response.json([
        { storage_path: `${USER_A}/doc1` },
        { storage_path: `${USER_B}/should-be-ignored` },
      ]);
    }
    if (url.endsWith("/storage/v1/object/list/vault")) {
      return Response.json([{ name: "doc2" }, { name: "doc1" }]);
    }
    if (url.endsWith("/storage/v1/object/vault") && method === "DELETE") {
      const parsed = JSON.parse(String(init?.body ?? "{}")) as { prefixes?: string[] };
      deletedPrefixes = parsed.prefixes ?? [];
      return Response.json([]);
    }
    if (url.includes("/rest/v1/ai_daily_usage?") && method === "DELETE") {
      return new Response(null, { status: 204 });
    }
    if (url.endsWith(`/auth/v1/admin/users/${USER_A}`) && method === "DELETE") {
      return Response.json({});
    }
    throw new Error(`unexpected fetch: ${method} ${url}`);
  }) as typeof fetch;

  const res = await worker.fetch(
    new Request("https://api.test/api/me", {
      method: "DELETE",
      headers: { authorization: `Bearer ${TOKEN_A}` },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "ok", deleted: true });
  assert.deepEqual(deletedPrefixes.sort(), [`${USER_A}/doc1`, `${USER_A}/doc2`]);
  const storageDelIdx = calls.findIndex((c) => c.startsWith("DELETE ") && c.endsWith("/storage/v1/object/vault"));
  const authDelIdx = calls.findIndex((c) => c.includes(`/auth/v1/admin/users/${USER_A}`));
  assert.ok(storageDelIdx >= 0 && authDelIdx > storageDelIdx);
});

test("DELETE /api/me는 Storage 삭제 실패 시 Auth 계정을 지우지 않고 502로 중단한다", async () => {
  const env: Env = {
    SUPABASE_URL: "https://proj.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  };
  let authDeleteCalled = false;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.endsWith("/auth/v1/user")) {
      return Response.json({ id: USER_A });
    }
    if (url.includes("/rest/v1/admins?")) {
      return Response.json([]);
    }
    if (url.includes("/rest/v1/vault_files?")) {
      return Response.json([{ storage_path: `${USER_A}/doc1` }]);
    }
    if (url.endsWith("/storage/v1/object/list/vault")) {
      return Response.json([]);
    }
    if (url.endsWith("/storage/v1/object/vault") && method === "DELETE") {
      return new Response("storage down", { status: 500 });
    }
    if (url.includes("/auth/v1/admin/users/")) {
      authDeleteCalled = true;
      return Response.json({});
    }
    throw new Error(`unexpected fetch: ${method} ${url}`);
  }) as typeof fetch;

  const res = await worker.fetch(
    new Request("https://api.test/api/me", {
      method: "DELETE",
      headers: { authorization: `Bearer ${TOKEN_A}` },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 502);
  assert.equal(((await res.json()) as { error: string }).error, "storage_delete_failed");
  assert.equal(authDeleteCalled, false);
});
