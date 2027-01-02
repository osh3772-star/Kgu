/**
 * 대학생zip의 계산: 남은 학점을 학기로 나누기, 지금 할 일 고르기, 다섯 가지 결과 만들기.
 * 브라우저·React에 기대지 않는 순수 함수만 둔다(node --test로 검사).
 */

import type { StudentPlan } from "./student-plan.ts";
import { findKguDepartment } from "@kgu/scholarship-data/departments";
import {
  coreRequirementFor,
  courseKey,
  findMajorGraduation,
  generalRequiredCoursesFor,
  graduationCreditsFor,
  officialRequiredCoursesFor,
  resolveCreditRule,
  type CoreArea,
  type CoreRequirement,
  type CourseItem,
} from "@kgu/scholarship-data/graduation";

import {
  DEMO_JOBS,
  DEMO_MAJORS,
  FIXED_DATES,
  HOMETAX_URL,
  INCOME_BANDS,
  MULTICHILD_BANDS,
  KOSAF_APPLY_URL,
  SHORT_AMOUNTS,
  SPECS,
  TYPICAL_EARNED,
  type DemoJob,
  type DemoMajor,
  type DemoStudent,
  type FixedDate,
  type IncomeBand,
  type SpecKey,
  type TopicKey,
} from "../content/zip.ts";
import { evaluateSchedule, KIND_LABELS, type CalendarScheduleItem, type MatchEligibility } from "./calendar-engine.ts";
import { pickCertificates } from "./cert-guide.ts";
import {
  daysUntil,
  DEFAULT_PROFILE,
  effectiveBracket,
  entryDraftFor,
  evidenceOf,
  placeOf,
  scheduleCardIds,
  scheduleToScholarship,
  toCalendarProfile,
  type Evaluation,
  type Fit,
  type ManagerProfile,
  type Prepared,
  type Scholarship,
  type ScholarshipKind,
  isSubmitted,
} from "./manager-engine.ts";
import { activeLangs, estimateType1, estimateType2, man, MIRAE_TYPE1_HREF, type1Items } from "./mirae-jobkki.ts";
import { kstDay, todayKst, type CalendarEvent } from "./month-grid.ts";
import { objectParticle } from "./particle.ts";
import { isIncoming, secondMajorOf } from "./profile-rules.ts";
import { applyTerm } from "./school-term.ts";
import { jobSourceUrl } from "./source-link.ts";

/** 이 날수 안에 끝나면 급한 일로 보고 주황으로 표시한다 */
export const HOT_DAYS = 7;
/** 이보다 나중에 시작하는 일은 아직 보여 주지 않는다 */
const SOON_DAYS = 120;

// ── 글 ──────────────────────────────────────────────────────────────────────

export { objectParticle };

export function monthDay(date: string): string {
  return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
}

export function dayGap(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// ── 학점 ────────────────────────────────────────────────────────────────────

/** 졸업에 필요한 학점. 공식 학과·입학년도 기준(130·136·160)을 적용하고, 미확인 학과는 기본 130으로 본다. */
export function graduationCredits(major: string, admissionYear?: string): number {
  return graduationCreditsFor(major, admissionYear);
}

export type PlannedRequiredCourse = {
  readonly name: string;
  readonly credits: number | null;
  readonly term?: string;
  readonly kind: "faculty" | "major" | "second" | "general" | "custom";
};

export type SecondMajorPlan = {
  readonly name: string;
  /** 학과 표에 적힌 복수전공 이수학점. 모르면 null */
  readonly credits: number | null;
  /** 복수전공 학과의 전공필수(주전공과 겹치는 과목은 뺀다). 과목표가 없으면 null */
  readonly required: readonly CourseItem[] | null;
  /** 학과 졸업요건에서 복수전공을 말하는 줄 */
  readonly notes: readonly string[];
  readonly sourceUrl: string;
};

/** 복수전공 학과의 이수학점과 필수과목. 복수전공이 없거나 공식 목록에 없는 학과면 null */
export function secondMajorPlan(profile: ManagerProfile): SecondMajorPlan | null {
  const spec = findMajorGraduation(secondMajorOf(profile));
  if (!spec) return null;
  const first = new Set((officialRequiredCoursesFor(profile.major) ?? []).map((item) => courseKey(item.name)));
  return {
    name: spec.majorName,
    credits: resolveCreditRule(spec.majorName, profile.admissionYear)?.rule.double ?? null,
    required: spec.majorRequired?.filter((item) => !first.has(courseKey(item.name))) ?? null,
    notes: [...(spec.notes ?? []), spec.assessment ?? ""].filter((line) => line.includes("복수전공")),
    sourceUrl: spec.sourceUrl,
  };
}

/** 공식 필수과목(미이수) + 이름을 확인한 필수교양 + 학생이 직접 적은 남은 과목을 중복 없이 합친다. */
export function remainingRequiredCourses(profile: ManagerProfile): PlannedRequiredCourse[] {
  const taken = new Set(profile.plan.takenCourses.map(courseKey));
  const spec = findMajorGraduation(profile.major);
  const facultyNames = new Set((spec?.facultyRequired ?? []).map((item) => item.name));
  const out: PlannedRequiredCourse[] = [];
  const seen = new Set<string>();

  for (const item of officialRequiredCoursesFor(profile.major) ?? []) {
    seen.add(item.name);
    if (taken.has(courseKey(item.name))) continue;
    out.push({
      name: item.name,
      credits: item.credits,
      ...(item.term ? { term: item.term } : {}),
      kind: facultyNames.has(item.name) ? "faculty" : "major",
    });
  }

  const seenKeys = new Set([...seen].map(courseKey));
  for (const item of secondMajorPlan(profile)?.required ?? []) {
    const key = courseKey(item.name);
    seenKeys.add(key);
    if (!taken.has(key)) out.push({ name: item.name, credits: item.credits, ...(item.term ? { term: item.term } : {}), kind: "second" });
  }
  for (const item of generalRequiredCoursesFor(profile.major, profile.admissionYear)) {
    const key = courseKey(item.name);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    if (!taken.has(key)) out.push({ name: item.name, credits: item.credits, kind: "general" });
  }

  for (const customName of profile.plan.required) {
    const key = courseKey(customName);
    if (seenKeys.has(key) || taken.has(key)) continue;
    seenKeys.add(key);
    out.push({ name: customName, credits: REQUIRED_COURSE_CREDITS, kind: "custom" });
  }
  return out;
}

/** 핵심교양 영역 하나의 상태 */
export type CoreAreaState = {
  readonly area: CoreArea;
  /** 이 영역에서 들었다고 표시한 과목 */
  readonly heard: readonly string[];
  readonly done: boolean;
};

export type CoreEducation = Omit<CoreRequirement, "areas"> & {
  readonly areas: readonly CoreAreaState[];
  /** 1과목 이상 들은 영역 수 */
  readonly done: number;
  /** 더 들어야 하는 영역 수 */
  readonly left: number;
  /** 영역은 모자라지만 공학인증 대상자용 과목은 다 들었다. 대상자인지는 앱이 모르므로 "대상자면"이라고만 말한다 */
  readonly accreditedDone: boolean;
};

/** 학생이 과목 대신 영역을 직접 체크하면 plan.gradChecksDone에 남기는 id */
const coreCheckId = (area: CoreArea): string => `core:${area.id}`;

/**
 * 핵심교양을 영역별로 센다. 영역 안에서 무엇을 들을지는 학생이 고르므로 남은 필수과목 수에는 넣지 않는다.
 * 목록에 없는 과목(예전 과목 등)을 들었으면 학생이 영역을 직접 체크한다.
 */
export function coreEducation(profile: ManagerProfile): CoreEducation | null {
  const rule = coreRequirementFor(profile.major, profile.admissionYear);
  if (!rule) return null;
  const taken = new Set(profile.plan.takenCourses);
  const areas = rule.areas.map((area): CoreAreaState => {
    const heard = area.courses.map((course) => course.name).filter((name) => taken.has(name));
    return { area, heard, done: heard.length > 0 || profile.plan.gradChecksDone.includes(coreCheckId(area)) };
  });
  const done = areas.filter((item) => item.done).length;
  const left = Math.max(0, rule.needed - done);
  const accreditedDone = left > 0 && rule.accredited.length > 0 && rule.accredited.every((name) => taken.has(name));
  return { ...rule, areas, done, left, accreditedDone };
}

/** 핵심교양 영역의 체크를 켜고 끈다. 끌 때는 그 영역에서 들었다고 표시한 과목도 같이 뺀다. */
export function toggleCoreArea(
  plan: ManagerProfile["plan"],
  { area, heard, done }: CoreAreaState,
): Pick<ManagerProfile["plan"], "gradChecksDone" | "takenCourses"> {
  const others = plan.gradChecksDone.filter((id) => id !== coreCheckId(area));
  return {
    gradChecksDone: done ? others : [...others, coreCheckId(area)],
    takenCourses: plan.takenCourses.filter((name) => !heard.includes(name)),
  };
}

export function typicalEarned(year: number): number {
  return TYPICAL_EARNED[year] ?? TYPICAL_EARNED[1] ?? 0;
}

export type CourseBlock = { readonly name: string; readonly credits: number; readonly required: boolean };
export type Term = { readonly name: string; readonly credits: number; readonly blocks: readonly CourseBlock[] };

export type TermCourseInput =
  | string
  | { readonly name: string; readonly credits?: number | null };

const REQUIRED_COURSE_CREDITS = 3;

/**
 * 남은 학점을 학기로 나눈다. 필수과목은 실제 학점(미표기 시 3학점)으로 학기마다 나누고,
 * 나머지는 "선택 과목" 한 덩어리로 둔다. 모든 학기 블록 합계 === term.credits.
 */
export function splitTerms(left: number, load: number, required: readonly TermCourseInput[]): Term[] {
  if (left <= 0 || load <= 0) return [];
  const items = required.map((item) => {
    if (typeof item === "string") {
      return { name: item, credits: REQUIRED_COURSE_CREDITS };
    }
    const credits =
      typeof item.credits === "number" && item.credits > 0 ? item.credits : REQUIRED_COURSE_CREDITS;
    return { name: item.name, credits };
  });
  const count = Math.ceil(left / load);
  const perTerm = Math.max(1, Math.ceil(items.length / count));
  const terms: Term[] = [];
  let rest = left;
  let next = 0;
  for (let index = 0; index < count; index += 1) {
    const credits = Math.min(load, rest);
    rest -= credits;
    let room = credits;
    const blocks: CourseBlock[] = [];
    for (let k = 0; (k < perTerm || index === count - 1) && next < items.length; k += 1) {
      const course = items[next];
      if (!course) break;
      if (course.credits > room) break;
      blocks.push({ name: course.name, credits: course.credits, required: true });
      room -= course.credits;
      next += 1;
    }
    if (room > 0) blocks.push({ name: `선택 과목 ${room}학점`, credits: room, required: false });
    terms.push({ name: index === 0 ? "다음 학기" : `${index + 1}번째 학기`, credits, blocks });
  }
  return terms;
}

// ── 졸업인증제 ──────────────────────────────────────────────────────────────

/** 레벨로 나오는 말하기 시험의 순서(낮음 → 높음) */
const SPEAKING_LEVELS = ["NL", "NM", "NH", "IL", "IM1", "IM2", "IM3", "IH", "AL", "AM", "AH"];

/** 외국어인증 기준(졸업요건 안내의 일반 기준). 토익스피킹 90점은 2022년 6월부터 IL이다 */
const LANGUAGE_CERT: Readonly<Record<string, number | string>> = {
  toeic: 650,
  toefl_ibt: 70,
  new_teps: 245,
  toeic_speaking_before_2022_06_04: 90,
  toeic_speaking_after_2022_06_04: "IL",
  opic: "IL",
};

export type GradCertCheck = {
  /** 내 정보로 보아 기준을 넘었다. 화면에서 채운 영역으로 센다 */
  readonly met: boolean;
  readonly text: string;
};

/**
 * 졸업인증제 영역을 내 정보(어학 점수, KGU+ 포인트, 복수전공)로 본다. 알 수 없으면 null.
 * 기준 점수가 다를 수 있는 관광 계열과, 다니는 중인 복수전공은 채웠다고 하지 않고 참고만 적는다.
 */
export function gradCertCheck(id: string, profile: ManagerProfile): GradCertCheck | null {
  if (id === "kguPlus") {
    const { points } = estimateType2(profile);
    if (points === null) return null;
    return points >= 140 ? { met: true, text: `KGU+ ${points}점으로 기준을 넘었어요` } : { met: false, text: `KGU+ ${points}점, ${140 - points}점 더 모으면 돼요` };
  }
  if (id === "multiMajor") return profile.doubleMajor ? { met: false, text: "복수전공을 마치면 채워져요" } : null;
  if (id !== "language") return null;
  const passed = activeLangs(profile).find(({ test, score }) => {
    const need = LANGUAGE_CERT[test];
    if (typeof need === "number") return Number(score.replace(/[^0-9.]/g, "")) >= need;
    return need !== undefined && SPEAKING_LEVELS.indexOf(score.trim().toUpperCase()) >= SPEAKING_LEVELS.indexOf(need);
  });
  if (!passed) return null;
  const mine = estimateType1({ ...profile, hasCert: false }).langs.find((lang) => lang.test === passed.test && lang.score === passed.score);
  const label = `${mine?.label ?? passed.test} ${passed.score}${/^\d+$/.test(passed.score.trim()) ? "점" : ""}`;
  const higher = /관광|호텔|외식/.test(profile.major) && !(passed.test === "toeic" && Number(passed.score) >= 700);
  return higher
    ? { met: false, text: `${label}, 관광 계열은 기준이 더 높을 수 있어요. 학과에 확인해 주세요` }
    : { met: true, text: `${label}, 기준을 넘었어요` };
}

// ── 장학금 ──────────────────────────────────────────────────────────────────

export function incomeBand(bracket: number | null): IncomeBand | null {
  if (bracket === null) return null;
  return INCOME_BANDS.find((band) => bracket >= band.from && bracket <= band.to) ?? null;
}

/** 지원구간을 모를 때 보여 줄 범위. 예: "100~600만원" */
export function grantRange(): string {
  const amounts = INCOME_BANDS.flatMap((band) => (band.amount === null ? [] : [band.amount]));
  return `${Math.min(...amounts)}~${Math.max(...amounts)}만원`;
}

export type Result = { readonly value: string; readonly detail: string };

export function grantResult(band: IncomeBand | null): Result {
  if (band === null) return { value: grantRange(), detail: "구간을 알면 정확해져요" };
  if (band.amount !== null) return { value: `연 ${band.amount}만원`, detail: "국가장학금 1유형" };
  return band.from === 0
    ? { value: "등록금 전액", detail: "국가장학금 1유형" }
    : { value: "다른 장학금", detail: "성적·자격증으로 찾아요" };
}

/** 적합도 묶음. 상·중·하의 뜻은 manager-engine의 규칙과 같다(확인할 조건 0개, 1개, 2개 이상) */
export const FIT_GROUPS: readonly { readonly key: Fit; readonly tone: "high" | "mid" | "low"; readonly text: string }[] = [
  { key: "상", tone: "high", text: "조건이 다 맞아요" },
  { key: "중", tone: "mid", text: "하나만 더 확인해요" },
  { key: "하", tone: "low", text: "확인할 게 더 있어요" },
];

export type FitItem = {
  readonly id: string;
  readonly kind: ScholarshipKind;
  readonly name: string;
  readonly amount: string;
  /** 아직 몰라서 확인이 필요한 조건. 예: ["평점", "이수학점"] */
  readonly needs: readonly string[];
  /** 마감까지 남은 날. 날짜를 모르면 null */
  readonly daysLeft: number | null;
};

/** 유형: 공고마다 조건이 달라 적합도를 매기지 않는 것. 준비: 이번 신청이 끝났거나 준비하면 가능한 것 */
export type FitGroups = Readonly<Record<Fit | "유형" | "준비", readonly FitItem[]>>;

const NEED_WORDS: readonly (readonly [RegExp, string])[] = [
  [/^공고 조건/, "공고 조건"],
  [/^자격증|목록표/, "자격증 이름"],
  [/^어학|어학 표|계열 그룹|점수를 숫자/, "어학 점수"],
  [/(휴학생|졸업예정자)도/, "학적 조건"],
  [/석차/, "학과 석차"],
  [/올해/, "올해 공고"],
  [/백분위/, "백분위 점수"],
  [/(복학|재학)하면/, "다음 학기 재학"],
  [/평점|성적 기준/, "평점"],
  [/이수학점/, "이수학점"],
  [/소득/, "지원구간"],
  [/자녀/, "자녀 수"],
  [/거주지/, "사는 곳"],
  [/봉사/, "봉사 시간"],
  [/KGU\+/, "KGU+ 포인트"],
  [/학기/, "재학 학기 수"],
  [/학과|계열|전공/, "학과"],
  [/학년/, "학년"],
];

function needWord(text: string): string {
  return NEED_WORDS.find(([pattern]) => pattern.test(text))?.[1] ?? "공고 조건";
}

/** 교내·교외 꼬리표를 따로 붙이니 이름에서는 뺀다. "교내 성적우수장학금 (진·성·애)" → "성적우수장학금" */
function scholarshipName(name: string): string {
  return shortTitle(name).replace(/^교내\s+/, "");
}

/** 카드에 보여 줄 내 구간 금액. 구간을 모르거나 구간으로 정해지지 않는 장학금이면 null이고, 그때는 공고 금액을 그대로 쓴다 */
export function bandAmount(id: string, bracket: number | null): string | null {
  if (bracket === null) return null;
  if (id === "nat1") {
    const band = incomeBand(bracket);
    return band && (band.amount !== null || band.from === 0) ? grantResult(band).value : null;
  }
  if (id === "nat3") {
    const band = MULTICHILD_BANDS.find((item) => bracket >= item.from && bracket <= item.to);
    if (!band) return null;
    return `첫째·둘째 연 ${band.first}만원, 셋째부터 ${band.third === null ? "등록금 전액" : `연 ${band.third}만원`}`;
  }
  return null;
}

/**
 * 내 정보로 정해지는 금액과 그 까닭. 정해지지 않으면 null이고, 그때는 공고 금액을 그대로 쓴다.
 * 전체 금액표만 보여 주면 자격증을 넣어도 화면이 바뀌지 않아 무엇이 이어졌는지 알 수 없다.
 */
export function myAmount(id: string, profile: ManagerProfile): { readonly amount: string; readonly note: string } | null {
  const bracket = effectiveBracket(profile);
  const band = bandAmount(id, bracket);
  if (band) return { amount: band, note: bracket === 0 ? "내 구간 금액이에요" : `내 ${bracket}구간 금액이에요` };
  if (id === "mj1") {
    const estimate = estimateType1(profile);
    if (estimate.total === 0) return null;
    return { amount: man(estimate.total), note: `${type1Items(estimate).map((item) => item.name).join(", ")} 기준이에요` };
  }
  if (id === "mj2") {
    const { points, payout, reached, received, next } = estimateType2(profile);
    if (points === null) return null;
    if (payout > 0 && reached) return { amount: man(payout), note: `KGU+ ${points}점, ${reached.grade}등급이에요` };
    if (!next) return null;
    const amount = next.tier.amount - (received?.amount ?? 0);
    return { amount: man(amount), note: `${next.need}점 더 모으면 ${next.tier.grade}등급이에요` };
  }
  return null;
}

function scholarshipAmount(id: string, amount: string, bracket: number | null): string {
  if (id === "nat1") return grantResult(incomeBand(bracket)).value;
  const short = SHORT_AMOUNTS[id];
  if (short) return short;
  const text = amount.split(" (")[0]?.trim() ?? "";
  if (/^(재단|지역)마다 달라요/.test(text)) return text.split(" · ")[0] ?? text;
  if (!text || /학교 규정/.test(text)) return "금액은 공고에서";
  return text.length > 18 ? "조건마다 달라요" : text;
}

/** 장학금 추천 결과를 상·중·하로 묶는다. 이번 신청이 끝났거나 준비하면 가능한 것은 "준비", 공고마다 다른 것은 "유형"에 둔다. */
export function fitGroups(
  evaluations: readonly Evaluation[],
  profile: ManagerProfile,
  nowMs: number,
): FitGroups {
  const groups: Record<Fit | "유형" | "준비", FitItem[]> = { 상: [], 중: [], 하: [], 유형: [], 준비: [] };
  const bracket = effectiveBracket(profile);
  for (const evaluation of evaluations) {
    const { scholarship, fit, gaps } = evaluation;
    const place = placeOf(evaluation, nowMs);
    if (place === "no") continue;
    const item: FitItem = {
      id: scholarship.id,
      kind: scholarship.kind,
      name: scholarshipName(scholarship.name),
      amount:
        place === "next" ? (myAmount(scholarship.id, profile)?.amount ?? scholarshipAmount(scholarship.id, scholarship.amount, bracket)) : scholarshipAmount(scholarship.id, scholarship.amount, bracket),
      needs: [...new Set(gaps.filter((gap) => gap.tone === "need").map((gap) => needWord(gap.text)))],
      daysLeft: place === "now" ? daysUntil(scholarship.deadline, nowMs, scholarship.deadlineTime) : null,
    };
    groups[place === "next" ? "준비" : (fit ?? "유형")].push(item);
  }
  return groups;
}

export function fitCount(groups: FitGroups): number {
  return groups.상.length + groups.중.length + groups.하.length;
}

/** 이 화면에서 바로 물어볼 수 있는 조건 */
const QUICK_NEEDS = ["평점", "이수학점", "지원구간"];

/** 몇 가지만 알려 주면 결과가 정해지는 장학금: [알려 줄 것, 개수] */
export function quickNeeds(groups: FitGroups): { readonly labels: readonly string[]; readonly count: number } {
  const waiting = [...groups.중, ...groups.하].filter(
    (item) => item.needs.length > 0 && item.needs.every((need) => QUICK_NEEDS.includes(need)),
  );
  const labels = QUICK_NEEDS.filter((need) => waiting.some((item) => item.needs.includes(need)));
  return { labels, count: waiting.length };
}

/** 장학금 개수와, 지원구간을 알면 국가장학금 금액까지 */
export function scholarshipResult(groups: FitGroups | null, profile: ManagerProfile): Result {
  if (groups === null) return { value: "\u00a0", detail: "\u00a0" };
  const band = incomeBand(effectiveBracket(profile));
  const money = band && band.amount !== null ? `국가장학금은 연 ${band.amount}만원` : `상 ${groups.상.length}개, 중 ${groups.중.length}개`;
  return { value: `${fitCount(groups)}개`, detail: band?.from === 0 ? "국가장학금은 등록금 전액" : money };
}

// ── 예시 학생(첫 화면) ──────────────────────────────────────────────────────

export function demoMajor(key: string): DemoMajor {
  const found = DEMO_MAJORS.find((major) => major.key === key) ?? DEMO_MAJORS[0];
  if (!found) throw new Error("예시 전공이 없습니다.");
  return found;
}

/** 예시 학생의 졸업 학점. 내 대학생활(/my)과 같은 학과 기준을 써서 두 화면의 숫자가 어긋나지 않게 한다. */
export function demoCredits(student: DemoStudent): number {
  return graduationCredits(demoMajor(student.major).name);
}

/** 들은 학점의 비율만큼 앞 과목은 들었다고 본다. */
export function demoRemaining(student: DemoStudent): readonly string[] {
  const { required } = demoMajor(student.major);
  const taken = Math.min(required.length, Math.floor((student.earned / demoCredits(student)) * required.length));
  return required.slice(taken);
}

export type RankedJob = DemoJob & { readonly missing: readonly SpecKey[] };

/** 전공이 맞는 공고만, 부족한 스펙이 적은 순서로 */
export function rankJobs(
  jobs: readonly DemoJob[],
  specs: readonly SpecKey[],
  major: string | null,
): RankedJob[] {
  return jobs
    .filter((job) => job.major === undefined || job.major === major)
    .map((job, index) => ({ job: { ...job, missing: job.needs.filter((need) => !specs.includes(need)) }, index }))
    .sort(
      (a, b) =>
        a.job.missing.length - b.job.missing.length || b.job.needs.length - a.job.needs.length || a.index - b.index,
    )
    .map((item) => item.job);
}

export function specLabel(key: SpecKey): string {
  return SPECS.find((spec) => spec.key === key)?.label ?? key;
}

/** 하나만 더하면 맞는 공고가 가장 많이 늘어나는 스펙 */
export function bestNextSpec(ranked: readonly RankedJob[]): { readonly key: SpecKey; readonly count: number } | null {
  const counts = new Map<SpecKey, number>();
  for (const job of ranked) {
    const only = job.missing.length === 1 ? job.missing[0] : undefined;
    if (only) counts.set(only, (counts.get(only) ?? 0) + 1);
  }
  let best: { key: SpecKey; count: number } | null = null;
  for (const { key } of SPECS) {
    const count = counts.get(key) ?? 0;
    if (count > 0 && (best === null || count > best.count)) best = { key, count };
  }
  return best;
}

/** 첫 화면 예시 학생이 가진 자격증. 고른 전공의 첫 추천 자격증을 쓴다 */
export function demoCertificate(student: DemoStudent): string {
  return pickCertificates({ ...DEFAULT_PROFILE, major: demoMajor(student.major).name }, 1)[0]?.label ?? "";
}

/** 예시 학생을 장학닷컴 판정 규칙에 넣을 수 있는 모양으로 바꾼다. */
export function demoProfile(student: DemoStudent): ManagerProfile {
  const major = demoMajor(student.major).name;
  const department = findKguDepartment(major);
  const knows = (key: DemoStudent["facts"][number]): boolean => student.facts.includes(key);
  return {
    ...DEFAULT_PROFILE,
    major,
    college: department?.college ?? "",
    field: department?.field ?? "",
    year: String(student.year),
    semesters: String(student.year * 2),
    gpa: knows("gpa") ? "3.8" : "",
    credits: knows("credits") ? "18" : "",
    bracket: knows("bracket") ? "5" : "",
    hasCert: knows("cert"),
    certs: knows("cert") ? [demoCertificate(student)] : [],
  };
}

export function demoResults(
  student: DemoStudent,
  groups: FitGroups | null,
  dates: readonly CampusDate[],
  today: string | null,
  nowMs?: number,
): Record<TopicKey, Result> {
  const left = demoCredits(student) - student.earned;
  const remaining = demoRemaining(student);
  const fit = rankJobs(DEMO_JOBS, student.specs, student.major).filter((job) => job.missing.length === 0);
  return {
    credits: {
      value: `${left}학점`,
      detail: left > 0 ? `${student.load}학점씩 ${Math.ceil(left / student.load)}학기면 채워요` : "졸업 학점을 채웠어요",
    },
    books: {
      value: `${remaining.length}과목`,
      detail: remaining[0] ? `${remaining[0]}부터 들어요` : "모두 들었어요",
    },
    coins: scholarshipResult(groups, demoProfile(student)),
    career: { value: `${fit.length}곳`, detail: fit[0]?.title ?? "스펙을 더하면 늘어나요" },
    calendar: nextDateResult(dates, today, nowMs),
  };
}

// ── 일정과 할 일 ────────────────────────────────────────────────────────────

export type CampusDate = {
  readonly id: string;
  readonly title: string;
  readonly from: string;
  readonly to: string;
  readonly endsAt?: string;
  readonly until: string;
  readonly kind: FixedDate["kind"];
  readonly label?: FixedDate["label"];
  readonly sourceUrl: string;
  /** 없으면 0(학사일정처럼 누구에게나 확실한 날) */
  readonly sureness?: Sureness;
};

/**
 * 이 학생에게 얼마나 확실한 일인지. 숫자가 작을수록 먼저 보여 준다.
 * 0: 조건이 다 맞는다 · 1: 내 정보를 더 넣으면 정해진다 · 2: 앱이 모르는 조건이 있어 공고를 봐야 한다
 */
export type Sureness = 0 | 1 | 2;

/**
 * 공고가 이 학생에게 맞는지 본다. 맞지 않으면 null이고, 할 일과 다음 날짜에서 뺀다.
 * 장학금은 장학금 목록이 쓴 판정(evaluations)을 그대로 쓴다. 따로 판정하면 목록에서는 제외인데 할 일에는 나온다.
 */
function surenessOf(
  item: CalendarScheduleItem,
  profile: ManagerProfile | null,
  evaluations: readonly Evaluation[] | null,
  nowIso: string,
): Sureness | null {
  const ids = scheduleCardIds(item);
  if (evaluations && ids.length > 0) {
    const found = ids.map((id) => evaluations.find((entry) => entry.scholarship.id === id)).find((entry) => entry !== undefined);
    // 목록에 없으면 이미 받았다고 표시한 장학금이다
    if (!found?.eligible) return null;
    if (found.fit === "상") return 0;
    return found.scholarship.rules.unverifiedCriteria || found.scholarship.generic ? 2 : 1;
  }
  const unknown = ids.length > 0 && ids.length < 2 && scheduleToScholarship(item).rules.unverifiedCriteria === true;
  if (!profile) return unknown ? 2 : 0;
  const { eligibility } = evaluateSchedule(item, toCalendarProfile(profile), nowIso);
  if (eligibility === "mismatch") return null;
  return unknown ? 2 : eligibility === "check" ? 1 : 0;
}

export type ScheduleVerdict = {
  readonly eligibility: MatchEligibility;
  /** match면 맞는 까닭, 아니면 남은 것 */
  readonly reasons: string[];
  /** 이 공고가 보이는 장학금 목록의 카드. 세금·장려금과 이미 받은 장학금은 null */
  readonly card: Scholarship | null;
};

/**
 * 캘린더 카드의 판정. 장학금 목록이 쓴 판정(evaluations)을 그대로 쓴다.
 * 캘린더가 따로 판정하면 평점이나 지역을 보지 않아, 목록에서 제외된 공고에 "내 조건 일치"가 붙는다(2026-12-23 운영에서 확인).
 */
export function scheduleVerdict(
  item: CalendarScheduleItem,
  profile: ManagerProfile,
  evaluations: readonly Evaluation[],
  nowIso: string,
): ScheduleVerdict {
  const ids = scheduleCardIds(item);
  if (ids.length === 0) {
    const { eligibility, reasons } = evaluateSchedule(item, toCalendarProfile(profile), nowIso);
    return { eligibility, reasons, card: null };
  }
  const found = ids.map((id) => evaluations.find((entry) => entry.scholarship.id === id)).find((entry) => entry !== undefined);
  if (!found) return { eligibility: "mismatch", reasons: ["이미 받았다고 표시한 장학금이에요"], card: null };
  const { met, left } = evidenceOf(found);
  const eligibility = !found.eligible ? "mismatch" : found.fit === "상" ? "match" : "check";
  return { eligibility, reasons: [...(eligibility === "match" ? met : left)], card: found.scholarship };
}

/** 국가장학금 서류처럼 국가장학금에 딸린 일. 국가장학금이 안 되면 null, 되면 국가장학금만큼 확실하다. */
function grantSureness(evaluations: readonly Evaluation[] | null): Sureness | null {
  const national = evaluations?.find((entry) => entry.scholarship.id === "nat1");
  if (!national) return 0;
  return national.eligible ? (national.fit === "상" ? 0 : 1) : null;
}

function isPastDate(
  item: { readonly to: string; readonly endsAt?: string },
  today: string,
  nowMs?: number,
): boolean {
  if (item.endsAt && nowMs !== undefined) {
    const endMs = Date.parse(item.endsAt);
    if (!Number.isNaN(endMs)) return nowMs > endMs;
  }
  return item.to < today;
}

/** "국가장학금 1차 신청 (2027년 1학기)" → "국가장학금 1차 신청" */
export function shortTitle(title: string): string {
  return title.replace(/\s*\([^()]*\)\s*$/, "").trim() || title.trim();
}

function kstTime(iso: string | null): string {
  if (!iso) return "";
  const match = new Date(Date.parse(iso) + 9 * 3_600_000).toISOString().slice(11, 16);
  return match;
}

/** "18시까지", "23시 30분까지". 하루가 끝나는 시각이면 그냥 "까지" */
export function untilText(iso: string | null): string {
  const time = kstTime(iso);
  if (!time || time === "23:59" || time === "00:00") return "까지";
  const [hour = "", minute = ""] = time.split(":");
  return minute === "00" ? `${Number(hour)}시까지` : `${Number(hour)}시 ${Number(minute)}분까지`;
}

export function withDate(date: string, until: string): string {
  // "까지 등록금을 내요"는 날짜에 붙여 쓰고, "18시까지"는 띄어 쓴다
  return until.startsWith("까지") ? `${monthDay(date)}${until}` : `${monthDay(date)} ${until}`;
}

function fromSchedule(item: CalendarScheduleItem): CampusDate | null {
  const to = kstDay(item.endsAt);
  const from = kstDay(item.startsAt) ?? to;
  if (!from || !to) return null;
  return {
    id: item.id,
    title: shortTitle(item.title),
    from,
    to,
    ...(item.endsAt ? { endsAt: item.endsAt } : {}),
    until: untilText(item.endsAt),
    kind: "deadline",
    sourceUrl: item.sourceUrl,
  };
}

/** 휴학생에게 기말 성적을, 재학생에게 복학 신청을, 아직 입학 전인 신입생에게 재학생 등록을 챙기라고 하지 않는다 */
function isForStatus(item: FixedDate, profile: ManagerProfile | null, nowMs: number): boolean {
  return !profile || !item.only || item.only.includes(isIncoming(profile, nowMs) ? "신입" : profile.status);
}

/** 검수된 일정과 학사일정을 한 줄로 세운다. 내 정보와 맞지 않는 일정은 뺀다. evaluations는 장학금 목록이 쓴 판정이다. */
export function buildDates(
  schedules: readonly CalendarScheduleItem[],
  profile: ManagerProfile | null,
  evaluations: readonly Evaluation[] | null = null,
  nowMs: number = Date.now(),
): CampusDate[] {
  const bracket = profile ? effectiveBracket(profile) : null;
  const picked = schedules.flatMap((item): CampusDate[] => {
    if (item.status !== "verified") return [];
    const sureness = surenessOf(item, profile, evaluations, new Date(nowMs).toISOString());
    if (sureness === null) return [];
    const date = fromSchedule(item);
    return date ? [{ ...date, sureness }] : [];
  });
  const grant = grantSureness(evaluations);
  const fixed = FIXED_DATES.filter((item) => isForStatus(item, profile, nowMs) && !(item.grant && (grant === null || (bracket !== null && bracket > 9)))).map((item): CampusDate =>
    item.grant && grant !== null ? { ...item, sureness: grant } : item,
  );
  return [...picked, ...fixed].sort((a, b) => a.to.localeCompare(b.to)); // 같은 날이면 받은 순서 그대로
}

/**
 * 일정 캘린더의 달력에 공고와 같이 올릴 날(학사일정, 국가장학금 서류).
 * 내 대학생활의 달력과 같은 목록(buildDates)을 쓴다. 따로 고르면 한쪽 달력에만 있는 날이 생긴다.
 */
export function fixedEvents(profile: ManagerProfile | null, evaluations: readonly Evaluation[] | null, nowMs: number = Date.now()): CalendarEvent[] {
  return buildDates([], profile, evaluations, nowMs).map((date) => ({
    id: date.id,
    title: date.title,
    label: date.label ?? (date.kind === "academic" ? "학사 일정" : KIND_LABELS.national_scholarship),
    start: date.from,
    end: date.to,
    endTime: kstTime(date.endsAt ?? null) || null,
    href: date.sourceUrl,
    fixed: date.kind,
  }));
}

/** 가장 먼저 챙길 날. 조건이 확실한 마감일이 먼저고(같으면 가까운 날), 없으면 학사일정을 본다. 마감 시각이 지났으면 뺀다. */
export function nextDate(dates: readonly CampusDate[], today: string, nowMs?: number): CampusDate | null {
  const open = dates.filter((date) => date.kind === "deadline" && !isPastDate(date, today, nowMs));
  return (
    ([0, 1, 2] as const).map((level) => open.find((date) => (date.sureness ?? 0) === level)).find((date) => date !== undefined) ??
    dates.find((date) => date.kind === "academic" && date.from >= today) ??
    null
  );
}

export function nextDateResult(dates: readonly CampusDate[], today: string | null, nowMs?: number): Result {
  if (today === null) return { value: "\u00a0", detail: "\u00a0" };
  const next = nextDate(dates, today, nowMs);
  if (!next) return { value: "없음", detail: "새 일정이 나오면 알려 줄게요" };
  const target = next.kind === "deadline" ? next.to : next.from;
  const gap = dayGap(today, target);
  return {
    value: gap > 0 ? (next.kind === "deadline" ? `${gap}일 남음` : `${gap}일 뒤`) : "오늘",
    detail: `${monthDay(target)} ${next.title}${next.kind === "deadline" ? " 마감" : ""}`,
  };
}

export type TodoGroup = "now" | "soon" | "prep" | "done";

export type Todo = {
  readonly id: string;
  readonly topic: TopicKey;
  readonly group: TodoGroup;
  readonly title: string;
  /** 맨 위에 크게 보여 줄 때의 문장 */
  readonly headline: string;
  readonly sub: string;
  readonly more: string;
  /** "18일 남음" 같은 짧은 날짜 */
  readonly right: string;
  readonly hot: boolean;
  /** 주요 버튼(공식 사이트나 사이트 안 화면) */
  readonly action: { readonly label: string; readonly href: string; readonly external: boolean } | null;
  /** 준비함에 담은 장학금이면 서류가 얼마나 모였는지. 할 일을 따로 하나 더 만들지 않고 여기에 붙인다 */
  readonly prep: { readonly label: string; readonly href: string } | null;
  readonly sourceUrl: string | null;
  readonly sureness: Sureness;
  readonly sort: number;
};

/** 학기마다 다시 신청하는 일은 회차까지 적는다. 1월에 "다 했어요"를 눌러도 6월의 새 신청은 다시 나온다 */
function roundId(id: string, deadline: string): string {
  return `${id}@${applyTerm(deadline)}`;
}
/** 회차를 적기 전에 누른 "다 했어요"는 모두 이 회차의 것이다 */
const OLD_ROUND = "@2027-1";

/** "다 했어요"를 누른 일인지. 회차를 적기 전에 누른 것도 알아본다 */
function doneIn(done: ReadonlySet<string>, id: string): boolean {
  return done.has(id) || (id.endsWith(OLD_ROUND) && done.has(id.slice(0, -OLD_ROUND.length)));
}

/** 이 장학금이 할 일에서 갖는 이름표. 공고로 올라온 것은 공고 번호, 나머지는 카드와 회차다 */
export function todoIdsOf(card: Pick<Scholarship, "id" | "deadline" | "scheduleIds">): string[] {
  return [
    ...(card.scheduleIds ?? (card.id.startsWith("sched_") ? [card.id.slice("sched_".length)] : [])),
    ...(card.deadline ? [roundId(`card:${card.id}`, card.deadline)] : []),
  ];
}

/** 할 일에서 이번 신청을 "다 했어요"로 끝냈는지 */
export function isTicked(card: Pick<Scholarship, "id" | "deadline" | "scheduleIds">, plan: Pick<StudentPlan, "done">): boolean {
  const done = new Set(plan.done);
  return todoIdsOf(card).some((id) => doneIn(done, id));
}

/** 준비함에 직접 적은 마감일의 할 일을 "다 했어요"로 끝냈는지 */
export function isPrepTicked(box: Pick<Prepared, "id" | "deadline">, plan: Pick<StudentPlan, "done">): boolean {
  return doneIn(new Set(plan.done), roundId(`prep:${box.id}`, box.deadline));
}

const DOING = /(신청|신고|등록|접수|동의|확인)$/;

function toDo(title: string): string {
  return DOING.test(title) ? `${title}하기` : `${title} 챙기기`;
}

export type TodoInput = {
  readonly profile: ManagerProfile;
  readonly schedules: readonly CalendarScheduleItem[];
  /** 장학금 목록이 쓴 판정(analyze 결과). 목록과 할 일이 다른 말을 하지 않게 같은 것을 넘긴다 */
  readonly evaluations: readonly Evaluation[];
  readonly prepared: readonly Prepared[];
  /** 준비함 장학금 이름(sid → 이름) */
  readonly nameOf: (sid: string) => string | null;
  readonly nowMs: number;
};

/** 내 정보에 맞는 할 일. 지금(조건이 확실한 것부터, 같으면 마감 빠른 순) → 곧(시작 빠른 순) → 틈날 때 → 다 한 일 */
export function buildTodos({ profile, schedules, evaluations, prepared, nameOf, nowMs }: TodoInput): Record<TodoGroup, Todo[]> {
  const today = todayKst(nowMs);
  const nowIso = new Date(nowMs).toISOString();
  const { plan } = profile;
  const bracket = effectiveBracket(profile);
  const left = leftCredits(profile);
  const reqCourses = remainingRequiredCourses(profile);
  const hasOfficialCourses = (officialRequiredCoursesFor(profile.major)?.length ?? 0) > 0;
  // 들은 과목을 하나도 안 적은 학생에게 1학년 과목을 "담아요"라고 하지 않는다. 1학년은 안 들은 것이 맞다
  const knowsCourses = plan.takenCourses.length > 0 || plan.required.length > 0 || profile.year === "1";
  const nextCourses = (knowsCourses ? (splitTerms(left, plan.load, reqCourses)[0]?.blocks ?? []) : [])
    .filter((block) => block.required)
    .map((block) => block.name);
  const all: Todo[] = [];
  const preparedBy = new Map(prepared.map((item) => [item.sid, item]));
  /** 할 일로 이미 올린 장학금 카드 → 그 할 일의 마감일 */
  const covered = new Map<string, string>();

  const dated = (
    base: Pick<Todo, "id" | "topic" | "title" | "action" | "sourceUrl"> & {
      readonly from: string;
      readonly to: string;
      readonly endsAt?: string;
      readonly until: string;
      readonly before?: string;
      readonly more?: string;
      readonly name: string;
      readonly sureness?: Sureness;
      /** 이 할 일이 가리키는 장학금 카드 */
      readonly card?: Scholarship | null;
    },
  ): void => {
    const box = base.card ? preparedBy.get(base.card.id) : undefined;
    if (base.card) covered.set(base.card.id, base.to);
    // 이번 회차를 이미 낸 장학금은 할 일이 아니다
    if (base.card && isSubmitted(box, base.card)) return;
    if (isPastDate(base, today, nowMs)) return;
    const toEnd = dayGap(today, base.to);
    const toStart = dayGap(today, base.from);
    if (toEnd < 0 || toStart > SOON_DAYS) return;
    const open = toStart <= 0;
    all.push({
      id: base.id,
      topic: base.topic,
      group: open ? "now" : "soon",
      title: base.title,
      headline: base.sureness === 2 ? `${base.name}, 나도 되는지 확인해 보세요` : DOING.test(base.name) ? `지금은 ${base.name} 기간이에요` : `지금은 ${base.name}${objectParticle(base.name)} 챙길 때예요`,
      sub: open
        ? withDate(base.to, base.until)
        : (base.before ?? (base.from === base.to ? monthDay(base.from) : `${monthDay(base.from)}부터 ${monthDay(base.to)}까지`)),
      more: base.more ?? "",
      right: open ? (toEnd > 0 ? `${toEnd}일 남음` : "오늘까지") : `${toStart}일 뒤`,
      hot: open && toEnd <= HOT_DAYS,
      action: base.action,
      prep: box
        ? {
            label: box.docs.length > 0 ? `준비함 서류 ${box.docs.filter((row) => row.fileId !== "").length}/${box.docs.length}` : "준비함에 있어요",
            href: "/prepare",
          }
        : null,
      sourceUrl: base.sourceUrl,
      sureness: base.sureness ?? 0,
      sort: open ? toEnd : toStart,
    });
  };

  for (const item of schedules) {
    if (item.status !== "verified") continue;
    const sureness = surenessOf(item, profile, evaluations, nowIso);
    if (sureness === null) continue;
    const date = fromSchedule(item);
    if (!date) continue;
    const apply =
      item.kind === "national_scholarship"
        ? { label: "신청하러 가기", href: KOSAF_APPLY_URL, external: true }
        : item.kind === "tax"
          ? { label: "홈택스 열기", href: HOMETAX_URL, external: true }
          : { label: "공고 보러 가기", href: item.sourceUrl, external: true };
    dated({
      ...date,
      // 마감일만 있는 공고("~ 1. 15.")는 지금 받고 있는 것이다. 마감일을 시작일로 보면 "곧 시작해요"로 간다
      ...(item.startsAt ? {} : { from: today }),
      name: date.title,
      title: toDo(date.title),
      topic: "coins",
      action: apply,
      sureness,
      card: evaluations.find((entry) => scheduleCardIds(item).includes(entry.scholarship.id))?.scholarship ?? null,
      // 앱이 판정하지 못한 조건을 할 일 옆에 적어, 안 되는 학생이 헛걸음하지 않게 한다
      ...(sureness === 2 ? { more: item.target.note ? `먼저 확인해요: ${item.target.note}` : "공고에서 조건을 먼저 확인해요" } : {}),
    });
  }

  // 캘린더 공고로 따로 올라오지 않았지만 지금 신청할 수 있는 장학금(국가근로, 직접 추가한 장학금).
  // 목록에서는 "지금 신청할 수 있어요"인데 할 일에 없으면 마감을 놓친다
  for (const entry of evaluations) {
    const { scholarship } = entry;
    if (placeOf(entry, nowMs) !== "now" || !scholarship.deadline || covered.has(scholarship.id)) continue;
    if (scholarship.appliedWith && covered.has(scholarship.appliedWith)) continue;
    const endsAt = `${scholarship.deadline}T${scholarship.deadlineTime ?? "23:59"}:00+09:00`;
    const name = shortTitle(scholarship.name);
    const title = DOING.test(name) ? name : `${name} 신청`;
    dated({
      id: roundId(`card:${scholarship.id}`, scholarship.deadline),
      topic: "coins",
      name: title,
      title: toDo(title),
      from: today,
      to: scholarship.deadline,
      endsAt,
      until: untilText(endsAt),
      action:
        scholarship.org === "한국장학재단"
          ? { label: "신청하러 가기", href: KOSAF_APPLY_URL, external: true }
          : scholarship.sourceUrl
            ? { label: "공고 보러 가기", href: scholarship.sourceUrl, external: true }
            : null,
      sourceUrl: scholarship.sourceUrl,
      sureness: entry.fit === "상" ? 0 : scholarship.rules.unverifiedCriteria || scholarship.generic ? 2 : 1,
      more: scholarship.notes?.[0] ?? "",
      card: scholarship,
    });
  }

  const grant = grantSureness(evaluations);
  for (const item of FIXED_DATES) {
    if (!isForStatus(item, profile, nowMs) || (item.grant && grant === null)) continue;
    if (!item.todo || (item.grant && bracket !== null && bracket > 9) || (item.course && left <= 0)) continue;
    const last = nextCourses[nextCourses.length - 1] ?? "";
    const many = nextCourses.length > 2;
    dated({
      ...item,
      ...(item.grant && grant !== null ? { sureness: grant } : {}),
      name: item.title,
      title: toDo(item.title),
      topic: item.course ? "books" : item.grant ? "coins" : "calendar",
      action: item.grant ? { label: "마치러 가기", href: KOSAF_APPLY_URL, external: true } : null,
      more:
        profile.status === "휴학" && item.course
          ? "복학 신청을 먼저 해야 해요"
          : item.course && nextCourses.length > 0
          ? many
            ? `${nextCourses[0]}, ${nextCourses[1]} 등 ${nextCourses.length}과목을 담아요`
            : `${nextCourses.join(", ")}${objectParticle(last)} 담아요`
          : item.course && !knowsCourses && reqCourses.length > 0
            ? "필수과목에서 들은 과목을 체크하면 담을 과목을 알려 줘요"
            : "",
    });
  }

  for (const item of prepared) {
    const card = evaluations.find((entry) => entry.scholarship.id === item.sid)?.scholarship;
    if ((card ? isSubmitted(item, card) : item.status === "제출 완료") || !/^\d{4}-\d{2}-\d{2}$/.test(item.deadline)) continue;
    // 같은 장학금이 위에 있으면 거기에 준비함 표시를 붙였다. 마감일을 따로 고친 것만 하나 더 알려 준다
    if (covered.get(item.sid) === item.deadline) continue;
    const name = nameOf(item.sid);
    if (!name) continue;
    dated({
      id: roundId(`prep:${item.id}`, item.deadline),
      topic: "coins",
      name: `${name} 신청`,
      title: `${name} 서류 준비하기`,
      from: today,
      to: item.deadline,
      until: "까지",
      action: { label: "신청 준비함 열기", href: "/prepare", external: false },
      sourceUrl: null,
    });
  }

  for (const saved of plan.savedJobs) {
    if ((saved.stage !== "saved" && saved.stage !== "preparing") || !saved.deadline) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(saved.deadline)) continue;
    dated({
      id: `job:${saved.id}`,
      topic: "career",
      name: `${saved.company} ${saved.title}`,
      title: `${saved.company} 지원 마감 챙기기`,
      from: today,
      to: saved.deadline,
      until: "까지",
      action: { label: "인턴·취업 열기", href: "/jobs", external: false },
      sourceUrl: jobSourceUrl(saved),
    });
  }

  const prep = (id: string, topic: TopicKey, title: string, sub: string, label: string, href: string): void => {
    all.push({
      id,
      topic,
      group: "prep",
      title,
      headline: title,
      sub,
      more: "",
      right: "",
      hot: false,
      action: { label, href, external: false },
      prep: null,
      sourceUrl: null,
      sureness: 0,
      sort: all.length,
    });
  };
  if (plan.guessed || plan.earned === null) {
    prep("credits", "credits", "들은 학점 정확히 넣기", "지금은 학년으로 어림한 값이에요", "고치기", "#credits");
  }
  if (!hasOfficialCourses && plan.required.length === 0 && left > 0) {
    prep("required", "books", "남은 필수과목 적어 두기", "적어 두면 수강신청 때 알려 줘요", "적기", "#plan");
  }
  // 신청 기간은 아니지만 내 자격증·어학으로 받을 수 있는 돈. 장학금 탭에만 두면 다음 신청 때 놓친다
  const jobkki = evaluations.find((entry) => entry.scholarship.id === "mj1" && placeOf(entry, nowMs) === "next");
  const { total } = estimateType1(profile);
  if (jobkki && total > 0) {
    // 체크해도 다음 회차에는 다시 나오게 회차마다 다른 id를 쓴다
    const round = entryDraftFor(jobkki.scholarship, nowMs).date ?? "";
    prep(`mj1:${round}`, "coins", `자격증·어학 장학금 ${man(total)} 준비하기`, "신청은 보통 6월과 12월 첫째 주예요", "준비할 것 보기", MIRAE_TYPE1_HREF);
  }
  if (bracket === null) {
    prep("bracket", "coins", "내 지원구간 알아보기", "구간을 알면 장학금 금액이 정확해져요", "고르기", "#money");
  }

  const done = new Set(plan.done);
  const marked = all.map((item): Todo => (doneIn(done, item.id) ? { ...item, group: "done", hot: false } : item));
  const pick = (group: TodoGroup): Todo[] =>
    marked
      .filter((item) => item.group === group)
      .sort((a, b) => (group === "now" ? a.sureness - b.sureness : 0) || a.sort - b.sort);
  return { now: pick("now"), soon: pick("soon"), prep: pick("prep"), done: pick("done") };
}

// ── 내 결과 ─────────────────────────────────────────────────────────────────

/** 들은 학점. 모르면 학년으로 어림한다 */
export function earnedCredits(profile: ManagerProfile): number {
  return profile.plan.earned ?? typicalEarned(Number(profile.year) || 1);
}

export function isGuessed(profile: ManagerProfile): boolean {
  return profile.plan.guessed || profile.plan.earned === null;
}

export function leftCredits(profile: ManagerProfile): number {
  return Math.max(0, graduationCredits(profile.major, profile.admissionYear) - earnedCredits(profile));
}

export function leftText(profile: ManagerProfile): string {
  const left = leftCredits(profile);
  return `${left > 0 && isGuessed(profile) ? "약 " : ""}${left}학점`;
}

/** 고른 스펙. 자격증·어학·알바는 장학닷컴 정보에서 읽는다 */
export function specsOf(profile: ManagerProfile): SpecKey[] {
  const own = new Set<string>(profile.plan.specs);
  return SPECS.map((spec) => spec.key).filter((key) =>
    key === "cert" ? profile.hasCert : key === "lang" ? profile.hasLang : key === "job" ? profile.partTime === "yes" : own.has(key),
  );
}

/** 스펙 하나를 켜고 끌 때 프로필에서 바꿀 값 */
export function toggleSpec(profile: ManagerProfile, key: SpecKey): Partial<ManagerProfile> {
  if (key === "cert") return { hasCert: !profile.hasCert };
  if (key === "lang") return { hasLang: !profile.hasLang };
  if (key === "job") return { partTime: profile.partTime === "yes" ? "no" : "yes" };
  const { specs } = profile.plan;
  return {
    plan: {
      ...profile.plan,
      specs: specs.includes(key) ? specs.filter((item) => item !== key) : [...specs, key],
    },
  };
}

export type JobSummary = {
  readonly count: number;
  readonly topTitle: string | null;
  readonly demo?: boolean;
};

export function myResults(
  profile: ManagerProfile,
  groups: FitGroups | null,
  dates: readonly CampusDate[],
  today: string | null,
  jobSummary?: JobSummary,
  nowMs?: number,
): Record<TopicKey, Result> {
  const left = leftCredits(profile);
  const { load } = profile.plan;
  const reqCourses = remainingRequiredCourses(profile);
  const careerResult: Result =
    jobSummary && jobSummary.count > 0
      ? {
          value: `${jobSummary.count}곳`,
          detail: jobSummary.topTitle
            ? `${jobSummary.demo ? "[예시] " : ""}${jobSummary.topTitle}`
            : "내 스펙 맞춤 공고를 찾았어요",
        }
      : { value: "AI 추천", detail: "희망 직무와 스펙으로 공고를 찾아요" };
  const officialRequired = officialRequiredCoursesFor(profile.major);
  // 전공필수를 모르는 학과는 필수교양만 세어 "n과목 남았다"고 하지 않는다
  const countable = officialRequired !== null || reqCourses.some((item) => item.kind !== "general");
  const core = coreEducation(profile);
  return {
    credits: {
      value: leftText(profile),
      detail: left > 0 ? `${load}학점씩 ${Math.ceil(left / load)}학기면 채워요` : "졸업 학점을 채웠어요",
    },
    books:
      reqCourses.length > 0 && countable
        ? { value: `${reqCourses.length}과목`, detail: `${reqCourses[0]?.name ?? ""}부터 들어요` }
        : officialRequired !== null && core !== null && core.left > 0
          ? {
              value: `핵심 ${core.left}영역`,
              detail: core.accreditedDone
                ? "공학인증 대상자면 다 채웠어요"
                : core.done > 0
                  ? "필수과목은 다 챙겼고 핵심교양이 남았어요"
                  : "들은 핵심교양 영역을 체크해 주세요",
            }
        : officialRequired !== null && officialRequired.length > 0
          ? { value: "완료", detail: "공식 필수과목을 다 챙겼어요" }
          : officialRequired !== null && officialRequired.length === 0
            ? { value: "전필 없음", detail: "전공필수 지정 없음 · 학과 공지 확인" }
            : { value: "확인 필요", detail: "학과 교육과정에서 필수과목을 확인하세요" },
    coins: scholarshipResult(groups, profile),
    career: careerResult,
    calendar: nextDateResult(dates, today, nowMs),
  };
}

// ── 아는 것과 모르는 것 ─────────────────────────────────────────────────────

/** 내 대학생활이 꼭 알고 싶은 다섯 가지. 앞의 셋은 /start에서, 나머지는 내 정보(/info)에서 받는다 */
export type CoreStep = "major" | "year" | "earned" | "bracket" | "career";
export const CORE_STEPS: readonly CoreStep[] = ["major", "year", "earned", "bracket", "career"];

/** 모자란 정보를 채우러 갈 곳. /info?tab=…&field=… 로 그 칸에 바로 간다 */
export type InfoTarget = { readonly tab: "academic" | "grades" | "family"; readonly field: string };

export const CORE_TARGET: Readonly<Record<CoreStep, InfoTarget>> = {
  major: { tab: "academic", field: "major" },
  year: { tab: "academic", field: "year" },
  earned: { tab: "grades", field: "earned" },
  bracket: { tab: "family", field: "bracket" },
  career: { tab: "grades", field: "specs" },
};

/** 그 정보를 넣으면 무엇이 좋아지는지(내 대학생활 위 안내에 쓴다) */
export const CORE_OPENS: Readonly<Record<CoreStep, string>> = {
  major: "졸업 학점과 전공필수 과목이 나와요",
  year: "학년에 맞는 일정과 장학금을 골라 줘요",
  earned: "졸업까지 남은 학점과 학기 계획이 나와요",
  bracket: "받을 수 있는 장학금이 상·중·하로 정확해져요",
  career: "나에게 맞는 인턴·채용 공고가 열려요",
};

/** 안내에 붙일 그림 */
export const CORE_TOPIC: Readonly<Record<CoreStep, TopicKey>> = {
  major: "books",
  year: "calendar",
  earned: "credits",
  bracket: "coins",
  career: "career",
};

export const CORE_LABEL: Readonly<Record<CoreStep, string>> = {
  major: "학과",
  year: "학년",
  earned: "들은 학점",
  bracket: "소득분위",
  career: "스펙·희망 직무",
};

export function infoHref(target: InfoTarget): string {
  return `/info?tab=${target.tab}&field=${target.field}`;
}

/** 들은 학점을 학생이 직접 넣었다(학년으로 어림한 값은 아니다) */
export function knowsEarned(profile: ManagerProfile): boolean {
  return profile.plan.earned !== null && !profile.plan.guessed;
}

export function hasCareerInfo(profile: ManagerProfile): boolean {
  return specsOf(profile).length > 0 || profile.plan.career.targetRoles.length > 0;
}

export function knowsCore(profile: ManagerProfile, step: CoreStep): boolean {
  switch (step) {
    case "major":
      return profile.major.trim() !== "";
    case "year":
      return /^[1-6]$/.test(profile.year);
    case "earned":
      return knowsEarned(profile);
    case "bracket":
      return effectiveBracket(profile) !== null;
    case "career":
      return hasCareerInfo(profile);
  }
}

/** 다섯 가지 중 채운 것과 빈 것 */
export function coreProgress(profile: ManagerProfile): { readonly done: number; readonly missing: readonly CoreStep[] } {
  const missing = CORE_STEPS.filter((step) => !knowsCore(profile, step));
  return { done: CORE_STEPS.length - missing.length, missing };
}

/**
 * 결과 칸의 상태.
 * - ok: 학생이 넣은 값으로 계산했다. 숫자를 크게 보여 준다.
 * - part: 일부만 안다. 숫자는 "후보"처럼 뜻을 붙여서만 보여 준다.
 * - need: 모른다. 숫자 대신 무엇을 넣으면 나오는지 말한다.
 */
export type ResultState = "ok" | "part" | "need";

export type MyResult = Result & {
  readonly state: ResultState;
  /** part·need일 때 채우러 갈 곳과 단추 글자 */
  readonly fix?: { readonly label: string; readonly href: string };
};

/** 장학금 판정에 아직 모자란 것(지원구간, 평점·이수학점) */
export function scholarshipGaps(profile: ManagerProfile): readonly string[] {
  const gaps: string[] = [];
  if (effectiveBracket(profile) === null) gaps.push("소득분위");
  if (!profile.firstSem && (profile.gpa.trim() === "" || profile.credits.trim() === "")) gaps.push("평점");
  return gaps;
}

/** 내 대학생활의 다섯 결과. 모르는 것은 아는 척하지 않는다(AGENTS.md 4-5) */
export function myResultStates(
  profile: ManagerProfile,
  groups: FitGroups | null,
  dates: readonly CampusDate[],
  today: string | null,
  jobSummary?: JobSummary,
  nowMs?: number,
): Record<TopicKey, MyResult> {
  const base = myResults(profile, groups, dates, today, jobSummary, nowMs);
  const official = officialRequiredCoursesFor(profile.major);

  const credits: MyResult = !knowsCore(profile, "major")
    ? { value: "", detail: "학과를 넣으면 졸업 학점이 나와요", state: "need", fix: { label: "학과 넣기", href: infoHref(CORE_TARGET.major) } }
    : knowsEarned(profile)
      ? { ...base.credits, state: "ok" }
      : { value: "", detail: "들은 학점을 넣으면 나와요", state: "need", fix: { label: "들은 학점 넣기", href: infoHref(CORE_TARGET.earned) } };

  const remaining = remainingRequiredCourses(profile).length;
  let books: MyResult;
  if (profile.plan.takenCourses.length > 0 || profile.plan.required.length > 0 || (official !== null && remaining === 0)) {
    books = { ...base.books, state: "ok" };
  } else if (official !== null) {
    books = {
      value: `필수 ${remaining}과목`,
      detail: "들은 과목을 체크하면 남은 과목이 나와요",
      state: "part",
      fix: { label: "들은 과목 체크", href: "/my#plan" },
    };
  } else {
    books = { value: "", detail: "남은 필수과목을 적어 두면 수강신청 때 알려 줘요", state: "need", fix: { label: "과목 적기", href: "/my#plan" } };
  }

  const gaps = scholarshipGaps(profile);
  const coins: MyResult =
    groups === null
      ? { ...base.coins, state: "ok" }
      : gaps.length === 0
        ? { ...base.coins, state: "ok" }
        : {
            value: `후보 ${fitCount(groups)}개`,
            detail: `${gaps.join("·")}${objectParticle(gaps[gaps.length - 1] ?? "")} 넣으면 맞는 것만 골라요`,
            state: "part",
            fix: {
              label: `${gaps[0]} 넣기`,
              href: infoHref(gaps[0] === "소득분위" ? CORE_TARGET.bracket : { tab: "grades", field: "gpa" }),
            },
          };

  const career: MyResult = hasCareerInfo(profile)
    ? { ...base.career, state: "ok" }
    : { value: "", detail: "스펙이나 희망 직무를 고르면 맞는 공고를 찾아요", state: "need", fix: { label: "스펙 고르기", href: infoHref(CORE_TARGET.career) } };

  return { credits, books, coins, career, calendar: { ...base.calendar, state: "ok" } };
}
