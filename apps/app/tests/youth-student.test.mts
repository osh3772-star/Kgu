import assert from "node:assert/strict";
import { test } from "node:test";

import { YOUTH_CODES } from "@kgu/shared";

import { DEFAULT_PROFILE, type ManagerProfile } from "../src/lib/manager-engine.ts";
import { youthCodesOf } from "../src/lib/youth-student.ts";

const NOW = Date.parse("2026-12-31T12:00:00+09:00");
const { school, job, major } = YOUTH_CODES;
const codes = (over: Partial<ManagerProfile> = {}) => youthCodesOf({ ...DEFAULT_PROFILE, ...over }, NOW);

test("내 정보를 온통청년의 요건 코드로 옮긴다", () => {
  assert.deepEqual(codes(), { schools: [school.college], jobs: [job.jobless, job.founder], majors: [] }, "아무것도 안 넣어도 대학생으로 본다");
  assert.deepEqual(codes({ year: "4" }).schools, [school.college, school.graduating]);
  assert.deepEqual(codes({ status: "졸업예정" }).schools, [school.college, school.graduating]);
  assert.ok(codes({ year: "1", firstSem: true, admissionYear: "2027" }).schools.includes(school.highGraduating), "입학 전이면 고교 졸업예정이기도 하다");
  assert.deepEqual(codes({ partTime: "yes" }).jobs, [job.jobless, job.founder, job.shortTerm, job.daily], "아르바이트는 재직자가 아니다");
  assert.deepEqual(codes({ field: "이공·자연", major: "컴퓨터공학전공", doubleMajor: true, major2: "경영학전공" }).majors, [major.science, major.engineering, major.humanities, major.social, major.business]);
});
