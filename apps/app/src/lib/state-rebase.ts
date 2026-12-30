import { entryRound, parseManagerState, type ManagerProfile, type ManagerState } from "./manager-engine.ts";
import type { CareerPlan, StudentPlan } from "./student-plan.ts";

/**
 * 내가 바꾼 것만 계정의 최신 저장본 위에 다시 올린다.
 * 휴대폰과 PC를 같이 쓰거나 인터넷이 끊긴 사이 고쳤을 때, 한쪽 수정이 통째로 사라지지 않게 한다.
 *
 * base: 계정과 마지막으로 같았던 상태 · mine: 이 화면의 지금 상태 · theirs: 방금 계정에서 읽은 상태
 */

export function same(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** 글자 목록: 저쪽 목록에서 내가 뺀 것을 빼고, 내가 더한 것을 더한다 */
function rebaseTexts(base: readonly string[], mine: readonly string[], theirs: readonly string[]): string[] {
  const had = new Set(base);
  const have = new Set(mine);
  return [...new Set([...theirs.filter((item) => !had.has(item) || have.has(item)), ...mine.filter((item) => !had.has(item))])];
}

/** 이름표가 있는 목록: 내가 지운 것은 빼고, 내가 고친 것은 내 것으로, 내가 더한 것은 더한다 */
function rebaseList<T>(base: readonly T[], mine: readonly T[], theirs: readonly T[], keyOf: (item: T) => string): T[] {
  const before = new Map(base.map((item) => [keyOf(item), item]));
  const now = new Map(mine.map((item) => [keyOf(item), item]));
  const changed = (item: T): boolean => !before.has(keyOf(item)) || !same(before.get(keyOf(item)), item);
  const kept = theirs.flatMap((item) => {
    const own = now.get(keyOf(item));
    if (!own) return before.has(keyOf(item)) ? [] : [item];
    return [changed(own) ? own : item];
  });
  const listed = new Set(theirs.map(keyOf));
  // 저쪽에서 지웠어도 내가 고친 것은 남긴다. 고치지 않았으면 지운 대로 둔다
  return [...mine.filter((item) => !listed.has(keyOf(item)) && changed(item)), ...kept];
}

const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

/** 칸마다 내가 바꿨으면 내 것, 아니면 저쪽 것. 글자 목록은 더하고 뺀 것만 옮긴다 */
function rebaseFields<T extends object>(base: T, mine: T, theirs: T, whole: readonly (keyof T)[] = []): T {
  const out = { ...theirs };
  for (const key of Object.keys(mine) as (keyof T)[]) {
    const [was, own, other]: unknown[] = [base[key], mine[key], theirs[key]];
    if (same(was, own)) continue;
    const texts = isTexts(was) && isTexts(own) && isTexts(other) && !whole.includes(key);
    out[key] = (texts ? rebaseTexts(was, own, other) : own) as T[keyof T];
  }
  return out;
}

function rebasePlan(base: StudentPlan, mine: StudentPlan, theirs: StudentPlan): StudentPlan {
  const termOf = (item: StudentPlan["timetables"][number]): string => `${item.year}-${item.term}`;
  return {
    ...rebaseFields(base, mine, theirs),
    // 희망 직무·지역은 고를 수 있는 수가 정해져 있어 합치지 않고 내가 고른 그대로 쓴다
    career: rebaseFields<CareerPlan>(base.career, mine.career, theirs.career, ["targetRoles", "employmentTypes", "preferredRegions"]),
    savedJobs: rebaseList(base.savedJobs, mine.savedJobs, theirs.savedJobs, (item) => item.id),
    timetables: rebaseList(base.timetables, mine.timetables, theirs.timetables, termOf),
  };
}

function rebaseProfile(base: ManagerProfile, mine: ManagerProfile, theirs: ManagerProfile): ManagerProfile {
  return {
    ...rebaseFields(base, mine, theirs),
    langScores: rebaseList(base.langScores, mine.langScores, theirs.langScores, (item) => `${item.test} ${item.score}`),
    plan: rebasePlan(base.plan, mine.plan, theirs.plan),
  };
}

export function rebaseState(base: ManagerState, mine: ManagerState, theirs: ManagerState): ManagerState {
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  const byId = (item: { readonly id: string }): string => item.id;
  const had = new Set([...base.prepared, ...base.entries].map(byId));
  const sids = new Set(theirs.prepared.map((item) => item.sid));
  const rounds = new Set(theirs.entries.flatMap((item) => (item.deleted ? [] : [entryRound(item)])));
  // 두 기기에서 같은 장학금을 따로 담았으면 하나만 남긴다
  const prepared = mine.prepared.filter((item) => had.has(item.id) || !sids.has(item.sid));
  const entries = mine.entries.filter((item) => had.has(item.id) || !item.ref || !rounds.has(entryRound(item)));
  // 개수 제한과 맞물린 칸 정리는 저장된 값을 읽을 때와 같은 규칙을 쓴다
  return parseManagerState({
    profile: rebaseProfile(base.profile, mine.profile, theirs.profile),
    cats: rebaseList(base.cats, mine.cats, theirs.cats, byId),
    custom: rebaseList(base.custom, mine.custom, theirs.custom, byId),
    prepared: rebaseList(base.prepared, prepared, theirs.prepared, byId),
    received: rebaseTexts(base.received, mine.received, theirs.received),
    entries: rebaseList(base.entries, entries, theirs.entries, byId),
  });
}
