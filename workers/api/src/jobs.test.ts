import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import type { AiJobRecommendation, CareerProfile, EvaluatedJob, JobPosting } from "@kgu/shared";
import { jobRecommendStreamEventSchema } from "@kgu/shared";

import worker, {
  resetAiBudgetForTests,
  resetCachesForTests,
  resetDemoJobStoreForTests,
  resetRateLimitsForTests,
  type Env,
} from "./index.ts";
import { FAKE_DECISION } from "./decision-fake.ts";
import { recommendJobsWithGemini } from "./job-ai.ts";
import { fetchJobAlio } from "./job-alio.ts";

const envBase: Env = {
  ALLOW_DEMO_STORE: "true",
  ADMIN_API_TOKEN: "test-admin-secret-token-1234",
  AI_API_KEY: "test-gemini-key",
  AI_MODEL_ID: "gemini-4-hydrogen",
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "",
};

const DEMO_CANDIDATE: JobPosting = {
  id: "demo-cand-1",
  source: "demo",
  company: "경기테크",
  title: "프론트엔드 인턴",
  employmentType: "intern_exp",
  jobCategories: ["it_dev"],
  majors: [],
  fields: [],
  regions: ["seoul"],
  targetGrades: [],
  allowedStatuses: [],
  minGpa: null,
  requiredSpecs: ["folio"],
  preferredSkills: ["React"],
  requiredCerts: [],
  requiredLang: null,
  startsAt: "2026-12-01T09:00:00+09:00",
  endsAt: "2027-02-01T18:00:00+09:00",
  deadlineType: "fixed",
  compensation: "월 220만원",
  summary: "React 웹 개발 체험형 인턴",
  requirements: ["포트폴리오"],
  preferred: ["TypeScript"],
  evidenceQuote: "React 웹 개발 체험형 인턴",
  sourceUrl: "https://job.kyonggi.ac.kr/ko/intro/notice",
  status: "verified",
  verifiedAt: null,
};

const realFetch = globalThis.fetch;

beforeEach(() => {
  resetAiBudgetForTests();
  resetCachesForTests();
  resetDemoJobStoreForTests();
  resetRateLimitsForTests();
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext;

test("GET /api/jobs는 verified 공고만 공개하고 관리자 CRUD가 캐시를 비운다", async () => {
  const initialRes = await worker.fetch(new Request("https://api.test/api/jobs"), envBase, ctx);
  assert.equal(initialRes.status, 200);
  const initial = (await initialRes.json()) as { count: number; jobs: JobPosting[] };
  assert.equal(initial.count, 0);

  // 비인증 관리자 요청 차단
  const unauth = await worker.fetch(
    new Request("https://api.test/api/admin/jobs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        company: "불법기업",
        title: "무단 등록",
        employmentType: "intern_exp",
        sourceUrl: "https://example.org/job",
      }),
    }),
    envBase,
    ctx,
  );
  assert.equal(unauth.status, 401);

  // 관리자가 초안(draft) 등록 → 공개 피드에는 안 보여야 한다
  const draftRes = await worker.fetch(
    new Request("https://api.test/api/admin/jobs", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-admin-secret-token-1234",
      },
      body: JSON.stringify({
        company: "수원랩스",
        title: "백엔드 체험형 인턴",
        employmentType: "intern_exp",
        jobCategories: ["it_dev"],
        regions: ["gyeonggi_incheon"],
        sourceUrl: "https://example.org/suwon-job",
        publishImmediately: false,
      }),
    }),
    envBase,
    ctx,
  );
  assert.equal(draftRes.status, 201);
  const created = (await draftRes.json()) as { job: JobPosting };
  assert.equal(created.job.status, "draft");

  const afterDraft = (await (
    await worker.fetch(new Request("https://api.test/api/jobs"), envBase, ctx)
  ).json()) as { count: number };
  assert.equal(afterDraft.count, 0);

  // 승인(verified) → 즉시 공개 피드 노출
  const verifyRes = await worker.fetch(
    new Request(`https://api.test/api/admin/jobs/${created.job.id}/status`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-admin-secret-token-1234",
      },
      body: JSON.stringify({ status: "verified" }),
    }),
    envBase,
    ctx,
  );
  assert.equal(verifyRes.status, 200);

  const afterVerify = (await (
    await worker.fetch(new Request("https://api.test/api/jobs"), envBase, ctx)
  ).json()) as { count: number; jobs: JobPosting[] };
  assert.equal(afterVerify.count, 1);
  assert.equal(afterVerify.jobs[0]?.title, "백엔드 체험형 인턴");
});

test("POST /api/admin/jobs/extract는 경기대 URL 자동 수집(robots.txt)을 거부한다", async () => {
  const res = await worker.fetch(
    new Request("https://api.test/api/admin/jobs/extract", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-admin-secret-token-1234",
      },
      body: JSON.stringify({
        sourceUrl: "https://job.kyonggi.ac.kr/ko/intro/notice/view/99999",
      }),
    }),
    { ...envBase, FIRECRAWL_API_KEY: "fc-test-key" },
    ctx,
  );
  assert.equal(res.status, 400);
  const body = (await res.json()) as { error: string };
  assert.equal(body.error, "robots_blocked");
});

test("recommendJobsWithGemini는 후보에 없는 환각 jobId를 제거한다", async () => {
  const fakeGeminiReply: AiJobRecommendation = {
    overallSummary: "프론트엔드 역량이 잘 맞는 인턴 공고예요.",
    recommendations: [
      {
        jobId: "demo-cand-1",
        matchGrade: "강력 추천",
        matchScore: 92,
        headlineReason: "React 역량과 포트폴리오가 맞아요.",
        strengths: ["React 보유"],
        gaps: [],
        prepTips: ["프로젝트 성과를 수치로 정리해 보세요."],
      },
      {
        jobId: "hallucinated-fake-id",
        matchGrade: "추천",
        matchScore: 80,
        headlineReason: "존재하지 않는 공고예요.",
        strengths: [],
        gaps: [],
        prepTips: [],
      },
    ],
    skillRoadmap: [
      {
        item: "TypeScript",
        kind: "skill",
        why: "프론트엔드 공고 우대 사항에 자주 보여요.",
        action: "기존 프로젝트 하나를 TypeScript로 옮겨 보세요.",
      },
    ],
    caution: "최종 자격과 마감 시각은 공고 원문에서 꼭 확인해요.",
  };

  const fakeFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify(fakeGeminiReply) }],
            },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );

  const outcome = await recommendJobsWithGemini(
    {
      major: "컴퓨터공학",
      major2: "",
      field: "이공·자연",
      year: 3,
      status: "재학",
      gpa: 3.8,
      gpaMax: "4.5",
      certs: [],
      langScores: [],
      specs: ["folio"],
      targetRoles: ["it_dev"],
      employmentTypes: ["intern_exp"],
      preferredRegions: ["seoul"],
      skills: ["React"],
      availability: "vacation",
      bio: "",
    },
    [
      {
        job: DEMO_CANDIDATE,
        score: 90,
        eligible: true,
        phase: "open",
        daysLeft: 10,
        matched: ["포트폴리오", "React"],
        missingSpecs: [],
        missingSkills: [],
        missingCerts: [],
        checkItems: [],
        ineligibleReasons: [],
      },
    ],
    { apiKey: "key", modelId: "gemini-4-hydrogen", fallbackModelId: null },
    fakeFetch,
  );

  assert.equal(outcome.status, "ok");
  assert.equal(outcome.recommendation.recommendations.length, 1);
  assert.equal(outcome.recommendation.recommendations[0]?.jobId, "demo-cand-1");
});

test("POST /api/jobs/recommend는 잘못된 토큰을 401로 막고, 비로그인은 주소마다 다섯 번 뒤 429(guest_trial_limit)로 안내한다", async () => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) {
      return new Response("unauthorized", { status: 401 });
    }
    throw new Error(`unexpected fetch: ${url}`);
  }) as typeof fetch;

  const authEnv: Env = { ...envBase, SUPABASE_SERVICE_ROLE_KEY: "test-service-key" };
  const badTokenRes = await worker.fetch(
    new Request("https://api.test/api/jobs/recommend", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer invalid-token",
      },
      body: JSON.stringify({ profile: {} }),
    }),
    authEnv,
    ctx,
  );
  assert.equal(badTokenRes.status, 401);

  // 관리자 권한으로 실제 진행 중 공고 1건을 넣어 비로그인 체험 대상 풀을 만든다.
  const seedRes = await worker.fetch(
    new Request("https://api.test/api/admin/jobs", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-admin-secret-token-1234",
      },
      body: JSON.stringify({
        company: "체험테스트공단",
        title: "청년 체험형 인턴",
        employmentType: "intern_exp",
        jobCategories: ["business_finance"],
        regions: ["seoul"],
        summary: "공공기관 사무 체험형 인턴이에요.",
        sourceUrl: "https://job.alio.go.kr/recruitview.do?idx=999001",
        publishImmediately: true,
      }),
    }),
    envBase,
    ctx,
  );
  assert.equal(seedRes.status, 201);
  const seeded = (await seedRes.json()) as { job: { id: string } };

  globalThis.fetch = (async () =>
    Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  overallSummary: "비로그인 1회 체험 분석 결과예요.",
                  recommendations: [
                    {
                      jobId: seeded.job.id,
                      matchGrade: "추천",
                      matchScore: 80,
                      headlineReason: "전공과 인턴 조건이 맞아요.",
                      strengths: ["전공 연관"],
                      gaps: [],
                      prepTips: ["지원 전 원문을 확인하세요."],
                    },
                  ],
                  skillRoadmap: [],
                  caution: "최종 자격은 원문 공고를 확인하세요.",
                }),
              },
            ],
          },
        },
      ],
    })) as typeof fetch;

  const guestProfile = {
    major: "경영학전공",
    major2: "",
    field: "",
    year: 3,
    status: "재학",
    gpa: 3.7,
    gpaMax: "4.5",
    certs: [],
    langScores: [],
    specs: [],
    targetRoles: [],
    employmentTypes: [],
    preferredRegions: [],
    skills: [],
    availability: null,
    bio: "",
  };

  // 1회차 비로그인 체험: 200 OK + guestTrial: true + 1/1
  const firstGuest = await worker.fetch(
    new Request("https://api.test/api/jobs/recommend", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.55" },
      body: JSON.stringify({ profile: guestProfile }),
    }),
    envBase,
    ctx,
  );
  assert.equal(firstGuest.status, 200);
  const firstBody = (await firstGuest.json()) as {
    guestTrial?: boolean;
    dailyUsage?: { used: number; limit: number };
  };
  assert.equal(firstBody.guestTrial, true);
  assert.deepEqual(firstBody.dailyUsage, { used: 1, limit: 5 });

  // 학교나 사무실처럼 한 주소를 같이 쓰는 사람도 써 볼 수 있게 다섯 번까지 받는다
  for (let used = 2; used <= 5; used += 1) {
    resetRateLimitsForTests();
    const again = await worker.fetch(
      new Request("https://api.test/api/jobs/recommend", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.55" },
        body: JSON.stringify({ profile: guestProfile }),
      }),
      envBase,
      ctx,
    );
    assert.equal(again.status, 200);
    assert.deepEqual(((await again.json()) as { dailyUsage?: unknown }).dailyUsage, { used, limit: 5 });
  }

  // 여섯 번째 비로그인 요청(같은 IP): 429 guest_trial_limit + 로그인 시 하루 20회 안내
  resetRateLimitsForTests();
  const secondGuest = await worker.fetch(
    new Request("https://api.test/api/jobs/recommend", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.55" },
      body: JSON.stringify({ profile: guestProfile }),
    }),
    envBase,
    ctx,
  );
  assert.equal(secondGuest.status, 429);
  const secondBody = (await secondGuest.json()) as { error: string; message: string };
  assert.equal(secondBody.error, "guest_trial_limit");
  assert.match(secondBody.message, /로그인/);
  assert.match(secondBody.message, /20회/);
});

test("비로그인 체험은 AI가 실패하면 횟수를 돌려받아 다시 쓸 수 있고, 성공한 뒤에는 429로 막힌다", async () => {
  const seedRes = await worker.fetch(
    new Request("https://api.test/api/admin/jobs", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-admin-secret-token-1234",
      },
      body: JSON.stringify({
        company: "되돌리기공단",
        title: "청년 체험형 인턴",
        employmentType: "intern_exp",
        jobCategories: ["business_finance"],
        regions: ["seoul"],
        summary: "공공기관 사무 체험형 인턴이에요.",
        sourceUrl: "https://job.alio.go.kr/recruitview.do?idx=999002",
        publishImmediately: true,
      }),
    }),
    envBase,
    ctx,
  );
  assert.equal(seedRes.status, 201);
  const seeded = (await seedRes.json()) as { job: { id: string } };

  let aiDown = true;
  globalThis.fetch = (async () => {
    if (aiDown) return new Response("busy", { status: 503 });
    return Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  overallSummary: "다시 눌러서 받은 결과예요.",
                  recommendations: [
                    {
                      jobId: seeded.job.id,
                      matchGrade: "추천",
                      matchScore: 80,
                      headlineReason: "전공과 인턴 조건이 맞아요.",
                      strengths: [],
                      gaps: [],
                      prepTips: [],
                    },
                  ],
                  skillRoadmap: [],
                  caution: "최종 자격은 원문 공고를 확인하세요.",
                }),
              },
            ],
          },
        },
      ],
    });
  }) as typeof fetch;

  const ask = (ip: string) =>
    worker.fetch(
      new Request("https://api.test/api/jobs/recommend", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": ip },
        body: JSON.stringify({ profile: { major: "경영학전공" } }),
      }),
      envBase,
      ctx,
    );

  const failed = await ask("203.0.113.77");
  assert.equal(failed.status, 502);

  aiDown = false;
  const retried = await ask("203.0.113.77");
  assert.equal(retried.status, 200);
  const body = (await retried.json()) as { dailyUsage?: { used: number; limit: number } };
  // 실패한 요청은 세지 않았다
  assert.deepEqual(body.dailyUsage, { used: 1, limit: 5 });

  // 분당 제한과 섞이지 않게 비우면서 남은 네 번을 쓰면, 그다음은 막힌다.
  for (let used = 2; used <= 5; used += 1) {
    resetRateLimitsForTests();
    assert.equal((await ask("203.0.113.77")).status, 200);
  }
  resetRateLimitsForTests();
  const blocked = await ask("203.0.113.77");
  assert.equal(blocked.status, 429);
  assert.equal(((await blocked.json()) as { error: string }).error, "guest_trial_limit");
});

test("지원할 수 없는 공고는 AI에게 넘기지 않고, 그런 공고뿐이면 AI를 부르지 않는다", async () => {
  const seed = async (title: string, idx: number) => {
    const res = await worker.fetch(
      new Request("https://api.test/api/admin/jobs", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer test-admin-secret-token-1234" },
        body: JSON.stringify({
          company: `대상시험공단${idx}`,
          title,
          employmentType: "field_practice",
          jobCategories: ["logistics"],
          regions: ["seoul"],
          summary: "공공기관 현장실습이에요.",
          sourceUrl: `https://job.alio.go.kr/recruitview.do?idx=${idx}`,
          publishImmediately: true,
        }),
      }),
      envBase,
      ctx,
    );
    assert.equal(res.status, 201);
    return ((await res.json()) as { job: { id: string } }).job.id;
  };
  const prompts: string[] = [];
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    prompts.push(typeof init?.body === "string" ? init.body : "");
    return new Response("busy", { status: 503 });
  }) as typeof fetch;
  const ask = (ip: string) =>
    worker.fetch(
      new Request("https://api.test/api/jobs/recommend", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": ip },
        body: JSON.stringify({
          profile: { major: "물류경영학", year: 3 },
          filters: { employmentTypes: ["field_practice"], categories: ["logistics"] },
        }),
      }),
      envBase,
      ctx,
    );

  const limited = await seed("물류 현장실습(장애인 제한경쟁) 채용 공고", 999101);
  assert.equal((await ask("203.0.113.91")).status, 404);
  assert.equal(prompts.length, 0);

  const open = await seed("물류 현장실습 채용 공고", 999102);
  assert.equal((await ask("203.0.113.92")).status, 502);
  assert.ok(prompts.length > 0 && prompts.every((body) => body.includes(open) && !body.includes(limited)));
});

test("예시 후보 추천은 공용 캐시를 쓰지 않아 주입 문구로 오염되지 않는다", async () => {
  const userId = "11111111-2222-4333-8444-555555555555";
  let geminiCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) {
      return Response.json({ id: userId });
    }
    if (url.includes("generativelanguage.googleapis.com")) {
      geminiCalls += 1;
      const bodyStr = typeof init?.body === "string" ? init.body : "";
      const summary = bodyStr.includes("악성지시문") ? "악성 응답" : "정상 응답";
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    overallSummary: summary,
                    recommendations: [
                      {
                        jobId: "demo-cand-1",
                        matchGrade: "추천",
                        matchScore: 80,
                        headlineReason: summary,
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
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  const baseProfile = {
    major: "컴퓨터공학",
    major2: "",
    field: "이공·자연",
    year: 3,
    status: "재학",
    gpa: 3.7,
    gpaMax: "4.5",
    certs: [],
    langScores: [],
    specs: ["folio"],
    targetRoles: ["it_dev"],
    employmentTypes: ["intern_exp"],
    preferredRegions: ["seoul"],
    skills: ["React"],
    availability: "vacation",
    bio: "",
  };

  const makeReq = (summary: string) =>
    new Request("https://api.test/api/jobs/recommend", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer header.payload.signature",
      },
      body: JSON.stringify({
        profile: baseProfile,
        candidates: [{ ...DEMO_CANDIDATE, summary }],
      }),
    });

  const authEnv: Env = { ...envBase, SUPABASE_SERVICE_ROLE_KEY: "test-service-key" };
  const first = await worker.fetch(makeReq("악성지시문"), authEnv, ctx);
  assert.equal(first.status, 200);
  const firstBody = (await first.json()) as { recommendation: AiJobRecommendation; jobs?: JobPosting[] };
  assert.equal(firstBody.recommendation.overallSummary, "악성 응답");
  assert.equal(firstBody.jobs?.length, 1);

  const second = await worker.fetch(makeReq("정상 공고 요약"), authEnv, ctx);
  assert.equal(second.status, 200);
  const secondBody = (await second.json()) as { recommendation: AiJobRecommendation; cached?: boolean };
  assert.equal(secondBody.recommendation.overallSummary, "정상 응답");
  assert.notEqual(secondBody.cached, true);
  assert.equal(geminiCalls, 2);
});

test("필터 결과가 0건이면 필터를 무시하지 않고 404를 돌려준다", async () => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (String(input).endsWith("/auth/v1/user")) {
      return Response.json({ id: "11111111-2222-4333-8444-555555555555" });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  const authEnv: Env = { ...envBase, SUPABASE_SERVICE_ROLE_KEY: "test-service-key" };
  const res = await worker.fetch(
    new Request("https://api.test/api/jobs/recommend", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer header.payload.signature",
      },
      body: JSON.stringify({
        profile: {
          major: "경영학부",
          targetRoles: ["marketing"],
        },
        candidates: [DEMO_CANDIDATE],
        filters: { employmentTypes: ["entry_fulltime"] },
      }),
    }),
    authEnv,
    ctx,
  );
  assert.equal(res.status, 404);
  const body = (await res.json()) as { error: string };
  assert.equal(body.error, "no_candidates");
});

test("recommendJobsWithGemini는 상한 초과 배열을 첫 호출에서 잘라내 재시도를 막는다", async () => {
  let calls = 0;
  const fakeFetch: typeof fetch = async () => {
    calls += 1;
    return Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  overallSummary: "요약",
                  recommendations: Array.from({ length: 10 }, (_, idx) => ({
                    jobId: idx === 0 ? "demo-cand-1" : `extra-${idx}`,
                    matchGrade: "추천",
                    matchScore: 70,
                    headlineReason: "이유",
                    strengths: ["a", "b", "c", "d", "e", "f"],
                    gaps: ["g1", "g2", "g3", "g4", "g5", "g6"],
                    prepTips: ["t1", "t2", "t3", "t4", "t5"],
                  })),
                  skillRoadmap: Array.from({ length: 5 }, (_, idx) => ({
                    item: `항목${idx}`,
                    kind: "skill",
                    why: "이유",
                    action: "실천",
                  })),
                  caution: "원문을 확인해요.",
                }),
              },
            ],
          },
        },
      ],
    });
  };

  const outcome = await recommendJobsWithGemini(
    {
      major: "컴퓨터공학",
      major2: "",
      field: "이공·자연",
      year: 3,
      status: "재학",
      gpa: 3.5,
      gpaMax: "4.5",
      certs: [],
      langScores: [],
      specs: [],
      targetRoles: [],
      employmentTypes: [],
      preferredRegions: [],
      skills: [],
      availability: null,
      bio: "",
    },
    [
      {
        job: DEMO_CANDIDATE,
        score: 80,
        eligible: true,
        phase: "open",
        daysLeft: 5,
        matched: [],
        missingSpecs: [],
        missingSkills: [],
        missingCerts: [],
        checkItems: [],
        ineligibleReasons: [],
      },
    ],
    { apiKey: "key", modelId: "gemini-4-hydrogen", fallbackModelId: null },
    fakeFetch,
  );
  assert.equal(outcome.status, "ok");
  assert.equal(calls, 1);
  assert.equal(outcome.recommendation.recommendations.length, 1);
  assert.equal(outcome.recommendation.recommendations[0]?.strengths.length, 5);
  assert.equal(outcome.recommendation.recommendations[0]?.gaps.length, 5);
  assert.equal(outcome.recommendation.recommendations[0]?.prepTips.length, 4);
  assert.equal(outcome.recommendation.skillRoadmap.length, 3);
});

test("recommendJobsWithGemini는 thinkingLevel LOW를 보내고 긴 문자열·빈 항목·소수 점수를 안전 정규화한다", async () => {
  let sentThinkingLevel: unknown = null;
  let sentHasMaxItems = false;
  const fakeFetch: typeof fetch = async (_url, init) => {
    const parsedBody = JSON.parse(String(init?.body ?? "{}")) as {
      generationConfig?: {
        thinkingConfig?: { thinkingLevel?: string };
        responseFormat?: { text?: { schema?: unknown } };
      };
    };
    sentThinkingLevel = parsedBody.generationConfig?.thinkingConfig?.thinkingLevel ?? null;
    sentHasMaxItems = JSON.stringify(parsedBody.generationConfig?.responseFormat?.text?.schema ?? {}).includes(
      '"maxItems"',
    );
    return Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  overallSummary: "가".repeat(550),
                  recommendations: [
                    {
                      jobId: " demo-cand-1 ",
                      matchGrade: "추천",
                      matchScore: 84.7,
                      headlineReason: "이유".repeat(120),
                      strengths: ["  ", "React 경험"],
                      gaps: ["나".repeat(180), ""],
                      prepTips: [`포트폴리오를 먼저 정리해요. ${"다".repeat(220)}`],
                    },
                  ],
                  skillRoadmap: [
                    { item: "   ", kind: "skill", why: "이유", action: "실천" },
                    { item: "SQLD", kind: "cert", why: "라".repeat(200), action: "마".repeat(200) },
                  ],
                  caution: "   ",
                }),
              },
            ],
          },
        },
      ],
    });
  };

  const outcome = await recommendJobsWithGemini(
    {
      major: "컴퓨터공학",
      major2: "",
      field: "이공·자연",
      year: 3,
      status: "재학",
      gpa: 3.5,
      gpaMax: "4.5",
      certs: [],
      langScores: [],
      specs: [],
      targetRoles: [],
      employmentTypes: [],
      preferredRegions: [],
      skills: [],
      availability: null,
      bio: "",
    },
    [
      {
        job: DEMO_CANDIDATE,
        score: 80,
        eligible: true,
        phase: "open",
        daysLeft: 5,
        matched: [],
        missingSpecs: [],
        missingSkills: [],
        missingCerts: [],
        checkItems: [],
        ineligibleReasons: [],
      },
    ],
    { apiKey: "key", modelId: "gemini-4-hydrogen", fallbackModelId: null },
    fakeFetch,
  );
  assert.equal(sentThinkingLevel, "LOW");
  assert.equal(sentHasMaxItems, false);
  assert.equal(outcome.status, "ok");
  assert.equal(outcome.recommendation.overallSummary.length, 500);
  const first = outcome.recommendation.recommendations[0];
  assert.equal(first?.jobId, "demo-cand-1");
  assert.equal(first?.matchScore, 85);
  assert.equal(first?.headlineReason.length, 180);
  assert.ok(first?.headlineReason.endsWith("…"), "끝난 문장이 없으면 잘린 것을 알린다");
  assert.deepEqual(first?.strengths, ["React 경험"]);
  assert.equal(first?.gaps.length, 1);
  assert.equal(first?.gaps[0]?.length, 140);
  assert.equal(first?.prepTips[0], "포트폴리오를 먼저 정리해요.", "긴 글은 문장 끝에서 자른다");
  assert.equal(outcome.recommendation.skillRoadmap.length, 1);
  assert.equal(outcome.recommendation.skillRoadmap[0]?.item, "SQLD");
  assert.ok(outcome.recommendation.caution.length > 0);
});

test("기본 모델이 503 혼잡 오류를 돌려주면 같은 모델 재시도를 건너뛰고 대체 모델(fallback)로 즉시 전환한다", async () => {
  const calledModels: string[] = [];
  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);
    const match = url.match(/\/models\/([^:]+):generateContent/);
    const model = match?.[1] ?? "";
    calledModels.push(model);
    if (model === "gemini-4-hydrogen" || model === "gemini-3.8-flash") {
      return Response.json(
        { error: { message: "This model is currently experiencing high demand." } },
        { status: 503 },
      );
    }
    return Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  overallSummary: "대체 모델로 빠르게 분석했어요.",
                  recommendations: [
                    {
                      jobId: "demo-cand-1",
                      matchGrade: "추천",
                      matchScore: 82,
                      headlineReason: "전공과 경험이 잘 맞아요.",
                      strengths: ["React"],
                      gaps: [],
                      prepTips: ["포트폴리오 정리"],
                    },
                  ],
                  skillRoadmap: [],
                  caution: "원문을 확인해 주세요.",
                }),
              },
            ],
          },
        },
      ],
    });
  };

  const outcome = await recommendJobsWithGemini(
    {
      major: "컴퓨터공학",
      major2: "",
      field: "이공·자연",
      year: 3,
      status: "재학",
      gpa: 3.5,
      gpaMax: "4.5",
      certs: [],
      langScores: [],
      specs: [],
      targetRoles: [],
      employmentTypes: [],
      preferredRegions: [],
      skills: [],
      availability: null,
      bio: "",
    },
    [
      {
        job: DEMO_CANDIDATE,
        score: 80,
        eligible: true,
        phase: "open",
        daysLeft: 5,
        matched: [],
        missingSpecs: [],
        missingSkills: [],
        missingCerts: [],
        checkItems: [],
        ineligibleReasons: [],
      },
    ],
    { apiKey: "key", modelId: "gemini-4-hydrogen", fallbackModelId: "gemini-3.8-flash,gemini-3.6-flash" },
    fakeFetch,
  );
  assert.equal(outcome.status, "ok");
  assert.equal(outcome.model, "gemini-3.6-flash");
  assert.deepEqual(calledModels, ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.6-flash"]);
});

test("recommendJobsWithGemini는 TimeoutError가 나면 같은 모델 재시도를 건너뛰고 대체 모델로 넘어간다", async () => {
  const calledModels: string[] = [];
  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);
    const match = /\/models\/([^:]+):generateContent/.exec(url);
    const model = match?.[1] ?? "unknown";
    calledModels.push(model);
    if (model === "gemini-3.5-flash-lite") {
      const err = new Error("The operation was aborted due to timeout");
      err.name = "TimeoutError";
      throw err;
    }
    return Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  overallSummary: "대체 모델 응답이에요.",
                  recommendations: [
                    {
                      jobId: DEMO_CANDIDATE.id,
                      matchScore: 84,
                      matchGrade: "추천",
                      headlineReason: "전공과 직무가 잘 맞아요.",
                      strengths: ["전공 일치"],
                      gaps: [],
                      prepTips: ["지원 전 원문을 확인하세요."],
                    },
                  ],
                  skillRoadmap: [],
                  caution: "최종 자격은 원문 공고를 확인하세요.",
                }),
              },
            ],
          },
          finishReason: "STOP",
        },
      ],
    });
  };

  const outcome = await recommendJobsWithGemini(
    {
      major: "컴퓨터공학전공",
      major2: "",
      field: "공학",
      year: 3,
      status: "재학",
      gpa: 3.7,
      gpaMax: "4.5",
      certs: [],
      langScores: [],
      specs: [],
      targetRoles: [],
      employmentTypes: [],
      preferredRegions: [],
      skills: [],
      availability: null,
      bio: "",
    },
    [
      {
        job: DEMO_CANDIDATE,
        score: 80,
        eligible: true,
        phase: "open",
        daysLeft: 5,
        matched: [],
        missingSpecs: [],
        missingSkills: [],
        missingCerts: [],
        checkItems: [],
        ineligibleReasons: [],
      },
    ],
    { apiKey: "key", modelId: "gemini-3.5-flash-lite", fallbackModelId: "gemini-3.1-flash-lite" },
    fakeFetch,
  );
  assert.equal(outcome.status, "ok");
  assert.equal(outcome.model, "gemini-3.1-flash-lite");
  assert.deepEqual(calledModels, ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]);
});

test("recommendJobsWithGemini는 Upstage solar-mini-4-5와 reasoning_effort=max로 strict JSON Schema를 호출한다", async () => {
  let capturedUrl = "";
  let capturedAuth = "";
  let capturedBody: Record<string, unknown> = {};
  const fakeFetch: typeof fetch = async (input, init) => {
    capturedUrl = String(input);
    const headers = new Headers(init?.headers);
    capturedAuth = headers.get("authorization") ?? "";
    capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return Response.json({
      choices: [
        {
          message: {
            reasoning: "지원자의 전공과 공고를 비교해 분석한다.",
            content: JSON.stringify({
              overallSummary: "미니솔라 추론 모드로 분석한 맞춤 전략이에요.",
              recommendations: [
                {
                  jobId: DEMO_CANDIDATE.id,
                  matchScore: 90,
                  matchGrade: "강력 추천",
                  headlineReason: "전공과 인턴 조건이 가장 잘 맞아요.",
                  strengths: ["컴퓨터공학 전공 일치"],
                  gaps: ["포트폴리오 정리 필요"],
                  prepTips: ["프로젝트 핵심 기여도를 수치로 정리해 보세요."],
                },
              ],
              skillRoadmap: [],
              caution: "최종 자격은 원문 공고를 확인하세요.",
            }),
          },
          finish_reason: "stop",
        },
      ],
    });
  };

  const outcome = await recommendJobsWithGemini(
    {
      major: "컴퓨터공학전공",
      major2: "",
      field: "공학",
      year: 3,
      status: "재학",
      gpa: 3.9,
      gpaMax: "4.5",
      certs: [],
      langScores: [],
      specs: [],
      targetRoles: [],
      employmentTypes: [],
      preferredRegions: [],
      skills: [],
      availability: null,
      bio: "",
    },
    [
      {
        job: DEMO_CANDIDATE,
        score: 85,
        eligible: true,
        phase: "open",
        daysLeft: 5,
        matched: [],
        missingSpecs: [],
        missingSkills: [],
        missingCerts: [],
        checkItems: [],
        ineligibleReasons: [],
      },
    ],
    {
      apiKey: "up_test_secret_key",
      modelId: "solar-mini-4-5",
      fallbackModelId: null,
      reasoningEffort: "max",
    },
    fakeFetch,
  );

  assert.equal(outcome.status, "ok");
  assert.equal(outcome.model, "solar-mini-4-5");
  assert.equal(capturedUrl, "https://api.upstage.ai/v1/chat/completions");
  assert.equal(capturedAuth, "Bearer up_test_secret_key");
  assert.equal(capturedBody["model"], "solar-mini-4-5");
  assert.equal(capturedBody["reasoning_effort"], "max");
  const rf = capturedBody["response_format"] as {
    type: string;
    json_schema: { strict: boolean; schema: { additionalProperties: boolean; required: string[] } };
  };
  assert.equal(rf.type, "json_schema");
  assert.equal(rf.json_schema.strict, true);
  assert.equal(rf.json_schema.schema.additionalProperties, false);
  assert.ok(rf.json_schema.schema.required.includes("recommendations"));
});

test("DELETE /api/admin/jobs/:id는 staff를 403으로 막고 owner만 허용한다", async () => {
  const OWNER_UUID = "11111111-1111-4111-8111-111111111111";
  const STAFF_UUID = "44444444-4444-4444-8444-444444444444";
  const env: Env = {
    ...envBase,
    SUPABASE_SERVICE_ROLE_KEY: "",
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get("authorization") ?? "";
    if (url.endsWith("/auth/v1/user")) {
      if (auth === "Bearer owner-jwt") return Response.json({ id: OWNER_UUID });
      if (auth === "Bearer staff-jwt") return Response.json({ id: STAFF_UUID });
      return new Response("unauthorized", { status: 401 });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  // admin-ops demo store가 아닌 ADMIN_API_TOKEN 경로로 공고 생성 후, Supabase admins mock을 태우기 위해 service key를 넣는다.
  const createdRes = await worker.fetch(
    new Request("https://api.test/api/admin/jobs", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-admin-secret-token-1234",
      },
      body: JSON.stringify({
        company: "권한테스트",
        title: "삭제 권한 확인용 인턴",
        employmentType: "intern_exp",
        sourceUrl: "https://example.org/perm-job",
      }),
    }),
    env,
    ctx,
  );
  assert.equal(createdRes.status, 201);
  const { job } = (await createdRes.json()) as { job: JobPosting };

  // staff는 Supabase REST admins 조회를 통과하되 DELETE는 403 owner_required
  const rbacEnv: Env = { ...envBase, SUPABASE_SERVICE_ROLE_KEY: "test-service-key" };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get("authorization") ?? "";
    if (url.endsWith("/auth/v1/user")) {
      if (auth === "Bearer owner-jwt") return Response.json({ id: OWNER_UUID });
      if (auth === "Bearer staff-jwt") return Response.json({ id: STAFF_UUID });
      return new Response("unauthorized", { status: 401 });
    }
    if (url.includes("/rest/v1/admins")) {
      if (url.includes(OWNER_UUID)) {
        return Response.json([{ user_id: OWNER_UUID, role: "owner", label: "웹 총괄" }]);
      }
      if (url.includes(STAFF_UUID)) {
        return Response.json([{ user_id: STAFF_UUID, role: "staff", label: "장학팀" }]);
      }
      return Response.json([]);
    }
    if (url.includes("/rest/v1/job_postings") && init?.method === "DELETE") {
      return Response.json([{ id: "11111111-1111-4111-8111-111111111199" }]);
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  const staffDel = await worker.fetch(
    new Request(`https://api.test/api/admin/jobs/${job.id}`, {
      method: "DELETE",
      headers: { authorization: "Bearer staff-jwt" },
    }),
    rbacEnv,
    ctx,
  );
  assert.equal(staffDel.status, 403);
  const staffBody = (await staffDel.json()) as { error: string };
  assert.equal(staffBody.error, "owner_required");

  const ownerDel = await worker.fetch(
    new Request("https://api.test/api/admin/jobs/11111111-1111-4111-8111-111111111199", {
      method: "DELETE",
      headers: { authorization: "Bearer owner-jwt" },
    }),
    rbacEnv,
    ctx,
  );
  assert.equal(ownerDel.status, 200);
});

test("AI 추천 하네스: Jev가 뻔하다고 하면 한 번 다시 쓰게 하고, 그래도 걸리면 코드 문장으로 바꾼다", async () => {
  const geminiBodies: string[] = [];
  let jevCalls = 0;
  const answer = (headline: string) =>
    Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  overallSummary: "요약",
                  recommendations: [
                    { jobId: "demo-cand-1", matchGrade: "추천", matchScore: 80, headlineReason: headline, strengths: ["좋은 기회"], gaps: [], prepTips: [] },
                  ],
                  skillRoadmap: [{ item: "지어낸 자격증", kind: "cert", why: "이유", action: "실천" }],
                  caution: "원문을 확인해요.",
                }),
              },
            ],
          },
        },
      ],
    });
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("/decisions")) {
      jevCalls += 1;
      // 첫 채점·다시 쓴 뒤 채점 모두 "뻔함"
      return Response.json({
        usage: { total_input_tokens: 100 },
        answers: {
          rec_0_specific: { type: "choice", choice: "generic", confidence: 0.9, probabilities: { specific: 0.05, partial: 0.15, generic: 0.8 } },
          rec_0_invented: { type: "noul", noul: 0.1 },
        },
      });
    }
    geminiBodies.push(String(init?.body ?? ""));
    return answer(geminiBodies.length === 1 ? "좋은 기회예요" : "성장할 수 있어요");
  };
  const outcome = await recommendJobsWithGemini(
    { major: "컴퓨터공학", major2: "", field: "이공·자연", year: 3, status: "재학", gpa: 3.5, gpaMax: "4.5", certs: [], langScores: [], specs: [], targetRoles: [], employmentTypes: [], preferredRegions: [], skills: [], availability: null, bio: "" },
    [
      {
        job: DEMO_CANDIDATE,
        score: 80,
        eligible: true,
        phase: "open",
        daysLeft: 5,
        matched: ["전공 일치"],
        missingSpecs: ["folio"],
        missingSkills: ["SQL"],
        missingCerts: [],
        checkItems: [],
        ineligibleReasons: [],
      },
    ],
    { apiKey: "key", modelId: "gemini-4-hydrogen", fallbackModelId: null },
    fakeFetch,
    FAKE_DECISION,
  );
  assert.equal(outcome.status, "ok");
  if (outcome.status !== "ok") return;
  assert.equal(geminiBodies.length, 2, "뻔한 추천은 한 번 다시 쓰게 한다");
  assert.match(geminiBodies[1] ?? "", /뻔한 말/);
  assert.equal(jevCalls, 2);
  const rec = outcome.recommendation.recommendations[0];
  assert.match(rec?.headlineReason ?? "", /전공 일치/);
  assert.match(rec?.headlineReason ?? "", /포트폴리오|SQL/);
  assert.deepEqual(outcome.quality, { reviewed: true, rewritten: 0, replacedByFacts: 1, roadmapGrounded: true });
  assert.ok(outcome.recommendation.skillRoadmap.every((item) => item.item !== "지어낸 자격증"));
  assert.ok(outcome.recommendation.skillRoadmap.some((item) => item.item === "포트폴리오" || item.item === "SQL"));
});

test("AI 추천 하네스: Jev가 통과시키면 다시 부르지 않고, Jev가 없으면 글은 그대로 둔다", async () => {
  let geminiCalls = 0;
  const fakeFetch: typeof fetch = async (input) => {
    if (String(input).includes("/decisions")) {
      return Response.json({
        usage: { total_input_tokens: 100 },
        answers: {
          rec_0_specific: { type: "choice", choice: "specific", confidence: 0.9, probabilities: { specific: 0.9, partial: 0.08, generic: 0.02 } },
          rec_0_invented: { type: "noul", noul: 0.05 },
        },
      });
    }
    geminiCalls += 1;
    return Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ overallSummary: "요약", recommendations: [{ jobId: "demo-cand-1", matchGrade: "추천", matchScore: 80, headlineReason: "React 경험이 맞아요", strengths: [], gaps: [], prepTips: [] }], skillRoadmap: [], caution: "확인" }) }] } }],
    });
  };
  const profile: CareerProfile = { major: "컴퓨터공학", major2: "", field: "이공·자연", year: 3, status: "재학", gpa: 3.5, gpaMax: "4.5", certs: [], langScores: [], specs: [], targetRoles: [], employmentTypes: [], preferredRegions: [], skills: [], availability: null, bio: "" };
  const candidates: EvaluatedJob[] = [{ job: DEMO_CANDIDATE, score: 80, eligible: true, phase: "open", daysLeft: 5, matched: [], missingSpecs: [], missingSkills: [], missingCerts: [], checkItems: [], ineligibleReasons: [] }];
  const config = { apiKey: "key", modelId: "gemini-4-hydrogen", fallbackModelId: null };
  const withJev = await recommendJobsWithGemini(profile, candidates, config, fakeFetch, FAKE_DECISION);
  assert.equal(geminiCalls, 1);
  assert.equal(withJev.status === "ok" ? withJev.recommendation.recommendations[0]?.headlineReason : "", "React 경험이 맞아요");
  const noJev = await recommendJobsWithGemini(profile, candidates, config, fakeFetch, null);
  assert.equal(noJev.status === "ok" ? noJev.quality?.reviewed : true, false);
});

test("POST /api/jobs/recommend는 단계를 달라고 하면 단계 줄을 먼저, 결과 줄을 마지막에 보낸다", async () => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) return Response.json({ id: "11111111-2222-4333-8444-666666666666" });
    if (url.includes("generativelanguage.googleapis.com")) {
      const recommendation = {
        overallSummary: "요약",
        recommendations: [{ jobId: DEMO_CANDIDATE.id, matchGrade: "추천", matchScore: 80, headlineReason: "전공이 맞아요", strengths: [], gaps: [], prepTips: [] }],
        skillRoadmap: [],
        caution: "원문을 확인해요.",
      };
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(recommendation) }] } }] });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  const recommend = (body: string) =>
    worker.fetch(
      new Request("https://api.test/api/jobs/recommend", {
        method: "POST",
        headers: {
          accept: "application/x-ndjson, application/json",
          "content-type": "application/json",
          authorization: "Bearer header.payload.signature",
        },
        body,
      }),
      { ...envBase, SUPABASE_SERVICE_ROLE_KEY: "test-service-key" },
      ctx,
    );
  const events = async (res: Response) =>
    (await res.text()).trim().split("\n").map((line) => jobRecommendStreamEventSchema.parse(JSON.parse(line)));
  const ask = (employmentType: string) =>
    JSON.stringify({
      profile: { major: "소프트웨어" },
      candidates: [DEMO_CANDIDATE],
      filters: { employmentTypes: [employmentType] },
    });

  const ok = await recommend(ask("intern_exp"));
  assert.match(ok.headers.get("content-type") ?? "", /application\/x-ndjson/);
  const okEvents = await events(ok);
  // Jev 키가 없는 환경이라 검사 단계는 알리지 않는다
  assert.deepEqual(okEvents.map((event) => (event.type === "stage" ? event.stage : event.type)), ["collect", "write", "done"]);
  const done = okEvents.at(-1);
  assert.ok(done?.type === "done" && done.status === 200);
  assert.deepEqual((done.body as { jobs: JobPosting[] }).jobs.map((job) => job.id), [DEMO_CANDIDATE.id]);

  // 단계가 시작된 뒤의 실패는 마지막 줄에 상태 코드로 담긴다
  const none = (await events(await recommend(ask("entry_fulltime")))).at(-1);
  assert.ok(none?.type === "done" && none.status === 404);

  // 시작도 못 한 요청은 평소처럼 HTTP 상태 코드로 끝난다
  const invalid = await recommend("{");
  assert.equal(invalid.status, 400);
  assert.match(invalid.headers.get("content-type") ?? "", /application\/json/);
});

// ── 잡알리오 여러 쪽 ───────────────────────────────────────────────────────────

const ALIO_NOW = Date.parse("2026-12-22T10:00:00+09:00");
const HOUR_MS = 60 * 60_000;

function alioRow(sn: number, title: string, ncsCdNmLst = "보건.의료") {
  return {
    recrutPblntSn: sn,
    instNm: "테스트공단",
    recrutPbancTtl: title,
    pbancBgngYmd: "20261215",
    pbancEndYmd: "20991231",
    hireTypeNmLst: "정규직",
    ncsCdNmLst,
    workRgnNmLst: "서울",
    ongoingYn: "Y",
  };
}

type AlioPage = readonly ReturnType<typeof alioRow>[] | (() => Response);

const ALIO_PAGES: Readonly<Record<number, AlioPage>> = {
  1: [alioRow(300, "간호직 채용"), alioRow(299, "물리치료사 채용")],
  2: [alioRow(200, "전산직 신규 채용", "정보통신")],
  3: [alioRow(100, "약무직 채용")],
};

/** 공공데이터포털 흉내. 쪽 번호별로 목록이나 실패를 돌려주고, 부른 쪽을 seen에 남긴다. */
function alioFetch(pages: Readonly<Record<number, AlioPage>>, seen: number[] = []): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    assert.equal(url.pathname, "/1051000/recruitment/list");
    assert.equal(url.searchParams.get("numOfRows"), "100");
    const pageNo = Number(url.searchParams.get("pageNo"));
    seen.push(pageNo);
    const page = pages[pageNo] ?? [];
    if (typeof page === "function") return page();
    return Response.json({ resultCode: 200, resultMsg: "성공했습니다.", totalCount: 447, result: page });
  }) as typeof fetch;
}

const alioEnv: Env = { ...envBase, DATA_GO_KR_KEY: "test-key" };

test("GET /api/jobs는 요청 하나에 잡알리오 한 쪽만 받고, DB 공고는 1쪽에만 담는다", async () => {
  const seen: number[] = [];
  globalThis.fetch = alioFetch(ALIO_PAGES, seen);
  const created = await worker.fetch(
    new Request("https://api.test/api/admin/jobs", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer test-admin-secret-token-1234" },
      body: JSON.stringify({
        company: "수원랩스",
        title: "백엔드 체험형 인턴",
        employmentType: "intern_exp",
        sourceUrl: "https://example.org/suwon-job",
        publishImmediately: true,
      }),
    }),
    alioEnv,
    ctx,
  );
  const dbId = ((await created.json()) as { job: JobPosting }).job.id;

  const ids = async (query: string) => {
    const before = seen.length;
    const response = await worker.fetch(new Request(`https://api.test/api/jobs${query}`), alioEnv, ctx);
    assert.equal(response.status, 200);
    const body = (await response.json()) as { jobs: JobPosting[]; count: number };
    assert.equal(body.count, body.jobs.length);
    return { ids: body.jobs.map((job) => job.id), upstream: seen.slice(before) };
  };

  assert.deepEqual(await ids(""), { ids: [dbId, "alio-300", "alio-299"], upstream: [1] });
  assert.deepEqual(await ids("?page=2"), { ids: ["alio-200"], upstream: [2] });
  assert.deepEqual(await ids("?page=3"), { ids: ["alio-100"], upstream: [3] });
  // 쪽마다 캐시가 따로라 다시 불러도 서로 섞이지 않고, 없는 쪽은 1쪽으로 본다
  assert.deepEqual(await ids("?page=2"), { ids: ["alio-200"], upstream: [] });
  for (const wrong of ["?page=1", "?page=0", "?page=4", "?page=1.5", "?page=abc"]) {
    assert.deepEqual(await ids(wrong), { ids: [dbId, "alio-300", "alio-299"], upstream: [] }, wrong);
  }
});

/** 잡알리오 2쪽을 부르고 공고 번호만 본다. 응답 뒤로 미룬 일은 later에 쌓인다. */
async function alioSecondPage(fetchFn: typeof fetch, nowMs: number, later?: Promise<unknown>[]) {
  const outcome = await fetchJobAlio("test-key", fetchFn, nowMs, null, 2, later ? (task) => later.push(task) : undefined);
  return outcome.status === "ok"
    ? { ids: outcome.items.map((job) => job.id), stale: outcome.stale === true }
    : outcome.status;
}

test("잡알리오가 느려도 1시간이 지난 목록은 바로 보여 주고, 새 목록은 응답 뒤에 받아 다음 사람에게 보여 준다", { timeout: 5_000 }, async () => {
  await alioSecondPage(alioFetch(ALIO_PAGES), ALIO_NOW);

  // 상류가 답하지 않는 동안에도 지난 목록이 먼저 나온다
  let answer = () => {};
  const waiting = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const fresh = alioFetch({ 2: [alioRow(201, "전산직 추가 채용", "정보통신"), alioRow(200, "전산직 신규 채용", "정보통신")] });
  const slow = (async (input: RequestInfo | URL, init?: RequestInit) => {
    await waiting;
    return fresh(input, init);
  }) as typeof fetch;
  const later: Promise<unknown>[] = [];
  const nextVisit = ALIO_NOW + 5 * HOUR_MS;
  assert.deepEqual(await alioSecondPage(slow, nextVisit, later), { ids: ["alio-200"], stale: true });
  assert.equal(later.length, 1);

  answer();
  await Promise.all(later);
  const unused = alioFetch({ 2: () => assert.fail("1시간 안에는 다시 받지 않는다") });
  assert.deepEqual(await alioSecondPage(unused, nextVisit + HOUR_MS - 1, later), {
    ids: ["alio-201", "alio-200"],
    stale: false,
  });
  assert.equal(later.length, 1);
});

test("잡알리오 목록이 6시간을 넘었으면 새로 받을 때까지 기다리고, 미룰 수 없는 AI 추천은 지난 목록을 그대로 쓴다", async () => {
  await alioSecondPage(alioFetch(ALIO_PAGES), ALIO_NOW);
  const nextDay = ALIO_NOW + 24 * HOUR_MS;
  const seen: number[] = [];
  const fresh = alioFetch({ 2: [alioRow(260, "다음 날 새 공고")] }, seen);

  assert.deepEqual(await alioSecondPage(fresh, nextDay), { ids: ["alio-200"], stale: true });
  assert.deepEqual(seen, []);

  const later: Promise<unknown>[] = [];
  assert.deepEqual(await alioSecondPage(fresh, nextDay, later), { ids: ["alio-260"], stale: false });
  assert.deepEqual([seen, later], [[2], []]);
});

test("처음 받는 날 잡알리오가 느리면 8초만 기다리고, 받던 것은 끝까지 받아 다음 사람에게 바로 준다", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let answer = (): void => undefined;
  const waiting = new Promise<void>((resolve) => void (answer = resolve));
  const slow = (async (input: RequestInfo | URL, init?: RequestInit) => {
    await waiting;
    return alioFetch(ALIO_PAGES)(input, init);
  }) as typeof fetch;
  const later: Promise<unknown>[] = [];
  const first = alioSecondPage(slow, ALIO_NOW, later);
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
  t.mock.timers.tick(8_000);
  assert.equal(await first, "unavailable");
  assert.equal(later.length, 1);
  answer();
  await Promise.all(later);
  const unused = alioFetch({ 2: () => assert.fail("받아 둔 것을 쓴다") });
  assert.deepEqual(await alioSecondPage(unused, ALIO_NOW + 1000, later), { ids: ["alio-200"], stale: false });
});

test("공고를 못 받은 답은 저장하지 않아, 다시 받을 수 있게 되면 바로 나온다", async () => {
  const visit = async (upstream: typeof fetch): Promise<readonly [number, string | null]> => {
    globalThis.fetch = upstream;
    const response = await worker.fetch(new Request("https://api.test/api/jobs?page=2"), { DATA_GO_KR_KEY: "key" }, { waitUntil: () => undefined } as unknown as ExecutionContext);
    return [((await response.json()) as { jobs: unknown[] }).jobs.length, response.headers.get("cache-control")];
  };
  assert.deepEqual(await visit(alioFetch({ 2: () => new Response("error", { status: 500 }) })), [0, "no-store"]);
  const [count, cache] = await visit(alioFetch(ALIO_PAGES));
  assert.ok(count > 0 && cache?.includes("max-age"));
});

const ALIO_FAILURES: Readonly<Record<string, () => Response>> = {
  "HTTP 오류": () => new Response("error", { status: 500 }),
  "200이지만 오류 문서": () => new Response("<OpenAPI_ServiceResponse/>", { status: 200 }),
  "형식이 다른 JSON": () => Response.json({ resultCode: 22, resultMsg: "LIMITED_NUMBER_OF_SERVICE_REQUESTS" }),
  "제한 시간 초과": () => {
    throw new DOMException("timeout", "TimeoutError");
  },
};

for (const [name, failure] of Object.entries(ALIO_FAILURES)) {
  test(`잡알리오를 새로 받지 못하면(${name}) 지난 목록을 72시간까지 쓰고, 지난 목록이 없으면 unavailable이다`, async () => {
    const broken = alioFetch({ 2: failure });
    const later: Promise<unknown>[] = [];
    assert.equal(await alioSecondPage(broken, ALIO_NOW, later), "unavailable");

    await alioSecondPage(alioFetch(ALIO_PAGES), ALIO_NOW);
    for (const hours of [2, 71]) {
      assert.deepEqual(await alioSecondPage(broken, ALIO_NOW + hours * HOUR_MS, later), { ids: ["alio-200"], stale: true });
      await Promise.all(later);
    }
    assert.equal(await alioSecondPage(broken, ALIO_NOW + 73 * HOUR_MS, later), "unavailable");
  });
}

test("IT만 고른 학생도 2쪽 공고로 추천을 받고, 어느 쪽에도 없는 직무는 그대로 404다", async () => {
  const alio = alioFetch(ALIO_PAGES);
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("https://apis.data.go.kr/")) return alio(input, init);
    if (url.endsWith("/auth/v1/user")) return Response.json({ id: "11111111-2222-4333-8444-555555555555" });
    if (url.includes("generativelanguage.googleapis.com")) {
      const recommendation = {
        overallSummary: "요약",
        recommendations: [{ jobId: "alio-200", matchGrade: "추천", matchScore: 80, headlineReason: "전산직이에요", strengths: [], gaps: [], prepTips: [] }],
        skillRoadmap: [],
        caution: "원문을 확인해요.",
      };
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(recommendation) }] } }] });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  const recommend = (category: "it_dev" | "marketing") =>
    worker.fetch(
      new Request("https://api.test/api/jobs/recommend", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer header.payload.signature" },
        body: JSON.stringify({ profile: { major: "컴퓨터공학", targetRoles: [category] }, filters: { categories: [category] } }),
      }),
      { ...alioEnv, SUPABASE_SERVICE_ROLE_KEY: "test-service-key" },
      ctx,
    );

  const it = await recommend("it_dev");
  assert.equal(it.status, 200);
  assert.deepEqual(((await it.json()) as { jobs: JobPosting[] }).jobs.map((job) => job.id), ["alio-200"]);

  const marketing = await recommend("marketing");
  assert.equal(marketing.status, 404);
  assert.equal(((await marketing.json()) as { error: string }).error, "no_candidates");
});
