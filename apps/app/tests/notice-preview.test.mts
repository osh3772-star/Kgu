import assert from "node:assert/strict";
import { test } from "node:test";

import { checkNotice, inventedParts, omittedFacts, type NoticeItemKey } from "@kgu/shared/notice-assist";

import { DEMO_FIXES, DEMO_NOTICE_TITLE, applyDemoFix, demoNotice, SAMPLE_STUDENTS } from "../src/content/demo-notice.ts";
import { DEMO_NOTICE_AI } from "../src/content/demo-notice-ai.ts";
import { requestNoticeCopy } from "../src/lib/admin-api.ts";
import { hasCriteria, noticeToItem, verdictsFor } from "../src/lib/notice-preview.ts";

const absent = (text: string) => checkNotice(text).filter((item) => item.state !== "ok").map((item) => item.key);
const ALL = new Set<NoticeItemKey>(DEMO_FIXES.map((fix) => fix.key));
const toItem = (text: string) => noticeToItem({ title: DEMO_NOTICE_TITLE, text, sourceUrl: "" });

test("가상 공지는 다섯 가지가 빠져 있고, 예시 문장을 넣으면 그 항목만 채워진다", () => {
  assert.deepEqual(absent(demoNotice(new Set())), DEMO_FIXES.map((fix) => fix.key));
  assert.deepEqual(absent(demoNotice(ALL)), []);
  for (const { key } of DEMO_FIXES) {
    assert.equal(absent(demoNotice(new Set([key]))).includes(key), false, key);
    assert.equal(absent(demoNotice(new Set([key]))).length, DEMO_FIXES.length - 1, key);
  }
});

test("손으로 다시 쓴 공지에도 예시 문장이 들어가 빠진 항목이 채워진다", () => {
  const mine = "신청 기간: 2027. 3. 2. ~ 3. 12.\n성적 기준: 평점 2.5 이상\n문의: 장학팀";
  for (const { key } of DEMO_FIXES) assert.equal(absent(applyDemoFix(mine, key)).includes(key), false, key);
});

test("가상 공지는 가상이라고 적혀 있고 가상 학생에게 개인정보가 없다", () => {
  assert.match(DEMO_NOTICE_TITLE, /가상 공지/);
  assert.match(demoNotice(ALL), /가상 번호/);
  for (const { name, profile } of SAMPLE_STUDENTS) {
    assert.match(name, /^가상 학생/);
    assert.deepEqual([profile.realName, profile.studentId, profile.phone], ["", "", ""]);
  }
});

test("미리보기는 학생 화면과 같은 규칙으로 판정하고 까닭을 보여 준다", () => {
  const verdicts = verdictsFor(toItem(demoNotice(ALL)));
  assert.deepEqual(verdicts.map((verdict) => verdict.label), ["신청 가능", "대상 아님", "확인 필요"]);
  assert.match(verdicts[1]?.reason ?? "", /3\/4\.5 이상 필요/);
  assert.match(verdicts[2]?.reason ?? "", /소득분위를 몰라요/);
  // 공지를 고치면 판정도 바뀐다
  const only4 = verdictsFor(toItem(demoNotice(ALL).replace("2~4학년", "4학년")));
  assert.deepEqual(only4.map((verdict) => verdict.label), ["대상 아님", "대상 아님", "확인 필요"]);
  assert.equal(hasCriteria(toItem("신청 기간: 2027. 1. 11. ~ 1. 22.")), false);
});

test("저장해 둔 AI 글은 지금의 가상 공지로 받은 것이고 지어낸 숫자나 빠뜨린 조건이 없다", () => {
  for (const { text, copy } of DEMO_NOTICE_AI?.copies ?? []) {
    assert.ok([demoNotice(new Set()), demoNotice(ALL)].includes(text));
    assert.deepEqual(inventedParts(`${copy.message}\n${copy.faqs.map((faq) => `${faq.question} ${faq.answer}`).join("\n")}`, `${DEMO_NOTICE_TITLE}\n${text}`), []);
    assert.deepEqual(omittedFacts(copy, text), []);
  }
});

test("안내 글 요청은 형식이 틀린 답을 버린다", async () => {
  const reply = (body: unknown) => (async () => Response.json(body)) as unknown as typeof fetch;
  const input = { title: "제목", text: "본문" };
  const good = { engine: "ai", model: "m", copy: { message: "글", faqs: [{ question: "q", answer: "a" }, { question: 1 }] } };
  const result = await requestNoticeCopy("https://api.test", "jwt", input, reply(good));
  assert.deepEqual(result, { ok: true, value: { engine: "ai", model: "m", copy: { message: "글", faqs: [{ question: "q", answer: "a" }] } } });
  for (const bad of [{}, { ...good, engine: "x" }, { ...good, copy: { message: "글" } }]) {
    assert.equal((await requestNoticeCopy("https://api.test", "jwt", input, reply(bad))).ok, false);
  }
});
