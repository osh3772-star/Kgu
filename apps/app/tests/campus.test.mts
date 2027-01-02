import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import {
  DEMO_JOBS,
  DEMO_STUDENT,
  FIXED_DATES,
  GRADUATION_CREDITS,
  INCOME_BANDS,
  MULTICHILD_BANDS,
  TOPICS,
} from "../src/content/zip.ts";
import { mergeManagerStates } from "../src/lib/calendar-mine.ts";
import { SEED_SCHEDULES, type CalendarScheduleItem } from "../src/lib/calendar-engine.ts";
import {
  bandAmount,
  bestNextSpec,
  buildDates,
  buildTodos,
  coreEducation,
  coreProgress,
  demoCredits,
  demoProfile,
  demoResults,
  fitCount,
  fitGroups,
  fixedEvents,
  withDate,
  gradCertCheck,
  graduationCredits,
  grantResult,
  incomeBand,
  leftCredits,
  leftText,
  myAmount,
  myResults,
  myResultStates,
  nextDate,
  objectParticle,
  quickNeeds,
  rankJobs,
  remainingRequiredCourses,
  secondMajorPlan,
  scheduleVerdict,
  shortTitle,
  specsOf,
  splitTerms,
  toggleCoreArea,
  toggleSpec,
} from "../src/lib/campus.ts";
import { createDemoStudentProfile } from "../src/content/demo-student.ts";
import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import {
  analyze,
  DEFAULT_PROFILE,
  DEFAULT_STATE,
  evaluateScholarship,
  mergeCatalogWithSchedules,
  parseProfile,
  scheduleToScholarship,
  withoutReceived,
  type ManagerProfile,
  type Prepared,
} from "../src/lib/manager-engine.ts";
import { DEFAULT_PLAN, mergePlans, parsePlan, type StudentPlan } from "../src/lib/student-plan.ts";

const NOW = Date.parse("2026-12-20T12:00:00+09:00");

const student = (patch: Partial<ManagerProfile> = {}, plan: Partial<ManagerProfile["plan"]> = {}): ManagerProfile => ({
  ...DEFAULT_PROFILE,
  major: "경영학전공",
  year: "2",
  bracket: "5",
  ...patch,
  plan: { ...DEFAULT_PLAN, answered: true, earned: 72, ...plan },
});

const national: CalendarScheduleItem = {
  id: "nat",
  kind: "national_scholarship",
  title: "국가장학금 1차 신청 (2027년 1학기)",
  startsAt: "2026-11-24T09:00:00+09:00",
  endsAt: "2027-01-07T18:00:00+09:00",
  amount: null,
  summary: "",
  evidenceQuote: "",
  sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
  sourceLabel: "한국장학재단",
  status: "verified",
  target: { maxIncomeBand: 9 },
  verifiedAt: null,
};

/** 장학금 목록과 같은 판정(화면이 넘기는 것과 같다) */
const judged = (profile: ManagerProfile, schedules: readonly CalendarScheduleItem[], received: readonly string[] = []) =>
  analyze(withoutReceived(mergeCatalogWithSchedules(SCHOLARSHIP_CATALOG, schedules), received, NOW), profile, NOW);

const todos = (profile: ManagerProfile, schedules: readonly CalendarScheduleItem[] = [national]) =>
  buildTodos({ profile, schedules, evaluations: judged(profile, schedules), prepared: [], nameOf: () => null, nowMs: NOW });

test("남은 학점을 학기로 나누면 합이 맞고, 필수과목은 빠짐없이 담긴다", () => {
  for (const [left, load, count] of [[58, 18, 4], [130, 15, 8], [1, 21, 0], [0, 18, 0]] as const) {
    const required = ["가", "나", "다", "라", "마"].slice(0, count);
    const terms = splitTerms(left, load, required);
    assert.equal(terms.reduce((sum, term) => sum + term.credits, 0), left);
    for (const term of terms) {
      assert.ok(term.credits <= load);
      assert.equal(term.blocks.reduce((sum, block) => sum + block.credits, 0), term.credits);
    }
    const placed = terms.flatMap((term) => term.blocks.filter((block) => block.required).map((block) => block.name));
    assert.deepEqual(placed, required);
  }

  const variable = [
    { name: "전공진로탐색", credits: 1 },
    { name: "마케팅원론", credits: 3 },
    { name: "설계스튜디오1", credits: 6 },
  ];
  const varTerms = splitTerms(28, 15, variable);
  assert.equal(varTerms.reduce((sum, term) => sum + term.credits, 0), 28);
  for (const term of varTerms) {
    assert.equal(term.blocks.reduce((sum, block) => sum + block.credits, 0), term.credits);
  }
  assert.deepEqual(
    varTerms.flatMap((term) => term.blocks.filter((b) => b.required).map((b) => [b.name, b.credits])),
    [
      ["전공진로탐색", 1],
      ["마케팅원론", 3],
      ["설계스튜디오1", 6],
    ],
  );
});

test("졸업 학점은 학과·입학년도 공식 기준(130·136·160)을 따른다", () => {
  assert.equal(graduationCredits("경영학전공"), 130);
  assert.equal(graduationCredits("컴퓨터공학전공"), 136);
  assert.equal(graduationCredits("인공지능전공", "2024"), 130);
  assert.equal(graduationCredits("인공지능전공", "2025"), 136);
  assert.equal(graduationCredits("건축학과"), 160);
  assert.equal(graduationCredits("없는 전공"), 130);
});

test("지원구간별 국가장학금 금액과 모를 때의 범위", () => {
  assert.equal(grantResult(incomeBand(0)).value, "등록금 전액");
  assert.equal(grantResult(incomeBand(3)).value, "연 600만원");
  assert.equal(grantResult(incomeBand(8)).value, "연 360만원");
  assert.equal(grantResult(incomeBand(10)).value, "다른 장학금");
  assert.equal(grantResult(incomeBand(null)).value, "100~600만원");
});

test("장학금은 장학닷컴 판정 그대로 상·중·하로 나뉘고, 정보를 알려 줄수록 또렷해진다", () => {
  const groupsOf = (facts: typeof DEMO_STUDENT.facts) => {
    const profile = demoProfile({ ...DEMO_STUDENT, facts });
    return fitGroups(analyze(SCHOLARSHIP_CATALOG, profile, NOW), profile, NOW);
  };
  const before = groupsOf(["bracket"]);
  const after = groupsOf(["bracket", "gpa", "credits"]);
  assert.equal(before.상.length, 0);
  assert.deepEqual(quickNeeds(before).labels, ["평점", "이수학점"]);
  // 공식 기준을 다 맞춘 국가장학금·국가근로만 상이고, 교내 장학금은 올해 공고를 확인해야 한다
  assert.deepEqual(after.상.map((item) => item.id), ["nat1", "natwork"]);
  assert.ok(after.상.every((item) => item.needs.length === 0 && item.daysLeft !== null));
  assert.equal(after.상.find((item) => item.id === "nat1")?.amount, "연 440만원");
  const merit = after.중.find((item) => item.id === "cmerit");
  assert.deepEqual([merit?.name, merit?.needs], ["성적우수장학금", ["학과 석차"]]);
  assert.deepEqual(after.중.find((item) => item.id === "cneed")?.needs, ["올해 공고"]);
  assert.ok(fitCount(after) < SCHOLARSHIP_CATALOG.length);
  // 재단·지역마다 다른 유형은 따로 둔다
  assert.deepEqual(after.유형.map((item) => item.id).sort(), ["corp", "local"]);
  // 이번 학기 신청이 끝난 장학금은 상·중·하에 넣지 않는다
  assert.ok(groupsOf(["bracket", "gpa", "credits", "cert"]).준비.some((item) => item.id === "mj1"));
});

test("할 일은 마감이 빠른 것부터, 지금과 나중으로 나뉜다", () => {
  const list = todos(student());
  // 국가근로는 캘린더 공고로 올라오지 않아도 신청 기간이면 할 일에 나온다. 다자녀는 국가장학금 신청서로 같이 하므로 따로 만들지 않는다
  assert.deepEqual(list.now.map((item) => item.id), ["nat", "card:natwork@2027-1", "consent-2027-1"]);
  assert.deepEqual([list.now[1]?.title, list.now[1]?.sub], ["국가근로장학금 신청하기", "1월 7일 18시까지"]);
  assert.equal(list.now[0]?.headline, "지금은 국가장학금 1차 신청 기간이에요");
  assert.equal(list.now[0]?.title, "국가장학금 1차 신청하기");
  assert.equal(list.now[0]?.sub, "1월 7일 18시까지");
  assert.equal(list.now[0]?.right, "18일 남음");
  assert.equal(list.now[0]?.hot, false);
  assert.deepEqual(list.soon.map((item) => item.id), ["grade-2026-2", "wish-2027-1", "register-2027-1", "enroll-2027-1", "adjust-2027-1"]);
});

test("7일 안에 끝나면 급한 일로 표시하고, 지난 일은 뺀다", () => {
  const at = (iso: string) =>
    buildTodos({ profile: student(), schedules: [national], evaluations: judged(student(), [national]), prepared: [], nameOf: () => null, nowMs: Date.parse(iso) });
  assert.equal(at("2027-01-02T09:00:00+09:00").now.find((item) => item.id === "nat")?.hot, true);
  assert.equal(at("2027-01-07T19:00:00+09:00").now.some((item) => item.id === "nat"), false);
});

test("10구간이면 국가장학금 할 일을 보여 주지 않는다", () => {
  const list = todos(student({ bracket: "10" }));
  assert.deepEqual(list.now, []);
});

test("모르는 정보는 틈날 때 할 일로 알려 주고, 다 한 일은 따로 모은다", () => {
  const list = todos(student({ bracket: "" }, { guessed: true, done: ["nat"] }));
  assert.deepEqual(list.prep.map((item) => item.id), ["credits", "bracket"]);
  assert.deepEqual(list.done.map((item) => item.id), ["nat"]);

  const unknownMajor = todos(student({ major: "없는 전공", bracket: "" }, { guessed: true }));
  assert.deepEqual(unknownMajor.prep.map((item) => item.id), ["credits", "required", "bracket"]);
});

test("공식 필수과목과 직접 추가한 과목이 중복 없이 합쳐지고 이수 표시 시 빠진다", () => {
  const biz = student({}, { takenCourses: ["경영학원론", "재무관리"], required: ["재무관리", "직접과목"] });
  const remaining = remainingRequiredCourses(biz);
  assert.equal(remaining.some((item) => item.name === "경영학원론"), false);
  assert.equal(remaining.some((item) => item.name === "재무관리"), false);
  assert.equal(remaining.filter((item) => item.name === "마케팅원론").length, 1);
  assert.equal(remaining.filter((item) => item.name === "직접과목").length, 1);
  assert.equal(remaining.find((item) => item.name === "직접과목")?.kind, "custom");
  assert.equal(remaining.find((item) => item.name === "경영학부전공및진로탐색")?.kind, "faculty");
  assert.equal(remaining.find((item) => item.name === "마케팅원론")?.kind, "major");
});

test("필수교양도 남은 필수과목에 들어가고, 표시하면 빠진다", () => {
  const before = student({ admissionYear: "2024" });
  const after = student({ admissionYear: "2024" }, { takenCourses: ["재무관리", "사고와 표현", "대학영어"] });
  assert.equal(remainingRequiredCourses(before).length, 15);
  assert.equal(remainingRequiredCourses(after).length, 12);
  assert.deepEqual(
    remainingRequiredCourses(after).filter((item) => item.kind === "general").map((item) => item.name),
    ["진성애인성", "지역문제의창의적해결", "외국어영역", "소프트웨어기초"],
  );
  // 직접 적어 둔 같은 과목은 두 번 세지 않는다
  assert.equal(remainingRequiredCourses(student({ admissionYear: "2024" }, { required: ["사고와표현"] })).length, 15);
});

test("핵심교양은 영역별로 세고, 남은 필수과목 수에는 넣지 않는다", () => {
  const count = (profile: ManagerProfile) => {
    const core = coreEducation(profile);
    return core && [core.done, core.needed, core.left];
  };
  const year = { admissionYear: "2024" };
  assert.deepEqual(count(student(year)), [0, 6, 6]);
  // 같은 영역에서 두 과목을 들어도 한 영역이다
  const heard = student(year, { takenCourses: ["삶과철학", "마음과뇌", "데이터와통계"] });
  assert.deepEqual(count(heard), [2, 6, 4]);
  assert.equal(remainingRequiredCourses(heard).length, remainingRequiredCourses(student(year)).length);
  // 2개 영역이면 되는 학과는 더 들어도 남은 수가 0 아래로 내려가지 않는다
  assert.deepEqual(count(student({ ...year, major: "컴퓨터공학전공" }, { takenCourses: ["삶과철학", "데이터와통계", "역사속의재판"] })), [3, 2, 0]);
  assert.equal(count(student({ admissionYear: "2022" })), null);
});

test("핵심교양 영역은 직접 체크할 수 있고, 끄면 그 영역 과목 표시도 빠진다", () => {
  const areaOf = (profile: ManagerProfile, id: string) => {
    const found = coreEducation(profile)?.areas.find((item) => item.area.id === id);
    assert.ok(found);
    return found;
  };
  const before = student({ admissionYear: "2024" }, { takenCourses: ["재무관리", "삶과철학"], gradChecksDone: ["thesis"] });
  // 목록에 없는 예전 과목을 들었으면 영역만 체크할 수 있다
  const on = { ...before, plan: { ...before.plan, ...toggleCoreArea(before.plan, areaOf(before, "science")) } };
  assert.deepEqual([on.plan.gradChecksDone, on.plan.takenCourses], [["thesis", "core:science"], ["재무관리", "삶과철학"]]);
  assert.equal(areaOf(on, "science").done, true);
  assert.deepEqual(parsePlan(on.plan).gradChecksDone, ["thesis", "core:science"]);
  const off = { ...on, plan: { ...on.plan, ...toggleCoreArea(on.plan, areaOf(on, "science")) } };
  assert.deepEqual(off.plan, before.plan);
  const none = toggleCoreArea(before.plan, areaOf(before, "human"));
  assert.deepEqual([none.gradChecksDone, none.takenCourses], [["thesis"], ["재무관리"]]);
});

test("공학인증 대상자용 과목을 다 들었으면, 영역이 모자라도 대상자면 채웠다고 알려 준다", () => {
  const cs = { major: "컴퓨터공학전공", admissionYear: "2024" };
  const core = (takenCourses: readonly string[], year = cs.admissionYear) => {
    const found = coreEducation(student({ ...cs, admissionYear: year }, { takenCourses }));
    return found && [found.done, found.left, found.accreditedDone];
  };
  assert.deepEqual(core(["공학윤리"]), [1, 1, false]);
  assert.deepEqual(core(["공학윤리", "특허와기술개발"]), [1, 1, true]);
  // 영역 2개를 채웠으면 대상자인지와 상관없이 다 들은 것이다
  assert.deepEqual(core(["공학윤리", "특허와기술개발", "삶과철학"]), [2, 0, false]);
  // 이 기준이 적힌 2024·2025학번 표에만 댄다
  assert.deepEqual(core(["공학윤리", "특허와기술개발"], "2025"), [1, 1, true]);
  assert.deepEqual(core(["공학윤리", "특허와기술개발"], "2026"), [1, 1, false]);
  const all = remainingRequiredCourses(student(cs)).map((item) => item.name);
  const { books } = myResultStates(student(cs, { takenCourses: [...all, "공학윤리", "특허와기술개발"] }), null, [], null);
  assert.deepEqual([books.value, books.detail], ["핵심 1영역", "공학인증 대상자면 다 채웠어요"]);
});

test("필수과목을 다 들었어도 핵심교양이 남았으면 완료라고 하지 않는다", () => {
  const year = { admissionYear: "2024" };
  const all = remainingRequiredCourses(student(year)).map((item) => item.name);
  const books = (takenCourses: readonly string[], gradChecksDone: readonly string[] = []) => {
    const { value, detail, state } = myResultStates(student(year, { takenCourses, gradChecksDone }), null, [], null).books;
    return [value, detail, state];
  };
  assert.deepEqual(books(all), ["핵심 6영역", "들은 핵심교양 영역을 체크해 주세요", "ok"]);
  assert.deepEqual(books([...all, "삶과철학"], ["core:science"]), ["핵심 4영역", "필수과목은 다 챙겼고 핵심교양이 남았어요", "ok"]);
  const everyArea = ["human", "society", "history", "science", "aesthetic", "fusion"].map((id) => `core:${id}`);
  assert.deepEqual(books(all, everyArea), ["완료", "공식 필수과목을 다 챙겼어요", "ok"]);
});

test("수강신청 할 일에 다음 학기 필수과목을 같이 보여 준다", () => {
  const official = todos(student({}, { required: ["재무관리"] }));
  assert.equal(
    official.soon.find((item) => item.id === "register-2027-1")?.more,
    "경영학원론, 경영학부전공및진로탐색 등 4과목을 담아요",
  );
  const custom = todos(student({ major: "없는 전공" }, { required: ["재무관리"] }));
  assert.equal(custom.soon.find((item) => item.id === "register-2027-1")?.more, "재무관리를 담아요");
});

test("스펙은 장학닷컴 정보와 같이 켜지고 꺼진다", () => {
  const before = student({ hasCert: true }, { specs: ["folio"] });
  assert.deepEqual(specsOf(before), ["cert", "folio"]);
  assert.deepEqual(toggleSpec(before, "cert"), { hasCert: false });
  assert.deepEqual(toggleSpec(before, "folio").plan?.specs, []);
  assert.deepEqual(toggleSpec(before, "award").plan?.specs, ["folio", "award"]);
});

test("마지막 제목은 답에 맞게 나온다", () => {
  assert.equal(leftText(student({}, { guessed: true })), "약 58학점");
});

test("예시 공고는 부족한 스펙이 적은 순서로 나온다", () => {
  const ranked = rankJobs(DEMO_JOBS, DEMO_STUDENT.specs, "biz");
  assert.equal(ranked[0]?.id, "plan");
  assert.ok(ranked.every((job) => job.major === undefined || job.major === "biz"));
  assert.deepEqual(bestNextSpec(ranked), { key: "lang", count: 2 });
  const biz = { ...DEMO_STUDENT, major: "biz" };
  assert.equal(demoResults(biz, null, [], "2026-12-20").credits.value, `${GRADUATION_CREDITS - biz.earned}학점`);
  // 학과마다 졸업 학점이 다르다(컴퓨터공학 136). 내 대학생활과 같은 숫자가 나와야 한다
  const cs = { ...DEMO_STUDENT, major: "cs" };
  assert.equal(demoCredits(cs), graduationCredits("컴퓨터공학전공"));
  assert.equal(demoResults(cs, null, [], null).credits.value, `${136 - cs.earned}학점`);
});

test("첫 화면의 예시 학생은 데모 학생과 전공·학년·들은 학점이 같다", () => {
  const demo = createDemoStudentProfile();
  const example = demoProfile(DEMO_STUDENT);
  assert.deepEqual([example.major, example.year, example.bracket], [demo.major, demo.year, demo.bracket]);
  assert.equal(DEMO_STUDENT.earned, demo.plan.earned);
  assert.equal(demoCredits(DEMO_STUDENT) - DEMO_STUDENT.earned, leftCredits(demo));
});

test("저장된 계획은 읽을 때 다시 검사한다", () => {
  assert.deepEqual(parsePlan("x"), DEFAULT_PLAN);
  const plan = parsePlan({
    answered: true,
    earned: 999,
    load: 7,
    specs: [1, " folio ", "folio"],
    required: ["가", ""],
    takenCourses: [" 마케팅원론 ", "마케팅원론", 123, ""],
    gradChecksDone: ["thesis", " cert:kguPlus ", "thesis"],
  });
  assert.equal(plan.earned, null);
  assert.equal(plan.load, 18);
  assert.deepEqual(plan.specs, ["folio"]);
  assert.deepEqual(plan.required, ["가"]);
  assert.deepEqual(plan.takenCourses, ["마케팅원론"]);
  assert.deepEqual(plan.gradChecksDone, ["thesis", "cert:kguPlus"]);
  assert.deepEqual(parseProfile({}).plan, DEFAULT_PLAN);

  const merged = mergePlans(
    { ...DEFAULT_PLAN, takenCourses: ["과목A"], gradChecksDone: ["thesis"] },
    { ...DEFAULT_PLAN, takenCourses: ["과목A", "과목B"], gradChecksDone: ["cert:kguPlus"] },
  );
  assert.deepEqual(merged.takenCourses, ["과목A", "과목B"]);
  assert.deepEqual(merged.gradChecksDone, ["thesis", "cert:kguPlus"]);
});

test("로그인할 때 이 브라우저의 계획을 계정과 합친다", () => {
  const state = (profile: ManagerProfile) => ({ ...DEFAULT_STATE, profile });
  const merged = mergeManagerStates(
    state({ ...student({}, { answered: false, earned: null, required: ["가"] }) }),
    state(student({}, { required: ["나"], done: ["nat"] })),
  ).profile.plan;
  assert.equal(merged.answered, true);
  assert.equal(merged.earned, 72);
  assert.deepEqual(merged.required, ["가", "나"]);
  assert.deepEqual(merged.done, ["nat"]);
});

test("글과 자료가 서로 맞는다", () => {
  assert.equal(shortTitle("국가장학금 1차 신청 (2027년 1학기)"), "국가장학금 1차 신청");
  assert.equal(objectParticle("자격증"), "을");
  assert.equal(objectParticle("포트폴리오"), "를");
  for (const { key } of TOPICS) assert.ok(existsSync(join(import.meta.dirname, `../public/zip/${key}.webp`)), key);
  for (const date of FIXED_DATES) {
    assert.ok(date.from <= date.to, date.id);
    assert.match(date.sourceUrl, /^https:\/\//);
  }
});

test("마감 시각이 지난 고정 일정은 당일 저녁에 할 일과 다음 마감에서 제외된다", () => {
  const beforeClose = Date.parse("2027-01-14T17:30:00+09:00");
  const afterClose = Date.parse("2027-01-14T19:00:00+09:00");
  const profile = student({ bracket: "5" });

  const todosBefore = buildTodos({ profile, schedules: [], evaluations: [], prepared: [], nameOf: () => null, nowMs: beforeClose });
  assert.ok(todosBefore.now.some((t) => t.id === "consent-2027-1"));

  const todosAfter = buildTodos({ profile, schedules: [], evaluations: [], prepared: [], nameOf: () => null, nowMs: afterClose });
  assert.equal(todosAfter.now.some((t) => t.id === "consent-2027-1"), false);

  const dates = [
    {
      id: "consent-2027-1",
      title: "국가장학금 서류와 가구원 동의",
      from: "2026-11-24",
      to: "2027-01-14",
      endsAt: "2027-01-14T18:00:00+09:00",
      until: "18시까지",
      kind: "deadline" as const,
      sourceUrl: "https://www.kosaf.go.kr/ko/notice.do?mode=view&seqNo=21508",
    },
  ];
  assert.equal(nextDate(dates, "2027-01-14", beforeClose)?.id, "consent-2027-1");
  assert.equal(nextDate(dates, "2027-01-14", afterClose), null);
});

test("모르는 결과는 숫자 대신 무엇을 넣으면 나오는지 말한다", () => {
  const groups = fitGroups(analyze(SCHOLARSHIP_CATALOG, student(), NOW), student(), NOW);
  // 학점을 모른다고 넘긴 학생: 학년으로 어림한 남은 학점을 결과로 쓰지 않는다
  const skipped = student({ bracket: "", gpa: "" }, { earned: null, guessed: false, specs: [] });
  const rough = myResultStates(skipped, groups, [], "2026-12-20");
  assert.equal(rough.credits.state, "need");
  assert.equal(rough.credits.value, "");
  assert.match(rough.credits.fix?.href ?? "", /field=earned/);
  // 지원구간·평점을 모르면 장학금은 "후보"로만
  assert.equal(rough.coins.state, "part");
  assert.match(rough.coins.value, /^후보 \d+개$/);
  assert.match(rough.coins.detail, /소득분위·평점/);
  // 들은 과목을 체크하지 않았으면 "남은 n과목"이라 하지 않는다
  assert.notEqual(rough.books.state, "ok");
  assert.doesNotMatch(rough.books.detail, /부터 들어요/);
  assert.equal(rough.career.state, "need");
  assert.equal(rough.calendar.state, "ok");
  assert.deepEqual(coreProgress(skipped).missing, ["earned", "bracket", "career"]);

  // 다 넣은 학생은 숫자를 그대로 보여 준다
  const full = student({ gpa: "3.8", credits: "18", hasCert: true }, { earned: 72, takenCourses: ["경영학원론"] });
  const known = myResultStates(full, fitGroups(analyze(SCHOLARSHIP_CATALOG, full, NOW), full, NOW), [], "2026-12-20");
  assert.equal(known.credits.state, "ok");
  assert.equal(known.credits.value, "58학점");
  assert.equal(known.coins.state, "ok");
  assert.equal(known.books.state, "ok");
  assert.equal(known.career.state, "ok");
  assert.equal(coreProgress(full).done, 5);
  // 학년으로 어림했다고 표시된 값도 모르는 것으로 본다
  assert.equal(myResultStates(student({}, { earned: 61, guessed: true }), null, [], null).credits.state, "need");

  // 학부기초필수 과목명이 미확인인 학과(산업디자인전공)는 "완료" 대신 "확인 필요"를 보여 준다
  const designStudent = student({ major: "산업디자인전공" }, { earned: 72 });
  assert.equal(myResults(designStudent, null, [], null).books.value, "확인 필요");
});

// 2026-12-23 경기대 통합 공지에서 등록한 실제 공고. 마감이 가장 빠른 협성이 모든 학생의 첫 제목이 됐었다
const foundation = (id: string, title: string, endsAt: string, target: CalendarScheduleItem["target"], eligibility: string[]): CalendarScheduleItem => ({
  id, kind: "scholarship", title, startsAt: "2026-12-01T09:00:00+09:00", endsAt, amount: null, summary: "", evidenceQuote: "", sourceUrl: `https://example.test/${id}`,
  sourceLabel: "관리자 검수", status: "verified", target, eligibility, verifiedAt: null,
});
const REAL = [
  national,
  foundation("hscf", "2027년 협성장학생 선발 (부산·울산·경남 고교 출신)", "2027-01-04T23:59:00+09:00", { minGpa: 3.2, gpaScale: "4.5", minCredits: 12, note: "부산·울산·경남 지역 고등학교 출신" }, ["부산·울산·경남 지역 고등학교 출신", "2~3학년 재학생", "12학점 이상", "평점 3.2 이상"]),
  foundation("emons", "2027 에몬스 장학생 19기 모집", "2027-01-08T23:59:00+09:00", { minGpa: 3.5, gpaScale: "4.5" }, ["한 학기 이상 수료", "평점 3.5 이상", "교수 추천"]),
  foundation("hyean", "2027년도 혜안재단 장학생 선발", "2027-01-20T23:59:00+09:00", { fields: ["이공·자연"], minCredits: 12 }, ["이공계 2~3학년", "교수 추천", "12학점 이상"]),
];
const nowIds = (profile: ManagerProfile, received: readonly string[] = []) =>
  buildTodos({ profile, schedules: REAL, evaluations: judged(profile, REAL, received), prepared: [], nameOf: () => null, nowMs: NOW }).now.map((item) => item.id);

test("할 일 제목은 마감이 더 빠른 공고보다 조건이 확실한 장학금이 먼저다", () => {
  const good = student({ gpa: "3.85", credits: "18", field: "이공·자연" });
  assert.deepEqual(nowIds(good), ["nat", "card:natwork@2027-1", "consent-2027-1", "hscf", "emons", "hyean"]);
  const list = buildTodos({ profile: good, schedules: REAL, evaluations: judged(good, REAL), prepared: [], nameOf: () => null, nowMs: NOW }).now;
  assert.equal(list[0]?.headline, "지금은 국가장학금 1차 신청 기간이에요");
  // 앱이 판정하지 못한 조건은 할 일 옆에 적고, 제목으로 올라가도 단정하지 않는다
  const region = list.find((item) => item.id === "hscf");
  assert.equal(region?.more, "먼저 확인해요: 부산·울산·경남 지역 고등학교 출신");
  assert.equal(region?.headline, "2027년 협성장학생 선발, 나도 되는지 확인해 보세요");
  // 정보를 안 넣은 학생도 국가장학금이 먼저다(내 정보만 넣으면 정해지므로)
  assert.equal(nowIds(student({ gpa: "", credits: "", bracket: "" }))[0], "nat");
});

test("할 일은 장학금 목록에서 제외된 것을 보여 주지 않는다", () => {
  // 전에는 평점을 보지 않아 1.9인 학생에게도 평점 3.5가 필요한 에몬스가 나왔다
  const low = student({ gpa: "1.9", credits: "18", field: "이공·자연" });
  assert.equal(nowIds(low).some((id) => id === "emons" || id === "hscf"), false);
  assert.equal(nowIds(student({ gpa: "3.85", credits: "9", field: "이공·자연" })).includes("hyean"), false);
  assert.equal(nowIds(student({ gpa: "3.85", credits: "18", field: "인문·사회" })).includes("hyean"), false);
  for (const profile of [low, student({ gpa: "3.85", credits: "18" }), student({ gpa: "", bracket: "9" })]) {
    const evaluations = judged(profile, REAL);
    for (const id of nowIds(profile).filter((id) => ["hscf", "emons", "hyean"].includes(id))) {
      assert.equal(evaluations.find((entry) => entry.scholarship.id === `sched_${id}`)?.eligible, true, id);
    }
  }
  // 이미 받았다고 표시한 장학금도 뺀다
  assert.equal(nowIds(student({ gpa: "3.85", credits: "18" }), ["sched_emons"]).includes("emons"), false);
});

test("마감일만 있는 공고는 지금 할 수 있는 일이다", () => {
  const wooyang = { ...foundation("wooyang", "2027 우양재단 신규 장학생 모집", "2027-01-15T23:59:00+09:00", { minGpa: 2.5, gpaScale: "4.5" }, []), startsAt: null };
  const profile = student({ gpa: "3.85" });
  const list = buildTodos({ profile, schedules: [wooyang], evaluations: judged(profile, [wooyang]), prepared: [], nameOf: () => null, nowMs: NOW });
  const found = list.now.find((item) => item.id === "wooyang");
  assert.deepEqual([found?.sub, found?.right], ["1월 15일까지", "26일 남음"]);
  assert.equal(list.soon.some((item) => item.id === "wooyang"), false);
});

test("다음 날짜도 같은 판정을 쓴다", () => {
  const good = student({ gpa: "3.85", credits: "18", field: "이공·자연" });
  assert.equal(nextDate(buildDates(REAL, good, judged(good, REAL)), "2026-12-20", NOW)?.id, "nat");
  assert.equal(nextDate(buildDates(REAL, null), "2026-12-20", NOW)?.id, "nat");
  const low = student({ gpa: "1.9", credits: "18" });
  assert.equal(buildDates(REAL, low, judged(low, REAL)).some((date) => date.id === "emons"), false);
  // 확실한 것이 지나면 남은 공고를 보여 준다
  assert.equal(nextDate(buildDates(REAL, null), "2027-01-16", Date.parse("2027-01-16T09:00:00+09:00"))?.id, "hyean");
});

test("내 구간 금액은 구간을 알 때만 나오고, 숫자는 공고 금액 문구와 같다", () => {
  assert.equal(bandAmount("nat1", 5), "연 440만원");
  assert.equal(bandAmount("nat1", 0), "등록금 전액");
  assert.equal(bandAmount("nat3", 5), "첫째·둘째 연 505만원, 셋째부터 등록금 전액");
  // 구간을 모르거나, 대상이 아니거나, 구간과 상관없는 장학금은 공고 금액을 그대로 쓴다
  assert.equal(bandAmount("nat1", null), null);
  assert.equal(bandAmount("nat1", 10), null);
  assert.equal(bandAmount("nat3", 0), null);
  assert.equal(bandAmount("natwork", 5), null);
  const text = (id: string): string => SCHOLARSHIP_CATALOG.find((item) => item.id === id)?.amount ?? "";
  for (const band of INCOME_BANDS) if (band.amount !== null) assert.ok(text("nat1").includes(`${band.amount}만`), band.label);
  for (const band of MULTICHILD_BANDS) {
    assert.ok(text("nat3").includes(`${band.first}만`));
    if (band.third !== null) assert.ok(text("nat3").includes(`${band.third}만`));
  }
});

test("캘린더는 장학금 목록과 같은 판정을 보여 준다", () => {
  const nowIso = new Date(NOW).toISOString();
  for (const profile of [
    student({ gpa: "3.0", credits: "18" }),
    student({ gpa: "3.85", credits: "18", field: "이공·자연" }),
    student({ gpa: "", credits: "", bracket: "" }),
    student({ gpa: "4.2", credits: "18", status: "휴학" }),
  ]) {
    const evaluations = judged(profile, REAL);
    for (const item of REAL) {
      const verdict = scheduleVerdict(item, profile, evaluations, nowIso);
      const card = evaluations.find((entry) => entry.scholarship.id === verdict.card?.id);
      assert.ok(card, item.id);
      assert.equal(verdict.eligibility !== "mismatch", card.eligible, item.id);
      assert.equal(verdict.eligibility === "match", card.fit === "상", item.id);
      assert.ok(verdict.reasons.length > 0, item.id);
    }
  }
  // 2026-12-23까지 경기 학생에게도 "내 조건 일치"로 맨 위에 떴다
  const mine = student({ gpa: "3.85", credits: "18" });
  const region = REAL.find((item) => item.id === "hscf");
  assert.ok(region);
  const verdict = scheduleVerdict(region, mine, judged(mine, REAL), nowIso);
  assert.deepEqual([verdict.eligibility, verdict.reasons], ["check", ["공고 조건: 부산·울산·경남 지역 고등학교 출신"]]);
  // 캘린더에서 담은 국가장학금은 목록의 국가장학금 카드다. 다른 id로 담으면 준비함에서 찾지 못한다
  assert.equal(scheduleVerdict(national, mine, judged(mine, REAL), nowIso).card?.id, "nat1");
  assert.equal(scheduleVerdict(national, mine, judged(mine, REAL, ["nat1"]), nowIso).eligibility, "mismatch");
});

test("휴학생은 공고가 안 된다고 적었을 때만 뺀다", () => {
  const verdict = (eligibility: string[], note: string, status: ManagerProfile["status"]) => {
    const item = foundation("x", "장학생 모집", "2027-01-20T23:59:00+09:00", { note }, eligibility);
    return evaluateScholarship(scheduleToScholarship(item), student({ gpa: "4.0", credits: "18", status }));
  };
  const silent = verdict(["국내 대학에서 한 학기 이상 수료"], "2027년 1학기에 재학 예정인 학생", "휴학");
  assert.equal(silent.eligible, true);
  assert.ok(silent.gaps.some((gap) => gap.text.includes("휴학생도 신청할 수 있는지")));
  assert.equal(verdict(["휴학생, 졸업유예생 제외"], "", "휴학").eligible, false);
  // 졸업예정자만 뺀 공고는 휴학생을 빼지 않는다
  assert.equal(verdict(["2027년 2월 졸업 예정자 제외"], "", "휴학").eligible, true);
  assert.equal(verdict(["2027년 2월 졸업 예정자 제외"], "", "졸업예정").eligible, false);
});

test("준비함에 담은 장학금은 할 일 하나로 합치고, 제출을 마치면 할 일에서 뺀다", () => {
  const box = (status: Prepared["status"], deadline = "2027-01-07"): Prepared => ({
    id: "p1", sid: "nat1", status, memo: "", deadline,
    docs: [{ id: "d1", name: "재학증명서", cats: ["enrollment"], fileId: "f1" }, { id: "d2", name: "가족관계증명서", cats: ["income"], fileId: "" }],
  });
  const list = (item: Prepared) =>
    buildTodos({ profile: student(), schedules: [national], evaluations: judged(student(), [national]), prepared: [item], nameOf: () => "국가장학금 Ⅰ유형", nowMs: NOW }).now;
  const together = list(box("준비중"));
  assert.deepEqual(together.map((todo) => todo.id), ["nat", "card:natwork@2027-1", "consent-2027-1"]);
  assert.deepEqual(together[0]?.prep, { label: "준비함 서류 1/2", href: "/prepare" });
  assert.equal(list(box("제출 완료")).some((todo) => todo.id === "nat"), false);
  // 학생이 마감일을 따로 고쳤으면 그날도 알려 준다
  assert.ok(list(box("준비중", "2027-01-03")).some((todo) => todo.id === "prep:p1@2027-1"));
});

test("들은 과목을 모르는 학생에게는 담을 과목을 짐작해 말하지 않는다", () => {
  const more = (profile: ManagerProfile) => todos(profile).soon.find((item) => item.id === "register-2027-1")?.more ?? "";
  assert.match(more(student({ year: "3" })), /들은 과목을 체크하면/);
  assert.match(more(student({ year: "3" }, { takenCourses: ["경영학원론"] })), /담아요/);
  assert.match(more(student({ year: "1" })), /담아요/);
});

test("졸업인증제는 넣어 둔 점수로 채운 영역을 알아본다", () => {
  const mine = (patch: Partial<ManagerProfile>) => student({ hasLang: true, ...patch });
  assert.equal(gradCertCheck("kguPlus", mine({ kguPoints: "240" }))?.met, true);
  assert.deepEqual(gradCertCheck("kguPlus", mine({ kguPoints: "100" })), { met: false, text: "KGU+ 100점, 40점 더 모으면 돼요" });
  assert.equal(gradCertCheck("language", mine({ langScores: [{ test: "toeic", score: "820" }] }))?.met, true);
  assert.equal(gradCertCheck("language", mine({ langScores: [{ test: "toeic", score: "600" }] })), null);
  assert.equal(gradCertCheck("language", mine({ langScores: [{ test: "opic", score: "im2" }] }))?.met, true);
  assert.equal(gradCertCheck("language", mine({ langScores: [{ test: "opic", score: "NH" }] })), null);
  // 관광 계열은 기준이 달라 채웠다고 하지 않는다
  assert.equal(gradCertCheck("language", mine({ major: "호텔경영전공", langScores: [{ test: "toeic", score: "680" }] }))?.met, false);
  assert.equal(gradCertCheck("multiMajor", mine({ doubleMajor: true }))?.met, false);
  assert.equal(gradCertCheck("deepMajor", mine({})), null);
});

test("내 금액은 자격증·어학·포인트로 정해지면 표 대신 내 것을 보여 준다", () => {
  const mine = student({ admissionYear: "2024", langGroup: "3", hasCert: true, certs: ["정보처리기사"], hasLang: true, langScores: [{ test: "toeic", score: "820" }], kguPoints: "240" });
  assert.deepEqual(myAmount("mj1", mine), { amount: "50만원", note: "정보처리기사, TOEIC 820 기준이에요" });
  assert.deepEqual(myAmount("mj2", mine), { amount: "30만원", note: "60점 더 모으면 C등급이에요" });
  assert.deepEqual(myAmount("mj2", { ...mine, kguPoints: "430", type2Received: "C" }), { amount: "20만원", note: "KGU+ 430점, B등급이에요" });
  assert.equal(myAmount("mj1", student()), null);
  assert.equal(myAmount("cmerit", mine), null);
});

test("일정 캘린더의 학사일정은 내 대학생활의 달력과 같은 날이다", () => {
  const events = fixedEvents(null, null);
  assert.deepEqual(
    events.map((event) => [event.id, event.start, event.end]),
    buildDates([], null).map((date) => [date.id, date.from, date.to]),
  );
  assert.deepEqual(new Set(events.map((event) => event.id)), new Set(FIXED_DATES.map((date) => date.id)));
  assert.ok(events.every((event) => event.fixed && event.href?.startsWith("https://")));

  const grade = events.find((event) => event.id === "grade-2026-2");
  assert.deepEqual([grade?.label, grade?.endTime], ["학사 일정", "13:00"]);
  // 마감 시각을 모르는 날은 시각을 지어내지 않는다
  assert.equal(events.find((event) => event.id === "transfer-2027-1")?.endTime, null);

  // 국가장학금 서류는 국가장학금으로 묶고, 대상이 아닌 10구간에게는 보이지 않는다
  const grantId = "consent-2027-1";
  assert.equal(events.find((event) => event.id === grantId)?.label, "국가장학금");
  const ten = fixedEvents(student({ bracket: "10" }), null).map((event) => event.id);
  assert.equal(ten.includes(grantId), false);
  const forEnrolled = FIXED_DATES.filter((date) => !date.only || date.only.includes("재학"));
  assert.equal(ten.length, forEnrolled.length - 1);
});

test("서버 일정이 오기 전에도 앱에 든 공식 일정으로 다음 마감이 국가장학금 1차가 된다", () => {
  const next = nextDate(buildDates(SEED_SCHEDULES, null), "2026-12-21", Date.parse("2026-12-21T09:00:00+09:00"));
  assert.equal(next?.to, "2027-01-07");
});

// ── 다음 회차와 학적(2026-12-30 점검) ───────────────────────────────────────

test("1월에 끝낸 국가장학금 신청은 6월에 새 신청이 열리면 다시 할 일이 된다", () => {
  const june = Date.parse("2027-06-15T09:00:00+09:00");
  const next = [{ ...SCHOLARSHIP_CATALOG.find((item) => item.id === "nat1")!, deadline: "2027-06-20" }];
  const at = (plan: Partial<StudentPlan>, prepared: readonly Prepared[] = []) => {
    const profile = student({}, plan);
    const list = buildTodos({ profile, schedules: [], evaluations: analyze(next, profile, june), prepared, nameOf: () => null, nowMs: june });
    return { now: list.now.map((item) => item.id), done: list.done.map((item) => item.id) };
  };
  const id = "card:nat1@2027-2";
  assert.ok(at({ done: ["card:nat1", "card:nat1@2027-1"] }).now.includes(id));
  assert.ok(at({ done: [id] }).done.includes(id));
  const sent: Prepared = { id: "p1", sid: "nat1", status: "제출 완료", memo: "", deadline: "2027-01-07", docs: [] };
  assert.ok(at({}, [sent]).now.includes(id));
  assert.ok(!at({}, [{ ...sent, deadline: "2027-06-20" }]).now.includes(id));
  // 회차를 적기 전에 누른 표시는 그때의 회차에만 통한다
  const before = buildTodos({ profile: student({}, { done: ["card:natwork"] }), schedules: [], evaluations: analyze(SCHOLARSHIP_CATALOG, student(), NOW), prepared: [], nameOf: () => null, nowMs: NOW });
  assert.ok(before.done.some((item) => item.id === "card:natwork@2027-1"));
});

test("학사 일정은 학적에 맞는 것만 챙기라고 한다", () => {
  const ids = (status: ManagerProfile["status"], day: string) => {
    const nowMs = Date.parse(`${day}T09:00:00+09:00`);
    const list = buildTodos({ profile: student({ status }), schedules: [], evaluations: [], prepared: [], nameOf: () => null, nowMs });
    return [...list.now, ...list.soon].map((item) => item.id);
  };
  assert.ok(ids("휴학", "2027-01-05").includes("return-2027-1"));
  assert.ok(!ids("휴학", "2027-01-05").includes("grade-2026-2"));
  assert.ok(!ids("재학", "2027-01-05").includes("return-2027-1"));
  assert.ok(ids("재학", "2027-02-23").includes("enroll-2027-1"));
  assert.ok(!ids("졸업예정", "2027-02-23").includes("enroll-2027-1"));
});

test("복수전공 학과의 필수과목도 남은 과목에 나오고, 들은 과목은 표기가 달라도 빠진다", () => {
  const both = student({ major: "컴퓨터공학전공", doubleMajor: true, major2: "경영학전공" });
  const second = remainingRequiredCourses(both).filter((course) => course.kind === "second").map((course) => course.name);
  assert.ok(second.includes("재무관리"));
  assert.ok(!remainingRequiredCourses({ ...both, doubleMajor: false }).some((course) => course.kind === "second"));
  const heard = { ...both, plan: { ...both.plan, takenCourses: ["재무 관리"], required: ["재무관리"] } };
  assert.ok(!remainingRequiredCourses(heard).some((course) => course.name === "재무관리"));
  assert.equal(secondMajorPlan(both)?.name, "경영학전공");
  assert.equal(secondMajorPlan(student()), null);
});

test("아직 입학 전인 신입생에게는 재학생 일정 대신 신입생 수강신청을 알려 준다", () => {
  const todosOf = (profile: ReturnType<typeof student>, day: string) => {
    const { now, soon } = buildTodos({ profile, schedules: [], evaluations: [], prepared: [], nameOf: () => null, nowMs: Date.parse(`${day}T10:00:00+09:00`) });
    return [...now, ...soon].map(({ id }) => id);
  };
  const fresh = student({ year: "1", firstSem: true, gpa: "", credits: "" });
  assert.deepEqual(todosOf(fresh, "2027-01-02").filter((id) => /grade|enroll|wish/.test(id)), []);
  assert.deepEqual(todosOf(fresh, "2027-02-22"), ["register-new-2027-1", "adjust-2027-1"]);
  assert.deepEqual(todosOf(student({ year: "3" }), "2027-02-22"), ["enroll-2027-1", "adjust-2027-1"]);
  const days = buildDates([], fresh, null, Date.parse("2027-01-02T10:00:00+09:00")).map(({ id }) => id);
  assert.ok(days.includes("register-new-2027-1") && !days.includes("enroll-2027-1") && !days.includes("transfer-2027-1"));
});

test("전과는 공지의 마감일을 따르고, 수원 기숙사 신청이 달력에 기숙사로 뜬다", () => {
  const events = fixedEvents(null, null, Date.parse("2027-01-02T12:00:00+09:00"));
  const transfer = events.find((event) => event.id === "transfer-2027-1");
  assert.deepEqual([transfer?.start, transfer?.end], ["2027-01-11", "2027-01-19"]);
  const dorm = events.find((event) => event.id === "dorm-2027-1");
  assert.deepEqual([dorm?.start, dorm?.end, dorm?.endTime, dorm?.label], ["2027-01-04", "2027-01-10", "23:00", "기숙사"]);
  assert.equal(withDate("2027-01-19", "까지 신청해요"), "1월 19일까지 신청해요");
});
