import assert from "node:assert/strict";
import { test } from "node:test";

import {
  AI_NOTICE_DRAFT_JSON_SCHEMA,
  aiNoticeDraftSchema,
  aiNoticeTargetSchema,
  isValidKstIso,
  quoteAppearsInSource,
  readGeminiAnswerText,
} from "./ai-extraction.ts";

const validDraft = {
  kind: "scholarship",
  title: "미래역량 장학금",
  startsAt: "2026-12-22T09:00:00+09:00",
  endsAt: "2027-01-05T17:00+09:00",
  amount: "최대 100만원",
  eligibility: ["2~4학년 재학생"],
  requiredDocuments: [],
  howToApply: null,
  summary: "2~4학년 대상이에요.",
  evidenceQuote: "신청 기간: 2026.12.22 ~ 2027.01.05",
  target: {
    grades: [2, 3, 4],
    minSemester: null,
    maxSemester: null,
    majors: [],
    fields: [],
    requiresParttimeJob: null,
    maxIncomeBand: null,
    minGpa: null,
    gpaScale: null,
    minCredits: null,
    regions: [],
    needAny: [],
    note: null,
  },
};

test("JSON Schema 필드 목록이 zod 스키마와 같다", () => {
  assert.deepEqual(
    [...AI_NOTICE_DRAFT_JSON_SCHEMA.required].sort(),
    Object.keys(aiNoticeDraftSchema.shape).sort(),
  );
  assert.deepEqual(
    [...AI_NOTICE_DRAFT_JSON_SCHEMA.required].sort(),
    Object.keys(AI_NOTICE_DRAFT_JSON_SCHEMA.properties).sort(),
  );
  assert.deepEqual(
    [...AI_NOTICE_DRAFT_JSON_SCHEMA.properties.target.required].sort(),
    Object.keys(aiNoticeTargetSchema.shape).sort(),
  );
});

test("올바른 초안은 통과한다", () => {
  assert.equal(aiNoticeDraftSchema.safeParse(validDraft).success, true);
  assert.equal(
    aiNoticeDraftSchema.safeParse({
      ...validDraft,
      target: {
        ...validDraft.target,
        minGpa: 3.5,
        gpaScale: "4.5",
        minCredits: 12,
        regions: ["경기", "수원"],
        needAny: ["basic", "singleParent"],
      },
    }).success,
    true,
  );
  assert.equal(
    aiNoticeDraftSchema.safeParse({
      ...validDraft,
      target: { ...validDraft.target, gpaScale: "5.0" },
    }).success,
    false,
  );
});

test("한국 시간 오프셋이 없거나 달력에 없는 날짜는 거부한다", () => {
  assert.equal(isValidKstIso("2027-01-05T17:00:00+09:00"), true);
  assert.equal(isValidKstIso("2027-01-05T17:00:00Z"), false);
  assert.equal(isValidKstIso("2027-02-30T09:00:00+09:00"), false);
  assert.equal(isValidKstIso("2027년 1월 5일"), false);
  assert.equal(
    aiNoticeDraftSchema.safeParse({ ...validDraft, endsAt: "2027-01-05" }).success,
    false,
  );
});

test("마감이 시작보다 빠르면 거부한다", () => {
  const result = aiNoticeDraftSchema.safeParse({
    ...validDraft,
    startsAt: "2027-01-05T17:00:00+09:00",
    endsAt: "2026-12-22T09:00:00+09:00",
  });
  assert.equal(result.success, false);
});

test("빈 문자열·없는 종류·범위 밖 소득구간은 거부한다", () => {
  assert.equal(aiNoticeDraftSchema.safeParse({ ...validDraft, amount: "" }).success, false);
  assert.equal(aiNoticeDraftSchema.safeParse({ ...validDraft, kind: "lottery" }).success, false);
  assert.equal(
    aiNoticeDraftSchema.safeParse({
      ...validDraft,
      target: { ...validDraft.target, maxIncomeBand: 11 },
    }).success,
    false,
  );
});

test("응답에서 생각 파트를 빼고 답 텍스트만 꺼낸다", () => {
  assert.equal(
    readGeminiAnswerText({
      candidates: [{ content: { parts: [{ text: "생각", thought: true }, { text: '{"a":1}' }] } }],
    }),
    '{"a":1}',
  );
  assert.equal(readGeminiAnswerText({ candidates: [] }), null);
});

test("근거 문장은 공백 차이를 무시하고 원문에 있어야 한다", () => {
  const source = "신청 기간:\n2026.12.22 ~  2027.01.05";
  assert.equal(quoteAppearsInSource("신청 기간: 2026.12.22 ~ 2027.01.05", source), true);
  assert.equal(quoteAppearsInSource("마감: 2027.02.01", source), false);
  assert.equal(quoteAppearsInSource("   ", source), false);
});
