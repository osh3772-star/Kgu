import assert from "node:assert/strict";
import { test } from "node:test";

import { DEMO_JOB_AI } from "../src/content/demo-job-ai.ts";
import { EASY_EXPLANATIONS } from "../src/content/easy-explanations.ts";
import { PRIVACY, TERMS } from "../src/content/legal.ts";
import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import { cellText, courseText, periodText, plainNumerals, screenText, splitSentences, splitUnits } from "../src/lib/sentences.ts";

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

test("screenText는 붙여 쓴 가운뎃점을 앞 글자와 묶어 줄이 점으로 시작하지 않게 한다", () => {
  assert.equal(screenText("인턴·채용을 골라 줘요"), "인턴\u2060·채용을 골라 줘요");
  assert.equal(screenText("상·중·하"), "상\u2060·중\u2060·하");
  // 띄어 쓴 구분점은 앞쪽 빈칸에서만 줄이 바뀌지 않게 한다
  assert.equal(screenText("금액 · 기간"), "금액\u00a0· 기간");
  assert.equal(screenText("매 학기 50만 원"), "매 학기 50만\u00a0원");
});

test("screenText는 한 덩어리로 읽는 말을 두 줄로 가르지 않는다", () => {
  const glued = (text: string) => screenText(text).replaceAll("\u00a0", "_").replaceAll("\u2060", "");
  assert.equal(glued("1월 5일 (화) ~ 1월 8일 (금)"), "1월_5일_(화) ~ 1월_8일_(금)");
  assert.equal(glued("아르바이트 중 · 소득 5구간"), "아르바이트 중_· 소득_5구간");
  assert.equal(glued("다 맞춘 것만 적합도 상이에요."), "다 맞춘 것만 적합도_상이에요.");
  assert.equal(glued("경기도 · 7일 남음"), "경기도_· 7일_남음");
  assert.equal(glued("12학점 이상 들어야 해요"), "12학점_이상 들어야 해요");
  // 보통 문장은 건드리지 않는다
  assert.equal(glued("소득 기준은 공고에서 확인해요"), "소득 기준은 공고에서 확인해요");
});

test("plainNumerals는 저장할 글에 보이지 않는 글자를 넣지 않는다", () => {
  assert.equal(plainNumerals("국가장학금 Ⅰ유형 (학생직접지원형) 마감"), "국가장학금 1유형 (학생직접지원형) 마감");
  assert.equal(plainNumerals("미래잡끼 유형Ⅱ · 1월 5일 (화)"), "미래잡끼 유형 2 · 1월 5일 (화)");
});

test("screenText는 제목 글꼴에 없는 로마 숫자를 숫자로 적는다", () => {
  assert.equal(screenText("국가장학금 Ⅰ유형 (학생직접지원형)"), "국가장학금 1유형 (학생직접지원형)");
  assert.equal(screenText("미래잡끼 장학금 유형Ⅱ"), "미래잡끼 장학금 유형 2");
  assert.equal(screenText("제2기 미래장학생(Ⅱ) 선발"), "제2기 미래장학생(2) 선발");
});

test("cellText는 다섯~여덟 글자 한글 이름을 가운데에서 나눌 자리를 넣는다", () => {
  const parts = (text: string): string[] => cellText(text).split("\u200B");
  assert.deepEqual(parts("데이터베이스"), ["데이터", "베이스"]);
  assert.deepEqual(parts("컴퓨터네트워크"), ["컴퓨터", "네트워크"]);
  assert.deepEqual(parts("종합102호"), ["종합", "102호"]);
  // 네 글자는 한 줄에 들어가고, 아주 긴 이름은 건드리지 않는다
  assert.deepEqual(parts("영어회화"), ["영어회화"]);
  assert.deepEqual(parts("지역문제의창의적해결"), ["지역문제의창의적해결"]);
  assert.equal(cellText("데이터베이스").replaceAll("\u200B", ""), "데이터베이스");
  assert.deepEqual(courseText("지역문제의창의적해결").split("\u200B"), ["지역문제의", "창의적해결"]);
  assert.equal(courseText("데이터베이스"), "데이터베이스");
});

test("공고의 기간을 읽기 쉬운 날짜로 바꾼다", () => {
  assert.equal(periodText("2026년 2학기 2026-11-30 00:00 ~ 2026-12-04 23:59"), "2026년 2학기 11월 30일 ~ 12월 4일");
  assert.equal(periodText("2027년 1학기 1차 2026-11-24 09:00 ~ 2027-01-07 18:00"), "2027년 1학기 1차 11월 24일 9시 ~ 1월 7일 18시");
  assert.equal(periodText("매 학기 초"), "매 학기 초");
});
