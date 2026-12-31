import assert from "node:assert/strict";
import { test } from "node:test";

import { kosafStudentOf, myFoundations } from "../src/lib/kosaf-student.ts";
import type { PublicScholarship } from "../src/lib/live-data.ts";
import { DEFAULT_PROFILE, type ManagerProfile } from "../src/lib/manager-engine.ts";

const NOW = Date.parse("2026-12-31T12:00:00+09:00");
const profile = (over: Partial<ManagerProfile> = {}): ManagerProfile => ({ ...DEFAULT_PROFILE, major: "컴퓨터공학전공", field: "이공·자연", year: "3", semesters: "5", region: "경기", ...over });
const item = (name: string, over: Partial<PublicScholarship> = {}): PublicScholarship => ({
  name, org: "어느재단", orgType: null, kind: "장학금", start: null, end: "2027-01-15", support: null, income: null, grade: null, link: null,
  schools: "4년제(5~6년제포함)", years: "대학5학기대학6학기", majors: "제한없음", region: null, need: null, recommend: null, ...over,
});

test("내 정보의 칸이 빠짐없이 넘어간다", () => {
  const student = kosafStudentOf(profile({ bracket: "5", doubleMajor: true, major2: "경영학전공", singleParent: true, disabled: true, veteran: true }), NOW);
  assert.deepEqual(student, { semesters: 5, year: 3, incoming: false, fields: ["이공·자연", "인문·사회"], majors: ["컴퓨터공학전공", "경영학전공"], region: "경기", bracket: 5, traits: ["lowIncome", "disabled", "veteran"] });
  assert.deepEqual(kosafStudentOf(DEFAULT_PROFILE, NOW), { semesters: null, year: null, incoming: false, fields: [], majors: [], region: "", bracket: null, traits: [] });
  assert.equal(kosafStudentOf(profile({ year: "1", semesters: "", firstSem: true, admissionYear: "2027" }), NOW).incoming, true);
});

test("내 학년과 계열에 맞고 아직 안 끝난 것만 센다", () => {
  const items = [item("오늘 마감", { end: "2026-12-31" }), item("어제 끝남", { end: "2026-12-30" }), item("맞음"), item("신입생", { years: "대학신입생" }), item("사는 곳", { region: "영천시에 주소를 둔 자" })];
  assert.deepEqual(myFoundations(items, profile(), NOW).map(({ name }) => name), ["오늘 마감", "맞음"]);
  assert.deepEqual(myFoundations(items, profile({ year: "", semesters: "" }), NOW), [], "학년을 모르면 맞는다고 하지 않는다");
});
