import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  extractHeuristically,
  extractWithGeminiOrFallback,
  parseTargetGrades,
} from "./extract.ts";
import worker, { resetDemoStoreForTests, type Env } from "./index.ts";

const env: Env = {};
const ADMIN_TOKEN = "test-admin-token";
const adminEnv: Env = { ADMIN_API_TOKEN: ADMIN_TOKEN };
const ADMIN_AUTH = { authorization: `Bearer ${ADMIN_TOKEN}` };
const ctx = {} as ExecutionContext;

function expectCommonHeaders(response: Response): void {
  assert.equal(
    response.headers.get("content-type"),
    "application/json; charset=utf-8",
  );
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(
    response.headers.get("permissions-policy"),
    "camera=(), geolocation=(), microphone=()",
  );
}

test("GET /health는 200과 서비스 상태를 돌려준다", async () => {
  const response = await worker.fetch(
    new Request("https://api.test/health"),
    env,
    ctx,
  );

  assert.equal(response.status, 200);
  expectCommonHeaders(response);
  assert.equal(response.headers.get("allow"), null);
  assert.deepEqual(await response.json(), { status: "ok", service: "kgu-api" });
});

test("GET /health?check=1도 같은 경로로 처리한다", async () => {
  const response = await worker.fetch(
    new Request("https://api.test/health?check=1"),
    env,
    ctx,
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok", service: "kgu-api" });
});

test("POST /health는 405와 Allow: GET을 돌려준다", async () => {
  const response = await worker.fetch(
    new Request("https://api.test/health", { method: "POST" }),
    env,
    ctx,
  );

  assert.equal(response.status, 405);
  expectCommonHeaders(response);
  assert.equal(response.headers.get("allow"), "GET");
  assert.deepEqual(await response.json(), { error: "method_not_allowed" });
});

test("PUT·DELETE /health도 405로 막는다", async () => {
  for (const method of ["PUT", "DELETE", "PATCH"]) {
    const response = await worker.fetch(
      new Request("https://api.test/health", { method }),
      env,
      ctx,
    );
    assert.equal(response.status, 405, method);
    assert.equal(response.headers.get("allow"), "GET", method);
  }
});

test("모르는 경로는 404를 돌려준다", async () => {
  const response = await worker.fetch(
    new Request("https://api.test/nope"),
    env,
    ctx,
  );

  assert.equal(response.status, 404);
  expectCommonHeaders(response);
  assert.deepEqual(await response.json(), { error: "not_found" });
});

test("빈 scheduled()는 예외 없이 끝난다", async () => {
  const controller = {
    scheduledTime: 0,
    cron: "0 22 * * *",
    noRetry: () => {},
  } as ScheduledController;
  await assert.doesNotReject(() => worker.scheduled(controller, env, ctx));
});

test("wrangler.jsonc 크론은 0 22 * * * (07:00 KST)다", () => {
  const configPath = join(
    dirname(fileURLToPath(import.meta.url)),
    "../wrangler.jsonc",
  );
  const raw = readFileSync(configPath, "utf8");
  assert.match(raw, /"main"\s*:\s*"src\/index\.ts"/);
  assert.match(raw, /"crons"\s*:\s*\[\s*"0 22 \* \* \*"\s*\]/);
});

test("POST /api/extract는 원문 URL이 없으면 400을 돌려준다", async () => {
  resetDemoStoreForTests();
  const response = await worker.fetch(
    new Request("https://api.test/api/extract", {
      method: "POST",
      headers: { "content-type": "application/json", ...ADMIN_AUTH },
      body: JSON.stringify({ rawText: "짧은 공지 테스트입니다." }),
    }),
    adminEnv,
    ctx,
  );

  assert.equal(response.status, 400);
  expectCommonHeaders(response);
});

test("POST /api/extract는 draft를 만들고 승인 전에는 /api/schedules에 노출하지 않는다", async () => {
  resetDemoStoreForTests();

  const beforeRes = await worker.fetch(
    new Request("https://api.test/api/schedules"),
    env,
    ctx,
  );
  const beforeData = (await beforeRes.json()) as { count: number };

  const extractRes = await worker.fetch(
    new Request("https://api.test/api/extract", {
      method: "POST",
      headers: { "content-type": "application/json", ...ADMIN_AUTH },
      body: JSON.stringify({
        title: "2027-1 경기대 성적향상 장학금",
        sourceUrl: "https://www.kyonggi.ac.kr/scholarship/index.do",
        rawText:
          "신청 기간: 2026.12.22 09:00 ~ 2027.01.05 17:00\n2학년, 3학년 재학생 중 소득분위 8구간 이하 최대 100만원 지급",
      }),
    }),
    adminEnv,
    ctx,
  );

  assert.equal(extractRes.status, 200);
  const extracted = (await extractRes.json()) as {
    engine: string;
    draft: { id: string; status: string; startsAt: string | null };
  };
  assert.equal(extracted.engine, "demo-fallback");
  assert.equal(extracted.draft.status, "draft");
  assert.equal(extracted.draft.startsAt, "2026-12-22T09:00:00+09:00");

  // 승인 전 학생 캘린더에는 그대로여야 한다
  const midRes = await worker.fetch(
    new Request("https://api.test/api/schedules"),
    env,
    ctx,
  );
  const midData = (await midRes.json()) as { count: number };
  assert.equal(midData.count, beforeData.count);

  // 관리자 승인
  const approveRes = await worker.fetch(
    new Request(
      `https://api.test/api/admin/drafts/${extracted.draft.id}/approve`,
      { method: "POST", headers: ADMIN_AUTH },
    ),
    adminEnv,
    ctx,
  );
  assert.equal(approveRes.status, 200);

  // 승인 후 학생 캘린더에 1건 늘어난다
  const afterRes = await worker.fetch(
    new Request("https://api.test/api/schedules"),
    env,
    ctx,
  );
  const afterData = (await afterRes.json()) as { count: number };
  assert.equal(afterData.count, beforeData.count + 1);
});

test("Gemini API 키가 있으면 응답 JSON을 파싱해 gemini 엔진으로 반환한다", async () => {
  const mockFetch: typeof fetch = async () =>
    Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  kind: "scholarship",
                  title: "경기대 미래역량 장학금",
                  startsAt: "2026-12-22T09:00:00+09:00",
                  endsAt: "2027-01-05T17:00:00+09:00",
                  amount: "최대 100만원",
                  summary: "2~4학년 소득분위 8구간 이하 재학생 대상 장학금이에요.",
                  evidenceQuote: "신청 기간: 2026.12.22 09:00 ~ 2027.01.05 17:00",
                  target: { grades: [2, 3, 4], maxIncomeBand: 8 },
                  confidenceNote: "Gemini 추출 완료",
                }),
              },
            ],
          },
        },
      ],
    });

  const result = await extractWithGeminiOrFallback(
    {
      sourceUrl: "https://www.kyonggi.ac.kr/scholarship/index.do",
      rawText: "신청 기간: 2026.12.22 09:00 ~ 2027.01.05 17:00 최대 100만원",
    },
    { apiKey: "fake-key-for-unit-test", fetchImpl: mockFetch },
  );

  assert.equal(result.engine, "gemini");
  assert.equal(result.draft.title, "경기대 미래역량 장학금");
  assert.deepEqual(result.draft.target.grades, [2, 3, 4]);
});

test("관리자 키가 설정되지 않으면 관리자 API는 모두 503으로 막힌다", async () => {
  resetDemoStoreForTests();
  const requests = [
    new Request("https://api.test/api/extract", {
      method: "POST",
      headers: { "content-type": "application/json", ...ADMIN_AUTH },
      body: JSON.stringify({
        sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
        rawText: "신청 기간: 2026.12.22 09:00 ~ 2027.01.05 17:00",
      }),
    }),
    new Request("https://api.test/api/admin/drafts", { headers: ADMIN_AUTH }),
    new Request("https://api.test/api/admin/drafts/kosaf-national-2027-1/approve", {
      method: "POST",
      headers: ADMIN_AUTH,
    }),
  ];
  for (const request of requests) {
    const response = await worker.fetch(request, env, ctx);
    assert.equal(response.status, 503, request.url);
    expectCommonHeaders(response);
  }
});

test("관리자 키가 없거나 틀리면 관리자 API는 401이고 아무것도 바뀌지 않는다", async () => {
  resetDemoStoreForTests();
  const before = (await (
    await worker.fetch(new Request("https://api.test/api/schedules"), adminEnv, ctx)
  ).json()) as { count: number };

  for (const headers of [
    {},
    { authorization: "Bearer wrong-token" },
    { authorization: ADMIN_TOKEN },
  ] as Record<string, string>[]) {
    const extractRes = await worker.fetch(
      new Request("https://api.test/api/extract", {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({
          sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
          rawText: "신청 기간: 2026.12.22 09:00 ~ 2027.01.05 17:00",
        }),
      }),
      adminEnv,
      ctx,
    );
    assert.equal(extractRes.status, 401);
    assert.match(extractRes.headers.get("www-authenticate") ?? "", /^Bearer/);

    const draftsRes = await worker.fetch(
      new Request("https://api.test/api/admin/drafts", { headers }),
      adminEnv,
      ctx,
    );
    assert.equal(draftsRes.status, 401);

    const approveRes = await worker.fetch(
      new Request("https://api.test/api/admin/drafts/any-id/approve", {
        method: "POST",
        headers,
      }),
      adminEnv,
      ctx,
    );
    assert.equal(approveRes.status, 401);
  }

  const draftsRes = await worker.fetch(
    new Request("https://api.test/api/admin/drafts", { headers: ADMIN_AUTH }),
    adminEnv,
    ctx,
  );
  assert.equal(((await draftsRes.json()) as { count: number }).count, 0);
  const after = (await (
    await worker.fetch(new Request("https://api.test/api/schedules"), adminEnv, ctx)
  ).json()) as { count: number };
  assert.equal(after.count, before.count);
});

test("학년 범위·나열·이상 표기를 모두 학년 목록으로 읽는다", () => {
  assert.deepEqual(parseTargetGrades("대상: 1~4학년 재학생"), [1, 2, 3, 4]);
  assert.deepEqual(parseTargetGrades("1학년~3학년"), [1, 2, 3]);
  assert.deepEqual(parseTargetGrades("2-3학년"), [2, 3]);
  assert.deepEqual(parseTargetGrades("대상: 1·2학년"), [1, 2]);
  assert.deepEqual(parseTargetGrades("1, 2, 3학년"), [1, 2, 3]);
  assert.deepEqual(parseTargetGrades("2학년, 3학년 재학생"), [2, 3]);
  assert.deepEqual(parseTargetGrades("3학년 이상"), [3, 4]);
  assert.deepEqual(parseTargetGrades("4학년"), [4]);
  assert.equal(parseTargetGrades("2024학년도 2학기 장학금"), undefined);
  assert.equal(parseTargetGrades("재학생 전체"), undefined);
  assert.deepEqual(
    extractHeuristically({
      sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
      rawText: "2024학년도 장학금\n대상: 1~4학년 재학생\n신청기간 2027.1.5 ~ 1.9",
    }).target.grades,
    [1, 2, 3, 4],
  );
});

async function createDraft(): Promise<string> {
  const response = await worker.fetch(
    new Request("https://api.test/api/extract", {
      method: "POST",
      headers: { "content-type": "application/json", ...ADMIN_AUTH },
      body: JSON.stringify({
        title: "가상 장학금 공지",
        sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
        rawText: "신청 기간: 2027.01.02 09:00 ~ 2027.01.10 18:00\n3학년 재학생",
      }),
    }),
    adminEnv,
    ctx,
  );
  assert.equal(response.status, 200);
  const data = (await response.json()) as { draft: { id: string; sourceUrl: string } };
  assert.equal(data.draft.sourceUrl, "https://www.kosaf.go.kr/ko/notice.do");
  return data.draft.id;
}

test("반려는 사유가 있어야 하고, 반려된 초안은 학생에게도 검토 목록에도 안 보인다", async () => {
  resetDemoStoreForTests();
  const before = (await (
    await worker.fetch(new Request("https://api.test/api/schedules"), env, ctx)
  ).json()) as { count: number };
  const draftId = await createDraft();

  const noNote = await worker.fetch(
    new Request(`https://api.test/api/admin/drafts/${draftId}/reject`, {
      method: "POST",
      headers: { "content-type": "application/json", ...ADMIN_AUTH },
      body: JSON.stringify({ note: "   " }),
    }),
    adminEnv,
    ctx,
  );
  assert.equal(noNote.status, 400);

  const rejected = await worker.fetch(
    new Request(`https://api.test/api/admin/drafts/${draftId}/reject`, {
      method: "POST",
      headers: { "content-type": "application/json", ...ADMIN_AUTH },
      body: JSON.stringify({ note: "날짜가 원문과 달라요" }),
    }),
    adminEnv,
    ctx,
  );
  assert.equal(rejected.status, 200);
  const rejectedData = (await rejected.json()) as {
    schedule: { status: string; reviewNote: string };
  };
  assert.equal(rejectedData.schedule.status, "hidden");
  assert.equal(rejectedData.schedule.reviewNote, "날짜가 원문과 달라요");

  const drafts = (await (
    await worker.fetch(
      new Request("https://api.test/api/admin/drafts", { headers: ADMIN_AUTH }),
      adminEnv,
      ctx,
    )
  ).json()) as { count: number };
  assert.equal(drafts.count, 0);

  const after = (await (
    await worker.fetch(new Request("https://api.test/api/schedules"), env, ctx)
  ).json()) as { count: number };
  assert.equal(after.count, before.count);

  const approveRejected = await worker.fetch(
    new Request(`https://api.test/api/admin/drafts/${draftId}/approve`, {
      method: "POST",
      headers: ADMIN_AUTH,
    }),
    adminEnv,
    ctx,
  );
  assert.equal(approveRejected.status, 409);
});

test("이미 검토한 초안이나 처음부터 공개된 일정은 다시 승인·반려할 수 없다", async () => {
  resetDemoStoreForTests();
  const draftId = await createDraft();
  const first = await worker.fetch(
    new Request(`https://api.test/api/admin/drafts/${draftId}/approve`, {
      method: "POST",
      headers: ADMIN_AUTH,
    }),
    adminEnv,
    ctx,
  );
  assert.equal(first.status, 200);

  for (const [id, action] of [
    [draftId, "approve"],
    [draftId, "reject"],
    ["kosaf-national-2027-1", "reject"],
  ] as const) {
    const response = await worker.fetch(
      new Request(`https://api.test/api/admin/drafts/${id}/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...ADMIN_AUTH },
        body: JSON.stringify({ note: "다시 검토" }),
      }),
      adminEnv,
      ctx,
    );
    assert.equal(response.status, 409, `${id} ${action}`);
  }

  const missing = await worker.fetch(
    new Request("https://api.test/api/admin/drafts/nope/reject", {
      method: "POST",
      headers: { "content-type": "application/json", ...ADMIN_AUTH },
      body: JSON.stringify({ note: "없음" }),
    }),
    adminEnv,
    ctx,
  );
  assert.equal(missing.status, 404);

  const unauthorized = await worker.fetch(
    new Request(`https://api.test/api/admin/drafts/${draftId}/reject`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ note: "키 없음" }),
    }),
    adminEnv,
    ctx,
  );
  assert.equal(unauthorized.status, 401);
});
