import assert from "node:assert/strict";
import { test } from "node:test";

import {
  applyCellAnswers,
  cellQuestions,
  classesOn,
  defaultPeriod,
  guessTerm,
  mergeTimetableReadings,
  overlappingClasses,
  parseTimetables,
  readSemester,
  sheetReadingSchema,
  snapClassTime,
  tableReadingSchema,
  timetableReadRequestSchema,
  type MeasuredBlock,
  type ReadClass,
  type Timetable,
} from "./timetable.ts";

const row = (day: string, start: string, end: string, name: string, room: string, professor = "") => ({ day, start, end, name, professor, room });
const table = (classes: ReturnType<typeof row>[], extra: object = {}) => tableReadingSchema.parse({ isTimetable: true, classes, ...extra });
const sheet = (items: readonly (readonly [string, string, string?])[]) =>
  sheetReadingSchema.parse({ items: items.map(([name, room, professor], index) => ({ no: index + 1, name, room, professor })) });
const brief = (classes: readonly ReadClass[]) => classes.map((item) => `${item.day} ${item.start}-${item.end} ${item.name} ${item.room}`);

/** 휴대폰 캡처 시험(a-light)에서 DeepSeek가 실제로 틀리게 읽은 시각. 칸은 9시 줄을 0으로 잰 값이다 */
const PHONE_BLOCKS: MeasuredBlock[] = [
  { col: 0, from: 1.51, to: 2.756 },
  { col: 0, from: 4.511, to: 5.757 },
  { col: 1, from: 0.009, to: 1.255 },
  { col: 4, from: 3.011, to: 5.839 },
];
const PHONE_TABLE = table([
  row("월", "10:30", "11:50", "데이터베이스", "7205"),
  row("월", "13:00", "14:50", "운영체제", "8311"),
  row("화", "09:00", "10:50", "사고와표현", "종합102호"),
  row("금", "11:30", "14:50", "캡스톤디자인1", "제2공학관 402호"),
]);
const PHONE_SHEET = sheet([
  ["데이터베이스", "7205"],
  ["운영체제", "8311"],
  ["사고와표현", "종합102호"],
  ["캡스톤디자인1", "제2공학관 402호"],
]);

test("AI가 시각을 틀리게 읽어도 잰 칸으로 75분 수업까지 맞춘다", () => {
  const merged = mergeTimetableReadings({ blocks: PHONE_BLOCKS, lineGap: 110, table: PHONE_TABLE, sheet: PHONE_SHEET });
  assert.deepEqual(brief(merged.classes), [
    "0 10:30-11:45 데이터베이스 7205",
    "0 13:30-14:45 운영체제 8311",
    "1 09:00-10:15 사고와표현 종합102호",
    "4 12:00-14:50 캡스톤디자인1 제2공학관 402호",
  ]);
  assert.equal(merged.measured, true);
  assert.equal(merged.problem, null);
  assert.ok(merged.classes.every((item) => item.check.length === 0));
});

test("AI가 끝 시각을 50분이나 틀리게 읽어도 잰 칸과 짝을 짓는다", () => {
  // 에브리타임 웹 화면(2025년 2학기)에서 DeepSeek가 실제로 답한 시각
  const merged = mergeTimetableReadings({
    blocks: [
      { col: 0, from: 2.002, to: 4.842 },
      { col: 1, from: -0.956, to: 1.829 },
      { col: 1, from: 4.01, to: 6.796 },
      { col: 3, from: 5.004, to: 7.854 },
    ],
    lineGap: 46.3,
    table: table([
      row("월", "12:00", "14:00", "관리회계", "5109"),
      row("화", "14:00", "16:00", "일본어회화", "4208"),
      row("화", "09:00", "11:00", "소비세제론", "5401"),
      row("목", "15:00", "17:00", "회계이론", "5103"),
    ]),
    sheet: sheet([["관리회계", "5109"], ["소비세제론", "5401"], ["일본어회화", "4208"], ["회계이론", "5103"]]),
  });
  assert.equal(merged.problem, null);
  assert.deepEqual(brief(merged.classes), [
    "0 12:00-14:50 관리회계 5109",
    "1 09:00-11:50 소비세제론 5401",
    "1 14:00-16:50 일본어회화 4208",
    "3 15:00-17:50 회계이론 5103",
  ]);
});

test("뒤로 갈수록 시각을 일찍 읽는 AI(Qwen)의 답으로도 75분 수업을 맞춘다", () => {
  // 2026-12-22 운영에서 40분 수업으로 잘못 저장될 뻔한 실제 답
  const lesson = (day: string, start: string, end: string, name: string) => row(day, start, end, name, "8206");
  const merged = mergeTimetableReadings({
    blocks: [
      { col: 0, from: 1.5, to: 2.75 }, { col: 0, from: 4.5, to: 5.75 },
      { col: 1, from: 0, to: 1.25 }, { col: 1, from: 6, to: 7.25 },
      { col: 2, from: 1.5, to: 2.75 }, { col: 2, from: 4.5, to: 5.75 },
      { col: 3, from: 0, to: 1.25 }, { col: 3, from: 6, to: 7.25 },
      { col: 4, from: 3, to: 5.83 },
    ],
    lineGap: 110,
    table: table([
      lesson("월", "10:15", "11:30", "가"), lesson("월", "12:45", "14:00", "나"),
      lesson("화", "09:00", "10:15", "다"), lesson("화", "13:15", "14:30", "라"),
      lesson("수", "10:15", "11:30", "가"), lesson("수", "12:45", "14:00", "나"),
      lesson("목", "09:00", "10:15", "다"), lesson("목", "13:15", "14:30", "라"),
      lesson("금", "11:30", "14:00", "마"),
    ]),
    sheet: sheet(["가", "나", "다", "라", "가", "나", "다", "라", "마"].map((name) => [name, "8206"] as const)),
  });
  assert.deepEqual(merged.classes.map((item) => `${item.day} ${item.start}-${item.end} ${item.name}`), [
    "0 10:30-11:45 가", "0 13:30-14:45 나", "1 09:00-10:15 다", "1 15:00-16:15 라", "2 10:30-11:45 가",
    "2 13:30-14:45 나", "3 09:00-10:15 다", "3 15:00-16:15 라", "4 12:00-14:50 마",
  ]);
});

test("수업이 모두 30분에 시작해도, AI가 정각으로 내려 읽은 시각 때문에 한 시간씩 밀리지 않는다", () => {
  const merged = mergeTimetableReadings({
    blocks: [{ col: 0, from: 1.5, to: 2.75 }, { col: 1, from: 4.5, to: 5.75 }, { col: 2, from: 1.5, to: 2.75 }, { col: 3, from: 7.5, to: 8.75 }],
    lineGap: 46,
    table: table([row("월", "10:00", "11:00", "가", "1"), row("화", "13:00", "14:00", "나", "2"), row("수", "10:00", "11:00", "가", "1"), row("목", "16:00", "17:00", "다", "3")]),
    sheet: sheet([["가", "1"], ["나", "2"], ["가", "1"], ["다", "3"]]),
  });
  assert.deepEqual(brief(merged.classes), ["0 10:30-11:45 가 1", "1 13:30-14:45 나 2", "2 10:30-11:45 가 1", "3 16:30-17:45 다 3"]);
  assert.ok(merged.classes.every((item) => item.check.length === 0));
});

test("작은 캡처의 몇 px 오차는 정각 시작과 흔한 수업 길이로 바로잡는다", () => {
  // 에브리타임 웹 화면(한 시간 46px)에서 잰 실제 값: 9:00~11:50, 14:00~16:50, 15:00~17:50
  const error = (60 / 46.3) * 3;
  assert.deepEqual(snapClassTime(540 + 3.3, 540 + 170.4, error), [540, 710]);
  assert.deepEqual(snapClassTime(840 + 1.3, 840 + 168.4, error), [840, 1010]);
  assert.deepEqual(snapClassTime(900 + 0.9, 900 + 171.9, error), [900, 1070]);
  // 큰 캡처에서 또렷하게 잰 드문 시각(18:25 시작)은 정각으로 당기지 않는다
  assert.deepEqual(snapClassTime(1105.4, 1155.3, 0.8), [1105, 1155]);
});

test("줄 하나가 30분인 표도 같은 시각으로 읽는다", () => {
  const merged = mergeTimetableReadings({
    blocks: [
      { col: 0, from: 0, to: 2.5 },
      { col: 2, from: 9, to: 11.5 },
      { col: 3, from: 6, to: 11.67 },
    ],
    lineGap: 60,
    table: table([row("월", "09:00", "10:10", "가", "1"), row("수", "13:30", "14:50", "나", "2"), row("목", "12:00", "14:50", "다", "3")]),
    sheet: sheet([["가", "1"], ["나", "2"], ["다", "3"]]),
  });
  assert.deepEqual(brief(merged.classes), ["0 09:00-10:15 가 1", "2 13:30-14:45 나 2", "3 12:00-14:50 다 3"]);
});

test("두 번 읽은 글자가 다르면 확대 칸을 쓰고 확인을 부탁한다", () => {
  const merged = mergeTimetableReadings({
    blocks: PHONE_BLOCKS.slice(0, 3),
    lineGap: 110,
    table: table([
      row("월", "10:30", "11:50", "증급회계2", "이세철 5103 강의실", "이세철"),
      row("월", "13:00", "14:50", "운영체제", "8317"),
      row("화", "09:00", "10:50", "사고와 표현", "종합102호"),
    ]),
    sheet: sheet([["중급회계2", "5103 강의실", "이세철"], ["운영체제", "8311"], ["사고와표현", "종합 102호"]]),
  });
  const [first, second, third] = merged.classes;
  assert.deepEqual([first?.name, first?.otherName, first?.room, first?.check], ["중급회계2", "증급회계2", "5103 강의실", ["name"]]);
  assert.deepEqual([second?.room, second?.otherRoom, second?.check], ["8311", "8317", ["room"]]);
  // 띄어쓰기만 다르면 같은 글이다
  assert.deepEqual(third?.check, []);
});

test("AI가 칸을 빠뜨리면 다시 읽힐 문제를 알려 주고, 못 읽은 칸도 확대 칸으로 채운다", () => {
  const merged = mergeTimetableReadings({ blocks: PHONE_BLOCKS, lineGap: 110, table: { ...PHONE_TABLE, classes: PHONE_TABLE.classes.slice(0, 3) }, sheet: PHONE_SHEET });
  assert.match(merged.problem ?? "", /모두 4개.*1번째 열 2개, 2번째 열 1개, 5번째 열 1개/);
  const last = merged.classes.at(-1);
  assert.deepEqual([last?.name, last?.start, last?.end, last?.check], ["캡스톤디자인1", "12:00", "14:50", ["name", "room"]]);
});

test("칸을 못 찾은 수업은 AI가 읽은 시각을 쓰되 확인을 부탁한다", () => {
  const merged = mergeTimetableReadings({ blocks: PHONE_BLOCKS.slice(0, 3), lineGap: 110, table: PHONE_TABLE, sheet: sheet([["데이터베이스", "7205"], ["운영체제", "8311"], ["사고와표현", "종합102호"]]) });
  const last = merged.classes.at(-1);
  assert.deepEqual([last?.name, last?.start, last?.check], ["캡스톤디자인1", "11:30", ["time", "name", "room"]]);

  const unmeasured = mergeTimetableReadings({ blocks: [], lineGap: 0, table: PHONE_TABLE, sheet: null });
  assert.equal(unmeasured.measured, false);
  assert.ok(unmeasured.classes.every((item) => item.check.includes("time")));
});

test("같은 강의의 길이가 다르거나 시간이 겹치면 시각을 의심한다", () => {
  const merged = mergeTimetableReadings({
    blocks: [{ col: 0, from: 1.5, to: 2.75 }, { col: 2, from: 1.75, to: 2.75 }, { col: 4, from: 0, to: 0.833 }],
    lineGap: 110,
    table: table([row("월", "10:30", "11:45", "가", "1"), row("수", "10:45", "11:45", "가", "1"), row("금", "09:00", "09:50", "나", "2")]),
    sheet: sheet([["가", "1"], ["가", "1"], ["나", "2"]]),
  });
  assert.deepEqual(merged.classes.map((item) => item.check), [["time"], ["time"], []]);
  const at = (start: string, end: string) => ({ name: "가", room: "", day: 0 as const, start, end });
  assert.deepEqual([...overlappingClasses([at("09:00", "10:15"), at("10:15", "11:00"), at("10:30", "11:45")])], [1, 2]);
});

test("Jev는 갈린 글자를 고르고, 그림과 안 맞는 강의실에 확인 표시를 단다", () => {
  const base = { day: 0 as const, start: "09:00", end: "10:15" };
  const classes: ReadClass[] = [
    { ...base, name: "증급회계2", room: "5103", check: ["name"], otherName: "중급회계2", cell: 1 },
    { ...base, name: "운영체제", room: "8311", check: ["room"], otherRoom: "8317", cell: 2 },
    { ...base, name: "마케팅원론", room: "5401", check: [], cell: 3 },
    { ...base, name: "손으로 넣음", room: "1", check: ["time"] },
  ];
  const questions = cellQuestions(classes);
  assert.deepEqual(Object.keys(questions ?? {}), ["name_0", "room_0", "room_1", "room_2"]);
  assert.equal(cellQuestions([classes[3] as ReadClass]), null);

  const judged = applyCellAnswers(classes, {
    answers: {
      name_0: { type: "choice", choice: "b", confidence: 0.98 },
      room_0: { type: "noul", noul: 0.95 },
      room_1: { type: "choice", choice: "a", confidence: 0.6 },
      room_2: { type: "noul", noul: 0.01 },
    },
  });
  assert.deepEqual([judged[0]?.name, judged[0]?.otherName, judged[0]?.check], ["중급회계2", undefined, []]);
  // 확신이 낮으면 두 후보를 그대로 두고 학생에게 묻는다
  assert.deepEqual([judged[1]?.room, judged[1]?.otherRoom, judged[1]?.check], ["8311", "8317", ["room"]]);
  assert.deepEqual(judged[2]?.check, ["room"]);
  assert.deepEqual(applyCellAnswers(classes, { error: "busy" }), classes);
});

test("AI 답은 형식을 고쳐 받고, 시간표가 아니거나 틀린 시각이면 거른다", () => {
  const parsed = table([row("월", "9:00", "10:15", " 회계  이론 ", "")], { semester: { year: 2026, term: "2" } });
  assert.deepEqual([parsed.classes[0]?.start, parsed.classes[0]?.name], ["09:00", "회계 이론"]);
  assert.deepEqual(readSemester(parsed), { year: 2026, term: "2" });
  assert.equal(readSemester(table([], { semester: { year: 2026, term: "가을" } })), null);
  assert.equal(tableReadingSchema.safeParse({ isTimetable: true, classes: [row("월", "25:00", "26:00", "가", "")] }).success, false);
});

test("읽기 요청은 앱이 만든 JPEG만 받는다", () => {
  const jpeg = `data:image/jpeg;base64,/9j/${"A".repeat(80)}`;
  const body = { table: jpeg, sheet: null, blocks: [], lineGap: 0 };
  assert.equal(timetableReadRequestSchema.safeParse(body).success, true);
  for (const bad of ["https://everytime.kr/@abc", "data:image/svg+xml;base64,PHN2Zz4=", "data:image/jpeg;base64,PHN2Zz4="]) {
    assert.equal(timetableReadRequestSchema.safeParse({ ...body, table: bad }).success, false, bad);
  }
  assert.equal(timetableReadRequestSchema.safeParse({ ...body, blocks: [{ col: 0, from: 2, to: 1 }] }).success, false);
});

const TERM: Timetable = {
  year: 2026,
  term: "2",
  from: "2026-09-01",
  to: "2026-12-14",
  classes: [
    { name: "소비세제론", room: "5401", day: 1, start: "09:00", end: "11:50" },
    { name: "일본어회화", room: "4208", day: 1, start: "14:00", end: "16:50" },
    { name: "사고와표현", room: "종합102호", day: 4, start: "09:00", end: "11:50" },
  ],
};

test("수업은 학기 안의 그 요일에만, 공휴일을 빼고 나온다", () => {
  const names = (date: string): string[] => classesOn([TERM], date).map((item) => item.name);
  assert.deepEqual(names("2026-09-01"), ["소비세제론", "일본어회화"]);
  assert.deepEqual(names("2026-09-02"), []);
  assert.deepEqual(names("2026-08-25"), []);
  assert.deepEqual(names("2026-12-15"), []);
  // 추석 연휴와 한글날(금)
  assert.deepEqual(names("2026-09-25"), []);
  assert.deepEqual(names("2026-10-09"), []);
  assert.deepEqual(names("2026-10-16"), ["사고와표현"]);
});

test("학기 기간은 확인한 학사일정을 쓰고, 없으면 개강일부터 15주로 채운다", () => {
  assert.deepEqual(defaultPeriod(2026, "2"), { from: "2026-09-01", to: "2026-12-14", official: true });
  assert.deepEqual(defaultPeriod(2027, "1"), { from: "2027-03-02", to: "2027-06-14", official: false });
  // 2026-03-02는 대체공휴일, 2024-09-01은 일요일
  assert.equal(defaultPeriod(2026, "1").from, "2026-03-03");
  assert.equal(defaultPeriod(2024, "2").from, "2024-09-02");
  assert.deepEqual(guessTerm("2026-12-22"), { year: 2026, term: "2" });
  assert.deepEqual(guessTerm("2027-01-10"), { year: 2026, term: "2" });
  assert.deepEqual(guessTerm("2027-02-20"), { year: 2027, term: "1" });
});

test("저장된 시간표는 틀린 값을 버리고 최근 학기부터 하나씩 둔다", () => {
  const older = { ...TERM, year: 2025, from: "2025-09-01", to: "2025-12-14" };
  const saved = parseTimetables([
    older,
    { ...TERM, classes: [...TERM.classes, { name: "", room: "", day: 0, start: "09:00", end: "10:00" }, { name: "거꾸로", room: "", day: 0, start: "10:00", end: "09:00" }] },
    { ...TERM, classes: [] },
    { ...TERM, year: "2026" },
    { ...TERM, term: "1", from: "2026-06-14", to: "2026-03-03" },
    null,
  ]);
  assert.deepEqual(saved.map((item) => [item.year, item.classes.length]), [[2026, 3], [2025, 3]]);
  assert.deepEqual(parseTimetables("x"), []);
});
