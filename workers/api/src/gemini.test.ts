import assert from "node:assert/strict";
import { test } from "node:test";

import { extractWithGeminiOrFallback } from "./extract.ts";
import {
  DEFAULT_AI_FALLBACK_MODEL_ID,
  DEFAULT_AI_MODEL_ID,
  extractNoticeWithGemini,
  readGeminiConfig,
  type GeminiConfig,
} from "./gemini.ts";

const SOURCE_URL = "https://www.kosaf.go.kr/ko/notice.do?mode=view&seqNo=1";
const RAW_TEXT = [
  "2027학년도 1학기 희망사다리 장학금 신청 안내",
  "신청 기간: 2026.12.22(화) 09:00 ~ 2027.01.05(화) 17:00",
  "대상: 2~4학년 재학생, 학자금 지원구간 8구간 이하",
  "제출 서류: 재학증명서, 성적증명서",
  "신청 방법: 한국장학재단 홈페이지",
].join("\n");

const goodDraft = {
  kind: "scholarship",
  title: "희망사다리 장학금 신청",
  startsAt: "2026-12-22T09:00:00+09:00",
  endsAt: "2027-01-05T17:00:00+09:00",
  amount: null,
  eligibility: ["2~4학년 재학생", "학자금 지원구간 8구간 이하"],
  requiredDocuments: ["재학증명서", "성적증명서"],
  howToApply: "한국장학재단 홈페이지",
  summary: "2~4학년 재학생 대상 장학금이에요. 1월 5일 17시까지 신청해요.",
  evidenceQuote: "신청 기간: 2026.12.22(화) 09:00 ~ 2027.01.05(화) 17:00",
  target: {
    grades: [2, 3, 4],
    minSemester: null,
    maxSemester: null,
    majors: [],
    fields: [],
    requiresParttimeJob: null,
    maxIncomeBand: 8,
    minGpa: null,
    gpaScale: null,
    minCredits: null,
    regions: [],
    needAny: [],
    note: null,
  },
};

function geminiReply(answer: unknown): Response {
  return Response.json({
    candidates: [
      {
        content: {
          parts: [
            { text: "생각 중...", thought: true },
            { text: typeof answer === "string" ? answer : JSON.stringify(answer) },
          ],
        },
        finishReason: "STOP",
      },
    ],
  });
}

type Call = { url: string; headers: Headers; body: Record<string, unknown> };

/** 순서대로 응답을 돌려주는 가짜 fetch. 실제 네트워크는 쓰지 않는다. */
function scriptedFetch(responses: Array<() => Response>): {
  fetchFn: typeof fetch;
  calls: Call[];
} {
  const calls: Call[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push({
      url,
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    });
    const next = responses[calls.length - 1];
    assert.ok(next, `예상보다 많이 호출됨(${calls.length}번째)`);
    return next();
  };
  return { fetchFn, calls };
}

const config: GeminiConfig = {
  apiKey: "fake-key-for-unit-test",
  modelId: "primary-model",
  fallbackModelId: "stronger-model",
};
const input = { sourceUrl: SOURCE_URL, rawText: RAW_TEXT };

test("키가 없으면 설정은 null이고 AI 단계를 건너뛴다", async () => {
  assert.equal(readGeminiConfig({}), null);
  assert.equal(readGeminiConfig({ AI_API_KEY: "   " }), null);

  const { fetchFn, calls } = scriptedFetch([]);
  const result = await extractWithGeminiOrFallback(input, { fetchImpl: fetchFn });
  assert.equal(result.engine, "demo-fallback");
  assert.equal(calls.length, 0);
  assert.equal(result.draft.sourceUrl, SOURCE_URL);
});

test("모델 기본값은 모두 Gemini 4 Hydrogen(gemini-4-hydrogen)이고, 상위 모델 없이 기본 모델만 다시 시도한다", () => {
  assert.equal(DEFAULT_AI_MODEL_ID, "gemini-4-hydrogen");
  assert.equal(DEFAULT_AI_FALLBACK_MODEL_ID, "gemini-4-hydrogen");
  assert.deepEqual(readGeminiConfig({ AI_API_KEY: "k" }), {
    apiKey: "k",
    modelId: "gemini-4-hydrogen",
    fallbackModelId: null,
  });
  // 상위 모델을 따로 넣으면 그 모델로 한 번 더 시도한다.
  assert.deepEqual(readGeminiConfig({ AI_API_KEY: "k", AI_FALLBACK_MODEL_ID: "other-model" }), {
    apiKey: "k",
    modelId: "gemini-4-hydrogen",
    fallbackModelId: "other-model",
  });
  assert.deepEqual(
    readGeminiConfig({ AI_API_KEY: "k", AI_MODEL_ID: "gemini-3.8-flash", AI_FALLBACK_MODEL_ID: "none" }),
    { apiKey: "k", modelId: "gemini-3.8-flash", fallbackModelId: null },
  );
  // 상위 모델이 기본 모델과 같으면 넘기지 않는다.
  assert.equal(
    readGeminiConfig({ AI_API_KEY: "k", AI_MODEL_ID: "m", AI_FALLBACK_MODEL_ID: "m" })?.fallbackModelId,
    null,
  );
});

test("첫 답이 맞으면 한 번만 부르고, 키는 헤더로·스키마는 구조화 출력으로 보낸다", async () => {
  const { fetchFn, calls } = scriptedFetch([() => geminiReply(goodDraft)]);
  const result = await extractNoticeWithGemini(input, config, fetchFn);

  assert.equal(result.status, "ok");
  assert.equal(calls.length, 1);
  const call = calls[0];
  assert.ok(call);
  assert.match(call.url, /\/models\/primary-model:generateContent$/);
  assert.ok(!call.url.includes("fake-key"), "키가 주소에 들어가면 안 된다");
  assert.equal(call.headers.get("x-goog-api-key"), "fake-key-for-unit-test");
  const generationConfig = call.body["generationConfig"] as {
    responseFormat: { text: { mimeType: string; schema: { required: string[] } } };
  };
  assert.equal(generationConfig.responseFormat.text.mimeType, "APPLICATION_JSON");
  assert.ok(generationConfig.responseFormat.text.schema.required.includes("requiredDocuments"));
  if (result.status === "ok") {
    assert.equal(result.sourceUrl, SOURCE_URL);
    assert.deepEqual(result.draft.requiredDocuments, ["재학증명서", "성적증명서"]);
  }
});

test("형식이 틀리면 고칠 점을 알려 주고 다시 시킨다", async () => {
  const { fetchFn, calls } = scriptedFetch([
    () => geminiReply({ ...goodDraft, endsAt: "2027년 1월 5일" }),
    () => geminiReply(goodDraft),
  ]);
  const result = await extractNoticeWithGemini(input, config, fetchFn);

  assert.equal(result.status, "ok");
  assert.equal(calls.length, 2);
  assert.equal(result.attempts[0]?.ok, false);
  const retryPrompt = JSON.stringify(calls[1]?.body);
  assert.match(retryPrompt, /형식 검사에 실패/);
  assert.match(retryPrompt, /endsAt/);
});

test("원문에 없는 근거 문장을 지어내면 실패로 보고 다시 시킨다", async () => {
  const { fetchFn, calls } = scriptedFetch([
    () => geminiReply({ ...goodDraft, evidenceQuote: "마감: 2027년 2월 1일" }),
    () => geminiReply(goodDraft),
  ]);
  const result = await extractNoticeWithGemini(input, config, fetchFn);
  assert.equal(result.status, "ok");
  assert.equal(calls.length, 2);
});

test("기본 모델이 두 번 실패하면 상위 모델로 한 번 넘긴다", async () => {
  const { fetchFn, calls } = scriptedFetch([
    () => geminiReply("이건 JSON이 아님"),
    () => new Response("busy", { status: 503 }),
    () => geminiReply(goodDraft),
  ]);
  const result = await extractNoticeWithGemini(input, config, fetchFn);

  assert.equal(result.status, "ok");
  assert.deepEqual(
    calls.map((call) => call.url.split("/models/")[1]),
    ["primary-model:generateContent", "primary-model:generateContent", "stronger-model:generateContent"],
  );
  if (result.status === "ok") {
    assert.equal(result.model, "stronger-model");
  }
});

test("상위 모델까지 실패하면 사람 확인 필요로 돌려주고 원문 링크는 남긴다", async () => {
  const bad = () => geminiReply({ ...goodDraft, kind: "lottery" });
  const { fetchFn, calls } = scriptedFetch([bad, bad, bad]);
  const result = await extractWithGeminiOrFallback(input, {
    apiKey: "fake-key-for-unit-test",
    modelId: "primary-model",
    fallbackModelId: "stronger-model",
    fetchImpl: fetchFn,
  });

  assert.equal(calls.length, 3);
  assert.equal(result.engine, "needs_review");
  assert.equal(result.model, null);
  assert.equal(result.draft.sourceUrl, SOURCE_URL);
  assert.match(result.draft.confidenceNote, /사람 확인 필요/);
  assert.equal(result.attempts.length, 3);
});

test("키가 거부되면(401) 더 부르지 않고 바로 사람 확인 필요로 넘긴다", async () => {
  const { fetchFn, calls } = scriptedFetch([() => new Response("no", { status: 401 })]);
  const result = await extractNoticeWithGemini(input, config, fetchFn);
  assert.equal(result.status, "needs_review");
  assert.equal(calls.length, 1);
  if (result.status === "needs_review") {
    assert.match(result.reason, /auth/);
    assert.ok(!result.reason.includes("fake-key"));
  }
});

test("네트워크 오류도 예외를 던지지 않고 재시도한다", async () => {
  const { fetchFn, calls } = scriptedFetch([
    () => {
      throw new TypeError("network down");
    },
    () => geminiReply(goodDraft),
  ]);
  const result = await extractNoticeWithGemini(input, config, fetchFn);
  assert.equal(result.status, "ok");
  assert.equal(calls.length, 2);
});

test("성공한 AI 초안은 앱 초안 모양으로 바뀌고 null 조건은 빠진다", async () => {
  const { fetchFn } = scriptedFetch([() => geminiReply(goodDraft)]);
  const result = await extractWithGeminiOrFallback(input, {
    apiKey: "fake-key-for-unit-test",
    fetchImpl: fetchFn,
  });
  assert.equal(result.engine, "gemini");
  assert.equal(result.model, "gemini-4-hydrogen");
  assert.deepEqual(result.draft.target, { grades: [2, 3, 4], maxIncomeBand: 8 });
  assert.deepEqual(result.draft.requiredDocuments, ["재학증명서", "성적증명서"]);
  assert.equal(result.draft.sourceUrl, SOURCE_URL);
  assert.match(result.draft.confidenceNote, /관리자 원문 대조/);
});

test("AI 초안의 평점·이수학점·거주지·자격 필드가 target으로 옮겨진다", async () => {
  const richDraft = {
    ...goodDraft,
    target: {
      ...goodDraft.target,
      minGpa: 3.5,
      gpaScale: "4.5",
      minCredits: 12,
      regions: ["경기", " 수원 ", "경기"],
      needAny: ["basic", "singleParent", "basic"],
    },
  };
  const { fetchFn } = scriptedFetch([() => geminiReply(richDraft)]);
  const result = await extractWithGeminiOrFallback({ ...input, rawText: `${RAW_TEXT}\n평점 3.5/4.5 이상, 12학점 이상 이수, 경기·수원 거주자` }, {
    apiKey: "fake-key-for-unit-test",
    fetchImpl: fetchFn,
  });
  assert.equal(result.engine, "gemini");
  assert.deepEqual(result.draft.target, {
    grades: [2, 3, 4],
    maxIncomeBand: 8,
    minGpa: 3.5,
    gpaScale: "4.5",
    minCredits: 12,
    regions: ["경기", "수원"],
    needAny: ["basic", "singleParent"],
  });
});
