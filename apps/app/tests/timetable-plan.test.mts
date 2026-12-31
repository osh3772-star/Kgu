import assert from "node:assert/strict";
import { test } from "node:test";

import { KGU_CORE_AREAS } from "@kgu/scholarship-data/graduation";
import { overlappingClasses, type Timetable, type TimetableClass } from "@kgu/shared";

import { createDemoStudentProfile } from "../src/content/demo-student.ts";
import { SAMPLE_CLASSES, SAMPLE_TIMETABLE } from "../src/content/timetable-sample.ts";
import { sanitizeReturnTo } from "../src/lib/return-to.ts";
import { DEFAULT_PLAN, mergePlans, parsePlan, TAKEN_COURSES_MAX, type StudentPlan } from "../src/lib/student-plan.ts";
import { everytimeLink, parseReading, requestTimetableRead, toReadRequest, type PreparedImage } from "../src/lib/timetable-client.ts";
import {
  classTone,
  clockKst,
  coursesToMark,
  freeTerm,
  heardCredits,
  mainTimetable,
  markHeard,
  nextClass,
  putTimetable,
  shortRoom,
  weekLayout,
} from "../src/lib/timetable-plan.ts";

const lesson = (day: TimetableClass["day"], start: string, end: string, name: string, room = "5103 강의실"): TimetableClass => ({ day, start, end, name, room });
const FALL: Timetable = {
  year: 2026,
  term: "2",
  from: "2026-09-01",
  to: "2026-12-14",
  classes: [lesson(0, "09:00", "10:15", "중급회계1"), lesson(0, "13:30", "14:45", "회계이론"), lesson(4, "12:00", "14:50", "세무회계 Ⅱ")],
};
const SPRING: Timetable = { year: 2026, term: "1", from: "2026-03-03", to: "2026-06-15", classes: [lesson(1, "09:00", "10:15", "경영학원론")] };

test("같은 학기는 새것으로 바꾸고, 여러 학기는 최근 것부터 둔다", () => {
  const both = putTimetable(putTimetable([], SPRING), FALL);
  assert.deepEqual(both.map((item) => item.term), ["2", "1"]);
  const replaced = putTimetable(both, { ...FALL, classes: [lesson(2, "15:00", "16:15", "조세법개론")] });
  assert.equal(replaced.length, 2);
  assert.equal(replaced[0]?.classes[0]?.name, "조세법개론");
});

test("먼저 보여 줄 학기는 지금 학기, 방학이면 가장 최근 학기다", () => {
  assert.equal(mainTimetable([FALL, SPRING], "2026-04-10")?.term, "1");
  assert.equal(mainTimetable([FALL, SPRING], "2026-08-01")?.term, "1");
  assert.equal(mainTimetable([FALL, SPRING], "2026-12-22")?.term, "2");
  assert.equal(mainTimetable([], "2026-12-22"), null);
});

test("학기를 못 읽은 캡처는 지금 학기부터 거슬러 빈 학기를 채운다", () => {
  assert.deepEqual(freeTerm([], "2026-12-22"), { year: 2026, term: "2" });
  assert.deepEqual(freeTerm([FALL, SPRING], "2026-12-22"), { year: 2025, term: "2" });
});

test("다음 수업: 끝난 수업은 건너뛰고, 공휴일과 방학에는 없다", () => {
  // 2026-09-07은 월요일
  assert.equal(nextClass([FALL], "2026-09-07", "10:00")?.item.name, "중급회계1");
  assert.equal(nextClass([FALL], "2026-09-07", "10:15")?.item.name, "회계이론");
  assert.deepEqual(nextClass([FALL], "2026-09-07", "18:00"), { date: "2026-09-11", item: FALL.classes[2] });
  // 10월 5일(월)은 대체공휴일, 9일(금)은 한글날이라 그다음 월요일 수업이 다음이다
  assert.equal(nextClass([FALL], "2026-10-03", "09:00")?.date, "2026-10-12");
  assert.equal(nextClass([FALL], "2026-12-22", "09:00"), null);
  assert.equal(clockKst(Date.parse("2026-12-22T15:05:00Z")), "00:05");
});

test("달력 칸에는 강의실의 호수까지만 쓴다", () => {
  assert.equal(shortRoom("5103 회계세무학 전공강의실(VTR실)"), "5103");
  assert.equal(shortRoom("종합102호"), "종합102호");
  assert.equal(shortRoom("8206 강의실"), "8206");
  assert.equal(shortRoom("온라인"), "온라인");
  assert.equal(shortRoom(""), "");
});

test("주간 표는 월~금과 9~17시를 기본으로, 주말·저녁 수업이 있으면 늘린다", () => {
  assert.deepEqual(weekLayout(FALL.classes), { days: [0, 1, 2, 3, 4], fromHour: 9, toHour: 17 });
  assert.deepEqual(weekLayout([lesson(5, "08:30", "21:20", "가")]), { days: [0, 1, 2, 3, 4, 5], fromHour: 8, toHour: 22 });
  assert.equal(classTone(SAMPLE_CLASSES, "데이터베이스"), 0);
  assert.equal(new Set(SAMPLE_CLASSES.map((item) => classTone(SAMPLE_CLASSES, item.name))).size, 5);
});

const asStudent = (major: string, admissionYear: string, plan: Partial<StudentPlan> = {}, major2 = "") => ({
  major,
  doubleMajor: major2 !== "",
  major2,
  admissionYear,
  plan: { ...DEFAULT_PLAN, ...plan },
});
const names = (...args: Parameters<typeof coursesToMark>) => coursesToMark(...args).map((course) => course.name);

test("지난 학기에 들은 공식 필수과목만, 표기가 조금 달라도 찾아 묻는다", () => {
  const major = "회계세무학전공";
  assert.deepEqual(names([FALL, SPRING], asStudent(major, "2024"), "2026-12-22"), ["경영학원론", "중급회계1", "회계이론", "세무회계2"]);
  // 이미 표시한 과목과, 아직 안 끝난 학기의 과목은 묻지 않는다
  assert.deepEqual(names([FALL, SPRING], asStudent(major, "2024", { takenCourses: ["회계이론"] }), "2026-12-14"), ["경영학원론"]);
  assert.deepEqual(names([FALL], asStudent("없는 전공", ""), "2026-12-22"), []);
});

test("복수전공 학과의 전공필수와 직접 적은 남은 과목도 들었는지 묻는다", () => {
  const taken = spring("재무관리", "머신러닝개론", "없는과목");
  const found = coursesToMark([taken], asStudent("컴퓨터공학전공", "2024", { required: ["머신러닝 개론"] }, "경영학전공"), "2026-12-22");
  assert.deepEqual(found.map((course) => [course.kind, course.name]), [["복수전공 필수", "재무관리"], ["직접 적은 과목", "머신러닝 개론"]]);
  assert.deepEqual(names([taken], asStudent("컴퓨터공학전공", "2024"), "2026-12-22"), []);
});

const spring = (...classes: string[]): Timetable => ({ ...SPRING, classes: classes.map((name, at) => lesson(0, `${10 + at}:00`, `${10 + at}:50`, name)) });

test("필수교양도 찾는다: 띄어쓰기와 단계 번호가 달라도 같은 요건으로 본다", () => {
  const found = (year: string, ...classes: string[]) => names([spring(...classes)], asStudent("경영학전공", year), "2026-12-22");
  for (const year of ["", "2022", "2023", "2024", "2025", "2026"]) {
    assert.deepEqual(found(year, "재무관리", "사고와표현", "대학영어1"), ["재무관리", "사고와 표현", "대학영어"], year);
  }
  // 대학영어2~5와 제2외국어는 외국어영역이고, 여러 과목을 들어도 요건은 한 번이다
  assert.deepEqual(found("2024", "대학영어Ⅰ", "대학영어 2"), ["대학영어", "외국어영역"]);
  assert.deepEqual(found("2024", "대학영어3(생활영어)"), ["외국어영역"]);
  assert.deepEqual(found("2024", "대학영어2", "일본어입문"), ["외국어영역"]);
  // 이름을 확인하지 못한 교양과 비슷한 이름은 넘겨짚지 않는다
  assert.deepEqual(found("2024", "영어회화", "기초일본어", "사고와토론"), []);
  // 교양 기준표가 없는 학번에는 다른 해의 표를 대지 않는다
  assert.deepEqual(found("2021", "사고와표현", "재무관리"), ["재무관리"]);
});

test("핵심교양도 찾아서 어떤 과목인지 구분을 붙인다", () => {
  const classes = ["재무관리", "사고와표현", "일본어입문", "삶과 철학", "Introduction to Globalization", "유라시아공동체의이해", "공학윤리", "호모나랜스 : 이야기하는 인간", "경제ㆍ사회지표의 이해와 활용"];
  const found = coursesToMark([spring(...classes)], asStudent("경영학전공", "2024"), "2026-12-22");
  assert.deepEqual(
    found.map((course) => [course.kind, course.name, course.credits, ...course.heardAs]),
    [
      ["전공필수", "재무관리", 3],
      ["필수교양", "사고와 표현", 3],
      // 요건 이름과 다르면 시간표에 적힌 이름을 같이 보여 준다
      ["필수교양", "외국어영역", 3, "일본어입문"],
      ["핵심교양", "삶과철학", 3],
      ["핵심교양", "Introduction to Globalization", 3],
      ["핵심교양", "유라시아공동체의이해", 2],
      ["핵심교양", "공학윤리", 3],
      ["핵심교양", "호모나랜스:이야기하는인간", 3],
      ["핵심교양", "경제·사회지표의이해와활용", 3],
    ],
  );
  // 영역이 다른 2022학번과 필수 영역이 없는 2023학번에는 이 과목표를 대지 않는다
  for (const year of ["2022", "2023"]) assert.deepEqual(names([spring("삶과철학")], asStudent("경영학전공", year), "2026-12-22"), [], year);
  // 비슷해도 목록에 없는 이름은 넘겨짚지 않는다
  assert.deepEqual(names([spring("생명윤리", "현대사회와법치", "삶과철학2")], asStudent("경영학전공", "2024"), "2026-12-22"), []);
});

test("과목 이름은 저장했다 읽어도 잘리지 않는다", () => {
  const all = KGU_CORE_AREAS.flatMap((area) => area.courses).map((course) => course.name);
  for (let at = 0; at < all.length; at += TAKEN_COURSES_MAX) {
    const takenCourses = all.slice(at, at + TAKEN_COURSES_MAX);
    assert.deepEqual(parsePlan({ ...DEFAULT_PLAN, takenCourses }).takenCourses, takenCourses);
  }
  const heardSkipped = all.map((name) => `2026-winter:${name}`).slice(0, 100);
  assert.deepEqual(parsePlan({ ...DEFAULT_PLAN, heardSkipped }).heardSkipped, heardSkipped);
});

test("들은 학점은 학생이 아직 안 넣었다고 답했을 때만 더한다", () => {
  const plan = { ...DEFAULT_PLAN, earned: 89, takenCourses: ["마케팅원론"] };
  const courses = coursesToMark([spring("재무관리", "사고와표현", "대학영어1")], asStudent("경영학전공", "2024", plan), "2026-12-22");
  assert.equal(heardCredits(courses), 9);
  const takenCourses = ["마케팅원론", "재무관리", "사고와 표현", "대학영어"];
  const yes = { courses, skipped: [], addCredits: true };
  assert.deepEqual(markHeard(plan, { ...yes, addCredits: false }), { takenCourses, heardSkipped: [], earned: 89 });
  assert.deepEqual(markHeard(plan, yes), { takenCourses, heardSkipped: [], earned: 98 });
  assert.equal(markHeard({ ...plan, earned: 195 }, yes).earned, 200);
  // 학년으로 어림했거나 모르는 학점에는 더하지 않는다
  assert.equal(markHeard({ ...plan, guessed: true }, yes).earned, 89);
  assert.equal(markHeard({ ...plan, earned: null }, yes).earned, null);
});

test("학생이 뺀 과목은 같은 학기로 다시 묻지 않고, 다시 들으면 묻는다", () => {
  const first = spring("재무관리", "대학영어1");
  const [finance, english] = coursesToMark([first], asStudent("경영학전공", "2024"), "2026-12-22");
  assert.ok(finance && english);
  const change = markHeard(DEFAULT_PLAN, { courses: [english], skipped: [finance], addCredits: false });
  assert.deepEqual(change.heardSkipped, ["2026-1:재무관리"]);
  // 저장했다 다시 읽어도 남는다
  const plan = parsePlan({ ...DEFAULT_PLAN, ...change });
  const student = asStudent("경영학전공", "2024", plan);
  assert.deepEqual(names([first], student, "2026-12-22"), []);
  const again: Timetable = { ...FALL, classes: [lesson(0, "09:00", "10:15", "재무관리")] };
  const [retaken] = coursesToMark([again, first], student, "2026-12-22");
  assert.deepEqual(retaken?.terms, [{ year: 2026, term: "2" }]);
  assert.deepEqual(mergePlans(DEFAULT_PLAN, plan).heardSkipped, ["2026-1:재무관리"]);
  assert.deepEqual(parsePlan({ answered: true }).heardSkipped, []);
});

test("에브리타임 주소만 알아보고, 다른 주소는 받지 않는다", () => {
  assert.equal(everytimeLink(" https://everytime.kr/@AbCdEfGh1234 "), "https://everytime.kr/@AbCdEfGh1234");
  assert.equal(everytimeLink("everytime.kr/@AbCdEfGh1234/"), "https://everytime.kr/@AbCdEfGh1234");
  for (const bad of ["https://everytime.kr/timetable", "https://everytime.kr.evil.test/@AbCd1234", "javascript:alert(1)", "https://everytime.kr/@ab/../x", ""]) {
    assert.equal(everytimeLink(bad), null, bad);
  }
});

const TABLE: PreparedImage = {
  kind: "table",
  table: "data:image/jpeg;base64,/9j/AAAA",
  sheet: "data:image/jpeg;base64,/9j/BBBB",
  blocks: [{ col: 0, from: 0, to: 1.25 }],
  cells: ["data:image/jpeg;base64,/9j/CCCC"],
  lineGap: 60,
  tooSmall: false,
};
const GOOD = { name: "회계이론", room: "5103", day: 3, start: "15:00", end: "17:50", check: ["room", "엉뚱"], otherRoom: "5108", cell: 1 };

test("화면에만 쓰는 칸 그림은 서버로 보내지 않는다", () => {
  assert.deepEqual(toReadRequest(TABLE), { table: TABLE.table, sheet: "data:image/jpeg;base64,/9j/BBBB", blocks: [{ col: 0, from: 0, to: 1.25 }], lineGap: 60 });
  assert.deepEqual(toReadRequest({ kind: "whole", table: "x" }), { table: "x", sheet: null, blocks: [], lineGap: 0 });
});

test("서버 답에서 틀린 수업은 버리고, 하나도 안 남으면 실패로 본다", () => {
  const reading = parseReading({ status: "ok", measured: true, semester: { year: 2025, term: "2" }, classes: [GOOD, { ...GOOD, start: "25:00" }, null] });
  assert.deepEqual(reading, {
    measured: true,
    semester: { year: 2025, term: "2" },
    classes: [{ name: "회계이론", room: "5103", day: 3, start: "15:00", end: "17:50", check: ["room"], otherRoom: "5108", cell: 1 }],
  });
  assert.equal(parseReading({ status: "ok", classes: [{ ...GOOD, name: "" }] }), null);
  assert.equal(parseReading({ status: "error", message: "x" }), null);
});

test("읽기 요청: 로그인했으면 열쇠를 싣고, 실패하면 학생이 할 일을 알려 준다", async () => {
  let sent: { readonly url: string; readonly init: RequestInit | undefined } | null = null;
  const answer = (status: number, body: unknown) =>
    (async (url: string, init?: RequestInit) => {
      sent = { url, init };
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;

  const ok = await requestTimetableRead("https://api.example.test/", "token-1", TABLE, answer(200, { status: "ok", measured: true, semester: null, classes: [GOOD] }));
  assert.equal(ok.ok, true);
  const request = sent as { readonly url: string; readonly init: RequestInit | undefined } | null;
  assert.equal(request?.url, "https://api.example.test/api/timetable/read");
  assert.equal(new Headers(request?.init?.headers).get("authorization"), "Bearer token-1");

  assert.deepEqual(await requestTimetableRead("https://api.example.test", null, TABLE, answer(422, { status: "error", message: "시간표를 찾지 못했어요." })), {
    ok: false,
    message: "시간표를 찾지 못했어요.",
  });
  const broken = await requestTimetableRead("https://api.example.test", null, TABLE, answer(200, "이상한 답"));
  assert.ok(!broken.ok && broken.message.includes("직접 넣어"));
  const offline = await requestTimetableRead("https://api.example.test", null, TABLE, (async () => {
    throw new TypeError("fetch failed");
  }) as unknown as typeof fetch);
  assert.ok(!offline.ok && offline.message.includes("연결"));
  assert.equal((await requestTimetableRead(undefined, null, TABLE)).ok, false);
});

test("저장: 로그인하면 계정 것과 이 기기 것을 학기별로 합치고, 옛 저장값도 읽는다", () => {
  assert.deepEqual(parsePlan({ answered: true }).timetables, []);
  assert.equal(parsePlan({ timetableAiConsent: "yes" }).timetableAiConsent, false);
  const remote = parsePlan({ ...DEFAULT_PLAN, timetables: [FALL] });
  const local = parsePlan({ ...DEFAULT_PLAN, timetables: [{ ...FALL, classes: [] }, SPRING], timetableAiConsent: true });
  const merged = mergePlans(remote, local);
  assert.deepEqual(merged.timetables.map((item) => [item.term, item.classes.length]), [["2", 3], ["1", 1]]);
  assert.equal(merged.timetableAiConsent, true);
});

test("예시 시간표는 형식에 맞고 겹치지 않으며, 데모 학생은 AI 전송에 동의한 것으로 두지 않는다", () => {
  assert.deepEqual(putTimetable([], SAMPLE_TIMETABLE)[0]?.classes.length, SAMPLE_CLASSES.length);
  assert.equal(overlappingClasses(SAMPLE_CLASSES).size, 0);
  const { plan } = createDemoStudentProfile();
  assert.equal(plan.timetables.length, 1);
  assert.equal(plan.timetableAiConsent, false);
  assert.equal(sanitizeReturnTo("/timetable"), "/timetable");
});

test("기간이 뒤집힌 시간표를 저장하려 해도 있던 시간표가 지워지지 않는다", () => {
  const kept = { year: 2027, term: "1" as const, from: "2027-03-02", to: "2027-06-15", classes: [{ name: "운영체제", room: "", day: 1 as const, start: "09:00", end: "10:15" }] };
  const list = putTimetable([], kept);
  assert.equal(list.length, 1);
  for (const from of ["2027-07-01", "2027-13-01"]) assert.deepEqual(putTimetable(list, { ...kept, from }), list);
});
