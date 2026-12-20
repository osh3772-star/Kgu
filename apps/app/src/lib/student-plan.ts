/**
 * 내 대학생활(/my)에서 쓰는 학생의 계획: 들은 학점, 스펙, 남은 필수과목, 다 한 일.
 * 전공·학년·지원구간처럼 장학닷컴이 이미 받는 정보는 ManagerProfile에 그대로 두고, 여기에는 없는 것만 둔다.
 * ManagerProfile 안에 들어 있어서 로그인 전에는 이 브라우저에, 로그인하면 내 계정에 같이 저장된다.
 */

export type SemesterLoad = 15 | 18 | 21;

export type StudentPlan = {
  /** 질문에 끝까지 답했다 */
  readonly answered: boolean;
  /** 지금까지 들은 학점(0~200). 아직 모르면 null */
  readonly earned: number | null;
  /** 들은 학점을 학년으로 어림했다 */
  readonly guessed: boolean;
  /** 한 학기에 들을 학점 */
  readonly load: SemesterLoad;
  /** 고른 스펙의 열쇠(content/zip.ts의 SPECS). 자격증·어학·알바는 ManagerProfile에 둔다 */
  readonly specs: readonly string[];
  /** 학생이 직접 적은 남은 필수과목 */
  readonly required: readonly string[];
  /** 다 했다고 표시한 할 일 id */
  readonly done: readonly string[];
};

export const LOADS: readonly SemesterLoad[] = [15, 18, 21];
export const EARNED_MAX = 200;
export const REQUIRED_MAX = 30;
export const REQUIRED_NAME_MAX = 40;
const DONE_MAX = 200;
const SPECS_MAX = 20;

export const DEFAULT_PLAN: StudentPlan = {
  answered: false,
  earned: null,
  guessed: false,
  load: 18,
  specs: [],
  required: [],
  done: [],
};

function texts(raw: unknown, maxLength: number, maxCount: number): string[] {
  if (!Array.isArray(raw)) return [];
  const cleaned = raw.flatMap((item) => (typeof item === "string" ? [item.trim().slice(0, maxLength)] : []));
  return [...new Set(cleaned.filter(Boolean))].slice(0, maxCount);
}

/** 저장된 값을 읽을 때 형식을 다시 검사한다. 모르는 값은 버린다. */
export function parsePlan(raw: unknown): StudentPlan {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return DEFAULT_PLAN;
  const record = raw as Record<string, unknown>;
  const earned = record["earned"];
  const load = LOADS.find((value) => value === record["load"]);
  return {
    answered: record["answered"] === true,
    earned:
      typeof earned === "number" && Number.isInteger(earned) && earned >= 0 && earned <= EARNED_MAX ? earned : null,
    guessed: record["guessed"] === true,
    load: load ?? DEFAULT_PLAN.load,
    specs: texts(record["specs"], 20, SPECS_MAX),
    required: texts(record["required"], REQUIRED_NAME_MAX, REQUIRED_MAX),
    done: texts(record["done"], 120, DONE_MAX),
  };
}

/** 계정 값을 우선하고, 비어 있는 것만 이 브라우저 값으로 채운다. 목록은 합친다. */
export function mergePlans(remote: StudentPlan, local: StudentPlan): StudentPlan {
  const useLocalEarned = remote.earned === null || (remote.guessed && local.earned !== null && !local.guessed);
  return {
    answered: remote.answered || local.answered,
    earned: useLocalEarned ? local.earned : remote.earned,
    guessed: useLocalEarned ? local.guessed : remote.guessed,
    load: remote.answered ? remote.load : local.load,
    specs: [...new Set([...remote.specs, ...local.specs])].slice(0, SPECS_MAX),
    required: [...new Set([...remote.required, ...local.required])].slice(0, REQUIRED_MAX),
    done: [...new Set([...remote.done, ...local.done])].slice(0, DONE_MAX),
  };
}
