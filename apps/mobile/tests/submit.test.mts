import assert from "node:assert/strict";
import { test } from "node:test";

import "./setup.mts";

const { lackingParts, submitFiles } = await import("../src/lib/submit.ts");
const file = (id: string, cat: string, more: object = {}) => ({ id, name: `${id}.pdf`, size: 1, type: "application/pdf", cat, docType: "", issued: "", added: 1, certName: "", sample: false, ...more });

test("서류함에서 낼 것만 공고가 정한 순서로 고르고, 없는 칸을 알려 준다", () => {
  const files = submitFiles([file("bank", "bank"), file("income", "income"), file("toeic", "lang", { added: 5 }), file("cert", "cert", { added: 3 }), file("word", "cert", { name: "a.hwp", type: "application/x-hwp" }), file("demo", "cert", { sample: true })]);
  assert.deepEqual(files.map(({ file: { id } }) => id), ["cert", "toeic", "bank"]);
  assert.deepEqual(lackingParts(files), ["form"]);
  assert.deepEqual(lackingParts([]), ["form", "copy", "bank"]);
});
