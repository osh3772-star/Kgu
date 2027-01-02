import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { polite } from "../src/lib/polite.ts";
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

test("안내 글의 끝말만 해요로 바꾼다", () => {
  const cases: Readonly<Record<string, string>> = {
    "재수강은 **C+ 이하**인 과목만 된다. B0부터는 안 된다.": "재수강은 **C+ 이하**인 과목만 돼요. B0부터는 안 돼요.",
    "누른다. 고른다. 따른다. 묻는다. 듣는다. 연다. 쓴다. 준다. 본다. 쉰다.": "눌러요. 골라요. 따라요. 물어요. 들어요. 열어요. 써요. 줘요. 봐요. 쉬어요.",
    "다르다. 어렵다. 길다. 없다. 아니다. 않는다. 있었다.": "달라요. 어려워요. 길어요. 없어요. 아니에요. 않아요. 있었어요.",
    "15학점이다. 제도다. **18시까지**다. 네 **과목**이다. (18시까지)다. A다.": "15학점이에요. 제도예요. **18시까지**예요. 네 **과목**이에요. (18시까지)예요. A예요.",
    "**꼭 낸다.** 그런 학생이 있었다(2019년).": "**꼭 내요.** 그런 학생이 있었어요(2019년).",
    "| 6월에 학과마다 | 안 한다 |": "| 6월에 학과마다 | 안 해요 |",
    // 이어지는 말과 이름씨는 그대로다
    "신청한다고 적힌 것만 본다는 학생도 있고, 바다는 멀다": "신청한다고 적힌 것만 본다는 학생도 있고, 바다는 멀어요",
    // 대화창에서 갈 수 없는 "더 보기" 이름은 뺀다. 문장 속에 든 것은 둔다
    "신청된다. [수강 대기 규칙](waitlist.md)\n날짜는 [학사일정](calendar.md)에 있다.": "신청돼요.\n날짜는 [학사일정](calendar.md)에 있어요.",
  };
  for (const [from, to] of Object.entries(cases)) assert.equal(polite(from), to);
});

test("학교생활 위키의 모든 끝말이 바뀌고, 그 밖의 글자는 그대로다", () => {
  const root = join(import.meta.dirname, "../../../docs/wiki");
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) => /[\\/].+\.md$/.test(file));
  assert.ok(files.length > 60);
  for (const file of files) {
    const body = readFileSync(join(root, file), "utf8").replaceAll("\r\n", "\n").replace(/^---\n.*?\n---\n/s, "").split("\n## 확인하지 못한 것")[0] ?? "";
    const lines = body.split("\n").filter((line) => !/^(?:#|<!--)/.test(line));
    for (const line of lines) {
      const said = polite(line);
      assert.doesNotMatch(said.replaceAll("마다", ""), /다[*`]*(?:\.|\([^)]*\)\.)/, `${file}: ${line}`);
      assert.doesNotMatch(said, /이이에요|되요|돼어요|[가-힣]해어요/, `${file}: ${said}`);
      // 위키 안의 링크를 빼면, 바뀐 낱말은 모두 "다"로 끝나던 것이다
      const changed = line.replace(/\[[^\]]+\]\((?!https?:)[^)]*\)/g, " ").split(/\s+/).filter((word) => !said.includes(word));
      assert.ok(changed.every((word) => /다[*`]*(?:[.()]|$)/.test(word)), `${file}: ${changed.join(" ")}`);
    }
  }
});
