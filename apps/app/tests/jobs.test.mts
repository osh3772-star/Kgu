import assert from "node:assert/strict";
import { test } from "node:test";

import { rankJobPostings } from "@kgu/shared";

import { badDemoText, demoAiInputHash } from "../scripts/demo-job-ai-check.mts";
import { DEMO_JOB_AI } from "../src/content/demo-job-ai.ts";
import { createDemoStudentProfile } from "../src/content/demo-student.ts";
import { getDemoJobPostings } from "../src/content/job-catalog.ts";
import { buildTodos, myResults } from "../src/lib/campus.ts";
import { isDemoCareer, showsDemoJobs } from "../src/lib/demo-job-ai.ts";
import {
  buildCareerProfilePayload,
  fetchLiveJobs,
  findMiraeJobkkiBenefitForItem,
  jobLimitGroups,
  requestAiJobRecommendations,
  sanitizeCareerBio,
} from "../src/lib/jobs-client.ts";
import {
  DEFAULT_PROFILE,
  DEFAULT_STATE,
  parseManagerState,
  type ManagerProfile,
} from "../src/lib/manager-engine.ts";
import { aiProgressLabel, aiProgressPercent, type AiRun } from "../src/lib/ai-progress.ts";
import { sanitizeReturnTo } from "../src/lib/return-to.ts";
import { DEFAULT_CAREER_PLAN, DEFAULT_PLAN, mergePlans, parsePlan } from "../src/lib/student-plan.ts";

const NOW = Date.parse("2026-12-20T12:00:00+09:00");

test("buildCareerProfilePayload는 PII 및 소득·취약계층 정보를 절대 포함하지 않는다", () => {
  const richProfile: ManagerProfile = {
    ...DEFAULT_PROFILE,
    major: "AI컴퓨터공학부",
    year: "3",
    gpa: "3.9",
    realName: "홍길동",
    studentId: "202312345",
    phone: "010-1234-5678",
    campus: "수원",
    bracket: "2",
    basic: true,
    nearPoor: true,
    disabled: true,
    veteran: true,
    singleParent: true,
    sibling: true,
    hasCert: true,
    certs: ["정보처리기사"],
    plan: {
      ...DEFAULT_PLAN,
      answered: true,
      specs: ["folio", "intern"],
      career: {
        ...DEFAULT_CAREER_PLAN,
        targetRoles: ["it_dev"],
        employmentTypes: ["intern_exp"],
        preferredRegions: ["seoul"],
        skills: ["React", "TypeScript"],
        availability: "vacation",
        bio: "문의 010-9999-8888 test@example.com React 프로젝트 경험 있음",
      },
    },
  };

  const payload = buildCareerProfilePayload(richProfile);
  const serialized = JSON.stringify(payload);

  for (const forbidden of [
    "홍길동",
    "202312345",
    "010-1234-5678",
    "010-9999-8888",
    "test@example.com",
    "realName",
    "studentId",
    "phone",
    "campus",
    "bracket",
    "basic",
    "nearPoor",
    "disabled",
    "veteran",
    "singleParent",
    "sibling",
  ]) {
    assert.equal(serialized.includes(forbidden), false, `금지 항목 노출: ${forbidden}`);
  }
  assert.equal(payload.major, "AI컴퓨터공학부");
  assert.deepEqual(payload.targetRoles, ["it_dev"]);
  assert.deepEqual(payload.specs, ["cert", "folio", "intern"]);
  assert.match(sanitizeCareerBio("연락처 010-1234-5678 a@b.co"), /연락처 제외/);
  // 같은 정보라도 대상이 정해진 공고를 가릴 때는 화면 안에서만 쓴다
  assert.deepEqual(jobLimitGroups(richProfile), ["disabled", "veteran", "basic", "singleParent"]);
  assert.deepEqual(jobLimitGroups({ ...DEFAULT_PROFILE, nearPoor: true }), ["basic"]);
  assert.deepEqual(jobLimitGroups(DEFAULT_PROFILE), []);
});

test("데모 학생의 예시 공고에는 지원할 수 없는 공고가 없다", () => {
  const profile = createDemoStudentProfile();
  const ranked = rankJobPostings(getDemoJobPostings(NOW), buildCareerProfilePayload(profile), new Date(NOW).toISOString(), jobLimitGroups(profile));
  assert.ok(ranked.length > 0);
  assert.deepEqual(ranked.filter((entry) => !entry.eligible).map((entry) => entry.job.title), []);
});

test("parsePlan과 mergePlans는 기존 저장값과 하위 호환되고 커리어 필드를 병합한다", () => {
  const legacy = parsePlan({ answered: true, earned: 60, load: 18, specs: ["folio"], required: [], done: [] });
  assert.deepEqual(legacy.career, DEFAULT_CAREER_PLAN);
  assert.deepEqual(legacy.savedJobs, []);

  const parsed = parsePlan({
    answered: true,
    career: {
      targetRoles: ["it_dev", "invalid_role"],
      skills: [" React ", "React", ""],
      availability: "vacation",
      bio: "캡스톤 경험",
      aiConsent: true,
    },
    savedJobs: [
      {
        id: "j1",
        company: "기업A",
        title: "인턴",
        sourceUrl: "https://example.org/j1",
        deadline: "2027-01-05",
        stage: "preparing",
        savedAt: "2026-12-20T00:00:00.000Z",
      },
      {
        id: "bad",
        company: "불량",
        title: "XSS",
        sourceUrl: "javascript:alert(1)",
        deadline: null,
        stage: "saved",
        savedAt: "2026-12-20T00:00:00.000Z",
      },
    ],
  });
  assert.deepEqual(parsed.career.targetRoles, ["it_dev"]);
  assert.deepEqual(parsed.career.skills, ["React"]);
  assert.equal(parsed.savedJobs.length, 1);

  const merged = mergePlans(legacy, parsed);
  assert.deepEqual(merged.career.targetRoles, ["it_dev"]);
  assert.equal(merged.savedJobs.length, 1);
  assert.equal(merged.career.aiConsent, true);
});

test("sanitizeReturnTo는 오픈 리다이렉트를 차단하고 안전한 내부 경로만 허용한다", () => {
  assert.equal(sanitizeReturnTo("/jobs"), "/jobs");
  assert.equal(sanitizeReturnTo("/my#jobs"), "/my#jobs");
  assert.equal(sanitizeReturnTo("/start"), "/start");
  assert.equal(sanitizeReturnTo("/"), "/");
  assert.equal(sanitizeReturnTo("https://evil.example/jobs"), null);
  assert.equal(sanitizeReturnTo("//evil.example/jobs"), null);
  assert.equal(sanitizeReturnTo("/admin"), null);
  assert.equal(sanitizeReturnTo("javascript:alert(1)"), null);
  assert.equal(sanitizeReturnTo("/jobs?foo=bar"), null);
});

test("저장한 공고 마감일이 buildTodos와 myResults에 연동된다", () => {
  const profile: ManagerProfile = {
    ...DEFAULT_PROFILE,
    major: "경영학전공",
    year: "3",
    plan: {
      ...DEFAULT_PLAN,
      answered: true,
      earned: 90,
      savedJobs: [
        {
          id: "job-save-1",
          company: "경기테크",
          title: "기획 인턴",
          sourceUrl: "https://job.kyonggi.ac.kr/ko/intro/notice",
          deadline: "2026-12-26",
          stage: "preparing",
          savedAt: "2026-12-20T00:00:00.000Z",
        },
      ],
    },
  };
  const todos = buildTodos({ profile, schedules: [], evaluations: [], prepared: [], nameOf: () => null, nowMs: NOW });
  const jobTodo = todos.now.find((item) => item.id === "job:job-save-1");
  assert.ok(jobTodo);
  assert.equal(jobTodo.topic, "career");
  assert.equal(jobTodo.hot, true);
  assert.equal(jobTodo.action?.href, "/jobs");

  const results = myResults(profile, null, [], "2026-12-20", {
    count: 5,
    topTitle: "기획 인턴",
    demo: true,
  });
  assert.equal(results.career.value, "5곳");
  assert.equal(results.career.detail, "[예시] 기획 인턴");
});

test("findMiraeJobkkiBenefitForItem은 자격증·어학을 미래잡끼 유형Ⅰ과 연결한다", () => {
  const cert = findMiraeJobkkiBenefitForItem("정보처리기사");
  assert.ok(cert);
  assert.match(cert.label, /미래잡끼 유형Ⅰ/);
  // 목록만 열면 이번 신청이 끝난 미래잡끼는 안 보인다. 상세 창을 바로 연다
  assert.equal(cert.href, "/recommend?open=mj1");
  // 공고는 "컴퓨터활용능력 1급"처럼 적고, 기술 이름만 적기도 한다
  assert.match(findMiraeJobkkiBenefitForItem("컴퓨터활용능력 1급")?.label ?? "", /C등급 · 10만원/);
  assert.match(findMiraeJobkkiBenefitForItem("SQL")?.label ?? "", /SQLD 따면 .*30만원/);

  const lang = findMiraeJobkkiBenefitForItem("토익 700점");
  assert.ok(lang);
  assert.match(lang.label, /어학/);

  // 공모전 수상은 돈이 아니라 KGU+ 포인트로 이어진다
  assert.deepEqual(findMiraeJobkkiBenefitForItem("공모전 수상")?.href, "/recommend?open=mj2");
  assert.equal(findMiraeJobkkiBenefitForItem("Figma"), null);

  // 이미 SQLD가 있으면 "SQLD 따면 30만원"이라고 하지 않는다
  const withSqld = { ...DEFAULT_PROFILE, hasCert: true, certs: ["SQLD"] };
  assert.equal(findMiraeJobkkiBenefitForItem("SQL", withSqld), null);
  assert.ok(findMiraeJobkkiBenefitForItem("정보처리기사", withSqld));
});

test("데모 중에는 자격증을 더해 봐도 예시 공고 그대로이고, 학과를 바꾸거나 데모가 끝나면 실제 공고다", () => {
  const demo = createDemoStudentProfile();
  const shows = (profile: ManagerProfile, inDemo: boolean) => showsDemoJobs(profile, buildCareerProfilePayload(profile), inDemo);
  const withSqld = { ...demo, certs: [...demo.certs, "SQLD"] };
  assert.equal(shows(demo, true), true);
  assert.equal(shows(withSqld, true), true);
  assert.equal(shows(withSqld, false), false);
  assert.equal(shows({ ...demo, major: "경영학전공" }, true), false);
  assert.equal(shows(DEFAULT_PROFILE, false), false);
});

test("aiConsent 병합은 최신 타임스탬프의 철회를 보존하고, 예시 공고는 미래 상대 날짜를 쓴다", () => {
  const remoteConsented = parsePlan({
    career: {
      aiConsent: true,
      aiConsentUpdatedAt: "2026-12-20T10:00:00.000Z",
    },
  });
  const localRevoked = parsePlan({
    career: {
      aiConsent: false,
      aiConsentUpdatedAt: "2026-12-20T11:00:00.000Z",
    },
  });
  const merged = mergePlans(remoteConsented, localRevoked);
  assert.equal(merged.career.aiConsent, false);
  assert.equal(merged.career.aiConsentUpdatedAt, "2026-12-20T11:00:00.000Z");

  // 2027년 3월 기준으로 생성해도 고정 마감 예시 공고가 모두 진행 중으로 남는다.
  const futureMs = Date.parse("2027-03-15T12:00:00+09:00");
  const demo = getDemoJobPostings(futureMs);
  for (const job of demo) {
    if (job.endsAt) {
      assert.ok(Date.parse(job.endsAt) > futureMs, `${job.id} should be in the future`);
    }
  }
});

test("데모 학생 판단은 저장했다 다시 읽거나 공고를 저장해도 그대로이고, 커리어 정보를 바꾸면 풀린다", () => {
  const demo = createDemoStudentProfile();
  const career = (profile: ManagerProfile) => buildCareerProfilePayload(profile);
  assert.equal(isDemoCareer(career(demo)), true);
  assert.equal(isDemoCareer(career(DEFAULT_PROFILE)), false);

  // 새로고침: 이 브라우저에 저장한 값을 다시 읽어도 데모 학생이다
  const reloaded = parseManagerState(JSON.parse(JSON.stringify({ ...DEFAULT_STATE, profile: demo })));
  assert.equal(isDemoCareer(career(reloaded.profile)), true);

  const savedJob = {
    ...demo,
    plan: {
      ...demo.plan,
      savedJobs: [
        {
          id: "demo-frontend-intern",
          company: "예시 · IT 플랫폼",
          title: "프론트엔드 개발 체험형 인턴",
          sourceUrl: "https://job.kyonggi.ac.kr/ko/intro/notice",
          deadline: "2027-01-08",
          stage: "saved" as const,
          savedAt: "2026-12-22T00:00:00.000Z",
        },
      ],
    },
  };
  assert.equal(isDemoCareer(career(savedJob)), true);
  assert.equal(isDemoCareer(career({ ...demo, major: "경영학전공" })), false);
  assert.equal(isDemoCareer(career({ ...demo, certs: [] })), false);
});

test("저장해 둔 데모 AI 결과는 지금 데모 학생·예시 공고로 만든 것이고, 날짜가 지나도 틀린 말이 되지 않는다", () => {
  assert.equal(DEMO_JOB_AI.inputHash, demoAiInputHash(), "데모 학생이나 예시 공고가 바뀌었어요. scripts/demo-job-ai.mts를 다시 돌리세요.");
  const ids = new Set(getDemoJobPostings(NOW).map((job) => job.id));
  assert.ok(DEMO_JOB_AI.recommendation.recommendations.length > 0);
  for (const rec of DEMO_JOB_AI.recommendation.recommendations) assert.ok(ids.has(rec.jobId), rec.jobId);
  assert.deepEqual(badDemoText(DEMO_JOB_AI.recommendation), []);
});

test("badDemoText는 저장해 두면 틀리게 되는 날짜와 잘린 글만 골라낸다", () => {
  const withReason = (headlineReason: string) => ({
    overallSummary: "React 경험이 강점이에요.",
    recommendations: [
      {
        jobId: "demo-frontend-intern",
        matchGrade: "추천" as const,
        matchScore: 80,
        headlineReason,
        strengths: [],
        gaps: [],
        prepTips: [],
      },
    ],
    skillRoadmap: [],
    caution: "원문을 확인해요.",
  });
  for (const text of ["마감: 2027-01-09(18일 남음)", "1월 9일까지예요", "D-18이라 서둘러요", "18일 안에 내요", "SQL이 부족…"]) {
    assert.equal(badDemoText(withReason(text)).length, 1, text);
  }
  for (const text of ["3학년에게 맞아요", "토익 820점이 있어요", "정보처리기사 1개가 있어요"]) {
    assert.deepEqual(badDemoText(withReason(text)), [], text);
  }
});

test("requestAiJobRecommendations는 일일 20회 한도와 비로그인 1회 체험 한도를 정확히 구분한다", async () => {
  const profile = buildCareerProfilePayload({
    ...DEFAULT_PROFILE,
    major: "회계세무학전공",
    year: "3",
    status: "재학",
  });
  const memberLimitFetch: typeof fetch = async () =>
    Response.json(
      {
        status: "error",
        error: "daily_user_limit",
        message: "오늘 AI 맞춤 분석 횟수(20회)를 모두 썼어요. 밤 12시(자정)가 지나면 다시 쓸 수 있어요.",
      },
      { status: 429 },
    );
  const memberRes = await requestAiJobRecommendations(
    "https://api.example.com",
    "jwt-token",
    { profile },
    memberLimitFetch,
  );
  assert.equal(memberRes.ok, false);
  if (!memberRes.ok) {
    assert.equal(memberRes.reason, "daily_limit");
    assert.match(memberRes.message, /20회/);
    assert.match(memberRes.message, /모두 썼어요/);
  }

  let sawAuthHeader = true;
  const guestLimitFetch: typeof fetch = async (_input, init) => {
    const headers = new Headers(init?.headers);
    sawAuthHeader = headers.has("authorization");
    return Response.json(
      {
        status: "error",
        error: "guest_trial_limit",
        message: "비로그인 AI 맞춤 분석 체험(1회)을 모두 썼어요. 로그인하면 하루 20회까지 계속 이용할 수 있어요.",
      },
      { status: 429 },
    );
  };
  const guestRes = await requestAiJobRecommendations(
    "https://api.example.com",
    null,
    { profile },
    guestLimitFetch,
  );
  assert.equal(sawAuthHeader, false);
  assert.equal(guestRes.ok, false);
  if (!guestRes.ok) {
    assert.equal(guestRes.reason, "guest_trial_limit");
    assert.match(guestRes.message, /1회/);
    assert.match(guestRes.message, /20회/);
  }
});

/** 단계를 한 줄씩 보내는 추천 서버 흉내. 줄·글자 중간에서도 끊어 보낸다. */
function streamingFetch(lines: readonly unknown[], chunkSize = 7): typeof fetch {
  return (async () => {
    const bytes = new TextEncoder().encode(lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let at = 0; at < bytes.length; at += chunkSize) controller.enqueue(bytes.slice(at, at + chunkSize));
        controller.close();
      },
    });
    return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8" } });
  }) as typeof fetch;
}

test("requestAiJobRecommendations는 서버가 보낸 단계를 순서대로 알리고 마지막 줄을 결과로 쓴다", async () => {
  const profile = buildCareerProfilePayload({ ...DEFAULT_PROFILE, major: "단계 시험 전공" });
  const recommendation = { overallSummary: "요약이에요", recommendations: [], skillRoadmap: [], caution: "원문을 확인해요." };
  const stages: string[] = [];
  const ok = await requestAiJobRecommendations(
    "https://api.example.com",
    "jwt",
    { profile },
    streamingFetch([
      { type: "stage", stage: "collect" },
      { type: "stage", stage: "write" },
      { type: "stage", stage: "review" },
      { type: "done", status: 200, body: { status: "ok", model: "solar-mini-4-5", recommendation } },
    ]),
    (stage) => stages.push(stage),
  );
  assert.deepEqual(stages, ["collect", "write", "review"]);
  assert.ok(ok.ok);
  assert.equal(ok.recommendation.overallSummary, "요약이에요");

  const other = buildCareerProfilePayload({ ...DEFAULT_PROFILE, major: "단계 실패 전공" });
  const limited = await requestAiJobRecommendations(
    "https://api.example.com",
    "jwt",
    { profile: other },
    streamingFetch([
      { type: "stage", stage: "collect" },
      { type: "done", status: 429, body: { status: "error", error: "daily_user_limit", message: "모두 썼어요" } },
    ]),
  );
  assert.ok(!limited.ok);
  assert.equal(limited.reason, "daily_limit");

  const cut = await requestAiJobRecommendations(
    "https://api.example.com",
    "jwt",
    { profile: other },
    streamingFetch([{ type: "stage", stage: "write" }]),
  );
  assert.ok(!cut.ok);
  assert.equal(cut.reason, "unavailable");
});

test("AI 진행률은 단계가 바뀌면 앞으로 가고, 끝났다는 신호 전에는 100%가 되지 않는다", () => {
  const at = (stage: AiRun["stage"], ms: number) => aiProgressPercent({ stage, done: null }, ms);
  const order = ["collect", "write", "review", "rewrite"] as const;
  order.forEach((stage, i) => {
    const next = order[i + 1];
    assert.ok(at(stage, 5_000) > at(stage, 0));
    if (next) assert.ok(at(stage, 600_000) < at(next, 0), `${stage}가 ${next} 구간을 넘지 않아야 한다`);
  });
  assert.equal(at(null, 0), 0);
  assert.ok(at(null, 600_000) < 100);
  assert.ok(at("rewrite", 600_000) < 100);
  assert.equal(aiProgressPercent({ stage: "write", done: "fresh" }, 0), 100);
  assert.match(aiProgressLabel({ stage: null, done: "cached" }), /받아 둔 결과/);
});

const LIVE_JOB = { ...getDemoJobPostings()[0]!, source: "job_alio" as const };

/** GET /api/jobs 흉내. 쪽 번호별로 공고 번호 목록이나 실패를 돌려준다. */
function jobsApi(pages: Readonly<Record<number, readonly string[] | (() => Response)>>, asked: string[] = []): typeof fetch {
  return (async (input: Parameters<typeof fetch>[0]) => {
    const url = new URL(String(input));
    asked.push(`${url.pathname}${url.search}`);
    const pageNo = Number(url.searchParams.get("page") ?? "1");
    const page = pages[pageNo] ?? [];
    if (typeof page === "function") return page();
    return Response.json({
      jobs: page.map((id) => ({ ...LIVE_JOB, id, source: id.startsWith("db") ? "curated_db" : "job_alio" })),
      count: page.length,
      sources: {
        db: page.filter((id) => id.startsWith("db")).length,
        alio: { status: "ok", count: page.filter((id) => id.startsWith("alio")).length },
        saramin: { status: "not_configured", count: 0 },
      },
    });
  }) as typeof fetch;
}

test("fetchLiveJobs는 세 쪽을 받아 겹친 공고를 한 번만 남기고, 출처별 건수를 합친 목록에 맞춘다", async () => {
  const asked: string[] = [];
  const feed = await fetchLiveJobs(
    "https://api.test/",
    jobsApi({ 1: ["db-1", "alio-300", "alio-299"], 2: ["alio-299", "alio-200"], 3: ["alio-100"] }, asked),
  );
  assert.deepEqual(asked, ["/api/jobs", "/api/jobs?page=2", "/api/jobs?page=3"]);
  assert.equal(feed.mode, "live");
  assert.deepEqual(feed.jobs.map((job) => job.id), ["db-1", "alio-300", "alio-299", "alio-200", "alio-100"]);
  assert.equal(feed.sources?.db, 1);
  assert.equal(feed.sources?.alio.count, 4);
  assert.equal(feed.error, undefined);
});

test("fetchLiveJobs는 못 받은 쪽이 있으면 받은 쪽만 보여 주고, 하나도 못 받으면 예시와 안내를 보여 준다", async () => {
  const down = () => new Response("error", { status: 503 });
  const broken = () => {
    throw new TypeError("network");
  };
  const partial = await fetchLiveJobs("https://api.test", jobsApi({ 1: ["alio-300"], 2: down, 3: broken }));
  assert.equal(partial.mode, "live");
  assert.deepEqual(partial.jobs.map((job) => job.id), ["alio-300"]);

  const withoutFirst = await fetchLiveJobs("https://api.test", jobsApi({ 1: down, 2: ["alio-200"] }));
  assert.equal(withoutFirst.mode, "live");
  assert.deepEqual(withoutFirst.jobs.map((job) => job.id), ["alio-200"]);

  const none = await fetchLiveJobs("https://api.test", jobsApi({ 1: down, 2: down, 3: down }));
  assert.equal(none.mode, "demo");
  assert.ok(none.jobs.every((job) => job.source === "demo"));
  assert.match(none.error ?? "", /예시 공고/);

  const empty = await fetchLiveJobs("https://api.test", jobsApi({}));
  assert.equal(empty.mode, "demo");
  assert.equal(empty.error, undefined);
});

test("fetchLiveJobs는 늦는 쪽이 있으면 받은 쪽부터 알려 주고, 제때 다 오면 한 번에 돌려준다", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const shown: string[][] = [];
  const show = (feed: { readonly jobs: readonly { readonly id: string }[] }) => {
    shown.push(feed.jobs.map((job) => job.id));
  };
  const pages = { 1: ["alio-300"], 2: ["alio-200"], 3: ["alio-100"] };

  const quick = await fetchLiveJobs("https://api.test", jobsApi(pages), show);
  t.mock.timers.tick(10_000);
  assert.equal(quick.jobs.length, 3);
  assert.deepEqual(shown, []);

  // 2·3쪽은 열어 줄 때까지 답하지 않는다
  const open: Record<string, () => void> = {};
  const api = jobsApi(pages);
  const slow = (async (input: Parameters<typeof fetch>[0]) => {
    const page = new URL(String(input)).searchParams.get("page");
    if (page) await new Promise<void>((resolve) => (open[page] = resolve));
    return api(input);
  }) as typeof fetch;
  const loading = fetchLiveJobs("https://api.test", slow, show);
  await settle();
  assert.deepEqual(shown, [], "기다리는 시간이 지나기 전에는 알리지 않는다");
  t.mock.timers.tick(1_500);
  assert.deepEqual(shown, [["alio-300"]]);
  open["3"]?.();
  await settle();
  assert.deepEqual(shown, [["alio-300"], ["alio-300", "alio-100"]]);
  open["2"]?.();
  assert.deepEqual((await loading).jobs.map((job) => job.id), ["alio-300", "alio-200", "alio-100"]);
  assert.equal(shown.length, 2, "마지막 목록은 돌려주는 값으로만 준다");
});
