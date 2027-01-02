import assert from "node:assert/strict";
import { test } from "node:test";

import { bareWikiText, wikiExcerpt, wikiLines } from "./wiki-lines.ts";

const MIXED = "재수강은 **C+ 이하**인 과목만 된다. B0부터는 안 된다.\n\n1. 지도교수를 만난다.\n2. KUTIS에서 신청한다.\n3. 승인됐는지 본다.\n\n| 영역 | 점수 |\n| --- | --- |\n| TOEIC | 650 |\n| TEPS | 268 |\n\n문의할 곳은 두 곳이다.\n- 수원: 학사혁신팀\n- 서울: 교학팀";

test("문장, 목록, 순서, 표를 한 줄씩 나누고, 표의 머리글은 줄로 세지 않는다", () => {
  const lines = wikiLines(MIXED);
  assert.deepEqual(lines.map(({ kind }) => kind), ["sentence", "sentence", "step", "step", "step", "row", "row", "sentence", "item", "item"]);
  assert.deepEqual([...new Set(lines.map(({ block }) => block))].length, 5);
  assert.equal(lines[5]?.head, "| 영역 | 점수 |\n| --- | --- |");
  // 마침표가 든 숫자, 괄호와 굵은 글씨로 끝나는 문장
  assert.deepEqual(wikiLines("평점 3.0 이상이다(편입생은 2.5). **꼭 낸다.** 끝이다.").map(({ text }) => text), ["평점 3.0 이상이다(편입생은 2.5).", "**꼭 낸다.**", "끝이다."]);
});

test("모두 고르면 글자가 하나도 달라지지 않는다", () => {
  const all = wikiLines(MIXED).map((_, at) => at + 1);
  assert.equal(wikiExcerpt(MIXED, all)?.replace(/\s/g, ""), MIXED.replace(/\s/g, ""));
});

test("고른 줄만 잇는다. 표는 머리글을 붙이고, 순서가 있는 일은 둘 넘게 고르면 나머지 순서도 넣는다", () => {
  assert.equal(wikiExcerpt(MIXED, [7]), "| 영역 | 점수 |\n| --- | --- |\n| TEPS | 268 |");
  assert.equal(wikiExcerpt(MIXED, [4]), "KUTIS에서 신청한다.");
  assert.equal(wikiExcerpt(MIXED, [3, 5]), "1. 지도교수를 만난다.\n2. KUTIS에서 신청한다.\n3. 승인됐는지 본다.");
  assert.equal(wikiExcerpt(MIXED, [9]), "수원: 학사혁신팀");
  assert.deepEqual([wikiExcerpt(MIXED, []), wikiExcerpt(MIXED, [0, 99])], [null, null]);
});

test("떼어 놓으면 뜻이 달라지는 말은 같이 넣는다", () => {
  const rule = "장학금은 여러 개를 같이 받을 수 있다. 다만 더한 돈이 등록금을 넘으면 안 된다. 일하고 받는 돈은 여기에 넣지 않는다.";
  assert.equal(wikiExcerpt(rule, [1]), "장학금은 여러 개를 같이 받을 수 있다. 다만 더한 돈이 등록금을 넘으면 안 된다.");
  assert.equal(wikiExcerpt(rule, [3]), rule);
  // 언제 것인지 밝히는 말은 어느 줄을 골라도 붙는다
  const old = "세탁비는 5,000원이다. 사진도 찍는다.\n\n2024년 2월 안내 기준이다.";
  assert.equal(wikiExcerpt(old, [1]), "세탁비는 5,000원이다.\n\n2024년 2월 안내 기준이다.");
  assert.equal(wikiExcerpt("이러닝은 전공 20명, 교양 70명이 기준이다. 모자라면 폐강된다.", [2]), "모자라면 폐강된다.");
});

test("AI에게 보일 때는 링크 주소와 굵은 글씨, 목록 표시를 뺀다", () => {
  assert.equal(bareWikiText("- **대기를 건다.** [수강 대기 규칙](waitlist.md)을 본다."), "대기를 건다. 수강 대기 규칙을 본다.");
  assert.equal(bareWikiText("| TOEIC | 650 |"), "TOEIC | 650");
});
