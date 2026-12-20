import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import type { AiJobRecommendation, JobPosting } from "@kgu/shared";

import worker, {
  resetCachesForTests,
  resetDemoJobStoreForTests,
  resetRateLimitsForTests,
  type Env,
} from "./index.ts";
import { recommendJobsWithGemini } from "./job-ai.ts";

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

beforeEach(() => {
  resetCachesForTests();
  resetDemoJobStoreForTests();
  resetRateLimitsForTests();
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

test("POST /api/jobs/recommend는 비로그인 요청을 401로 차단한다", async () => {
  const res = await worker.fetch(
    new Request("https://api.test/api/jobs/recommend", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profile: {} }),
    }),
    envBase,
    ctx,
  );
  assert.equal(res.status, 401);
});
