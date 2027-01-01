import assert from "node:assert/strict";
import { test } from "node:test";

import { EASY_EXPLANATIONS, easyExplanationFor } from "../src/content/easy-explanations.ts";
import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";

test("카탈로그의 모든 장학금에 미리 써 둔 쉬운 설명이 있다", () => {
  for (const item of SCHOLARSHIP_CATALOG) {
    const easy = easyExplanationFor(item.id);
    assert.ok(easy, `${item.id} 설명이 없어요`);
    assert.ok(easy.summary.length >= 20 && easy.summary.length <= 200, `${item.id} 요약 길이`);
    assert.ok(easy.steps.length >= 1 && easy.steps.length <= 5, `${item.id} 단계 수`);
  }
  // 카탈로그에 없는 id의 설명이 남아 있지 않다
  const ids = new Set(SCHOLARSHIP_CATALOG.map((item) => item.id));
  for (const id of Object.keys(EASY_EXPLANATIONS)) assert.ok(ids.has(id), `${id}는 카탈로그에 없어요`);
  assert.equal(easyExplanationFor("c_custom"), null);
});

/** 2026학년도 공지 원문에서 확인한 것(docs/sources.md 14절). 예전 내용으로 되돌아가지 않게 한다 */
test("경기대 교내장학금의 서류와 조건이 공지 원문과 같다", () => {
  const card = (id: string) => {
    const item = SCHOLARSHIP_CATALOG.find((each) => each.id === id);
    assert.ok(item, id);
    return item;
  };
  const docs = (id: string) => card(id).docs.map(({ name }) => name);
  // 학교가 뽑거나(성적우수) KUTIS 신청만 하는(성적향상) 장학금은 낼 서류가 없다
  assert.deepEqual([docs("cmerit"), docs("cimprove")], [[], []]);
  assert.deepEqual(docs("cwork"), ["부서 지원서", "소득분위(학자금지원구간) 통지서", "서약서"]);
  assert.deepEqual(docs("csib"), ["KUTIS에서 출력한 신청서", "성적증명서", "통장 사본", "가족관계증명서", "가족의 재학증명서"]);
  assert.ok(docs("cserve").includes("봉사활동 확인서") && !docs("cserve").some((name) => /자기소개/.test(name)));
  // 1차에 뽑혀도 취업 프로그램을 안 마치면 취소된다. 빠뜨리면 학생이 장학금을 놓친다
  assert.match(card("cimprove").desc, /취업 프로그램/);
  assert.match(easyExplanationFor("cimprove")?.caution ?? "", /취소/);
  // 사회봉사와 미래잡끼 유형Ⅱ는 등록금을 넘어서도 받는다
  for (const id of ["cserve", "mj2"]) assert.deepEqual(card(id).notes, ["등록금을 넘어서도 받을 수 있어요"], id);
  // 주 20시간과 학기 520시간은 국가근로의 한도다
  assert.doesNotMatch(card("cwork").desc, /주 20시간|520시간/);
});

test("설명에 적힌 서류 이름은 카탈로그 서류 이름과 같다", () => {
  for (const item of SCHOLARSHIP_CATALOG) {
    const text = easyExplanationFor(item.id)?.steps.join(" ") ?? "";
    for (const required of item.docs) {
      const short = required.name.replace(/\(.*\)/, "").split("·")[0] ?? required.name;
      if (text.includes("준비")) {
        assert.ok(text.includes(short), `${item.id}: 서류 '${required.name}'가 설명에 없어요`);
      }
    }
  }
});
