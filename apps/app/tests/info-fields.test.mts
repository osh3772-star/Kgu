import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import { DEFAULT_PROFILE, evaluateScholarship, missingFields } from "../src/lib/manager-engine.ts";
import { fieldFor } from "../src/lib/info-fields.ts";

const form = readFileSync(new URL("../src/components/site/info-view.tsx", import.meta.url), "utf8");
const asks = (rules: object): string[] =>
  evaluateScholarship({ ...SCHOLARSHIP_CATALOG[0]!, rules }, DEFAULT_PROFILE).gaps.map(({ text }) => text).filter((text) => /입력해 주세요|골라 주세요|입력하면|확인 후 입력/.test(text));

test("비어 있는 정보를 묻는 조건은 모두 그 칸으로 데려가고, 그 칸은 내 정보에 진짜로 있다", () => {
  const rules = [
    ...SCHOLARSHIP_CATALOG.map((item) => item.rules),
    { years: [3] }, { minSemesters: 2 }, { maxSemesters: 7 }, { majors: ["경영"] }, { fields: ["이공·자연"] }, { requiresParttimeJob: true }, { regions: ["경기"] }, { minGpa: 3 }, { minCredits: 12 }, { maxBracket: 8 }, { minChildren: 3 }, { minVolunteer: 30 },
  ];
  const texts = new Set(rules.flatMap(asks));
  assert.ok(texts.size >= 10, `조건 글 ${texts.size}개`);
  for (const text of texts) {
    const field = fieldFor(text);
    assert.ok(field, `갈 칸이 없어요: ${text}`);
    assert.match(form, new RegExp(`(name|data-field)="${field.field}"`), `내 정보에 없는 칸이에요: ${field.field} (${text})`);
  }
});

test("비어 있다고 알려 준 바로 그 칸으로 간다", () => {
  const at = (text: string): string | undefined => fieldFor(text)?.field;
  assert.equal(at("학년을 입력하면 1~3학년 17학점·4학년 11학점 기준을 확인해요"), "year");
  assert.equal(at("직전학기 이수학점을 입력해 주세요 (3학년 기준 17학점 이상)"), "credits");
  assert.equal(at("소득분위를 몰라요 — 한국장학재단에서 확인 후 입력"), "bracket");
  // 추천 화면 맨 위의 "아직 비어 있는 항목"도 첫 칸으로 바로 간다
  assert.deepEqual(missingFields(DEFAULT_PROFILE).map((label) => at(`${label} 입력`)), ["major", "year", "gpa", "credits", "region"]);
});

test("공고를 봐야 아는 조건은 내 정보로 데려가지 않는다", () => {
  assert.equal(fieldFor("올해 장학공지에서 대상과 금액을 확인해 주세요"), null);
  assert.equal(fieldFor("공고 조건을 확인해 주세요"), null);
});
