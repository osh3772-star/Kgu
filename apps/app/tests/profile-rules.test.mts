import assert from "node:assert/strict";
import { test } from "node:test";

import { mergeManagerStates } from "../src/lib/calendar-mine.ts";
import { DEFAULT_PROFILE, DEFAULT_STATE, parseProfile, type ManagerProfile } from "../src/lib/manager-engine.ts";
import { applyProfilePatch, isIncoming, nextStanding, profileHints, secondMajorOf, settleProfile, staleInfo } from "../src/lib/profile-rules.ts";
import { admissionYears, applyTerm, currentTerm, gradedTerm, termName } from "../src/lib/school-term.ts";
import { DEFAULT_PLAN } from "../src/lib/student-plan.ts";

const at = (day: string): number => Date.parse(`${day}T12:00:00+09:00`);
const NOW = at("2026-12-30");
const from = (over: Partial<ManagerProfile>): ManagerProfile => ({ ...DEFAULT_PROFILE, ...over });
const set = (before: ManagerProfile, patch: Partial<ManagerProfile>): ManagerProfile => applyProfilePatch(before, patch, NOW);
const income = ({ basic, nearPoor, bracket }: ManagerProfile) => ({ basic, nearPoor, bracket });

test("기초 · 차상위 · 지원구간은 어느 쪽을 바꿔도 서로 맞는다", () => {
  const five = from({ bracket: "5" });
  const basic = set(five, { basic: true });
  assert.deepEqual(income(basic), { basic: true, nearPoor: false, bracket: "0" });
  const near = set(basic, { nearPoor: true });
  assert.deepEqual(income(near), { basic: false, nearPoor: true, bracket: "0" });
  assert.deepEqual(income(set(near, { basic: true })), { basic: true, nearPoor: false, bracket: "0" });
  assert.deepEqual(income(set(near, { bracket: "3" })), { basic: false, nearPoor: false, bracket: "3" });
  assert.deepEqual(income(set(near, { bracket: "" })), { basic: false, nearPoor: false, bracket: "" });
  // 자격을 끄면 구간은 다시 모르는 것이다
  assert.deepEqual(income(set(near, { nearPoor: false })), { basic: false, nearPoor: false, bracket: "" });
  // 0구간을 다시 골라도 골라 둔 자격은 남는다
  assert.deepEqual(income(set(near, { bracket: "0" })), { basic: false, nearPoor: true, bracket: "0" });
});

test("첫 학기와 지난 학기 성적은 함께 있을 수 없다", () => {
  const graded = from({ gpa: "3.4", credits: "18", semesters: "2" });
  const first = set(graded, { firstSem: true });
  assert.equal(first.gpa + first.credits, "");
  assert.equal(set(first, { gpa: "3.0" }).firstSem, false);
  assert.equal(set(first, { credits: "15" }).firstSem, false);
  assert.equal(set(first, { semesters: "3" }).firstSem, false);
  assert.equal(set(first, { status: "졸업예정" }).firstSem, false);
  assert.equal(set(from({ status: "졸업예정" }), { firstSem: true }).status, "재학");
  // 편입생은 3학년 첫 학기일 수 있다. 학년만으로 끄지 않는다
  assert.equal(set(from({ firstSem: true }), { year: "3" }).firstSem, true);
});

test("학기 수를 지우고 다시 적어도 1학년의 첫 학기 표시와 서로 맞는다", () => {
  const first = set(from({ year: "1", admissionYear: "2026", semesters: "1" }), { firstSem: true });
  // 화면은 한 글자마다 저장한다. 사람은 1을 지우고 2를 적는다
  const second = set(set(first, { semesters: "" }), { semesters: "2" });
  assert.equal(second.firstSem, false);
  assert.equal(set(from({ firstSem: true, semesters: "2" }), { year: "1" }).firstSem, false, "학년을 나중에 골라도 같다");
  // 반대로 첫 학기라고 하면 학기 수가 1이 된다
  const again = set(second, { firstSem: true });
  assert.deepEqual([again.firstSem, again.semesters], [true, "1"]);
  assert.equal(parseProfile({ year: "1", semesters: "2", firstSem: true }).firstSem, false);
  // 편입한 첫 학기일 수 있으면 바꾸지 않고 칸 아래에 묻는다
  const transfer = set(from({ year: "3", firstSem: true }), { semesters: "5" });
  assert.equal(transfer.firstSem, true);
  assert.match(profileHints(transfer, NOW).semesters ?? "", /첫 학기/);
  assert.equal(profileHints(first, NOW).semesters, undefined);
});

test("들은 과목과 남은 과목에 같은 과목이 함께 있지 않다", () => {
  const plan = { ...DEFAULT_PLAN, required: ["머신러닝 개론", "운영체제"] };
  const took = set(from({ plan }), { plan: { ...plan, takenCourses: ["머신러닝개론"], heardSkipped: ["2026-1:머신러닝개론"] } });
  assert.deepEqual(took.plan.required, ["운영체제"]);
  assert.deepEqual(took.plan.heardSkipped, []);
  // 들은 과목을 다시 "남은 과목"에 적으면 들은 표시를 푼다
  const again = set(took, { plan: { ...took.plan, required: [...took.plan.required, "머신러닝 개론"] } });
  assert.deepEqual(again.plan.takenCourses, []);
  assert.deepEqual(again.plan.required, ["운영체제", "머신러닝 개론"]);
});

test("복수전공이 주전공과 같으면 없는 것으로 보고, 적는 도중에는 지우지 않는다", () => {
  const same = set(from({ major: "컴퓨터공학전공", doubleMajor: true }), { major2: "컴퓨터공학전공" });
  assert.equal(same.major2, "컴퓨터공학전공");
  assert.equal(secondMajorOf(same), "");
  assert.ok(profileHints(same, NOW).major2);
  assert.equal(secondMajorOf(set(same, { major2: "경영학전공" })), "경영학전공");
  assert.equal(set(same, { doubleMajor: false }).major2, "");
});

test("저장돼 있던 모순도 읽을 때 풀린다", () => {
  const read = parseProfile({ basic: true, nearPoor: true, bracket: "7", firstSem: true, gpa: "1.0" });
  assert.deepEqual(income(read), { basic: true, nearPoor: false, bracket: "0" });
  assert.equal(read.firstSem, false);
  assert.deepEqual(settleProfile(DEFAULT_PROFILE), DEFAULT_PROFILE);
});

test("평점과 학년이 언제 것인지 적어 둔다", () => {
  const profile = set(set(DEFAULT_PROFILE, { gpa: "3.5" }), { year: "3" });
  assert.equal(profile.gradesTerm, "2026-2");
  assert.equal(profile.standingTerm, "2026-2");
  assert.equal(set(profile, { region: "서울" }).gradesTerm, "2026-2");
  assert.equal(applyProfilePatch(profile, { gpa: "3.7" }, at("2027-07-10")).gradesTerm, "2027-1");
});

test("앞뒤가 안 맞아 보이는 값은 막지 않고 알려 준다", () => {
  assert.deepEqual(profileHints(from({ year: "3", semesters: "6", admissionYear: "2024", birthYear: "2005", gpa: "4.1" }), NOW), {});
  assert.ok(profileHints(from({ year: "3", semesters: "2" }), NOW).semesters);
  assert.ok(profileHints(from({ year: "4", admissionYear: "2026" }), NOW).admissionYear);
  assert.ok(profileHints(from({ admissionYear: "2010", birthYear: "2005" }), NOW).birthYear);
  assert.ok(profileHints(from({ gpa: "4.4", gpaMax: "4.3" }), NOW).gpa);
  assert.ok(profileHints(from({ semesters: "2", plan: { ...DEFAULT_PLAN, earned: 100 } }), NOW).earned);
  assert.ok(profileHints(from({ bracket: "0" }), NOW).bracket);
});

test("계정과 브라우저 정보를 합칠 때 맞물린 칸은 한 덩어리로 다룬다", () => {
  const merge = (remote: Partial<ManagerProfile>, local: Partial<ManagerProfile>): ManagerProfile =>
    mergeManagerStates({ ...DEFAULT_STATE, profile: from(remote) }, { ...DEFAULT_STATE, profile: from(local) }).profile;
  assert.deepEqual(income(merge({ bracket: "5" }, { basic: true })), { basic: false, nearPoor: false, bracket: "5" });
  assert.deepEqual(income(merge({}, { nearPoor: true })), { basic: false, nearPoor: true, bracket: "0" });
  // 4.3 만점 평점을 4.5 만점으로 옮기지 않는다
  assert.equal(merge({}, { gpa: "4.0", gpaMax: "4.3" }).gpaMax, "4.3");
  assert.equal(merge({ gpa: "3.5" }, { gpa: "4.0", gpaMax: "4.3" }).gpaMax, "4.5");
  // 서로 어긋나지 않으면 빈 칸은 채운다
  assert.equal(merge({ gpa: "3.5" }, { gpa: "3.5", credits: "18" }).credits, "18");
  assert.equal(merge({ major: "경영학전공" }, { major: "컴퓨터공학전공", field: "이공·자연" }).field, "");
});

test("학기 계산은 한국 날짜와 성적이 나오는 날을 따른다", () => {
  assert.equal(currentTerm(at("2027-02-10")), "2026-2");
  assert.equal(currentTerm(at("2027-03-01")), "2027-1");
  assert.equal(currentTerm(at("2027-09-01")), "2027-2");
  assert.equal(gradedTerm(at("2026-12-28")), "2026-1");
  assert.equal(gradedTerm(at("2026-12-29")), "2026-2");
  assert.equal(gradedTerm(at("2027-06-30")), "2026-2");
  assert.equal(gradedTerm(at("2027-07-01")), "2027-1");
  assert.equal(applyTerm("2026-11-20"), "2027-1");
  assert.equal(applyTerm("2027-02-20"), "2027-1");
  assert.equal(applyTerm("2027-06-20"), "2027-2");
  assert.equal(termName("2027-1"), "2027년 1학기");
  assert.equal(admissionYears(at("2027-03-02"), 3).join(), "2027,2026,2025");
  assert.equal(admissionYears(NOW, 1)[0], "2027");
});

test("학기가 바뀌면 옛 평점과 학년이라고 알려 주고, 맞다고 하면 그 학기에는 다시 묻지 않는다", () => {
  const profile = applyProfilePatch(DEFAULT_PROFILE, { year: "3", semesters: "6", gpa: "3.5", credits: "18" }, at("2026-12-20"));
  assert.deepEqual(staleInfo(profile, at("2026-12-28")), { grades: null, standing: null });
  assert.deepEqual(staleInfo(profile, at("2026-12-30")), { grades: "2026-2", standing: null });
  assert.deepEqual(staleInfo(profile, at("2027-03-05")), { grades: "2026-2", standing: "2027-1" });
  const confirmed = applyProfilePatch(profile, { gradesTerm: "2026-2" }, at("2026-12-30"));
  assert.equal(staleInfo(confirmed, at("2026-12-30")).grades, null);
  assert.equal(staleInfo(confirmed, at("2027-07-05")).grades, "2027-1");
  // 언제 것인지 적기 전에 넣은 값은 2026년 1학기 성적이다
  assert.equal(staleInfo(from({ gpa: "3.5" }), NOW).grades, "2026-2");
  assert.deepEqual(staleInfo({ ...profile, status: "휴학" }, at("2027-03-05")), { grades: null, standing: null });
  assert.deepEqual(staleInfo(DEFAULT_PROFILE, at("2027-03-05")), { grades: null, standing: null });
});

test("한 학기가 지나면 학기 수가 하나 늘고, 두 학기마다 학년이 오른다", () => {
  assert.deepEqual(nextStanding(from({ year: "3", semesters: "5" })), { year: "3", semesters: "6" });
  assert.deepEqual(nextStanding(from({ year: "3", semesters: "6" })), { year: "4", semesters: "7" });
  assert.deepEqual(nextStanding(from({ year: "4", semesters: "8" })), { year: "4", semesters: "9" });
  assert.equal(nextStanding(from({ year: "3" })), null);
  assert.equal(nextStanding(from({ year: "3", semesters: "2" })), null, "서로 안 맞는 값에는 권하지 않는다");
});

test("겨울에 합격한 신입생은 들은 학점이 0이고, 3월에 학년을 고치라고 하지 않는다", () => {
  const answered = set(set(from({}), { year: "1" }), { firstSem: true });
  assert.equal(isIncoming(answered, NOW), true);
  assert.deepEqual([answered.plan.earned, answered.plan.guessed, answered.standingTerm], [0, false, "2027-1"]);
  assert.deepEqual(set(set(from({}), { firstSem: true }), { year: "1" }), answered, "답한 순서와 상관없다");
  // 입학년도를 내년으로 고르면 첫 학기인지 따로 묻지 않아도 안다
  const picked = set(set(from({}), { year: "1" }), { admissionYear: "2027" });
  assert.deepEqual([picked.firstSem, picked.plan.earned], [true, 0]);
  assert.equal(set(set(from({}), { admissionYear: "2027" }), { year: "1" }).firstSem, true);
  assert.equal(set(set(from({}), { year: "1" }), { admissionYear: "2026" }).firstSem, false);
  assert.equal(set(from({ year: "1", gpa: "3.5" }), { admissionYear: "2027" }).firstSem, false, "적어 둔 성적을 지우지 않는다");
  // 잘못 눌렀다가 고치면 첫 학기 표시도 거둔다
  for (const fix of [{ admissionYear: "2026" }, { year: "3" }]) assert.deepEqual([set(picked, fix).firstSem, set(picked, fix).plan.earned], [false, null]);
  assert.deepEqual(staleInfo(answered, at("2027-03-05")), { grades: null, standing: null });
  assert.equal(isIncoming(answered, at("2027-03-05")), false, "입학하면 재학생이다");
  // 첫 성적이 나오면 들은 학점은 다시 모르는 것이다
  const after = applyProfilePatch(answered, { gpa: "3.8" }, at("2027-07-10"));
  assert.deepEqual([after.firstSem, after.plan.earned], [false, null]);
  assert.equal(applyProfilePatch(answered, { plan: { ...answered.plan, earned: 18 } }, at("2027-07-10")).plan.earned, 18);
  // 지난 3월에 들어온 1학년과, 봄에 첫 학기인 학생은 신입생으로 보지 않는다
  assert.equal(isIncoming(from({ year: "1", firstSem: true, admissionYear: "2026" }), NOW), false);
  assert.equal(isIncoming(from({ year: "1", gpa: "3.5" }), NOW), false);
  assert.equal(set(from({ year: "3" }), { firstSem: true }).plan.earned, null, "편입생은 인정 학점이 있을 수 있다");
});
