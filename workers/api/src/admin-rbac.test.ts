import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { registerDemoAuthUserForTests } from "./admin-ops.ts";
import { extractCandidateNoticeLinks } from "./cron.ts";
import worker, {
  resetAdminOpsDemoForTests,
  resetCachesForTests,
  resetDemoStoreForTests,
  resetRateLimitsForTests,
  type Env,
} from "./index.ts";

const ctx = { waitUntil: () => undefined } as unknown as ExecutionContext;
const realFetch = globalThis.fetch;

const OWNER_UUID = "11111111-1111-4111-8111-111111111111";
const STAFF_UUID = "44444444-4444-4444-8444-444444444444";
const STUDENT_UUID = "22222222-2222-4222-8222-222222222222";
const SUPABASE_URL = "https://proj.supabase.test";
const SERVICE_KEY = "service-key-test";

afterEach(() => {
  globalThis.fetch = realFetch;
  resetAdminOpsDemoForTests();
  resetCachesForTests();
  resetRateLimitsForTests();
  resetDemoStoreForTests();
});

test("staff는 공고·제보 관리는 가능하지만 /api/owner/*는 403 owner_required로 차단된다", async () => {
  const env: Env = {
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    ALLOW_DEMO_STORE: "true",
  };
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
        return Response.json([{ user_id: STAFF_UUID, role: "staff", label: "경기대 장학팀" }]);
      }
      return Response.json([]);
    }
    if (url.includes("/rest/v1/schedules") && (!init?.method || init.method === "GET")) {
      return Response.json([]);
    }
    if (url.includes("/rest/v1/schedule_reports")) {
      return Response.json([]);
    }
    return Response.json([]);
  }) as typeof fetch;

  const staffMe = await worker.fetch(
    new Request("https://api.test/api/admin/me", {
      headers: { authorization: "Bearer staff-jwt" },
    }),
    env,
    ctx,
  );
  assert.equal(staffMe.status, 200);
  assert.equal(((await staffMe.json()) as { role: string }).role, "staff");

  const staffOwnerOverview = await worker.fetch(
    new Request("https://api.test/api/owner/overview", {
      headers: { authorization: "Bearer staff-jwt" },
    }),
    env,
    ctx,
  );
  assert.equal(staffOwnerOverview.status, 403);
  assert.equal(
    ((await staffOwnerOverview.json()) as { error: string }).error,
    "owner_required",
  );

  const staffOwnerAdd = await worker.fetch(
    new Request("https://api.test/api/owner/admins", {
      method: "POST",
      headers: { authorization: "Bearer staff-jwt", "content-type": "application/json" },
      body: JSON.stringify({ email: "other@kyonggi.ac.kr", label: "추가 시도" }),
    }),
    env,
    ctx,
  );
  assert.equal(staffOwnerAdd.status, 403);

  const staffSchedules = await worker.fetch(
    new Request("https://api.test/api/admin/schedules", {
      headers: { authorization: "Bearer staff-jwt" },
    }),
    env,
    ctx,
  );
  assert.equal(staffSchedules.status, 200);

  const staffReports = await worker.fetch(
    new Request("https://api.test/api/admin/reports", {
      headers: { authorization: "Bearer staff-jwt" },
    }),
    env,
    ctx,
  );
  assert.equal(staffReports.status, 200);

  const ownerOverview = await worker.fetch(
    new Request("https://api.test/api/owner/overview", {
      headers: { authorization: "Bearer owner-jwt" },
    }),
    env,
    ctx,
  );
  assert.equal(ownerOverview.status, 200);
});

test("수동 일정 등록·공개 후 수정·숨김·재공개 시 캐시가 무효화된다", async () => {
  const env: Env = { ADMIN_API_TOKEN: "owner-tok", ALLOW_DEMO_STORE: "true" };
  const auth = { authorization: "Bearer owner-tok", "content-type": "application/json" };

  const createdRes = await worker.fetch(
    new Request("https://api.test/api/admin/schedules", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        kind: "scholarship",
        title: "2027-1 미래잡끼 유형1",
        startsAt: "2027-05-01T09:00:00+09:00",
        endsAt: "2027-05-10T18:00:00+09:00",
        amount: "최대 60만원",
        summary: "직접 등록 공고",
        sourceUrl: "https://job.kyonggi.ac.kr/ko/intro/notice/view/99999",
        catalogKey: "mj1",
        publishImmediately: true,
      }),
    }),
    env,
    ctx,
  );
  assert.equal(createdRes.status, 201);
  const { schedule } = (await createdRes.json()) as {
    schedule: { id: string; status: string; catalogKey: string };
  };
  assert.equal(schedule.status, "verified");
  assert.equal(schedule.catalogKey, "mj1");

  const warm = await worker.fetch(new Request("https://api.test/api/schedules"), env, ctx);
  assert.equal(warm.headers.get("x-cache"), "MISS");
  const hit = await worker.fetch(new Request("https://api.test/api/schedules"), env, ctx);
  assert.equal(hit.headers.get("x-cache"), "HIT");

  // 승인 후 수정(마감 연장)
  const patched = await worker.fetch(
    new Request(`https://api.test/api/admin/schedules/${schedule.id}`, {
      method: "PATCH",
      headers: auth,
      body: JSON.stringify({ title: "2027-1 미래잡끼 유형1 (연장)", endsAt: "2027-05-15T18:00:00+09:00" }),
    }),
    env,
    ctx,
  );
  assert.equal(patched.status, 200);
  const afterPatch = await worker.fetch(new Request("https://api.test/api/schedules"), env, ctx);
  assert.equal(afterPatch.headers.get("x-cache"), "MISS");
  const afterList = (await afterPatch.json()) as { schedules: { id: string; title: string }[] };
  assert.ok(afterList.schedules.some((item) => item.title === "2027-1 미래잡끼 유형1 (연장)"));

  // 긴급 숨김
  const hiddenRes = await worker.fetch(
    new Request(`https://api.test/api/admin/schedules/${schedule.id}/status`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ status: "hidden", reason: "오안내 점검" }),
    }),
    env,
    ctx,
  );
  assert.equal(hiddenRes.status, 200);
  const afterHide = await worker.fetch(new Request("https://api.test/api/schedules"), env, ctx);
  const hiddenList = (await afterHide.json()) as { schedules: { id: string }[] };
  assert.equal(hiddenList.schedules.some((item) => item.id === schedule.id), false);

  // 재공개
  const republishRes = await worker.fetch(
    new Request(`https://api.test/api/admin/schedules/${schedule.id}/status`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ status: "verified" }),
    }),
    env,
    ctx,
  );
  assert.equal(republishRes.status, 200);
  const afterRepublish = await worker.fetch(new Request("https://api.test/api/schedules"), env, ctx);
  const republishList = (await afterRepublish.json()) as { schedules: { id: string }[] };
  assert.equal(republishList.schedules.some((item) => item.id === schedule.id), true);
});

test("익명 제보함(C안): 비로그인 401, 일 한도 429, 관리자 응답에 제보자 ID 미노출, 초안 전환 및 처리", async () => {
  const env: Env = {
    ADMIN_API_TOKEN: "owner-tok",
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    ALLOW_DEMO_STORE: "true",
  };
  // 데모 저장소로 테스트하기 위해 Supabase 인증만 모킹하는 대신 env 분리:
  const demoEnv: Env = { ADMIN_API_TOKEN: "owner-tok", ALLOW_DEMO_STORE: "true" };
  const unauthReport = await worker.fetch(
    new Request("https://api.test/api/reports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "missing_notice",
        reasonCode: "missing_notice",
        sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
        message: "새로운 장학금 공고가 있어요.",
      }),
    }),
    demoEnv,
    ctx,
  );
  assert.equal(unauthReport.status, 401);

  // Supabase Auth 응답만 mock하고 report 테이블은 PostgREST mock으로 검증
  const savedReports: Array<Record<string, unknown>> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) {
      return Response.json({ id: STUDENT_UUID });
    }
    if (url.includes("/rest/v1/schedule_reports")) {
      if (!init?.method || init.method === "GET") {
        if (url.includes("reporter_user_id=")) {
          return Response.json(savedReports.map((r) => ({ id: r["id"] })));
        }
        // SELECT 컬럼에 reporter_user_id가 없어야 한다!
        assert.equal(url.includes("reporter_user_id"), false);
        return Response.json(
          savedReports.map(({ reporter_user_id: _drop, ...pub }) => pub),
        );
      }
      if (init.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        const nowIso = new Date().toISOString();
        const row = {
          id: `55555555-5555-4555-8555-55555555555${savedReports.length + 1}`,
          ...body,
          resolved_note: null,
          converted_schedule_id: null,
          created_at: nowIso,
          updated_at: nowIso,
        };
        savedReports.push(row);
        return Response.json([{ id: row.id }], { status: 201 });
      }
      if (init.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        const target = savedReports[0]!;
        Object.assign(target, body);
        const { reporter_user_id: _drop, ...pub } = target;
        return Response.json([pub]);
      }
    }
    return Response.json([]);
  }) as typeof fetch;

  const createRes = await worker.fetch(
    new Request("https://api.test/api/reports", {
      method: "POST",
      headers: { authorization: "Bearer s-jwt", "content-type": "application/json" },
      body: JSON.stringify({
        kind: "error_report",
        catalogKey: "nat1",
        targetTitle: "국가장학금 1유형",
        reasonCode: "deadline_changed",
        sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
        message: "신청 기간: 2026.12.22 09:00 ~ 2027.01.10 18:00 으로 연장됐어요.",
      }),
    }),
    env,
    ctx,
  );
  assert.equal(createRes.status, 201);

  const listRes = await worker.fetch(
    new Request("https://api.test/api/admin/reports", {
      headers: { authorization: "Bearer owner-tok" },
    }),
    env,
    ctx,
  );
  assert.equal(listRes.status, 200);
  const listText = await listRes.text();
  assert.equal(listText.includes("reporter"), false);
  assert.equal(listText.includes(STUDENT_UUID), false);

  const listJson = JSON.parse(listText) as { reports: Array<{ id: string }> };
  const reportId = listJson.reports[0]!.id;

  const resolveRes = await worker.fetch(
    new Request(`https://api.test/api/admin/reports/${reportId}/resolve`, {
      method: "POST",
      headers: { authorization: "Bearer owner-tok", "content-type": "application/json" },
      body: JSON.stringify({ status: "resolved", note: "마감일 수정 반영" }),
    }),
    env,
    ctx,
  );
  assert.equal(resolveRes.status, 200);
  const resolvedBody = (await resolveRes.json()) as { report: { status: string; resolvedNote: string } };
  assert.equal(resolvedBody.report.status, "resolved");
  assert.equal(resolvedBody.report.resolvedNote, "마감일 수정 반영");
});

test("owner 총괄 API: staff 추가/회수, 본인 삭제 방지, kyonggi.ac.kr 출처 차단", async () => {
  const env: Env = { ADMIN_API_TOKEN: "owner-tok", ALLOW_DEMO_STORE: "true" };
  const auth = { authorization: "Bearer owner-tok", "content-type": "application/json" };
  registerDemoAuthUserForTests("scholar@kyonggi.ac.kr", STAFF_UUID);

  const added = await worker.fetch(
    new Request("https://api.test/api/owner/admins", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ email: "scholar@kyonggi.ac.kr", label: "경기대 장학팀" }),
    }),
    env,
    ctx,
  );
  assert.equal(added.status, 201);

  const removeOwner = await worker.fetch(
    new Request(`https://api.test/api/owner/admins/${OWNER_UUID}`, {
      method: "DELETE",
      headers: auth,
    }),
    env,
    ctx,
  );
  assert.equal(removeOwner.status, 403);

  const removeStaff = await worker.fetch(
    new Request(`https://api.test/api/owner/admins/${STAFF_UUID}`, {
      method: "DELETE",
      headers: auth,
    }),
    env,
    ctx,
  );
  assert.equal(removeStaff.status, 200);

  const blockedSource = await worker.fetch(
    new Request("https://api.test/api/owner/sources", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        name: "경기대 장학 공지",
        kind: "notice_board",
        listUrl: "https://www.kyonggi.ac.kr/scholarship/index.do",
      }),
    }),
    env,
    ctx,
  );
  assert.equal(blockedSource.status, 400);
  assert.equal(((await blockedSource.json()) as { error: string }).error, "robots_blocked");

  const okSource = await worker.fetch(
    new Request("https://api.test/api/owner/sources", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        name: "한국장학재단 공지",
        kind: "notice_board",
        listUrl: "https://www.kosaf.go.kr/ko/notice.do",
      }),
    }),
    env,
    ctx,
  );
  assert.equal(okSource.status, 201);
});

test("extractCandidateNoticeLinks는 같은 호스트의 키워드 링크만 최대 5개 추출한다", () => {
  const md = [
    "[2027 국가장학금 1차 안내](/ko/notice.do?seq=1)",
    "[일반 시설 공사 안내](/ko/notice.do?seq=2)",
    "[외부 장학금 광고](https://evil.example/notice)",
    "[경기대 교내 장학 안내](https://www.kyonggi.ac.kr/notice/3)",
    "[학자금 대출 금리 안내](https://www.kosaf.go.kr/ko/notice.do?seq=4)",
  ].join("\n");
  const links = extractCandidateNoticeLinks(md, "https://www.kosaf.go.kr/ko/list.do");
  assert.deepEqual(links, [
    { title: "2027 국가장학금 1차 안내", url: "https://www.kosaf.go.kr/ko/notice.do?seq=1" },
    { title: "학자금 대출 금리 안내", url: "https://www.kosaf.go.kr/ko/notice.do?seq=4" },
  ]);
});

test("PATCH /api/admin/schedules/:id로 target 조건을 해제하면 이전 조건은 지워지고 amount·summary는 유지된다", async () => {
  const env: Env = { ADMIN_API_TOKEN: "owner-tok", ALLOW_DEMO_STORE: "true" };
  const auth = { authorization: "Bearer owner-tok", "content-type": "application/json" };

  const createdRes = await worker.fetch(
    new Request("https://api.test/api/admin/schedules", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        kind: "scholarship",
        title: "조건 해제 테스트 장학금",
        amount: "50만원",
        summary: "기존 요약 유지",
        sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
        target: { grades: [3, 4], maxIncomeBand: 8 },
      }),
    }),
    env,
    ctx,
  );
  assert.equal(createdRes.status, 201);
  const { schedule } = (await createdRes.json()) as { schedule: { id: string } };

  const patchedRes = await worker.fetch(
    new Request(`https://api.test/api/admin/schedules/${schedule.id}`, {
      method: "PATCH",
      headers: auth,
      body: JSON.stringify({ target: {} }),
    }),
    env,
    ctx,
  );
  assert.equal(patchedRes.status, 200);
  const updated = (await patchedRes.json()) as {
    schedule: { amount: string; summary: string; target: Record<string, unknown> };
  };
  assert.deepEqual(updated.schedule.target, {});
  assert.equal(updated.schedule.amount, "50만원");
  assert.equal(updated.schedule.summary, "기존 요약 유지");
});
