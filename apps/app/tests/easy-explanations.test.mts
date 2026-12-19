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
