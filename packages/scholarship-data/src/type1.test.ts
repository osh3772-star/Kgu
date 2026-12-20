import assert from "node:assert/strict";
import { test } from "node:test";

import {
  kguPlusType2Guide,
  scholarshipGuideSchema,
  languageGroupsFor,
  matchLanguageScore,
  miraeJobkkiType1Guide,
  type1GuideSchema,
} from "./index.ts";

test("유형Ⅰ 신청 안내가 스키마를 통과하고 출처가 공지 38402다", () => {
  const parsed = type1GuideSchema.safeParse(miraeJobkkiType1Guide);
  assert.equal(parsed.success, true, parsed.success ? "" : JSON.stringify(parsed.error.issues));
  assert.match(miraeJobkkiType1Guide.source.url, /notice\/view\/38402/);
  for (const window of miraeJobkkiType1Guide.windows) {
    assert.ok(Date.parse(window.starts_at) < Date.parse(window.ends_at));
  }
});

test("2023학번 1그룹 TOEIC은 표 칸 기준으로 등급이 나온다", () => {
  const a = matchLanguageScore(2023, 0, "toeic", "955");
  assert.equal(a.status, "ok");
  if (a.status === "ok") {
    assert.equal(a.grade, "A");
    assert.equal(a.amount, 600_000);
    assert.equal(a.cell, "950");
  }
  const c = matchLanguageScore(2023, 0, "toeic", "850");
  assert.equal(c.status === "ok" ? c.grade : c.status, "C");
  assert.equal(matchLanguageScore(2023, 0, "toeic", "849").status, "below");
});

test("레벨형(OPIc)·급수형(HSK)·TSC도 표 칸으로 비교한다", () => {
  const opic = matchLanguageScore(2023, 1, "opic", "ih");
  assert.equal(opic.status === "ok" ? opic.grade : opic.status, "A");
  const hsk = matchLanguageScore(2023, 1, "hsk", "5급");
  assert.equal(hsk.status === "ok" ? hsk.grade : hsk.status, "B");
  const tsc = matchLanguageScore(2023, 1, "tsc", "4");
  assert.equal(tsc.status === "ok" ? tsc.grade : tsc.status, "C");
});

test("표가 없거나 그룹·점수가 없으면 금액을 정하지 않는다", () => {
  assert.equal(matchLanguageScore(2026, 0, "toeic", "990").status, "no_table");
  assert.equal(matchLanguageScore(null, 0, "toeic", "990").status, "no_table");
  assert.equal(matchLanguageScore(2023, null, "toeic", "990").status, "no_group");
  assert.equal(matchLanguageScore(2023, 0, "toeic", "많이").status, "invalid");
  assert.equal(matchLanguageScore(2023, 0, "jlpt", "N1").status, "manual");
  assert.equal(languageGroupsFor(2023)?.length, 3);
  assert.equal(languageGroupsFor(2026), null);
});

test("~2017학번 표의 오타 칸(M2)은 기준으로 쓰지 않는다", () => {
  // 1쪽 이공/예체능 C줄 OPIC 칸이 'M2'라 C등급은 판정하지 않는다.
  assert.equal(matchLanguageScore(2015, 2, "opic", "IM2").status, "below");
});

test("유형Ⅱ 받는 법이 스키마를 통과하고 유형Ⅱ 공지를 출처로 쓴다", () => {
  const parsed = scholarshipGuideSchema.safeParse(kguPlusType2Guide);
  assert.equal(parsed.success, true, parsed.success ? "" : JSON.stringify(parsed.error.issues));
  assert.match(kguPlusType2Guide.source.url, /nttNo=627153/);
});
