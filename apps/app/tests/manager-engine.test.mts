import assert from "node:assert/strict";
import { test } from "node:test";

import { createDemoStudentProfile } from "../src/content/demo-student.ts";
import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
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
  fileMatchesDoc,
  findEntryByRef,
  googleCalendarUrl,
  INFO_SECTIONS,
  isReceivedActive,
  mergeCatalogWithSchedules,
  missingFields,
  nextCycleGuidance,
  parseEntries,
  parseManagerState,
  parseReceived,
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

test("미래잡끼 유형Ⅰ은 자격증이나 어학 성적이 있어야 하고, 없으면 준비형으로 분류되며 둘 중 하나의 서류로 받는다", () => {
  const mj1 = byId("mj1");
  const missingCert = evaluateScholarship(mj1, student());
  assert.equal(missingCert.eligible, false);
  assert.equal(missingCert.preparable, true);
  assert.equal(evaluateScholarship(mj1, student({ hasLang: true })).eligible, true);
  const [required] = mj1.docs;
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

test("추천 순서: 신청 가능 → 준비하면 가능 → 제외", () => {
  const list = analyze(SCHOLARSHIP_CATALOG, student(), NOW);
  const firstExcluded = list.findIndex((item) => !item.eligible);
  assert.ok(firstExcluded > 0);
  assert.ok(list.slice(firstExcluded).every((item) => !item.eligible));
  const summary = summarize(list);
  assert.ok(summary.준비 > 0);
  assert.equal(summary.상 + summary.중 + summary.하 + summary.준비 + summary.제외, SCHOLARSHIP_CATALOG.length);
  const firstHardExcluded = list.findIndex((item) => !item.eligible && !item.preparable);
  if (firstHardExcluded >= 0) {
    assert.ok(list.slice(firstHardExcluded).every((item) => !item.eligible && !item.preparable));
  }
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

test("학년별 최소 이수학점(1~3학년 17 / 4학년 11)과 학과·계열 조건을 판단한다", () => {
  const cmerit = byId("cmerit");
  assert.equal(evaluateScholarship(cmerit, student({ year: "3", credits: "16" })).eligible, false);
  assert.equal(evaluateScholarship(cmerit, student({ year: "3", credits: "17" })).eligible, true);
  assert.equal(evaluateScholarship(cmerit, student({ year: "4", credits: "11" })).eligible, true);
  assert.equal(evaluateScholarship(cmerit, student({ year: "", credits: "15" })).fit, "중");

  const customMajor: Scholarship = {
    ...cmerit,
    id: "c_major",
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
  assert.equal(key, "nat1__2027-01-07");
  assert.equal(isReceivedActive(nat1, [key], NOW), true);
  assert.equal(withoutReceived([nat1], [key], NOW).length, 0);
  const afterDeadline = Date.parse("2027-01-08T12:00:00+09:00");
  assert.equal(isReceivedActive(nat1, [key], afterDeadline), false);
  assert.equal(withoutReceived([nat1], [key], afterDeadline).length, 1);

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
  assert.equal(findEntryByRef(entries, "sch:nat1")?.id, "e1");
  assert.equal(findEntryByRef(entries, "sch:nat3"), null);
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
  });
  assert.deepEqual(urgent.map((u) => u.key), ["entry:u1", "sch:sched_new-sch-1"]);

  const urgentAfterSubmit = urgentDeadlines({
    evaluations: evals,
    prepared: [{ id: "p1", sid: "sched_new-sch-1", status: "제출 완료", memo: "", deadline: "2026-12-22", docs: [] }],
    entries: [],
    nowMs: NOW,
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
  assert.equal(ddayLabel("2027-01-07", Date.parse("2027-01-06T23:00:00+09:00"), "18:00"), "D-1");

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
    }).length,
    0,
  );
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
    evaluateScholarship(richTarget, student({ hasJob: true, gpa: "3.6", gpaMax: "4.5", region: "경기", basic: true })).fit,
    "상",
  );
  assert.equal(
    evaluateScholarship(richTarget, student({ hasJob: true, gpa: "3.5", gpaMax: "4.5", region: "경기", basic: true })).eligible,
    false,
  );
  assert.equal(
    evaluateScholarship(richTarget, student({ hasJob: false, gpa: "3.6", gpaMax: "4.5", region: "경기", basic: true })).eligible,
    false,
  );
  assert.equal(
    evaluateScholarship(richTarget, student({ hasJob: true, semesters: "7", gpa: "3.6", gpaMax: "4.5", region: "경기", basic: true })).eligible,
    false,
  );
  assert.equal(
    evaluateScholarship(richTarget, student({ hasJob: true, gpa: "3.6", gpaMax: "4.5", region: "부산", basic: true })).eligible,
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

test("createDemoStudentProfile은 PII와 AI 동의를 비운 채 parseManagerState를 통과하고 다수 장학금을 추천한다", () => {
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

  const evaluations = analyze(SCHOLARSHIP_CATALOG, roundtrip.profile, Date.parse("2026-12-21T09:00:00+09:00"));
  const summary = summarize(evaluations);
  assert.ok(summary.상 >= 3, `상 등급 장학금이 3건 이상이어야 함: ${JSON.stringify(summary)}`);
  assert.ok(summary.중 >= 1, `중 등급 장학금이 1건 이상이어야 함: ${JSON.stringify(summary)}`);
  assert.ok(summary.하 >= 1, `하 등급 장학금이 1건 이상이어야 함: ${JSON.stringify(summary)}`);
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
