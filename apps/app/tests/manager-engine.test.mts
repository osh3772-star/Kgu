import assert from "node:assert/strict";
import { test } from "node:test";

import { createDemoStudentProfile } from "../src/content/demo-student.ts";
import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import { SEED_SCHEDULES } from "../src/lib/calendar-engine.ts";
import { findCertificate } from "../src/lib/certificates.ts";
import {
  activeEntries,
  analyze,
  buildReport,
  categoryForDocName,
  createPrepared,
  daysUntil,
  ddayLabel,
  DEFAULT_PROFILE,
  doc,
  evaluateScholarship,
  evidenceOf,
  fileMatchesDoc,
  findLinkedEntry,
  googleCalendarUrl,
  INFO_SECTIONS,
  isReceivedActive,
  mergeCatalogWithSchedules,
  missingFields,
  needsInfo,
  nextCycleGuidance,
  parseEntries,
  parseManagerState,
  parseProfile,
  parseReceived,
  placeOf,
  RECEIVED_MAX,
  receivedKey,
  scheduleToScholarship,
  sectionMissing,
  withoutReceived,
  summarize,
  toCalendarProfile,
  urgentDeadlines,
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

test("공식 기준을 다 아는 장학금만 상이 될 수 있다: 올해 공고를 봐야 하는 것은 확인이 남고, 유형은 등급이 없다", () => {
  // 모든 조건을 채운 학생이어도 마찬가지다
  const perfect = student({
    gpa: "4.5", volunteer: "200", children: "3", hasCert: true, certs: ["정보처리기사"], kguPoints: "900", semesters: "7",
    veteran: true, disabled: true, singleParent: true, sibling: true, basic: true,
  });
  const top = new Set<string>();
  for (const item of SCHOLARSHIP_CATALOG) {
    const result = evaluateScholarship(item, perfect);
    assert.ok(result.eligible, `${item.id}: ${JSON.stringify(result.gaps)}`);
    if (item.varies) assert.equal(result.fit, null, item.id);
    else if (item.generic) assert.notEqual(result.fit, "상", item.id);
    if (result.fit === "상") top.add(item.id);
  }
  assert.deepEqual([...top].sort(), ["mj1", "mj2", "nat1", "nat3", "natwork"]);
});

test("국가장학금은 백분위 80점(기초·차상위 70점) 기준이고, 평점만으로 애매하면 확인으로 남긴다", () => {
  const nat1 = (patch: Partial<ManagerProfile>) => evaluateScholarship(byId("nat1"), student({ bracket: "5", ...patch }));
  assert.equal(nat1({ gpa: "3.0" }).fit, "상");
  assert.equal(nat1({ gpa: "4.0", gpaMax: "4.0" }).fit, "상");
  // 경기대 국가장학금 안내: 평균평점 2.71이 80점이다. 예전에는 3.0부터만 확실하다고 봤다
  assert.equal(nat1({ gpa: "2.71" }).fit, "상");
  assert.match(nat1({ gpa: "2.7" }).gaps[0]?.text ?? "", /2\.71부터 80점/);
  // 예전에는 2.1도 "C학점 수준"이라며 상을 줬다
  const between = nat1({ gpa: "2.6" });
  assert.equal(between.fit, "중");
  assert.match(between.gaps[0]?.text ?? "", /백분위 80점 이상인지/);
  assert.doesNotMatch(between.gaps[0]?.text ?? "", /2회까지/);
  assert.match(nat1({ gpa: "2.6", bracket: "3" }).gaps[0]?.text ?? "", /1~3구간은 70점대여도 2회까지/);
  assert.equal(nat1({ gpa: "1.7" }).eligible, false);
  assert.equal(nat1({ gpa: "2.1", bracket: "0" }).fit, "상");
  assert.equal(nat1({ gpa: "2.1", basic: true }).fit, "상");
  // 장애 학생은 성적도 이수학점도 보지 않는다
  assert.equal(nat1({ gpa: "1.5", credits: "3", disabled: true }).fit, "상");
});

test("국가장학금은 복학 예정이어도 신청하므로 휴학생을 빼지 않는다", () => {
  for (const id of ["nat1", "natwork"]) {
    const resting = evaluateScholarship(byId(id), student({ status: "휴학" }));
    assert.equal(resting.fit, "중", id);
    assert.match(resting.gaps[0]?.text ?? "", /2027년 1학기에 복학하면/);
  }
  assert.match(evaluateScholarship(byId("nat1"), student({ status: "졸업예정" })).gaps[0]?.text ?? "", /재학하면/);
  assert.equal(evaluateScholarship(byId("cmerit"), student({ status: "휴학" })).eligible, false);
});

test("다자녀는 9구간까지, 국가근로는 이수학점 기준 없이 C0 이상이다", () => {
  const many = { children: "3" };
  assert.equal(evaluateScholarship(byId("nat3"), student({ ...many, bracket: "9" })).fit, "상");
  assert.equal(evaluateScholarship(byId("nat3"), student({ ...many, bracket: "10" })).eligible, false);
  assert.equal(evaluateScholarship(byId("natwork"), student({ credits: "", gpa: "2.0" })).fit, "상");
  assert.equal(evaluateScholarship(byId("natwork"), student({ gpa: "1.5" })).eligible, false);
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

test("미래잡끼 유형Ⅰ은 자격증이나 어학 성적이 있어야 하고, 없으면 준비형으로 분류되며 둘 중 하나의 서류로 받는다", () => {
  const mj1 = byId("mj1");
  const missingCert = evaluateScholarship(mj1, student());
  assert.equal(missingCert.eligible, false);
  assert.equal(missingCert.preparable, true);
  assert.equal(evaluateScholarship(mj1, student({ hasLang: true })).eligible, true);
  // 공지 38402: 신청서, 사본, 통장사본 셋을 모두 내야 접수된다
  assert.deepEqual(mj1.docs.map((item) => item.cats), [["form"], ["cert", "lang"], ["bank"]]);
  const required = mj1.docs[1];
  assert.ok(required);
  assert.ok(fileMatchesDoc(file({ cat: "cert", docType: "자격증 사본" }), required));
  assert.ok(fileMatchesDoc(file({ cat: "lang", docType: "어학 성적표" }), required));
  assert.equal(fileMatchesDoc(file({ cat: "transcript" }), required), false);
});

test("미래잡끼 유형Ⅱ는 7학기 이상이고 KGU+ 포인트 확인이 남으며, 미만이면 준비형으로 남는다", () => {
  const mj2 = byId("mj2");
  const early = evaluateScholarship(mj2, student({ semesters: "5" }));
  assert.equal(early.eligible, false);
  assert.equal(early.preparable, true);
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

test("추천 순서: 지금 신청 → 공고 대기 → 유형 → 다음 준비 → 제외", () => {
  const list = analyze(SCHOLARSHIP_CATALOG, student(), NOW);
  const order = ["now", "notice", "type", "next", "no"];
  const places = list.map((item) => order.indexOf(placeOf(item, NOW)));
  assert.deepEqual(places, [...places].sort((a, b) => a - b));
  assert.equal(new Set(places).size, order.length);
  const summary = summarize(list, NOW);
  assert.ok(summary.준비 > 0 && summary.유형 > 0);
  assert.equal(Object.values(summary).reduce((sum, count) => sum + count, 0), SCHOLARSHIP_CATALOG.length);
});

test("내 정보가 비어 모르는 장학금은 적합도 하가 아니라 정보가 더 필요하다고 한다", () => {
  const blank = evaluateScholarship(byId("nat1"), DEFAULT_PROFILE);
  assert.equal(needsInfo(blank), true);
  assert.equal(needsInfo(evaluateScholarship(byId("nat1"), student())), false, "다 넣었으면 판정한다");
  // 내 정보를 다 넣었는데도 남는 것은 공고를 봐야 아는 조건이다. 그때만 중·하라고 한다
  const work = evaluateScholarship(byId("cwork"), student());
  assert.deepEqual([needsInfo(work), work.fit], [false, "중"]);
  assert.equal(needsInfo(evaluateScholarship(byId("cwork"), student({ bracket: "" }))), true);
  const summary = summarize(analyze(SCHOLARSHIP_CATALOG, DEFAULT_PROFILE, NOW), NOW);
  assert.ok(summary.정보 > 0);
  assert.equal(Object.values(summary).reduce((sum, count) => sum + count, 0), SCHOLARSHIP_CATALOG.length);
});

test("마감이 지난 장학금은 조건이 맞아도 상·중·하로 세지 않고 다음 준비로 보낸다", () => {
  const holder = student({ hasCert: true, certs: ["정보처리기사"] });
  const mj1 = evaluateScholarship(byId("mj1"), holder);
  const open = Date.parse("2026-12-01T09:00:00+09:00");
  assert.equal(placeOf(mj1, open), "now");
  assert.equal(placeOf(mj1, NOW), "next");
  const top = (nowMs: number) => summarize(analyze([byId("mj1")], holder, nowMs), nowMs);
  assert.equal(top(open).상, 1);
  assert.deepEqual([top(NOW).상, top(NOW).준비], [0, 1]);
  assert.ok(!buildReport(analyze(SCHOLARSHIP_CATALOG, holder, NOW), holder, [], NOW).picks.some((pick) => pick.scholarship.id === "mj1"));
});

test("판정 근거는 재학 여부가 아니라 실제로 맞춰 본 조건을 보여 준다", () => {
  const { met, left } = evidenceOf(evaluateScholarship(byId("nat1"), student({ credits: "" })));
  assert.ok(met.some((text) => text.startsWith("성적 3.6")) && met.some((text) => text.startsWith("소득 4구간")));
  assert.ok(!met.some((text) => text.includes("학적 상태")));
  assert.deepEqual(left, ["직전학기 이수학점을 입력해 주세요"]);
  // 다른 조건이 하나도 없을 때만 재학을 근거로 남긴다
  assert.deepEqual(evidenceOf(evaluateScholarship(byId("corp"), student())).met, ["학적 상태 충족 (재학)"]);
});

test("요약은 서류함에 없는 서류를 많이 필요한 순서로 센다", () => {
  const list = analyze(SCHOLARSHIP_CATALOG, student(), NOW);
  const report = buildReport(list, student(), [file({ cat: "enrollment" })], NOW);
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
  // 국가장학금 1유형을 받았으면 함께 받을 수 없는 다자녀도 빠진다
  assert.equal(without.length, SCHOLARSHIP_CATALOG.length - 2);
  assert.ok(!without.some((item) => item.id === first.id));
  assert.equal(withoutReceived(SCHOLARSHIP_CATALOG, []).length, SCHOLARSHIP_CATALOG.length);
  const report = buildReport(analyze(without, student(), NOW), student(), [], NOW);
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
    byId("natbest"),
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

test("학년별 최소 이수학점(1~3학년 17 / 4학년 11)과 학과·계열 조건을 판단한다", () => {
  const cmerit = byId("cmerit");
  assert.equal(evaluateScholarship(cmerit, student({ year: "3", credits: "16" })).eligible, false);
  assert.equal(evaluateScholarship(cmerit, student({ year: "3", credits: "17" })).eligible, true);
  assert.equal(evaluateScholarship(cmerit, student({ year: "4", credits: "11" })).eligible, true);
  // 학년과 올해 기준(석차), 두 가지가 남는다
  assert.equal(evaluateScholarship(cmerit, student({ year: "", credits: "15" })).fit, "하");

  const customMajor: Scholarship = {
    ...cmerit,
    id: "c_major",
    generic: false,
    rules: { majors: ["컴퓨터공학"], fields: ["이공·자연"] },
  };
  assert.equal(evaluateScholarship(customMajor, student({ major: "컴퓨터공학부", field: "이공·자연" })).eligible, true);
  assert.equal(evaluateScholarship(customMajor, student({ major: "국어국문학과", field: "이공·자연" })).eligible, false);
  assert.equal(evaluateScholarship(customMajor, student({ major: "컴퓨터공학부", field: "인문·사회" })).eligible, false);
  assert.equal(evaluateScholarship(customMajor, student({ major: "컴퓨터공학부", field: "" })).fit, "중");
});

test("학기·연간 반복 장학금의 '이미 받았어요'는 다음 주기에 자동으로 다시 추천된다", () => {
  const nat1 = byId("nat1");
  const key = receivedKey(nat1, NOW);
  assert.equal(key, "nat1__2027-1");
  assert.equal(isReceivedActive(nat1, [key], NOW), true);
  assert.equal(withoutReceived([nat1], [key], NOW).length, 0);
  const afterDeadline = Date.parse("2027-01-08T12:00:00+09:00");
  assert.equal(isReceivedActive(nat1, [key], afterDeadline), true, "같은 학기에 다시 재촉하지 않는다");
  // 같은 학기의 2차는 이미 받은 것이고, 다음 학기의 신청은 새것이다
  const at = (day: string): number => Date.parse(`${day}T12:00:00+09:00`);
  assert.equal(isReceivedActive({ ...nat1, deadline: "2027-02-25" }, [key], at("2027-02-05")), true);
  assert.equal(isReceivedActive({ ...nat1, deadline: "2027-06-20" }, [key], at("2027-05-25")), false);
  assert.equal(isReceivedActive(nat1, [key], at("2027-04-02")), false, "다음 신청을 준비할 때가 되면 다시 보인다");
  const late = receivedKey(nat1, at("2027-02-10"));
  assert.equal(late, "nat1__2027-1", "마감 뒤에 눌러도 이번 학기 것이다");
  // 신청과 신청 사이에 누른 것은 지난 것이다. 바로 숨지만, 새 신청이 열리면 다시 보인다
  const gap = receivedKey(nat1, at("2027-04-10"));
  assert.deepEqual([isReceivedActive(nat1, [gap], at("2027-04-10")), isReceivedActive({ ...nat1, deadline: "2027-06-20" }, [gap], at("2027-05-25"))], [true, false]);
  const autumn = receivedKey({ ...nat1, deadline: "2026-06-20" }, at("2026-10-10"));
  assert.equal(isReceivedActive(nat1, [autumn], at("2026-12-10")), false);
  // 예전에 날짜로 적은 것도 알아본다
  for (const old of ["nat1__2027-01-07", "nat1__2027-06-30"]) {
    assert.equal(isReceivedActive(nat1, [old], at("2027-02-10")), true, old);
    assert.equal(isReceivedActive({ ...nat1, deadline: "2027-06-20" }, [old], at("2027-05-25")), false, old);
  }

  const annual = { id: "ann1", recurring: "annual" as const, deadline: null };
  const annKey = receivedKey(annual, NOW);
  assert.equal(annKey, "ann1__2026-12-31");
  assert.equal(isReceivedActive(annual, [annKey], NOW), true);
  assert.equal(isReceivedActive(annual, [annKey], Date.parse("2027-01-01T00:00:00+09:00")), false);
});

test("활성 일정·중복 ref 차단·서버 일정 병합·D-7 마감 임박 추출", () => {
  const entries = parseEntries([
    { id: "e1", date: "2026-12-22", end: null, title: "내 일정", memo: "", url: null, ref: "sch:nat1", reminderDays: [7, 1], googleEventId: "g1", googleSync: "synced" },
    { id: "e2", date: "2026-12-23", end: null, title: "삭제대기", memo: "", url: null, ref: "sch:nat3", googleEventId: "g2", googleSync: "pending_delete", deleted: true },
  ]);
  assert.equal(activeEntries(entries).length, 1);
  assert.equal(findLinkedEntry(entries, "sch:nat1", SCHOLARSHIP_CATALOG, NOW)?.id, "e1");
  assert.equal(findLinkedEntry(entries, "sch:nat3", SCHOLARSHIP_CATALOG, NOW), null);
  assert.deepEqual(entries[0]?.reminderDays, [7, 1]);
  assert.equal(entries[1]?.deleted, true);

  const converted = scheduleToScholarship({
    id: "new-sch-1",
    kind: "scholarship",
    title: "신규 교내 장학금",
    startsAt: "2026-12-18T09:00:00+09:00",
    endsAt: "2026-12-22T18:00:00+09:00",
    amount: "50만원",
    summary: "테스트",
    evidenceQuote: "발췌",
    sourceUrl: "https://example.test/notice",
    sourceLabel: "관리자 검수",
    status: "verified",
    target: { grades: [3], majors: ["컴퓨터공학"] },
    verifiedAt: "2026-12-18T10:00:00+09:00",
  });
  assert.equal(converted.id, "sched_new-sch-1");
  assert.equal(converted.deadlineTime, "18:00");
  assert.equal(converted.verifiedNotice, true);

  const merged = mergeCatalogWithSchedules(SCHOLARSHIP_CATALOG, [
    {
      id: "kosaf-national-2027-1",
      kind: "national_scholarship",
      title: "국가장학금 1차",
      startsAt: "2026-11-24T09:00:00+09:00",
      endsAt: "2027-01-08T18:00:00+09:00",
      amount: null,
      summary: "",
      evidenceQuote: "",
      sourceUrl: "https://www.kosaf.go.kr",
      sourceLabel: "검수",
      status: "verified",
      target: {},
      verifiedAt: null,
    },
    {
      id: "new-sch-1",
      kind: "scholarship",
      title: "신규 교내 장학금",
      startsAt: "2026-12-18T09:00:00+09:00",
      endsAt: "2026-12-22T18:00:00+09:00",
      amount: "50만원",
      summary: "테스트",
      evidenceQuote: "발췌",
      sourceUrl: "https://example.test/notice",
      sourceLabel: "관리자 검수",
      status: "verified",
      target: {},
      verifiedAt: null,
    },
  ]);
  assert.equal(merged.length, SCHOLARSHIP_CATALOG.length + 1);
  assert.equal(merged.find((item) => item.id === "nat1")?.deadline, "2027-01-08");

  const evals = analyze([converted], student(), NOW);
  const urgent = urgentDeadlines({
    evaluations: evals,
    prepared: [],
    entries: [{ id: "u1", date: "2026-12-21", end: null, title: "수기 마감", memo: "", url: null, ref: null }],
    nowMs: NOW,
    catalog: [converted],
  });
  assert.deepEqual(urgent.map((u) => u.key), ["entry:u1", "sch:sched_new-sch-1"]);

  const urgentAfterSubmit = urgentDeadlines({
    evaluations: evals,
    prepared: [{ id: "p1", sid: "sched_new-sch-1", status: "제출 완료", memo: "", deadline: "2026-12-22", docs: [] }],
    entries: [],
    nowMs: NOW,
    catalog: [converted],
  });
  assert.equal(urgentAfterSubmit.length, 0);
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

test("daysUntil·ddayLabel은 KST 날짜 차이를 쓰고 마감 시각 경과 시 마감 지남을 돌려준다", () => {
  assert.equal(daysUntil("2027-01-07", Date.parse("2027-01-06T23:00:00+09:00"), "18:00"), 1);
  assert.equal(ddayLabel("2027-01-07", Date.parse("2027-01-06T23:00:00+09:00"), "18:00"), "1일 남음");

  assert.equal(daysUntil("2027-01-07", Date.parse("2027-01-07T09:00:00+09:00"), "18:00"), 0);
  assert.equal(ddayLabel("2027-01-07", Date.parse("2027-01-07T09:00:00+09:00"), "18:00"), "오늘 마감");

  assert.equal(daysUntil("2027-01-07", Date.parse("2027-01-07T18:00:00+09:00"), "18:00"), 0);
  assert.equal(ddayLabel("2027-01-07", Date.parse("2027-01-07T18:00:00+09:00"), "18:00"), "오늘 마감");

  assert.equal(daysUntil("2027-01-07", Date.parse("2027-01-07T19:00:00+09:00"), "18:00"), -1);
  assert.equal(ddayLabel("2027-01-07", Date.parse("2027-01-07T19:00:00+09:00"), "18:00"), "마감 지남");

  assert.equal(daysUntil("2027-01-07", Date.parse("2027-01-07T23:30:00+09:00"), null), 0);
  assert.equal(ddayLabel("2027-01-07", Date.parse("2027-01-07T23:30:00+09:00"), null), "오늘 마감");

  assert.equal(daysUntil("2027-01-07", Date.parse("2027-01-08T10:00:00+09:00"), "18:00"), -1);
  assert.equal(ddayLabel("2027-01-07", Date.parse("2027-01-08T10:00:00+09:00"), "18:00"), "마감 지남");

  assert.equal(daysUntil("2027-02-30", NOW), null);

  const nat1 = byId("nat1");
  const evals = analyze([nat1], student(), Date.parse("2027-01-07T19:00:00+09:00"));
  assert.equal(
    urgentDeadlines({
      evaluations: evals,
      prepared: [],
      entries: [],
      nowMs: Date.parse("2027-01-07T19:00:00+09:00"),
      catalog: [nat1],
    }).length,
    0,
  );
});

test("카드에서 넣은 일정과 달력의 공고에서 넣은 일정은 같은 것으로 본다", () => {
  const notice = { ...SEED_SCHEDULES.find((item) => item.id === "kosaf-national-2027-1")!, id: "db-1", catalogKey: "nat1" };
  const catalog = mergeCatalogWithSchedules(SCHOLARSHIP_CATALOG, [notice]);
  const put = (ref: string, date = "2027-01-07") => parseEntries([{ id: "e1", date, end: null, title: "국가장학금 마감", memo: "", url: null, ref }]);
  assert.equal(findLinkedEntry(put("sch:nat1"), "sched:db-1", catalog, NOW)?.id, "e1");
  assert.equal(findLinkedEntry(put("sched:db-1"), "sch:nat1", catalog, NOW)?.id, "e1");
  assert.equal(findLinkedEntry(put("sch:nat3"), "sched:db-1", catalog, NOW), null);
  // 지난 회차에 넣은 일정은 새 회차를 넣는 데 방해하지 않는다
  assert.equal(findLinkedEntry(put("sch:nat1", "2026-06-20"), "sch:nat1", catalog, NOW), null);

  const soon = Date.parse("2027-01-05T09:00:00+09:00");
  const urgent = (entries: ReturnType<typeof put>, received: readonly string[], nowMs = soon) =>
    urgentDeadlines({ evaluations: analyze(withoutReceived(catalog, received, nowMs), student(), nowMs), prepared: [], entries, nowMs, catalog }).map((item) => item.key);
  assert.equal(urgent(put("sched:db-1"), []).filter((key) => key.includes("nat1") || key.startsWith("entry")).length, 1);
  // 이미 받았거나 마감 시각이 지난 장학금은 달력에 넣어 두었어도 재촉하지 않는다
  assert.equal(urgent(put("sch:nat1"), ["nat1__2027-01-07"]).some((key) => key.startsWith("entry")), false);
  assert.equal(urgent(put("sch:nat1"), [], Date.parse("2027-01-07T19:00:00+09:00")).some((key) => key.startsWith("entry")), false);
});

test("aiExplainConsent는 허용된 값만 읽고 나머지는 빈 문자열로 돌려준다", async () => {
  const { parseProfile } = await import("../src/lib/manager-engine.ts");
  assert.equal(parseProfile({ aiExplainConsent: "with_profile" }).aiExplainConsent, "with_profile");
  assert.equal(parseProfile({ aiExplainConsent: "notice_only" }).aiExplainConsent, "notice_only");
  assert.equal(parseProfile({ aiExplainConsent: "invalid" }).aiExplainConsent, "");
});

test("categoryForDocName은 부분 키워드로 서류함 카테고리를 맞춘다", () => {
  assert.equal(categoryForDocName("성적증명서(직전학기)"), "transcript");
  assert.equal(categoryForDocName("본인 통장사본"), "bank");
  assert.equal(categoryForDocName("주민등록등본 1부"), "income");
  assert.equal(categoryForDocName("토익 성적표"), "lang");
  assert.equal(categoryForDocName("알 수 없는 별지"), "etc");
});

test("scheduleToScholarship은 빈 조건을 적합도 중으로 낮추고 제출 서류를 준비함 파일과 연결한다", () => {
  const emptyTarget = scheduleToScholarship({
    id: "empty-1",
    kind: "scholarship",
    title: "조건 미정 공지",
    startsAt: null,
    endsAt: "2027-01-10T18:00:00+09:00",
    amount: null,
    summary: "원문 확인",
    evidenceQuote: "",
    sourceUrl: "https://example.test/empty",
    sourceLabel: "관리자 검수",
    status: "verified",
    target: {},
    verifiedAt: "2026-12-20T09:00:00+09:00",
  });
  const emptyEval = evaluateScholarship(emptyTarget, student());
  assert.equal(emptyEval.eligible, true);
  assert.equal(emptyEval.fit, "중");

  const richTarget = scheduleToScholarship({
    id: "rich-1",
    kind: "scholarship",
    title: "지역 우수 장학금",
    startsAt: "2026-12-18T09:00:00+09:00",
    endsAt: "2027-01-15T18:00:00+09:00",
    amount: "100만원",
    summary: "설명",
    evidenceQuote: "발췌",
    sourceUrl: "https://example.test/rich",
    sourceLabel: "관리자 검수",
    status: "verified",
    target: {
      maxSemester: 6,
      requiresParttimeJob: true,
      minGpa: 3.44,
      gpaScale: "4.3",
      minCredits: 12,
      regions: ["경기도", "서울"],
      needAny: ["singleParent", "basic"],
    },
    requiredDocuments: ["성적증명서(직전학기)", "본인 통장사본"],
    eligibility: ["평점 3.44/4.3 이상"],
    howToApply: "이메일 제출",
    verifiedAt: "2026-12-20T09:00:00+09:00",
  });
  assert.equal(richTarget.howToApply, "이메일 제출");
  assert.deepEqual(richTarget.eligibilityLines, ["평점 3.44/4.3 이상"]);
  assert.equal(
    evaluateScholarship(richTarget, student({ partTime: "yes", gpa: "3.6", gpaMax: "4.5", region: "경기", basic: true })).fit,
    "상",
  );
  assert.equal(
    evaluateScholarship(richTarget, student({ partTime: "yes", gpa: "3.5", gpaMax: "4.5", region: "경기", basic: true })).eligible,
    false,
  );
  assert.equal(
    evaluateScholarship(richTarget, student({ partTime: "no", gpa: "3.6", gpaMax: "4.5", region: "경기", basic: true })).eligible,
    false,
  );
  assert.equal(
    evaluateScholarship(richTarget, student({ partTime: "yes", semesters: "7", gpa: "3.6", gpaMax: "4.5", region: "경기", basic: true })).eligible,
    false,
  );
  assert.equal(
    evaluateScholarship(richTarget, student({ partTime: "yes", gpa: "3.6", gpaMax: "4.5", region: "부산", basic: true })).eligible,
    false,
  );

  const subRegion = scheduleToScholarship({
    id: "sub-1",
    kind: "scholarship",
    title: "수원 장학금",
    startsAt: null,
    endsAt: null,
    amount: null,
    summary: "",
    evidenceQuote: "",
    sourceUrl: "https://example.test/suwon",
    sourceLabel: "관리자 검수",
    status: "verified",
    target: { regions: ["수원시"] },
    verifiedAt: null,
  });
  assert.equal(evaluateScholarship(subRegion, student({ region: "경기" })).fit, "중");

  let seq = 0;
  const prep = createPrepared(
    richTarget,
    [
      file({ id: "t1", cat: "transcript", added: 10 }),
      file({ id: "b1", cat: "bank", added: 20 }),
    ],
    () => `p${(seq += 1)}`,
  );
  assert.equal(prep.docs[0]?.fileId, "t1");
  assert.equal(prep.docs[1]?.fileId, "b1");
});

test("parseProfile은 경기대 학과로 단과대학과 내부 계열을 자동 백필하고 단과대·복수전공 판정에 쓴다", async () => {
  const { parseProfile } = await import("../src/lib/manager-engine.ts");
  const biz = parseProfile({ major: "경영학부" });
  assert.equal(biz.college, "소프트웨어경영대학");
  assert.equal(biz.field, "인문·사회");

  const cs = parseProfile({ major: "컴퓨터공학부" });
  assert.equal(cs.college, "소프트웨어경영대학");
  assert.equal(cs.field, "이공·자연");

  const collegeRule: Scholarship = {
    ...byId("cmerit"),
    id: "c_college",
    rules: { majors: ["소프트웨어경영대학"] },
  };
  assert.equal(evaluateScholarship(collegeRule, student({ major: "경영학부", college: "소프트웨어경영대학" })).eligible, true);
  assert.equal(evaluateScholarship(collegeRule, student({ major: "컴퓨터공학전공" })).eligible, true);
  assert.equal(evaluateScholarship(collegeRule, student({ major: "국어국문학과" })).eligible, false);

  const humRule: Scholarship = {
    ...byId("cmerit"),
    id: "c_hum",
    rules: { fields: ["인문·사회"] },
  };
  assert.equal(
    evaluateScholarship(humRule, student({ major: "AI컴퓨터공학부", field: "이공·자연", doubleMajor: true, major2: "경영학부" })).eligible,
    true,
  );

  // 단과대학 이름('소프트웨어경영대학') 때문에 AI컴퓨터공학부 학생이 '경영' 대상 공고에 일치하면 안 된다.
  const bizOnlyRule: Scholarship = {
    ...byId("cmerit"),
    id: "c_biz_only",
    rules: { majors: ["경영"] },
  };
  assert.equal(
    evaluateScholarship(bizOnlyRule, student({ major: "AI컴퓨터공학부" })).eligible,
    false,
  );
  assert.equal(
    evaluateScholarship(bizOnlyRule, student({ major: "경영학부" })).eligible,
    true,
  );

  // 단과대학 키워드('인문', '사회과학')가 부분 일치로 통과되면 안 된다.
  const humCollegeKeyword: Scholarship = {
    ...byId("cmerit"),
    id: "c_hum_kw",
    rules: { majors: ["인문"] },
  };
  assert.equal(
    evaluateScholarship(humCollegeKeyword, student({ major: "사학과" })).eligible,
    false,
  );
  const socCollegeKeyword: Scholarship = {
    ...byId("cmerit"),
    id: "c_soc_kw",
    rules: { majors: ["사회과학"] },
  };
  assert.equal(
    evaluateScholarship(socCollegeKeyword, student({ major: "법학과" })).eligible,
    false,
  );

  // 옛 저장값의 잘못된 계열/단과대학보다 공식 학과 표의 값을 우선한다.
  const fixedOld = parseProfile({ major: "경영학부", field: "이공·자연", college: "잘못된단과대" });
  assert.equal(fixedOld.field, "인문·사회");
  assert.equal(fixedOld.college, "소프트웨어경영대학");

  // 역방향 부분 일치·짧은 키워드 오탐 차단 및 단과대 별칭 정확 일치 검증.
  const matchMajor = (studentMajor: string, targets: readonly string[]): boolean =>
    evaluateScholarship(
      { ...byId("cmerit"), id: "c_match_case", rules: { majors: [...targets] } },
      student({ major: studentMajor }),
    ).eligible;

  // 불일치해야 하는 케이스
  assert.equal(matchMajor("사학과", ["역사학과"]), false);
  assert.equal(matchMajor("경영학부", ["관광경영학과"]), false);
  assert.equal(matchMajor("경영학부", ["국제경영학과"]), false);
  assert.equal(matchMajor("행정학과", ["경찰행정학과"]), false);
  assert.equal(matchMajor("화학과", ["생화학과"]), false);
  assert.equal(matchMajor("AI컴퓨터공학부", ["AI"]), false);
  assert.equal(matchMajor("AI컴퓨터공학부", ["공학"]), false);
  assert.equal(matchMajor("국제학전공", ["정보"]), false);
  assert.equal(matchMajor("AI컴퓨터공학부", ["경영대학"]), false);

  // 일치해야 하는 케이스
  assert.equal(matchMajor("전자공학부", ["공과대학"]), true);
  assert.equal(matchMajor("사학과", ["인문대"]), true);
  assert.equal(matchMajor("경영학부", ["경영대학"]), true);
  assert.equal(matchMajor("경영학전공", ["경영대학"]), true);
  assert.equal(matchMajor("법학과", ["사회과학대학 전체"]), true);
  assert.equal(matchMajor("컴퓨터공학전공", ["AI컴퓨터공학부"]), true);
  assert.equal(matchMajor("컴퓨터공학전공", ["컴퓨터공학과"]), true);
  assert.equal(matchMajor("경영학부", ["경영학과"]), true);
});

test("nextCycleGuidance는 마감 후 반복 장학금에만 다음 회차 안내를 돌려준다", () => {
  const mj1 = byId("mj1");
  const beforeDeadline = Date.parse("2026-12-01T10:00:00+09:00");
  const afterDeadline = Date.parse("2027-01-10T10:00:00+09:00");
  assert.equal(nextCycleGuidance(mj1, beforeDeadline), null);
  const mj1After = nextCycleGuidance(mj1, afterDeadline);
  assert.ok(mj1After);
  assert.equal(mj1After.badge, "다음 회차 예정");
  assert.match(mj1After.summary, /6월·12월경/);

  const semFallback = nextCycleGuidance(
    { deadline: "2026-12-01", deadlineTime: null, recurring: "semester" },
    afterDeadline,
  );
  assert.equal(semFallback?.badge, "다음 학기 예정");

  const annualFallback = nextCycleGuidance(
    { deadline: "2026-12-01", deadlineTime: null, recurring: "annual" },
    afterDeadline,
  );
  assert.equal(annualFallback?.badge, "내년 모집 예정");

  const oneOff = nextCycleGuidance(
    { deadline: "2026-12-01", deadlineTime: null, recurring: "once" },
    afterDeadline,
  );
  assert.equal(oneOff, null);

  // 마감일이 미정(null)인 반복 장학금도 정기 모집 안내를 돌려준다.
  const openHint = nextCycleGuidance(byId("natbest"), afterDeadline);
  assert.equal(openHint?.badge, "정기 모집");
  const openSemester = nextCycleGuidance(
    { deadline: null, deadlineTime: null, recurring: "semester" },
    afterDeadline,
  );
  assert.equal(openSemester?.badge, "매 학기 모집");
  assert.equal(
    nextCycleGuidance({ deadline: null, deadlineTime: null, recurring: "annual" }, afterDeadline)?.badge,
    "매년 모집",
  );
  assert.equal(
    nextCycleGuidance({ deadline: null, deadlineTime: null, recurring: "once" }, afterDeadline),
    null,
  );
});

test("createDemoStudentProfile은 PII와 AI 동의를 비운 채 parseManagerState를 통과하고, 지금 신청할 수 있는 장학금이 먼저 나온다", () => {
  const demo = createDemoStudentProfile();
  assert.equal(demo.realName, "");
  assert.equal(demo.studentId, "");
  assert.equal(demo.phone, "");
  assert.equal(demo.aiExplainConsent, "");
  assert.equal(demo.plan.career.aiConsent, false);
  assert.equal(demo.plan.career.aiConsentUpdatedAt, null);
  assert.equal(demo.plan.answered, true);
  assert.equal(demo.major, "컴퓨터공학전공");

  const roundtrip = parseManagerState({ profile: demo, cats: [], custom: [], prepared: [], received: [], entries: [] });
  assert.equal(roundtrip.profile.major, "컴퓨터공학전공");
  assert.equal(roundtrip.profile.gpa, "3.85");
  assert.equal(roundtrip.profile.plan.earned, 89);

  const nowMs = Date.parse("2026-12-22T14:00:00+09:00");
  const evaluations = analyze(SCHOLARSHIP_CATALOG, roundtrip.profile, nowMs);
  const summary = summarize(evaluations, nowMs);
  // 마감 16일 전인 국가장학금이 맨 위, 공고를 봐야 하는 교내 장학금은 그 아래
  assert.deepEqual(evaluations.slice(0, 2).map((item) => [item.scholarship.id, item.fit]), [["nat1", "상"], ["natwork", "상"]]);
  assert.equal(summary.상, 2);
  assert.ok(summary.중 >= 1 && summary.정보 >= 1 && summary.유형 >= 1, JSON.stringify(summary));
});

test("짧은 학과명(법학·화학·사학), 약칭(국문·통계·디자인), 묶음 표기(경영·회계·세무 계열)를 정확히 판정한다", () => {
  const mk = (majors: string[]): Scholarship => ({
    ...byId("cmerit"),
    id: "custom_major_test",
    rules: { majors },
  });
  const checkMajor = (studentMajor: string, ruleMajors: string[]): boolean =>
    evaluateScholarship(mk(ruleMajors), { ...student(), major: studentMajor }).eligible;

  // 한 글자 어간 + '학' 원형 매칭
  assert.equal(checkMajor("법학과", ["법학부"]), true);
  assert.equal(checkMajor("법학과", ["법학"]), true);
  assert.equal(checkMajor("화학과", ["화학"]), true);
  assert.equal(checkMajor("사학과", ["사학"]), true);

  // 오탐은 계속 차단
  assert.equal(checkMajor("화학과", ["생화학과"]), false);
  assert.equal(checkMajor("사학과", ["역사학과"]), false);
  assert.equal(checkMajor("경영학부", ["관광경영학과"]), false);
  assert.equal(checkMajor("행정학과", ["경찰행정학과"]), false);

  // 경기대 약칭 및 묶음 표기
  assert.equal(checkMajor("국어국문학과", ["국문학과"]), true);
  assert.equal(checkMajor("응용통계학과", ["통계학과"]), true);
  assert.equal(checkMajor("산업디자인학과", ["디자인학과"]), true);
  assert.equal(checkMajor("회계세무학전공", ["경영·회계·세무 계열"]), true);
});

test("대표 카드와 이어지지 않은 국가장학금 공고도 한 장으로 합쳐, 같은 장학금이 다른 등급으로 두 번 뜨지 않는다", () => {
  const notice = (id: string, title: string, endsAt = "2027-01-07T18:00:00+09:00") => ({
    id,
    kind: "national_scholarship" as const,
    title,
    startsAt: "2026-11-24T09:00:00+09:00",
    endsAt,
    amount: null,
    summary: "",
    evidenceQuote: "",
    sourceUrl: `https://www.kosaf.go.kr/${id}`,
    sourceLabel: "한국장학재단",
    status: "verified" as const,
    target: { maxIncomeBand: 9, note: "기초·차상위~9구간 재학생" },
    verifiedAt: "2026-12-18T09:00:00+09:00",
  });
  const merged = mergeCatalogWithSchedules(SCHOLARSHIP_CATALOG, [
    notice("uuid-1", "국가장학금 1차 신청 (2027년 1학기)"),
    notice("uuid-2", "국가근로장학금 1차 신청 (2027년 1학기)"),
  ]);
  assert.equal(merged.length, SCHOLARSHIP_CATALOG.length);
  const find = (id: string) => merged.find((item) => item.id === id);
  assert.equal(find("nat1")?.sourceUrl, "https://www.kosaf.go.kr/uuid-1");
  assert.equal(find("natwork")?.sourceUrl, "https://www.kosaf.go.kr/uuid-2");
  assert.equal(find("nat3")?.verifiedNotice, undefined);
  // 합친 카드는 소득뿐 아니라 대표 카드의 공식 기준(백분위·이수학점)으로 판정한다
  const nat1 = find("nat1");
  assert.ok(nat1);
  assert.equal(evaluateScholarship(nat1, student({ gpa: "1.5" })).eligible, false);
  // 모르는 이름의 공고는 그대로 새 카드로 남는다
  assert.equal(mergeCatalogWithSchedules(SCHOLARSHIP_CATALOG, [notice("uuid-3", "푸른등대 기부장학금")]).length, SCHOLARSHIP_CATALOG.length + 1);
});

test("글로 적힌 자격이 정리된 규칙보다 많은 공고는 상이 되지 않는다", () => {
  const schedule = {
    id: "partial-1",
    kind: "scholarship" as const,
    title: "학과 발전 장학금",
    startsAt: null,
    endsAt: "2027-01-10T18:00:00+09:00",
    amount: "50만원",
    summary: "",
    evidenceQuote: "",
    sourceUrl: "https://example.test/partial",
    sourceLabel: "관리자 검수",
    status: "verified" as const,
    target: { minGpa: 3 },
    verifiedAt: "2026-12-20T09:00:00+09:00",
  };
  const fitOf = (eligibility: string[]) =>
    evaluateScholarship(scheduleToScholarship({ ...schedule, eligibility }), student()).fit;
  assert.equal(fitOf(["평점 3.0 이상"]), "상");
  assert.equal(fitOf(["평점 3.0 이상", "학과장 추천"]), "중");
  // 자격 줄을 비워 두어도, 규칙 칸에 못 넣은 조건을 메모에 적었으면 다 안다고 하지 않는다
  const noted = scheduleToScholarship({ ...schedule, target: { minGpa: 3, note: "부산·울산·경남 지역 고등학교 출신" } });
  assert.equal(evaluateScholarship(noted, student()).fit, "중");
});

test("공고의 자격 문장에 적힌 소득·성적 기준을 판정에 쓴다", () => {
  const schedule = {
    id: "lines-1",
    kind: "scholarship" as const,
    title: "재단 장학생 모집",
    startsAt: null,
    endsAt: "2027-01-15T23:59:00+09:00",
    amount: null,
    summary: "",
    evidenceQuote: "",
    sourceUrl: "https://example.test/lines",
    sourceLabel: "관리자 검수",
    status: "verified" as const,
    target: {},
    verifiedAt: "2026-12-20T09:00:00+09:00",
  };
  const judge = (eligibility: string[], patch: Partial<ManagerProfile> = {}, target: object = {}) =>
    evaluateScholarship(scheduleToScholarship({ ...schedule, eligibility, target }), student(patch));
  const texts = (evaluation: ReturnType<typeof judge>) => evaluation.gaps.map((gap) => gap.text);

  // 2026-12-24 운영 공고: 5구간 학생에게 '가 구간 이하' 장학금이 '적합도 중'으로 나왔다
  const letter = ["2027년 1학기 기준 3학년 1학기 진학 예정자", "학자금 지원구간 '가 구간' 이하"];
  assert.equal(judge(letter, { bracket: "5" }).eligible, false);
  assert.ok(texts(judge(letter, { bracket: "5" })).includes("소득 3구간 이하 대상 (지금 5구간)"));
  assert.equal(judge(letter, { bracket: "3" }).eligible, true);
  assert.equal(judge(["소득 8구간 이하"], { bracket: "9" }).eligible, false);

  // 직전 학기만 아는데 두 학기 평균을 요구하면 확인으로 남기고, 나머지가 만점이어도 모자라면 뺀다
  const average = ["직전 2개 학기 평점 평균 4.0 이상 (4.5 만점 기준)"];
  assert.ok(texts(judge(average, { gpa: "3.85" })).some((text) => text.includes("최근 2개 학기 평균 4.0/4.5 이상인지 확인해 주세요")));
  assert.equal(judge(average, { gpa: "3.4" }).eligible, false);
  assert.equal(judge(average, { gpa: "4.3" }).eligible, true);

  assert.ok(judge(["직전 학기 백분위 70점"]).checks.some((check) => check.tone === "pass" && check.text.includes("백분위 70점")));

  // 우대·제외·다른 길이 있는 문장은 조건으로 읽지 않는다. 조건 칸에 적은 값이 있으면 그 값이 먼저다
  for (const line of ["소득 3구간 이하 우대", "소득 3구간 이하 우선 선발", "소득 3구간 이하 또는 한부모가족", "학자금 지원구간 1구간 이하는 제외", "경제적 여건이 어려운 자"]) {
    assert.equal(judge([line], { bracket: "7" }).eligible, true, line);
  }
  assert.equal(judge(["소득 3구간 이하"], { bracket: "7" }, { maxIncomeBand: 8 }).eligible, true);
});

test("장학팀이 카드에 연결해 승인한 공고는 날짜뿐 아니라 금액·조건·서류도 바꾼다", () => {
  const notice = {
    id: "linked-1",
    kind: "scholarship" as const,
    title: "2027학년도 1학기 성적향상 장학금",
    startsAt: "2027-01-11T09:00:00+09:00",
    endsAt: "2027-01-22T17:00:00+09:00",
    amount: "1인당 100만 원",
    summary: "",
    evidenceQuote: "",
    sourceUrl: "https://example.test/linked",
    sourceLabel: "관리자 검수",
    status: "verified" as const,
    target: { grades: [2, 3], minGpa: 3, gpaScale: "4.5" as const, minCredits: 12 },
    requiredDocuments: ["신청서", "성적증명서"],
    howToApply: "학과 사무실 제출",
    verifiedAt: "2026-12-20T09:00:00+09:00",
  };
  const cardOf = (patch: object) => mergeCatalogWithSchedules(SCHOLARSHIP_CATALOG, [{ ...notice, ...patch }]).find((item) => item.id === "cimprove");

  const card = cardOf({ catalogKey: "cimprove" });
  assert.ok(card);
  assert.equal(card.amount, "1인당 100만 원");
  assert.equal(card.deadline, "2027-01-22");
  assert.deepEqual(card.docs.map((item) => item.name), ["신청서", "성적증명서"]);
  assert.equal(card.howToApply, "학과 사무실 제출");
  // 옛 이수학점 기준(학년별)은 새 기준으로 바뀌고, 공고에 없는 재학 조건은 남는다
  assert.equal(card.rules.minCredits, 12);
  assert.equal("minCreditsByGrade" in card.rules, false);
  assert.deepEqual(card.rules.status, ["재학"]);
  assert.equal(evaluateScholarship(card, student({ year: "4" })).eligible, false);
  assert.equal(evaluateScholarship(card, student({ credits: "14" })).eligible, true);

  // 공고에 금액·조건·서류가 비어 있으면 카드의 공식 기준을 지우지 않는다
  const kept = cardOf({ catalogKey: "cimprove", amount: null, target: {}, requiredDocuments: [], howToApply: null });
  const before = byId("cimprove");
  assert.deepEqual([kept?.amount, kept?.rules, kept?.docs], [before.amount, before.rules, before.docs]);
});

test("판정 AI가 학교 밖 장학금이라고 본 공고는 교외로 보여 준다", () => {
  const notice = {
    id: "scope-1", kind: "scholarship" as const, title: "재단 장학생 모집", startsAt: null, endsAt: "2027-01-15T23:59:00+09:00", amount: null, summary: "", evidenceQuote: "",
    sourceUrl: "https://example.test/scope", sourceLabel: "관리자 검수", status: "verified" as const, target: {}, verifiedAt: null,
  };
  const check = (choice: string) => ({ engine: "jev" as const, model: "jev", checkedAt: "2026-12-23", notice: 0.9, scope: { choice, confidence: 0.9 }, category: null, facts: [], flagged: false, reasons: [] });
  assert.equal(scheduleToScholarship({ ...notice, aiCheck: check("교외") }).kind, "교외");
  assert.equal(scheduleToScholarship({ ...notice, aiCheck: check("교내") }).kind, "교내");
  assert.equal(scheduleToScholarship(notice).kind, "교내");
});

// ── 서로 맞물린 조건(2026-12-30 점검) ───────────────────────────────────────

const linesOf = (id: string, over: Partial<ManagerProfile>) =>
  evaluateScholarship(byId(id), student(over)).checks.map((check) => `${check.tone} ${check.text}`);

test("함께 받을 수 없는 장학금은 양쪽 카드에 모두 적히고, 하나를 받았으면 둘 다 빠진다", () => {
  for (const item of SCHOLARSHIP_CATALOG) {
    for (const other of item.exclusiveWith ?? []) {
      assert.ok(byId(other.id).exclusiveWith?.some((back) => back.id === item.id), `${item.id} ↔ ${other.id}`);
    }
  }
  assert.ok(linesOf("nat1", {}).some((line) => /다자녀 장학금과 함께 받을 수 없어요/.test(line)));
  assert.ok(linesOf("nat3", { children: "3" }).some((line) => /1유형과 함께 받을 수 없어요/.test(line)));
  for (const id of ["nat1", "nat3"]) {
    const left = withoutReceived(SCHOLARSHIP_CATALOG, [`${id}__2027-01-07`], NOW).map((item) => item.id);
    assert.ok(!left.includes("nat1") && !left.includes("nat3"), id);
  }
});

test("0구간만 고른 학생은 기초·차상위 대상 장학금에서 탈락하지 않는다", () => {
  const forLow = (needAny: readonly ("basic" | "nearPoor" | "disabled")[]) => ({ ...byId("lowinc"), varies: false, generic: false, rules: { needAny } });
  const tone = (needAny: readonly ("basic" | "nearPoor" | "disabled")[]) => evaluateScholarship(forLow(needAny), student({ bracket: "0" })).checks[0]?.tone;
  assert.equal(tone(["basic", "nearPoor"]), "pass");
  assert.equal(tone(["basic"]), "need");
  assert.equal(tone(["disabled"]), "fail");
});

test("국가장학금은 졸업·초과학기 학생의 이수학점을 보지 않고, 횟수는 확인으로 남긴다", () => {
  const passes = (over: Partial<ManagerProfile>) => evaluateScholarship(byId("nat1"), student(over));
  assert.equal(passes({ year: "3", credits: "9" }).eligible, false);
  assert.equal(passes({ year: "4", semesters: "8", status: "졸업예정", credits: "6" }).eligible, true);
  const senior = passes({ year: "4", semesters: "8", credits: "9" });
  assert.equal(senior.eligible, true);
  assert.ok(senior.gaps.some((gap) => /졸업하는 학기면/.test(gap.text)));
  assert.ok(linesOf("nat1", { year: "4", semesters: "9", credits: "9" }).some((line) => /^need 모두 8번까지만/.test(line)));
  assert.ok(!linesOf("nat1", { year: "5", semesters: "9", major: "건축학과" }).some((line) => /모두 \d+번까지만/.test(line)));
  assert.ok(linesOf("nat1", { status: "휴학" }).some((line) => /등록휴학/.test(line)));
});

test("미래잡끼는 초과학기생을 빼고, 졸업예정자는 확인으로 남긴다", () => {
  const type2 = (over: Partial<ManagerProfile>) => evaluateScholarship(byId("mj2"), student({ year: "4", kguPoints: "500", ...over }));
  assert.equal(type2({ semesters: "8" }).fit, "상");
  assert.equal(type2({ semesters: "8", status: "졸업예정" }).fit, "중");
  assert.equal(type2({ semesters: "9" }).eligible, false);
  assert.equal(type2({ semesters: "10", major: "건축학과" }).eligible, true);
  assert.equal(type2({ semesters: "8", status: "휴학" }).eligible, false);
  assert.equal(evaluateScholarship(byId("mj1"), student({ semesters: "9", hasCert: true, certs: ["정보처리기사"] })).eligible, false);
});

test("알바 여부를 답하지 않았으면 없다고 보지 않는다", () => {
  const work = { ...byId("corp"), varies: false, generic: false, rules: { requiresParttimeJob: true } };
  assert.equal(evaluateScholarship(work, student({ partTime: "" })).checks[0]?.tone, "need");
  assert.equal(evaluateScholarship(work, student({ partTime: "no" })).checks[0]?.tone, "fail");
  assert.equal(toCalendarProfile(student({ partTime: "" })).hasParttimeJob, null);
  // 예전 저장본: 켜 둔 것은 있음, 꺼진 것은 아직 모름
  assert.equal(parseProfile({ hasJob: true }).partTime, "yes");
  assert.equal(parseProfile({ hasJob: false }).partTime, "");
});

test("직접 추가한 장학금에는 적지 않은 조건을 붙이지 않는다", () => {
  const [own] = parseManagerState({ custom: [{ id: "c_1", name: "동문회 장학금", rules: { status: ["재학"], minGpa: 3 } }] }).custom;
  assert.ok(own);
  assert.equal(evaluateScholarship(own, student({ status: "휴학", gpa: "3.5" })).fit, "상");
});
