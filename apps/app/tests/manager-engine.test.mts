import assert from "node:assert/strict";
import { test } from "node:test";

import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import { findCertificate } from "../src/lib/certificates.ts";
import {
  analyze,
  buildReport,
  createPrepared,
  DEFAULT_PROFILE,
  doc,
  evaluateScholarship,
  fileMatchesDoc,
  googleCalendarUrl,
  INFO_SECTIONS,
  missingFields,
  parseManagerState,
  parseReceived,
  RECEIVED_MAX,
  sectionMissing,
  withoutReceived,
  summarize,
  toCalendarProfile,
  type ManagerProfile,
  type Scholarship,
  type VaultFileMeta,
} from "../src/lib/manager-engine.ts";

const NOW = Date.parse("2026-12-19T12:00:00+09:00");

const student = (patch: Partial<ManagerProfile> = {}): ManagerProfile => ({
  ...DEFAULT_PROFILE,
  major: "컴퓨터공학부",
  year: "3",
  semesters: "5",
  gpa: "3.6",
  credits: "18",
  bracket: "4",
  region: "경기",
  children: "2",
  volunteer: "10",
  ...patch,
});

const byId = (id: string): Scholarship => {
  const found = SCHOLARSHIP_CATALOG.find((item) => item.id === id);
  assert.ok(found, `${id} 장학금이 목록에 없습니다.`);
  return found;
};

const file = (patch: Partial<VaultFileMeta>): VaultFileMeta => ({
  id: "f1",
  name: "a.pdf",
  size: 10,
  type: "application/pdf",
  cat: "etc",
  docType: "",
  issued: "",
  added: 1,
  certName: "",
  sample: false,
  ...patch,
});

test("필수 조건을 하나라도 못 채우면 추천에서 뺀다", () => {
  const result = evaluateScholarship(byId("nat1"), student({ bracket: "10" }));
  assert.equal(result.eligible, false);
  assert.equal(result.fit, null);
  assert.ok(result.gaps.some((gap) => gap.tone === "fail" && gap.text.includes("9구간")));
});

test("확인이 필요한 조건 수로 상·중·하를 매긴다", () => {
  assert.equal(evaluateScholarship(byId("nat1"), student()).fit, "상");
  assert.equal(evaluateScholarship(byId("nat1"), student({ bracket: "" })).fit, "중");
  assert.equal(evaluateScholarship(byId("nat1"), student({ bracket: "", credits: "" })).fit, "하");
});

test("일반 유형 안내는 적합도에 넣지 않는다", () => {
  const result = evaluateScholarship(byId("cwork"), student());
  assert.equal(result.fit, "상");
  assert.ok(result.checks.some((check) => check.tone === "info" && check.text.includes("최종 확인")));
});

test("첫 학기는 성적·이수학점 기준을 면제한다", () => {
  const result = evaluateScholarship(byId("nat1"), student({ firstSem: true, gpa: "", credits: "" }));
  assert.equal(result.eligible, true);
  assert.equal(result.fit, "상");
});

test("기초·차상위는 0구간으로 본다", () => {
  const result = evaluateScholarship(byId("lowinc"), student({ bracket: "", basic: true }));
  assert.equal(result.eligible, true);
  assert.equal(toCalendarProfile(student({ bracket: "7", nearPoor: true })).incomeBand, 0);
});

test("미래잡끼 유형Ⅰ은 자격증이나 어학 성적이 있어야 하고, 둘 중 하나의 서류로 받는다", () => {
  const mj1 = byId("mj1");
  assert.equal(evaluateScholarship(mj1, student()).eligible, false);
  assert.equal(evaluateScholarship(mj1, student({ hasLang: true })).eligible, true);
  const [required] = mj1.docs;
  assert.ok(required);
  assert.ok(fileMatchesDoc(file({ cat: "cert", docType: "자격증 사본" }), required));
  assert.ok(fileMatchesDoc(file({ cat: "lang", docType: "어학 성적표" }), required));
  assert.equal(fileMatchesDoc(file({ cat: "transcript" }), required), false);
});

test("미래잡끼 유형Ⅱ는 7학기 이상이고 KGU+ 포인트 확인이 남는다", () => {
  const mj2 = byId("mj2");
  assert.equal(evaluateScholarship(mj2, student({ semesters: "5" })).eligible, false);
  const ok = evaluateScholarship(mj2, student({ semesters: "7" }));
  assert.equal(ok.fit, "중");
  assert.ok(ok.gaps.some((gap) => gap.link?.href.startsWith("https://www.kyonggi.ac.kr/")));
});

test("목록의 일정·금액은 검수 데이터와 맞는다", () => {
  assert.equal(byId("mj1").deadline, "2026-12-04");
  assert.equal(byId("mj2").deadline, "2026-12-11");
  assert.equal(byId("nat1").deadline, "2027-01-07");
  assert.equal(byId("nat1").rules.maxBracket, 9);
  assert.match(byId("mj1").amount, /자격증 A 30만 · B 20만 · C 10만원/);
  assert.match(byId("mj2").amount, /A 500점 70만/);
  assert.equal(new Set(SCHOLARSHIP_CATALOG.map((item) => item.id)).size, SCHOLARSHIP_CATALOG.length);
  for (const item of SCHOLARSHIP_CATALOG) {
    assert.ok(item.sourceUrl === null || /^https:\/\/\S+$/.test(item.sourceUrl), item.id);
    assert.ok(item.sourceLabel.trim().length > 0, item.id);
    assert.ok(item.deadline === null || /^\d{4}-\d{2}-\d{2}$/.test(item.deadline), item.id);
  }
});

test("추천 순서: 신청 가능 → 적합도 → 마감 안 지난 것", () => {
  const list = analyze(SCHOLARSHIP_CATALOG, student(), NOW);
  const firstExcluded = list.findIndex((item) => !item.eligible);
  assert.ok(firstExcluded > 0);
  assert.ok(list.slice(firstExcluded).every((item) => !item.eligible));
  const summary = summarize(list);
  assert.equal(summary.상 + summary.중 + summary.하 + summary.제외, SCHOLARSHIP_CATALOG.length);
});

test("요약은 서류함에 없는 서류를 많이 필요한 순서로 센다", () => {
  const list = analyze(SCHOLARSHIP_CATALOG, student(), NOW);
  const report = buildReport(list, student(), [file({ cat: "enrollment" })]);
  assert.ok(report.picks.length <= 4);
  assert.ok(!report.missingDocs.some((item) => item.name === "재학증명서"));
  const counts = report.missingDocs.map((item) => item.count);
  assert.deepEqual(counts, [...counts].sort((a, b) => b - a));
});

test("내 정보에서 추천에 꼭 필요한 항목", () => {
  assert.deepEqual(missingFields(DEFAULT_PROFILE), ["학과·전공", "현재 학년", "직전학기 평점", "직전학기 이수학점", "거주지"]);
  assert.deepEqual(missingFields(student()), []);
  assert.deepEqual(missingFields({ ...student(), firstSem: true, gpa: "", credits: "" }), []);
});

test("내 정보 탭마다 비어 있는 항목을 따로 센다(합치면 전체와 같다)", () => {
  assert.deepEqual(sectionMissing(DEFAULT_PROFILE, "academic"), ["학과·전공", "현재 학년"]);
  assert.deepEqual(sectionMissing(DEFAULT_PROFILE, "grades"), ["직전학기 평점", "직전학기 이수학점"]);
  assert.deepEqual(sectionMissing(DEFAULT_PROFILE, "family"), ["거주지"]);
  assert.deepEqual(sectionMissing({ ...DEFAULT_PROFILE, firstSem: true }, "grades"), []);
  assert.deepEqual(
    INFO_SECTIONS.flatMap((section) => sectionMissing(DEFAULT_PROFILE, section)),
    missingFields(DEFAULT_PROFILE),
  );
});

test("일부만 채워도 추천을 계산하고, 빈 항목은 확인 필요로 남긴다", () => {
  const partial = { ...DEFAULT_PROFILE, major: "컴퓨터공학부", year: "2" };
  const evaluations = analyze(SCHOLARSHIP_CATALOG, partial, NOW);
  assert.equal(evaluations.length, SCHOLARSHIP_CATALOG.length);
  assert.ok(evaluations.some((evaluation) => evaluation.checks.some((check) => check.tone === "need")));
});

test("이미 받은 장학금은 추천에서 빠지고 되돌리면 다시 나온다", () => {
  const first = SCHOLARSHIP_CATALOG[0];
  assert.ok(first);
  const without = withoutReceived(SCHOLARSHIP_CATALOG, [first.id]);
  assert.equal(without.length, SCHOLARSHIP_CATALOG.length - 1);
  assert.ok(!without.some((item) => item.id === first.id));
  assert.equal(withoutReceived(SCHOLARSHIP_CATALOG, []).length, SCHOLARSHIP_CATALOG.length);
  const report = buildReport(analyze(without, student(), NOW), student(), []);
  assert.ok(!report.picks.some((pick) => pick.scholarship.id === first.id));
});

test("받은 장학금 목록은 형식이 맞는 id만, 중복 없이, 최대 개수까지 읽는다", () => {
  assert.deepEqual(parseReceived(["nat1", "nat1", "mj1", "", "a b", 3, null, "x".repeat(65)]), ["nat1", "mj1"]);
  assert.deepEqual(parseReceived("nat1"), []);
  assert.equal(parseReceived(Array.from({ length: 300 }, (_, index) => `s${index}`)).length, RECEIVED_MAX);
  assert.deepEqual(parseManagerState({ received: ["cmerit"] }).received, ["cmerit"]);
  assert.deepEqual(parseManagerState({}).received, []);
});

test("준비함에 담으면 서류함에서 가장 최근에 올린 맞는 파일을 고른다", () => {
  let next = 0;
  const prepared = createPrepared(
    byId("cmerit"),
    [
      file({ id: "old", cat: "transcript", added: 1 }),
      file({ id: "new", cat: "transcript", added: 5 }),
      file({ id: "other", cat: "essay", added: 9 }),
    ],
    () => `id${(next += 1)}`,
  );
  assert.equal(prepared.docs[0]?.fileId, "new");
  assert.equal(prepared.status, "준비중");
});

test("구글 캘린더 링크는 종일 하루 일정으로 만든다", () => {
  const url = googleCalendarUrl("국가장학금", "2027-01-07", "메모");
  assert.ok(url);
  const params = new URL(url).searchParams;
  assert.equal(params.get("dates"), "20270107/20270108");
  assert.equal(params.get("text"), "[마감] 국가장학금");
  assert.equal(googleCalendarUrl("x", "", ""), null);
});

test("저장된 상태를 읽을 때 모르는 값은 버린다", () => {
  const state = parseManagerState({
    profile: { year: 3, region: "화성", status: "외계인" },
    cats: [{ id: "u_1", name: "수상" }, { id: "essay", name: "가짜" }],
    custom: [
      { id: "c_1", name: "동문회 장학금", rules: { minGpa: 3, maxBracket: "x" }, docs: [{ name: "추천서" }] },
      { id: "nat1", name: "덮어쓰기 시도" },
    ],
    prepared: [{ id: "p1", sid: "nat1", status: "??", deadline: "내일" }],
  });
  assert.equal(state.profile.year, "3");
  assert.equal(state.profile.region, "");
  assert.equal(state.profile.status, "재학");
  assert.equal(state.cats.filter((cat) => cat.id.startsWith("u_")).length, 1);
  assert.equal(state.custom.length, 1);
  assert.equal(state.custom[0]?.rules.minGpa, 3);
  assert.equal(state.custom[0]?.rules.maxBracket, undefined);
  assert.deepEqual(state.custom[0]?.docs, [doc("추천서")]);
  assert.equal(state.prepared[0]?.status, "준비중");
  assert.equal(state.prepared[0]?.deadline, "");
});

test("자격증 이름으로 미래잡끼 목록표 등급을 찾는다(띄어쓰기 무시)", () => {
  const hit = findCertificate("정보 처리 기사");
  assert.ok(hit);
  assert.equal(hit.name, "정보처리기사");
  assert.ok(["A", "B", "C"].includes(hit.grade));
  assert.ok(hit.amount > 0);
  assert.equal(findCertificate("없는 자격증"), null);
  assert.equal(findCertificate("  "), null);
});

test("복수전공은 체크했을 때만 학과를 읽는다", async () => {
  const { parseProfile } = await import("../src/lib/manager-engine.ts");
  const on = parseProfile({ doubleMajor: true, major2: " 경영학과 " });
  assert.equal(on.doubleMajor, true);
  assert.equal(on.major2, "경영학과");
  const off = parseProfile({ doubleMajor: false, major2: "경영학과" });
  assert.equal(off.major2, "");
});
