import {
  addDays,
  classesOn,
  guessTerm,
  minutesOf,
  parseTimetables,
  sameTerm,
  type TermKey,
  type Timetable,
  type TimetableClass,
  type Weekday,
} from "@kgu/shared";
import {
  coreRequirementFor,
  courseKey,
  findMajorGraduation,
  generalRequiredCoursesFor,
  type GeneralCourse,
} from "@kgu/scholarship-data/graduation";

import type { ManagerProfile } from "./manager-engine.ts";
import { secondMajorOf } from "./profile-rules.ts";
import { EARNED_MAX, type StudentPlan } from "./student-plan.ts";

/** 시간표 화면(/timetable)과 캘린더가 같이 쓰는 순수 함수 */

const KST_OFFSET_MS = 9 * 3_600_000;

/** 지금 한국 시각(HH:MM) */
export function clockKst(nowMs: number): string {
  return new Date(nowMs + KST_OFFSET_MS).toISOString().slice(11, 16);
}

/** 같은 학기가 있으면 바꾸고, 없으면 더한다. 최근 학기가 앞에 온다. */
export function putTimetable(list: readonly Timetable[], item: Timetable): Timetable[] {
  // 저장할 수 없는 시간표(기간이 뒤집힘)로 바꾸면 그 학기가 통째로 사라진다. 있던 것을 지킨다
  if (parseTimetables([item]).length === 0) return [...list];
  return parseTimetables([item, ...list.filter((saved) => !sameTerm(saved, item))]);
}

/** 먼저 보여 줄 학기: 오늘 수업이 있는 학기, 없으면 가장 최근에 시작한 학기 */
export function mainTimetable(list: readonly Timetable[], today: string): Timetable | null {
  return list.find((item) => item.from <= today && today <= item.to) ?? list.find((item) => item.from <= today) ?? list.at(-1) ?? null;
}

/** 캡처에서 학기를 못 읽었을 때 채울 학기: 지금 학기부터 거슬러 올라가며, 다른 캡처가 쓰지 않은 정규학기 */
export function freeTerm(
  used: readonly { readonly year: number; readonly term: TermKey }[],
  today: string,
): { readonly year: number; readonly term: TermKey } {
  let next = guessTerm(today);
  while (used.some((item) => sameTerm(item, next))) {
    next = next.term === "2" ? { year: next.year, term: "1" } : { year: next.year - 1, term: "2" };
  }
  return next;
}

export type NextClass = { readonly date: string; readonly item: TimetableClass };

/** 아직 끝나지 않은 가장 가까운 수업. 2주 안에 없으면(방학 등) null */
export function nextClass(list: readonly Timetable[], today: string, time: string): NextClass | null {
  for (let ahead = 0; ahead <= 14; ahead += 1) {
    const date = addDays(today, ahead);
    const item = classesOn(list, date).find((entry) => ahead > 0 || entry.end > time);
    if (item) return { date, item };
  }
  return null;
}

/** 달력 칸처럼 좁은 곳에 쓰는 강의실: 앞의 호수·건물까지만("5103 회계세무학 전공강의실(VTR실)" → "5103") */
export function shortRoom(room: string): string {
  const text = room.trim();
  const withNumber = /^(?:[^\d(]{0,12}\s?)?[A-Za-z]?\d{2,5}(?:-\d+)?호?/.exec(text)?.[0].trim();
  return withNumber && withNumber.length <= 14 ? withNumber : text;
}

export type WeekLayout = { readonly days: readonly Weekday[]; readonly fromHour: number; readonly toHour: number };

/** 주간 시간표에 그릴 요일과 시각 범위. 월~금은 늘 보이고 주말은 수업이 있을 때만 붙는다. */
export function weekLayout(classes: readonly TimetableClass[]): WeekLayout {
  const last = classes.reduce((max, item) => Math.max(max, item.day), 4);
  const starts = classes.map((item) => Math.floor(minutesOf(item.start) / 60));
  const ends = classes.map((item) => Math.ceil(minutesOf(item.end) / 60));
  return {
    days: Array.from({ length: last + 1 }, (_, day) => day as Weekday),
    fromHour: Math.min(9, ...starts),
    toHour: Math.max(17, ...ends),
  };
}

export const CLASS_TONES = 8;

/** 같은 강의는 같은 색. 처음 나온 순서대로 색 번호(0~7)를 준다. */
export function classTone(classes: readonly TimetableClass[], name: string): number {
  return Math.max(0, [...new Set(classes.map((item) => item.name))].indexOf(name)) % CLASS_TONES;
}

type TermId = { readonly year: number; readonly term: TermKey };

/** 시간표에서 찾은 필수과목 */
export type HeardCourse = {
  /** 채운 요건의 이름(재무관리, 외국어영역 등) */
  readonly name: string;
  /** 시간표에 적힌 이름이 요건 이름과 다를 때 그 이름(외국어영역을 채운 "일본어입문" 등) */
  readonly heardAs: readonly string[];
  /** 전공필수·필수교양·핵심교양 같은 구분 */
  readonly kind: string;
  /** 공식 표의 학점. 모르면 null */
  readonly credits: number | null;
  readonly terms: readonly TermId[];
};

/** 찾은 과목에 대한 학생의 답 */
export type HeardAnswer = {
  /** 들은 과목으로 표시할 것 */
  readonly courses: readonly HeardCourse[];
  /** 학생이 뺀 것. 같은 학기로는 다시 묻지 않는다 */
  readonly skipped: readonly HeardCourse[];
  /** 이미 넣은 들은 학점에 안 들어 있어서 더한다 */
  readonly addCredits: boolean;
};

const ofKind = (kind: string, courses: readonly GeneralCourse[] | null | undefined) => (courses ?? []).map((course) => ({ ...course, kind }));

const skipId = (term: TermId, name: string): string => `${term.year}-${term.term}:${name}`;

/**
 * 끝난 학기 시간표에 있는데 아직 "들었어요" 표시를 안 한 공식 필수·지정 과목(복수전공 포함)과 필수·핵심교양(교육과정에 적힌 이름 그대로),
 * 그리고 학생이 "남은 과목"에 직접 적은 과목.
 * 재수강이나 F일 수 있어서 자동으로 표시하지 않고 학생에게 묻는 데만 쓴다.
 */
export function coursesToMark(
  timetables: readonly Timetable[],
  student: Pick<ManagerProfile, "major" | "doubleMajor" | "major2" | "admissionYear"> & {
    readonly plan: Pick<StudentPlan, "takenCourses" | "heardSkipped" | "required">;
  },
  today: string,
): HeardCourse[] {
  const spec = findMajorGraduation(student.major);
  const ended = timetables
    .filter((item) => item.to < today)
    .map(({ year, term, classes }) => ({ year, term, names: new Map(classes.map((entry) => [courseKey(entry.name), entry.name])) }));
  const official = [
    ...ofKind("학부필수", spec?.facultyRequired),
    ...ofKind("전공필수", spec?.majorRequired),
    ...ofKind("복수전공 필수", findMajorGraduation(secondMajorOf(student))?.majorRequired),
    ...ofKind("학부기초선택", spec?.facultyElective?.courses),
    ...ofKind("지정 전공선택", spec?.designatedElectives?.courses),
    ...ofKind("필수교양", generalRequiredCoursesFor(student.major, student.admissionYear)),
    ...ofKind("핵심교양", coreRequirementFor(student.major, student.admissionYear)?.areas.flatMap((area) => area.courses)),
    ...ofKind("직접 적은 과목", student.plan.required.map((name) => ({ name, credits: null }))),
  ];
  const seen = new Set(student.plan.takenCourses.map(courseKey));
  const skipped = new Set(student.plan.heardSkipped);
  return official.flatMap((course) => {
    const key = courseKey(course.name);
    if (seen.has(key)) return [];
    const others = (course.aliases ?? []).map(courseKey);
    const found = ended.filter((item) => [key, ...others].some((name) => item.names.has(name)) && !skipped.has(skipId(item, course.name)));
    if (found.length === 0) return [];
    seen.add(key);
    const heardAs = [...new Set(found.flatMap((item) => others.flatMap((name) => item.names.get(name) ?? [])))];
    return [{ name: course.name, heardAs, kind: course.kind, credits: course.credits, terms: found.map(({ year, term }) => ({ year, term })) }];
  });
}

/** 찾은 과목들의 학점 합. 학점을 모르는 과목은 뺀다. */
export function heardCredits(courses: readonly HeardCourse[]): number {
  return courses.reduce((sum, course) => sum + (course.credits ?? 0), 0);
}

/**
 * 학생의 답으로 바꿀 계획. 이미 넣은 들은 학점에 이 과목이 들어 있는지는 앱이 알 수 없어서,
 * 학생이 "아직 안 들어 있다"고 답했을 때만(addCredits) 학점을 더한다.
 */
export function markHeard(plan: StudentPlan, { courses, skipped, addCredits }: HeardAnswer): Pick<StudentPlan, "takenCourses" | "heardSkipped" | "earned"> {
  const add = addCredits && plan.earned !== null && !plan.guessed;
  return {
    takenCourses: [...new Set([...plan.takenCourses, ...courses.map((course) => course.name)])],
    heardSkipped: [...new Set([...plan.heardSkipped, ...skipped.flatMap((course) => course.terms.map((term) => skipId(term, course.name)))])],
    earned: add ? Math.min(EARNED_MAX, (plan.earned ?? 0) + heardCredits(courses)) : plan.earned,
  };
}
