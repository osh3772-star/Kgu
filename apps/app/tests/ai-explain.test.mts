import assert from "node:assert/strict";
import { test } from "node:test";

import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import { parseExplanation, requestExplanation, toExplainRequest } from "../src/lib/ai-explain.ts";
import { DEFAULT_PROFILE, evaluateScholarship, type Scholarship } from "../src/lib/manager-engine.ts";

const scholarship = SCHOLARSHIP_CATALOG[0] as Scholarship;
const evaluation = evaluateScholarship(scholarship, {
  ...DEFAULT_PROFILE,
  major: "컴퓨터공학부",
  year: "3",
  semesters: "5",
  gpa: "3.8",
  bracket: "4",
});

test("요청 본문에는 장학금 정보와 판정 문장만 담고, 길이를 줄인다", () => {
  const body = toExplainRequest({
    ...evaluation,
    scholarship: { ...scholarship, desc: "가".repeat(2000), sourceUrl: "javascript:alert(1)" },
  });
  assert.equal(body.scholarship.name, scholarship.name);
  assert.ok(body.scholarship.desc.length <= 1200);
  assert.equal(body.scholarship.sourceUrl, null);
  assert.ok(body.checks.every((check) => check.text.length > 0 && check.text.length <= 300));
  assert.equal(Object.hasOwn(body, "profile"), false);
  assert.ok(!JSON.stringify(body).includes("\"link\""));
});

test("응답 형식이 맞을 때만 설명으로 받는다", () => {
  const good = { status: "ok", model: "gemini-helium", explanation: { summary: "요약", steps: ["하나"], caution: null } };
  assert.deepEqual(parseExplanation(good), {
    model: "gemini-helium",
    explanation: { summary: "요약", steps: ["하나"], caution: null },
  });
  assert.equal(parseExplanation({ ...good, explanation: { summary: "", steps: ["하나"], caution: null } }), null);
  assert.equal(parseExplanation({ ...good, explanation: { summary: "요약", steps: [], caution: null } }), null);
  assert.equal(parseExplanation({ ...good, explanation: { summary: "요약", steps: [3], caution: null } }), null);
  assert.equal(parseExplanation({ status: "error" }), null);
});

test("로그인 토큰이 없으면 부르지 않고 로그인 안내, 401이면 로그인 안내", async () => {
  let called = 0;
  const fetchFn = (async () => {
    called += 1;
    return Response.json({ status: "error", error: "login_required", message: "x" }, { status: 401 });
  }) as typeof fetch;
  assert.deepEqual(await requestExplanation(evaluation, { apiBase: "https://api.test", accessToken: null, fetchFn }), {
    status: "login",
  });
  assert.equal(called, 0);
  assert.deepEqual(await requestExplanation(evaluation, { apiBase: "https://api.test", accessToken: "t", fetchFn }), {
    status: "login",
  });
});

test("성공하면 토큰을 헤더로 보내고 설명을 돌려준다", async () => {
  const seen: { url: string; auth: string | null }[] = [];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(input), auth: new Headers(init?.headers).get("authorization") });
    return Response.json({
      status: "ok",
      model: "gemini-helium",
      explanation: { summary: "신청할 수 있어요.", steps: ["서류 준비"], caution: "원문 확인" },
    });
  }) as typeof fetch;
  const outcome = await requestExplanation(evaluation, { apiBase: "https://api.test/", accessToken: "tok", fetchFn });
  assert.equal(outcome.status, "ok");
  assert.deepEqual(seen, [{ url: "https://api.test/api/explain", auth: "Bearer tok" }]);
});
