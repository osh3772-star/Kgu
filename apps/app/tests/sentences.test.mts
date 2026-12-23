import assert from "node:assert/strict";
import { test } from "node:test";

import { DEMO_JOB_AI } from "../src/content/demo-job-ai.ts";
import { EASY_EXPLANATIONS } from "../src/content/easy-explanations.ts";
import { PRIVACY, TERMS } from "../src/content/legal.ts";
import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import { splitSentences, splitUnits } from "../src/lib/sentences.ts";

test("여러 문장으로 된 AI 요약을 문장마다 나눈다", () => {
  const parts = splitSentences(DEMO_JOB_AI.recommendation.overallSummary);
  assert.equal(parts.length, 3);
  assert.ok(parts.every((part) => part.endsWith("요.")));
});

test("날짜·점수·줄임말의 점에서는 나누지 않는다", () => {
  assert.deepEqual(splitSentences("마감은 2027. 1. 7. 18시예요. 평점은 3.85/4.5예요."), [
    "마감은 2027. 1. 7. 18시예요.",
    "평점은 3.85/4.5예요.",
  ]);
  assert.deepEqual(splitSentences("Cloudflare, Inc. 서버를 써요. 다른 곳은 없어요."), [
    "Cloudflare, Inc. 서버를 써요.",
    "다른 곳은 없어요.",
  ]);
});

test("괄호나 따옴표 안의 문장은 떼어 놓지 않는다", () => {
  assert.deepEqual(splitSentences("성적을 봐요(기초는 70점. 나머지는 80점) 확인해요. 끝이에요 정말로."), [
    "성적을 봐요(기초는 70점. 나머지는 80점) 확인해요.",
    "끝이에요 정말로.",
  ]);
  assert.deepEqual(splitSentences('"왜 지원했나요?" 같은 질문에 답해 봐요. 예시도 써요.'), [
    '"왜 지원했나요?" 같은 질문에 답해 봐요.',
    "예시도 써요.",
  ]);
  // 닫는 괄호가 없으면 뒤 문장까지 한 덩어리로 묶지 않는다
  assert.equal(splitSentences("괄호를 안 닫았어요(이렇게요. 그래도 나눠요.").length, 2);
});

test("짧은 대답은 다음 문장에 붙이고, 줄바꿈에서는 나눈다", () => {
  assert.deepEqual(splitSentences("네. 신청할 수 있어요. 서류를 준비해요."), ["네. 신청할 수 있어요.", "서류를 준비해요."]);
  assert.deepEqual(splitSentences("첫 줄\n\n둘째 줄"), ["첫 줄", "둘째 줄"]);
  assert.deepEqual(splitSentences("  "), []);
});

test("이어 붙인 항목은 기호를 앞에 남기고 나눈다", () => {
  assert.deepEqual(splitUnits("기초·차상위 등록금 전액 · 가구간 연 600만 / 셋째부터 전액"), [
    "기초·차상위 등록금 전액 ·",
    "가구간 연 600만 /",
    "셋째부터 전액",
  ]);
  assert.deepEqual(splitUnits("1차 2026-11-24 09:00 ~ 2027-01-07 18:00 (같이 신청)"), [
    "1차",
    "2026-11-24 09:00 ~",
    "2027-01-07 18:00",
    "(같이 신청)",
  ]);
  assert.deepEqual(splitUnits("100만원"), ["100만원"]);
});

test("화면에 쓰는 글을 나눠도 글자가 하나도 빠지거나 바뀌지 않는다", () => {
  const texts = [
    ...[PRIVACY, TERMS].flatMap((doc) => doc.sections.map((section) => section.body)),
    ...SCHOLARSHIP_CATALOG.flatMap((item) => [item.desc, item.amount, item.period]),
    ...Object.values(EASY_EXPLANATIONS).flatMap((item) => [item.summary, item.caution ?? ""]),
  ];
  const plain = (value: string): string => value.replace(/\s+/g, " ").trim();
  for (const text of texts) {
    assert.equal(splitSentences(text).join(" "), plain(text));
    assert.equal(splitUnits(text).join(" "), plain(text));
  }
});
