import assert from "node:assert/strict";
import { test } from "node:test";

import { readSpans, readWikiText } from "../src/lib/wiki-text.ts";

const plain = (spans: readonly { readonly text: string }[]): string => spans.map(({ text }) => text).join("");

test("굵은 글씨, 코드, 바깥 링크를 나누고 위키 안의 링크는 글자만 남긴다", () => {
  assert.deepEqual(readSpans("**C+ 이하**만 `이름_학번`으로 [안내](https://a.example/b)와 [비용](dorm-apply.md)을 본다"), [
    { kind: "bold", text: "C+ 이하" },
    { kind: "text", text: "만 " },
    { kind: "code", text: "이름_학번" },
    { kind: "text", text: "으로 " },
    { kind: "link", text: "안내", href: "https://a.example/b" },
    { kind: "text", text: "와 " },
    { kind: "text", text: "비용" },
    { kind: "text", text: "을 본다" },
  ]);
  // 누르면 글이 실행되는 주소는 링크로 만들지 않는다
  assert.deepEqual(readSpans("[눌러](javascript:alert(1))").some(({ kind }) => kind === "link"), false);
});

test("표와 목록과 문단을 순서대로 나눈다", () => {
  const nodes = readWikiText("먼저 본다.\n\n| 대상 | 기준 |\n| --- | --- |\n| 재학생 | **12학점** |\n\n1. 하나\n2. 둘\n\n- 셋\n\n끝.");
  assert.deepEqual(nodes.map(({ kind }) => kind), ["text", "table", "list", "list", "text"]);
  const [, table, ordered, bullets] = nodes;
  assert.ok(table?.kind === "table" && ordered?.kind === "list" && bullets?.kind === "list");
  assert.deepEqual([table.head.map(plain), table.rows.map((row) => row.map(plain))], [["대상", "기준"], [["재학생", "12학점"]]]);
  assert.deepEqual([ordered.ordered, ordered.items.map(plain), bullets.ordered, bullets.items.map(plain)], [true, ["하나", "둘"], false, ["셋"]]);
});

test("문단 바로 아래에 붙은 목록도 목록으로 읽는다", () => {
  const nodes = readWikiText("준비물\n- 사진\n- 계좌");
  assert.deepEqual(nodes.map((node) => (node.kind === "list" ? node.items.map(plain) : node.kind)), ["text", ["사진", "계좌"]]);
});
