import { findKguDepartment, normalizeDeptKey } from "@kgu/scholarship-data/departments";
import { courseKey } from "@kgu/scholarship-data/graduation";

import type { ManagerProfile } from "./manager-engine.ts";
import { comingYear, currentTerm, gradedTerm } from "./school-term.ts";
import type { StudentPlan } from "./student-plan.ts";

/**
 * 내 정보에서 서로 맞물린 칸. 한쪽을 바꾸면 반대쪽도 같이 바뀐다.
 *
 * - 기초생활수급 ↔ 차상위 ↔ 지원구간(0구간)
 * - 입학 후 첫 학기(성적 없음) ↔ 직전학기 평점·이수학점, 졸업예정, 1학년의 재학 학기 수
 * - 주전공 ↔ 복수전공(같은 학과일 수 없다)
 * - 들은 과목 ↔ 남은 과목
 *
 * 모든 화면은 setProfile로 저장하고, setProfile은 applyProfilePatch를 거친다. 화면마다 따로 맞추면 꼭 한 곳이 빠진다.
 */

/** 같은 학과인지. 줄임말이나 옛 이름으로 적어도 알아본다 */
function sameDepartment(a: string, b: string): boolean {
  if (!a.trim() || !b.trim()) return false;
  const [left, right] = [findKguDepartment(a), findKguDepartment(b)];
  return left && right ? left.name === right.name : normalizeDeptKey(a) === normalizeDeptKey(b);
}

/** 판정에 쓸 복수전공. 끄거나, 비웠거나, 주전공과 같은 학과면 없는 것이다 */
export function secondMajorOf(profile: Pick<ManagerProfile, "major" | "doubleMajor" | "major2">): string {
  return profile.doubleMajor && !sameDepartment(profile.major, profile.major2) ? profile.major2.trim() : "";
}

const keysOf = (names: readonly string[]): Set<string> => new Set(names.map(courseKey));

/** 같은 과목은 들은 과목이면서 남은 과목일 수 없다. 방금 "남은 과목"에 적었으면 그쪽을, 아니면 들은 쪽을 믿는다 */
function settlePlan(plan: StudentPlan, before: StudentPlan | null): StudentPlan {
  const had = before ? keysOf(before.required) : null;
  const justAdded = had ? keysOf(plan.required.filter((name) => !had.has(courseKey(name)))) : new Set<string>();
  const takenCourses = plan.takenCourses.filter((name) => !justAdded.has(courseKey(name)));
  const taken = keysOf(takenCourses);
  return {
    ...plan,
    takenCourses,
    required: plan.required.filter((name) => !taken.has(courseKey(name))),
    // 들었다고 표시했으면 시간표에서 "안 들었어요"로 뺀 기록은 필요 없다("2026-1:재무관리")
    heardSkipped: plan.heardSkipped.filter((id) => !taken.has(courseKey(id.slice(id.indexOf(":") + 1)))),
    guessed: plan.earned !== null && plan.guessed,
  };
}

function grew(before: string, after: string | undefined): boolean {
  return after !== undefined && before.trim() !== "" && Number(after) > Number(before);
}

/** 1학년이 두 학기째면 첫 학기일 수 없다. 2학년부터는 편입한 첫 학기일 수 있어 단정하지 않고 칸 아래에 묻는다 */
function pastFirst(profile: Pick<ManagerProfile, "year" | "semesters">): boolean {
  return profile.year === "1" && Number(profile.semesters) > 1;
}

const GRADE_KEYS = ["gpa", "credits", "firstSem"] as const;
const STANDING_KEYS = ["year", "semesters", "status"] as const;

/**
 * 합격했지만 아직 입학하지 않은 신입생인지. 겨울에 "1학년, 첫 학기라 성적이 없다"고 답한 학생이다.
 * 지난 3월에 들어온 1학년은 이때 이미 성적이 있다. 입학년도를 적었으면 그것도 맞아야 한다.
 */
export function isIncoming(profile: Pick<ManagerProfile, "firstSem" | "status" | "year" | "admissionYear">, nowMs: number): boolean {
  const year = comingYear(nowMs);
  return year !== null && profile.firstSem && profile.status === "재학" && profile.year === "1" && (profile.admissionYear === "" || profile.admissionYear === String(year));
}

/** 화면에서 바꾼 값을 넣고, 맞물린 칸을 같이 고친다 */
export function applyProfilePatch(
  before: ManagerProfile,
  patch: Partial<ManagerProfile>,
  nowMs: number = Date.now(),
): ManagerProfile {
  const next: ManagerProfile = { ...before, ...patch };

  if (patch.nearPoor) next.basic = false;
  else if (patch.basic) next.nearPoor = false;
  if (patch.basic || patch.nearPoor) {
    next.bracket = "0";
  } else if (patch.bracket !== undefined && patch.bracket !== "0") {
    next.basic = false;
    next.nearPoor = false;
  } else if ((before.basic || before.nearPoor) && !next.basic && !next.nearPoor && patch.bracket === undefined) {
    // 자격을 껐으면 구간은 다시 모르는 것이다
    next.bracket = "";
  }

  // 겨울에 "내년에 입학하는 1학년"이라고 답했으면 아직 성적이 있을 수 없다. 따로 묻지 않는다
  const noGrades = next.gpa === "" && next.credits === "";
  if ((patch.year || patch.admissionYear) && noGrades && next.admissionYear !== "" && isIncoming({ ...next, firstSem: true }, nowMs)) next.firstSem = true;

  // 입학년도를 잘못 눌렀다가 고쳤으면, 저절로 켠 "첫 학기"도 거둔다
  if (patch.firstSem === undefined && (patch.year !== undefined || patch.admissionYear !== undefined) && isIncoming(before, nowMs) && !isIncoming(next, nowMs)) next.firstSem = false;

  if (patch.firstSem) {
    next.gpa = "";
    next.credits = "";
    if (next.status === "졸업예정") next.status = "재학";
    if (pastFirst(next)) next.semesters = "1";
  } else if (patch.gpa || patch.credits || next.status === "졸업예정" || grew(before.semesters, patch.semesters) || pastFirst(next)) {
    next.firstSem = false;
  }

  if (patch.major2) next.doubleMajor = true;
  if (!next.doubleMajor) next.major2 = "";

  if (patch.plan) next.plan = settlePlan(patch.plan, before.plan);

  // 입학 전이면 들은 학점은 어림할 것 없이 0이다. 첫 학기가 끝나면 다시 모르는 것이 된다
  const entering = isIncoming(next, nowMs) && !isIncoming(before, nowMs);
  if (entering && next.plan.earned === null) next.plan = { ...next.plan, earned: 0, guessed: false };
  else if (before.firstSem && !next.firstSem && !patch.plan && next.plan.earned === 0) next.plan = { ...next.plan, earned: null };

  // 언제 것인지 적어 두어야, 학기가 바뀐 뒤 옛 평점으로 판정하고 있다고 알려 줄 수 있다
  if (GRADE_KEYS.some((key) => next[key] !== before[key])) next.gradesTerm = gradedTerm(nowMs);
  if (entering || STANDING_KEYS.some((key) => next[key] !== before[key])) next.standingTerm = isIncoming(next, nowMs) ? `${comingYear(nowMs)}-1` : currentTerm(nowMs);
  return next;
}

/** 저장돼 있던 값이나 합친 값에 남은 모순을 푼다. 어느 쪽이 나중인지 모르므로 더 구체적인 쪽을 믿는다 */
export function settleProfile(profile: ManagerProfile): ManagerProfile {
  const nearPoor = profile.nearPoor && !profile.basic;
  const hasGrades = profile.gpa.trim() !== "" || profile.credits.trim() !== "";
  return {
    ...profile,
    nearPoor,
    bracket: profile.basic || nearPoor ? "0" : profile.bracket,
    firstSem: profile.firstSem && !hasGrades && profile.status !== "졸업예정" && !pastFirst(profile),
    major2: secondMajorOf(profile),
    plan: settlePlan(profile.plan, null),
  };
}

/** 언제 것인지 적기 전에 넣은 값. 그때는 앱이 2026년 12월에만 쓰였다 */
const BEFORE_RECORD = { grades: "2026-1", standing: "2026-2" } as const;

/** 학기가 바뀌어 다시 봐야 할 칸. 값은 지금 맞춰야 할 학기, 볼 것이 없으면 null */
export type StaleInfo = { readonly grades: string | null; readonly standing: string | null };

export function staleInfo(profile: ManagerProfile, nowMs: number): StaleInfo {
  const graded = gradedTerm(nowMs);
  const current = currentTerm(nowMs);
  // 휴학생은 새 성적이 나오지 않고 학기 수도 늘지 않는다
  if (profile.status === "휴학") return { grades: null, standing: null };
  const hasGrades = profile.gpa.trim() !== "" || profile.firstSem;
  const hasStanding = profile.year !== "" || profile.semesters !== "";
  return {
    grades: hasGrades && (profile.gradesTerm || BEFORE_RECORD.grades) < graded ? graded : null,
    standing: hasStanding && (profile.standingTerm || BEFORE_RECORD.standing) < current ? current : null,
  };
}

/** 학년과 학기 수가 보통의 짝인지. 1학년은 1~2학기, 4학년부터는 7학기 이상 */
function isUsualPair(year: number, semesters: number): boolean {
  return year >= 4 ? semesters >= 7 : semesters >= year * 2 - 1 && semesters <= year * 2;
}

/** 한 학기가 지났을 때의 학년과 학기 수. 학기 수를 모르거나 지금 값이 서로 안 맞으면 null(학생이 직접 고친다) */
export function nextStanding(profile: ManagerProfile): Pick<ManagerProfile, "year" | "semesters"> | null {
  const semesters = Number(profile.semesters);
  const year = Number(profile.year);
  if (!Number.isInteger(semesters) || !Number.isInteger(year) || year < 1 || !isUsualPair(year, semesters)) return null;
  // 두 학기를 마치면 한 학년이 오른다
  const up = semesters % 2 === 0 && year < 4 ? 1 : 0;
  return { year: String(year + up), semesters: String(semesters + 1) };
}

/** 틀렸다고 단정할 수 없지만 한 번 더 볼 칸(편입·휴학이면 맞을 수 있다). 막지 않고 칸 아래에 적는다 */
export type ProfileHints = Partial<Record<"semesters" | "admissionYear" | "birthYear" | "gpa" | "earned" | "major2" | "bracket", string>>;

export function profileHints(profile: ManagerProfile, nowMs: number): ProfileHints {
  const hints: { -readonly [Key in keyof ProfileHints]: ProfileHints[Key] } = {};
  const year = Number(profile.year);
  const semesters = Number(profile.semesters);
  const admission = Number(profile.admissionYear);

  if (year >= 1 && semesters >= 1) {
    const usual = year >= 4 ? "7학기 이상" : `${year * 2 - 1}~${year * 2}학기`;
    if (!isUsualPair(year, semesters)) hints.semesters = `${year}학년은 보통 ${usual}예요. 편입하거나 학년이 늦어졌으면 그대로 두세요`;
  }
  if (profile.firstSem && semesters > 1) hints.semesters = "아래에 첫 학기라고 표시돼 있어요. 편입한 첫 학기가 아니면 꺼 주세요";
  if (admission > 0 && year >= 1) {
    const schoolYear = Number(currentTerm(nowMs).slice(0, 4));
    const oldest = schoolYear - admission + 1;
    if (oldest >= 1 && year > oldest) {
      hints.admissionYear = `${profile.admissionYear.slice(2)}학번은 보통 ${oldest}학년까지예요. 편입했으면 그대로 두세요`;
    }
  }
  if (admission > 0 && profile.birthYear && admission - Number(profile.birthYear) < 17) {
    hints.birthYear = "입학년도와 안 맞아 보여요. 한 번 더 봐 주세요";
  }
  if (Number(profile.gpa) > Number(profile.gpaMax)) hints.gpa = `만점(${profile.gpaMax})보다 커요. 평점이나 만점 기준을 고쳐 주세요`;
  if (profile.major2.trim() && !secondMajorOf(profile)) hints.major2 = "주전공과 같은 학과예요. 다른 학과를 골라 주세요";
  if (profile.bracket === "0" && !profile.basic && !profile.nearPoor) {
    hints.bracket = "아래에서 기초생활수급자인지 차상위계층인지 골라 주세요. 대상이 다른 장학금이 있어요";
  }
  if (semesters >= 1 && (profile.plan.earned ?? 0) > semesters * 24) {
    hints.earned = `${semesters}학기 동안 듣기에는 많아 보여요. 학점과 학기 수를 봐 주세요`;
  }
  return hints;
}
