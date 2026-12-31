import assert from "node:assert/strict";
import { test } from "node:test";

import "./setup.mts";

const { isHalfFile, strayFiles } = await import("../src/lib/leftovers.ts");
const list = JSON.stringify([{ id: "fabc", name: "등본.pdf" }]);

test("목록에 없는 서류 파일만 지울 것으로 고른다", () => {
  assert.deepEqual(strayFiles(["fabc.pdf", "fab.pdf", "fzzz.jpg"], list, null), ["fab.pdf", "fzzz.jpg"]);
});

test("다른 계정이 두고 간 서류는 주인이 다시 로그인할 때까지 남긴다", () => {
  assert.deepEqual(strayFiles(["fpark.pdf"], list, JSON.stringify({ u1: { documents: [{ id: "fpark" }] } })), []);
});

test("서류함 목록을 읽을 수 없으면 하나뿐인 서류일 수 있으니 지우지 않는다", () => {
  for (const broken of [null, "", "{", "null", "{}"]) assert.deepEqual(strayFiles(["fabc.pdf"], broken, null), []);
  assert.deepEqual(strayFiles(["fabc.pdf"], "[]", null), ["fabc.pdf"]);
});

test("내려받다 끊긴 파일을 알아본다", () => {
  assert.equal(isHalfFile("fabc.part"), true);
  assert.equal(isHalfFile("fabc.pdf"), false);
});
