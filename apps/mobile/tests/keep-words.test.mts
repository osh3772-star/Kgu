import assert from "node:assert/strict";
import { test } from "node:test";

import { keepWords } from "../src/lib/keep-words.ts";

/** 줄을 바꿀 수 있는 자리를 |로 보인다. 숫자와 영어는 원래 중간에서 끊기지 않는다 */
const breaks = (text: string): string => keepWords(text).replace(/([^\u2060\s])(?=[^\u2060\s])/g, (char, _, at: number, all: string) => (/^[\w.]{2}/.test(all.slice(at, at + 2)) ? char : `${char}|`)).replaceAll("\u2060", "");

test("낱말 안에서는 줄을 바꾸지 않고, 띄어쓰기·가운뎃점·빗금·괄호 앞에서는 바꿀 수 있다", () => {
  assert.equal(breaks("알려 드려요"), "알려 드려요");
  assert.equal(breaks("1월 7일 18시까지"), "1월 7일 18시까지");
  assert.equal(breaks("학점·스펙·취업"), "학점·|스펙·|취업");
  assert.equal(breaks("통지서(학자금)"), "통지서|(학자금)");
});

test("보이는 글자는 하나도 바꾸지 않는다", () => {
  for (const text of ["국가장학금 1유형, 연 440만원", "PDF로 저장", "Google 계정으로 로그인", "", "3.7/4.5 (기준 백분위 80점 이상)"]) assert.equal(keepWords(text).replaceAll("\u2060", ""), text);
  assert.equal(keepWords("PDF 3.7/4.5"), "PDF 3.7/4.5", "한글이 없으면 그대로다");
});
