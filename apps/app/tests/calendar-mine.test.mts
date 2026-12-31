import assert from "node:assert/strict";
import { test } from "node:test";

import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import {
  entriesOn,
  entriesToSync,
  entryToExport,
  hasPublicMatching,
  mergeManagerStates,
  publicMatchesFor,
  publicToEntryDraft,
  regionTokens,
  eventName,
  marksToExport,
} from "../src/lib/calendar-mine.ts";
import type { PublicScholarship } from "../src/lib/live-data.ts";
import { DEFAULT_STATE, ENTRY_MAX, entryDraftFor, parseEntries, parseManagerState } from "../src/lib/manager-engine.ts";

const entry = (over: Record<string, unknown>) => ({
  id: "e1",
  date: "2027-01-07",
  end: null,
  title: "국가장학금 마감",
  memo: "",
  url: null,
  ref: "sch:nat1",
  ...over,
});

test("parseEntries는 틀린 일정을 버리고 날짜순으로 둔다", () => {
  const parsed = parseEntries([
    entry({ id: "b", date: "2027-02-01" }),
    entry({ id: "a", date: "2027-01-07", memo: "  서류 챙기기  " }),
    entry({ id: "a", date: "2027-03-01" }), // 같은 id
    entry({ id: "bad date", date: "2027-01-07" }),
    entry({ id: "c", date: "2027-13-01" }),
    entry({ id: "d", title: "", memo: "" }),
    entry({ id: "e", end: "2027-01-01", url: "javascript:alert(1)", ref: "<script>" }),
    "nope",
  ]);
  assert.deepEqual(
    parsed.map((item) => item.id),
    ["a", "e", "b"],
  );
  assert.equal(parsed[0]?.memo, "서류 챙기기");
  const e = parsed.find((item) => item.id === "e");
  assert.equal(e?.end, null, "끝이 시작보다 앞이면 버린다");
  assert.equal(e?.url, null);
  assert.equal(e?.ref, null);
  assert.equal(parseEntries("x").length, 0);
});

test("parseEntries는 제목·메모 길이와 개수를 묶는다", () => {
  const [long] = parseEntries([entry({ title: "가".repeat(200), memo: "나".repeat(900) })]);
  assert.equal(long?.title.length, 80);
  assert.equal(long?.memo.length, 500);
  const many = parseEntries(Array.from({ length: ENTRY_MAX + 20 }, (_, i) => entry({ id: `e${i}` })));
  assert.equal(many.length, ENTRY_MAX);
});

test("저장된 상태에 entries가 없으면 빈 목록이다", () => {
  assert.deepEqual(parseManagerState({}).entries, []);
  assert.equal(parseManagerState({ entries: [entry({})] }).entries.length, 1);
});

test("entryDraftFor는 마감일이 있으면 그날로, 금액·기간을 메모에 넣는다", () => {
  const nat1 = SCHOLARSHIP_CATALOG.find((item) => item.id === "nat1");
  assert.ok(nat1);
  const open = Date.parse("2026-12-23T12:00:00+09:00");
  const draft = entryDraftFor(nat1, open);
  assert.equal(draft.date, "2027-01-07");
  assert.equal(draft.ref, "sch:nat1");
  assert.match(draft.title, /마감$/);
  assert.match(draft.memo, /금액: .*600만/);
  const cmerit = SCHOLARSHIP_CATALOG.find((item) => item.id === "cmerit");
  assert.ok(cmerit);
  assert.equal(entryDraftFor(cmerit, open).date, null);
});

test("마감이 지난 장학금은 지난 날짜 대신 다음 공고를 확인할 날을 넣는다", () => {
  const byId = (id: string) => {
    const found = SCHOLARSHIP_CATALOG.find((item) => item.id === id);
    assert.ok(found, id);
    return found;
  };
  const closed = Date.parse("2026-12-23T12:00:00+09:00");
  const mj1 = entryDraftFor(byId("mj1"), closed);
  assert.equal(mj1.title, "미래잡끼 장학금 유형Ⅰ (어학·자격증) 다음 공고 확인");
  // 학교 연간 안내는 6월·12월 첫째 주 신청이다. 그 2주 전
  assert.equal(mj1.date, "2027-05-18");
  assert.equal(entryDraftFor(byId("mj1"), Date.parse("2027-06-20T12:00:00+09:00")).date, "2027-11-17");
  // 신청하는 달을 모르는 장학금은 날짜를 지어내지 않는다
  assert.equal(entryDraftFor(byId("nat1"), Date.parse("2027-01-20T12:00:00+09:00")).date, null);
  // 마감 전이면 전과 같다
  assert.equal(entryDraftFor(byId("mj1"), Date.parse("2026-12-01T12:00:00+09:00")).date, "2026-12-04");
});

test("목록의 금액은 출처 있는 숫자로 채웠다", () => {
  for (const id of ["nat1", "nat3", "natwork", "natbest", "vet", "cmerit", "cimprove", "cwork", "cserve", "csib"]) {
    const item = SCHOLARSHIP_CATALOG.find((candidate) => candidate.id === id);
    assert.ok(item, id);
    assert.match(item.amount, /\d/, `${id} 금액에 숫자가 있어야 한다: ${item.amount}`);
  }
  // 다솜장학금은 학교 안내에 금액이 없다. 예전에 근거 없이 적었던 "수업료 50%"가 되돌아오지 않게 한다
  assert.doesNotMatch(SCHOLARSHIP_CATALOG.find((item) => item.id === "cneed")?.amount ?? "", /\d/);
  const nat3 = SCHOLARSHIP_CATALOG.find((item) => item.id === "nat3");
  assert.equal(nat3?.deadline, "2027-01-07", "다자녀는 국가장학금과 같은 날 마감");
});

test("entriesOn은 기간으로 넣은 일정을 시작하는 날과 끝나는 날에만 고른다", () => {
  const entries = parseEntries([
    entry({ id: "one", date: "2027-01-07" }),
    entry({ id: "range", date: "2027-01-05", end: "2027-01-09", title: "서류 모으기" }),
  ]);
  assert.deepEqual(
    entriesOn(entries, "2027-01-07").map((item) => item.id),
    ["one"],
  );
  assert.deepEqual(
    entriesOn(entries, "2027-01-09").map((item) => item.id),
    ["range"],
  );
  assert.equal(entriesOn(entries, "2027-01-05").length, 1);
  assert.equal(entriesOn(entries, "2027-01-10").length, 0);
});

const pub = (over: Partial<PublicScholarship>): PublicScholarship => ({
  name: "장학금",
  org: "어느재단",
  orgType: "기타",
  kind: "장학금",
  start: "2026-12-01",
  end: "2026-12-31",
  support: "100만원",
  income: null,
  grade: null,
  link: null,
  schools: null,
  years: null,
  majors: null,
  region: null,
  need: null,
  recommend: null,
  ...over,
});

test("publicMatchesFor는 유형에 맞는 공고만 마감 빠른 순으로 고른다", () => {
  const items = [
    pub({ name: "한부모 가정 장학금", end: "2027-01-10" }),
    pub({ name: "장애 대학생 지원", support: "200만원" }),
    pub({ name: "SOS 장학금", org: "영천시장학회", orgType: "지자체(출자출연기관)" }),
    pub({ name: "수원 인재 장학금", org: "수원시청", orgType: "지자체(출자출연기관)", end: "2026-12-20" }),
    pub({ name: "희망 장학금", income: "기초생활수급자, 차상위계층" }),
  ];
  assert.deepEqual(
    publicMatchesFor("single", items, "").map((item) => item.name),
    ["한부모 가정 장학금"],
  );
  assert.deepEqual(
    publicMatchesFor("dis", items, "").map((item) => item.name),
    ["장애 대학생 지원"],
  );
  assert.deepEqual(
    publicMatchesFor("lowinc", items, "").map((item) => item.name),
    ["희망 장학금"],
  );
  assert.deepEqual(
    publicMatchesFor("local", items, "경기 수원시").map((item) => item.name),
    ["수원 인재 장학금"],
  );
  assert.equal(publicMatchesFor("local", items, "").length, 2, "거주지를 비우면 지자체 공고 전부");
  const corpItems = [
    ...items,
    pub({ name: "교통사고 생계지원금", org: "화물복지재단" }),
    pub({ name: "장학생", org: "박신양FUN장학회" }),
    pub({ name: "국가근로장학금", org: "(재)한국장학재단", orgType: "한국장학재단" }),
    pub({ name: "대부지원", org: "국가보훈부 장학", orgType: "정부", kind: "학자금" }),
  ];
  const corp = publicMatchesFor("corp", corpItems, "", 10).map((item) => item.name);
  assert.ok(corp.includes("장학생"));
  for (const excluded of ["교통사고 생계지원금", "국가근로장학금", "대부지원", "SOS 장학금", "수원 인재 장학금"]) {
    assert.ok(!corp.includes(excluded), excluded);
  }
  assert.deepEqual(publicMatchesFor("nat1", items, ""), []);
  assert.equal(hasPublicMatching("local"), true);
  assert.equal(hasPublicMatching("nat1"), false);
});

test("regionTokens는 시·군·구를 떼고 2글자 이상만 남긴다", () => {
  assert.deepEqual(regionTokens("경기 수원시 영통구"), ["경기", "수원", "영통"]);
  assert.deepEqual(regionTokens("서울특별시"), ["서울"]);
  assert.deepEqual(regionTokens(""), []);
});

test("publicToEntryDraft는 마감일로, 지원 내용을 메모에 넣고 저장 형식에 맞는다", () => {
  const draft = publicToEntryDraft(pub({ name: "SOS 장학금", org: "영천시장학회", link: "https://example.test" }));
  assert.equal(draft.date, "2026-12-31");
  assert.match(draft.memo, /지원 내용: 100만원/);
  assert.match(draft.ref, /^pub:[0-9a-z]+$/);
  const saved = parseEntries([{ ...draft, id: "x1", end: null }]);
  assert.equal(saved[0]?.ref, draft.ref);
  assert.equal(saved[0]?.url, "https://example.test");
});

test("marksToExport는 끝난 공식 일정과 날짜 없는 일정을 뺀다", () => {
  const base = { title: "일정", label: "장학", href: null };
  const events = [
    { ...base, id: "past", start: "2026-12-01", end: "2026-12-11" },
    { ...base, id: "today", start: null, end: "2026-12-22" },
    { ...base, id: "open", start: "2026-11-24", end: "2027-01-07" },
    { ...base, id: "none", start: null, end: null },
  ];
  assert.deepEqual(marksToExport(events, "2026-12-22").map((event) => event.uid), ["today@jangak", "open@jangak"]);
});

test("학사일정은 신청 기간이라고 적지 않고, 검수한 공고라고도 하지 않는다", () => {
  const base = { id: "grade", title: "기말 성적 확인", label: "학사 일정", start: "2026-12-29", end: "2027-01-05", href: "https://example.test" };
  const [start, end] = marksToExport([{ ...base, fixed: "academic" }], "");
  assert.deepEqual([start?.title, start?.start, end?.title, end?.start], ["기말 성적 확인 시작", "2026-12-29", "기말 성적 확인 마감", "2027-01-05"]);
  assert.match(end?.description ?? "", /^기말 성적 확인\n기간: 2026-12-29 ~ 2027-01-05\n학사 일정 · 날짜가 바뀔 수 있어요/);
  assert.match(marksToExport([base], "")[1]?.description ?? "", /신청 기간: .*\n.*검수한 일정이에요/);

  // 이름을 줄이면 "전과 신청"이 "전과"가 되어 다른 뜻으로 읽힌다. 공고는 지금처럼 줄인다
  const transfer = { ...base, id: "transfer", title: "전과 신청" };
  assert.equal(eventName({ ...transfer, fixed: "academic" }), "전과 신청");
  assert.equal(marksToExport([{ ...transfer, fixed: "academic" }], "")[0]?.title, "전과 신청 시작");
  assert.equal(eventName({ ...base, title: "2027 에몬스 장학생 19기 모집" }), "에몬스 장학생 19기");
});

test("entriesToSync는 구글에 아직 맞추지 않은 일정만 고른다", () => {
  const parsed = parseEntries([
    entry({ id: "new" }),
    entry({ id: "done", googleEventId: "g1", googleSync: "synced" }),
    entry({ id: "edited", googleEventId: "g2", googleSync: "pending_upsert" }),
    entry({ id: "gone", googleEventId: "g3", googleSync: "pending_delete", deleted: true }),
  ]);
  assert.deepEqual(entriesToSync(parsed).map((item) => item.id).sort(), ["edited", "gone", "new"]);
  // 구글에는 넣지 않겠다고 한 일정은 저장했다 읽어도 한꺼번에 보내지 않는다
  assert.deepEqual(entriesToSync(parseEntries(JSON.parse(JSON.stringify(parseEntries([entry({ id: "mine", googleSync: "off" })]))))), []);
});

test("entryToExport는 reminderDays를 전달하고 entriesOn은 삭제 대기 일정을 숨긴다", () => {
  const parsed = parseEntries([
    entry({ id: "keep", date: "2027-01-07", reminderDays: [7, 1] }),
    entry({ id: "gone", date: "2027-01-07", deleted: true }),
  ]);
  assert.deepEqual(entriesOn(parsed, "2027-01-07").map((item) => item.id), ["keep"]);
  assert.deepEqual(entryToExport(parsed[0]!).reminderDays, [7, 1]);
});

test("mergeManagerStates는 계정 값을 우선하면서 빈 칸과 새 항목만 중복 없이 합친다", () => {
  const remote = {
    ...DEFAULT_STATE,
    profile: { ...DEFAULT_STATE.profile, year: "3", major: "" },
    received: ["mj1"],
    entries: parseEntries([entry({ id: "e1", ref: "sch:nat1" })]),
  };
  const local = {
    ...DEFAULT_STATE,
    profile: { ...DEFAULT_STATE.profile, year: "2", major: "컴퓨터공학부", partTime: "yes" as const },
    received: ["mj1", "nat3"],
    entries: parseEntries([
      entry({ id: "e2", ref: "sch:nat1" }),
      entry({ id: "e3", ref: "sch:nat3" }),
    ]),
  };
  const merged = mergeManagerStates(remote, local);
  assert.equal(merged.profile.year, "3");
  assert.equal(merged.profile.major, "컴퓨터공학부");
  assert.equal(merged.profile.partTime, "yes");
  assert.deepEqual(merged.received, ["mj1", "nat3"]);
  assert.deepEqual(merged.entries.map((item) => item.id), ["e1", "e3"]);
});
