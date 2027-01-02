import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";

import { kguPlusScholarship } from "./kgu-plus.ts";
import { KGU_SCHOOL_SCHOLARSHIPS } from "./kgu-school-scholarships.ts";
import { miraeJobkkiCertificates } from "./mirae-jobkki-certificates.ts";
import { miraeJobkkiLanguage } from "./mirae-jobkki-language.ts";
import { buildScholarshipReview } from "./scholarship-review.ts";
import {
  countStates,
  numbersIn,
  numbersWithoutQuote,
  SCHOLARSHIP_FIELD_KEYS,
  schoolScholarshipSetSchema,
  weekdayMatches,
  type ScholarshipValue,
  type SchoolScholarship,
} from "./school-scholarship.ts";

const set = KGU_SCHOOL_SCHOLARSHIPS;
const byId = (id: string): SchoolScholarship => {
  const item = set.scholarships.find((each) => each.id === id);
  assert.ok(item, `${id}가 없습니다.`);
  return item;
};
const everyField = set.scholarships.flatMap((item) =>
  SCHOLARSHIP_FIELD_KEYS.map((key) => ({ where: `${item.name} · ${key}`, value: item.fields[key] })),
);

test("자료가 틀에 맞고, 없는 출처를 적지 않았다", () => {
  const parsed = schoolScholarshipSetSchema.safeParse(set);
  assert.equal(parsed.success, true, parsed.success ? "" : JSON.stringify(parsed.error.issues, null, 1));
});

test("사람이 검수하기 전이라 draft다", () => {
  assert.equal(set.status, "draft");
});

test("센 개수와 채운 개수가 같다", () => {
  const count = (group: SchoolScholarship["group"]) => set.scholarships.filter((item) => item.group === group).length;
  assert.deepEqual([count("enrolled"), count("freshman"), count("past"), count("office")], [14, 11, 2, 10]);
  for (const key of ["id", "name"] as const) {
    assert.equal(new Set(set.scholarships.map((item) => item[key])).size, set.scholarships.length, `${key}가 겹칩니다.`);
  }
});

test("적어 둔 출처는 모두 한 번 이상 쓴다", () => {
  const used = new Set([...everyField.map(({ value }) => value), ...set.common].flatMap((value) => value.sources));
  for (const { source } of set.scholarships.flatMap((item) => item.periods)) used.add(source);
  assert.deepEqual(Object.keys(set.sources).filter((id) => !used.has(id)), []);
});

test("값에 든 숫자는 근거 문장에도 있다", () => {
  const wrong = everyField
    .map(({ where, value }) => ({ where, missing: numbersWithoutQuote(value) }))
    .filter(({ missing }) => missing.length > 0);
  assert.deepEqual(wrong, []);
});

test("신청 기간의 날짜와 요일이 신청 시기 칸의 근거 문장과 맞는다", () => {
  const wrong = set.scholarships.flatMap((item) =>
    item.periods.flatMap(({ label, starts_on, ends_on }) =>
      [starts_on, ends_on].flatMap((date) => (date && !weekdayMatches(item.fields.when.quote ?? "", date) ? [`${item.name} ${label} ${date}`] : [])),
    ),
  );
  // 프랑스어 DELF 공고는 "12월 10일 목요일"로 적었다
  assert.deepEqual(wrong, ["국제교육원 어학프로그램 장학금 2026학년도 겨울 DELF 정예반 2026-12-10"]);
});

test("판정에 쓸 숫자는 칸의 글에도 있다", () => {
  const places = {
    minGpa: ["gpa"],
    minCredits: ["credits"],
    minCreditsYear4: ["credits"],
    minPercentile: ["gpa", "keep"],
    maxBracket: ["income"],
    minSemesters: ["target"],
    minVolunteerHours: ["special"],
    keepGpa: ["keep"],
  } as const;
  for (const item of set.scholarships) {
    for (const [name, keys] of Object.entries(places)) {
      const wanted = item.numbers[name as keyof typeof places];
      if (wanted === undefined) continue;
      const seen = keys.some((key) => numbersIn(item.fields[key].value ?? "").has(wanted));
      assert.ok(seen, `${item.name}: ${name} ${wanted}이(가) 글에 없습니다.`);
    }
  }
});

test("등급에 적은 숫자는 그 장학금의 칸에도 있다", () => {
  for (const item of set.scholarships) {
    const seen = numbersIn(SCHOLARSHIP_FIELD_KEYS.map((key) => `${item.fields[key].value ?? ""} ${item.fields[key].quote ?? ""}`).join(" "));
    for (const tier of item.tiers) {
      const missing = [...numbersIn([tier.condition, tier.amount, tier.duration].join(" "))].filter((found) => !seen.has(found));
      assert.deepEqual(missing, [], `${item.name} ${tier.name}`);
    }
  }
});

test("미래잡끼 금액이 이미 확인해 둔 자료와 같다", () => {
  const tiers = (id: string) => byId(id).tiers.map((tier) => [tier.name, ...numbersIn(tier.amount ?? "")]);
  const [language, certificate] = [miraeJobkkiLanguage.amount_krw, miraeJobkkiCertificates.amount_krw];
  assert.deepEqual(tiers("kgu-mirae-1"), (["A", "B", "C"] as const).map((grade) => [grade, language[grade], certificate[grade]]));
  assert.deepEqual(tiers("kgu-mirae-2"), kguPlusScholarship.tiers.map((tier) => [tier.grade, tier.amount_krw]));
  assert.deepEqual(
    byId("kgu-mirae-2").tiers.map((tier) => [...numbersIn(tier.condition)]),
    kguPlusScholarship.tiers.map((tier) => [tier.min_points]),
  );
});

test("확인표가 자료와 같다 (다르면 gen:review 다시 실행)", () => {
  const written = fs.readFileSync(new URL("../../../docs/kgu-scholarships-review.md", import.meta.url), "utf8");
  assert.equal(written, buildScholarshipReview(set));
});

test("틀린 자료는 틀에서 걸린다", () => {
  const broken = (change: (item: SchoolScholarship) => ScholarshipValue) => {
    const [first, ...rest] = set.scholarships;
    assert.ok(first);
    return schoolScholarshipSetSchema.safeParse({ ...set, scholarships: [{ ...first, fields: { ...first.fields, gpa: change(first) } }, ...rest] }).success;
  };
  assert.equal(broken((item) => item.fields.gpa), true);
  // 없는 출처
  assert.equal(broken(() => ({ state: "search", value: "3.0", sources: ["nowhere"], quote: null, note: null })), false);
  // 검색으로만 봤는데 원문을 봤다고 적음
  assert.equal(broken(() => ({ state: "original", value: "3.0", sources: ["news2025"], quote: "3.0", note: null })), false);
  // 원문을 봤다고 하면서 근거 문장이 비어 있음
  assert.equal(broken(() => ({ state: "original", value: "3.0", sources: ["page3067"], quote: "", note: null })), false);
  // 까닭 없이 비워 둠
  assert.equal(broken(() => ({ state: "unknown", value: null, sources: [], quote: null, note: "" })), false);
});

test("숫자를 셀 때 쉼표와 소수점을 읽는다", () => {
  assert.deepEqual([...numbersIn("1,203,600원, 3.0, 17학점(4학년은 11학점)")], [1_203_600, 3, 17, 4, 11]);
  assert.deepEqual([...numbersIn("2026.10.31.(토) 17:00, 2026.12.말")], [2026, 10, 31, 17, 0, 12]);
  assert.deepEqual([...numbersIn("~ 12.11.(금) 23:59, 평점 3.5")], [12, 11, 23, 59, 3.5]);
  assert.deepEqual(numbersWithoutQuote({ value: "70만원과 50만원", quote: "500,000원" }), [700_000]);
  assert.equal(Object.values(countStates(set.scholarships)).reduce((sum, each) => sum + each, 0), everyField.length);
});

test("날짜와 요일이 어긋나면 안다", () => {
  const evidence = "신청기간 : 2026. 02. 02. (월) ~ 03. 13 (금) · 2026.10.31.(토) · 2024.10.21.월";
  for (const date of ["2026-02-02", "2026-03-13", "2026-10-31", "2024-10-21"]) assert.equal(weekdayMatches(evidence, date), true, date);
  // 13일을 18일로 읽거나, 해를 잘못 적은 경우
  assert.equal(weekdayMatches(evidence, "2026-03-18"), false);
  assert.equal(weekdayMatches("장학금 신청: 2026.01.06.(수)23:59까지", "2026-01-06"), false);
  assert.equal(weekdayMatches("장학금 신청: 2026.01.06.(수)23:59까지", "2027-01-06"), true);
  // "1일"의 "일"은 일요일이 아니다
  assert.equal(weekdayMatches("2026년 11월 29일부터", "2026-11-29"), false);
});
