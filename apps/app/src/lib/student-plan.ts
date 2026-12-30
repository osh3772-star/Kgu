import {
  CAREER_AVAILABILITIES,
  JOB_CATEGORIES,
  JOB_EMPLOYMENT_TYPES,
  JOB_REGIONS,
  parseTimetables,
  type CareerAvailability,
  type JobCategory,
  type JobEmploymentType,
  type JobRegion,
  type Timetable,
} from "@kgu/shared";

/**
 * 내 대학생활(/my) 및 인턴·취업(/jobs)에서 쓰는 학생의 계획:
 * 들은 학점, 스펙, 남은 필수과목, 다 한 일, 커리어 희망 조건, 저장/지원 공고, 학기별 시간표(/timetable).
 * ManagerProfile 안에 들어 있어서 로그인 전에는 이 브라우저에, 로그인하면 내 계정에 같이 저장된다.
 */

export type SemesterLoad = 15 | 18 | 21;

export type SavedJobStage = "saved" | "preparing" | "applied" | "interview";

export const SAVED_JOB_STAGES: readonly SavedJobStage[] = [
  "saved",
  "preparing",
  "applied",
  "interview",
];

export type CareerPlan = {
  readonly targetRoles: readonly JobCategory[];
  readonly employmentTypes: readonly JobEmploymentType[];
  readonly preferredRegions: readonly JobRegion[];
  readonly skills: readonly string[];
  readonly availability: CareerAvailability | null;
  readonly bio: string;
  /** 인턴·취업 AI 추천 외부 전송 고지 확인 여부 */
  readonly aiConsent: boolean;
  /** 동의·철회 시각(ISO). 기기 간 병합 시 최신 선택이 이기도록 쓴다 */
  readonly aiConsentUpdatedAt: string | null;
};

export type SavedJob = {
  readonly id: string;
  readonly company: string;
  readonly title: string;
  readonly sourceUrl: string;
  /** YYYY-MM-DD(KST) 또는 null */
  readonly deadline: string | null;
  readonly stage: SavedJobStage;
  readonly savedAt: string;
};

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
  /** 공식 교육과정(학부필수·전공필수·지정 전공선택·필수교양·핵심교양)에서 이미 이수한 과목 이름 */
  readonly takenCourses: readonly string[];
  /** 공통 졸업요건·졸업인증제 체크 항목 id, 직접 체크한 핵심교양 영역(core:…) */
  readonly gradChecksDone: readonly string[];
  /** 다 했다고 표시한 할 일 id */
  readonly done: readonly string[];
  /** 인턴·취업 희망 조건 및 기술 태그 */
  readonly career: CareerPlan;
  /** 관심 저장 및 지원 현황을 관리 중인 공고 */
  readonly savedJobs: readonly SavedJob[];
  /** 학기별 시간표. 캡처 이미지는 저장하지 않고 강의명·강의실·요일·시각·학기 기간만 둔다 */
  readonly timetables: readonly Timetable[];
  /** 시간표에 있지만 학생이 "들은 과목"에서 뺀 과목(F·수강 취소 등). "2026-1:재무관리" 꼴이라 다른 학기에 다시 들으면 또 묻는다 */
  readonly heardSkipped: readonly string[];
  /** 시간표 캡처를 외부 AI로 보내는 데 동의했는지 */
  readonly timetableAiConsent: boolean;
};

export const LOADS: readonly SemesterLoad[] = [15, 18, 21];
/** 희망 조건을 몇 개까지 고르는지. 내 정보와 인턴·취업이 같은 수를 쓴다 */
export const TARGET_ROLES_MAX = 3;
export const EMPLOYMENT_TYPES_MAX = 5;
export const PREFERRED_REGIONS_MAX = 5;

/** 고르거나 뺀다. 다 골랐으면 그대로 둔다 */
export function togglePick<T extends string>(list: readonly T[], value: T, max: number): T[] {
  if (list.includes(value)) return list.filter((item) => item !== value);
  return list.length >= max ? [...list] : [...list, value];
}

export const EARNED_MAX = 200;
export const REQUIRED_MAX = 30;
export const REQUIRED_NAME_MAX = 40;
export const TAKEN_COURSES_MAX = 60;
export const GRAD_CHECKS_MAX = 30;
export const SKILLS_MAX = 20;
export const SKILL_NAME_MAX = 40;
export const CAREER_BIO_MAX = 300;
export const SAVED_JOBS_MAX = 50;
const HEARD_SKIPPED_MAX = 100;
const DONE_MAX = 200;
const SPECS_MAX = 20;

export const DEFAULT_CAREER_PLAN: CareerPlan = {
  targetRoles: [],
  employmentTypes: [],
  preferredRegions: [],
  skills: [],
  availability: null,
  bio: "",
  aiConsent: false,
  aiConsentUpdatedAt: null,
};

export const DEFAULT_PLAN: StudentPlan = {
  answered: false,
  earned: null,
  guessed: false,
  load: 18,
  specs: [],
  required: [],
  takenCourses: [],
  gradChecksDone: [],
  done: [],
  career: DEFAULT_CAREER_PLAN,
  savedJobs: [],
  timetables: [],
  heardSkipped: [],
  timetableAiConsent: false,
};

function texts(raw: unknown, maxLength: number, maxCount: number): string[] {
  if (!Array.isArray(raw)) return [];
  const cleaned = raw.flatMap((item) => (typeof item === "string" ? [item.trim().slice(0, maxLength)] : []));
  return [...new Set(cleaned.filter(Boolean))].slice(0, maxCount);
}

function pickEnumList<T extends string>(raw: unknown, allowed: readonly T[], maxCount: number): T[] {
  if (!Array.isArray(raw)) return [];
  const allowedSet = new Set<string>(allowed);
  const out: T[] = [];
  for (const item of raw) {
    if (typeof item === "string" && allowedSet.has(item) && !out.includes(item as T)) {
      out.push(item as T);
      if (out.length >= maxCount) break;
    }
  }
  return out;
}

function parseCareerPlan(raw: unknown): CareerPlan {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return DEFAULT_CAREER_PLAN;
  const record = raw as Record<string, unknown>;
  const availabilityRaw = record["availability"];
  const availability =
    typeof availabilityRaw === "string" &&
    (CAREER_AVAILABILITIES as readonly string[]).includes(availabilityRaw)
      ? (availabilityRaw as CareerAvailability)
      : null;
  const bio = typeof record["bio"] === "string" ? record["bio"].trim().slice(0, CAREER_BIO_MAX) : "";
  const updatedRaw = record["aiConsentUpdatedAt"];
  const aiConsentUpdatedAt =
    typeof updatedRaw === "string" && !Number.isNaN(Date.parse(updatedRaw))
      ? updatedRaw.trim().slice(0, 40)
      : null;
  return {
    targetRoles: pickEnumList(record["targetRoles"], JOB_CATEGORIES, TARGET_ROLES_MAX),
    employmentTypes: pickEnumList(record["employmentTypes"], JOB_EMPLOYMENT_TYPES, EMPLOYMENT_TYPES_MAX),
    preferredRegions: pickEnumList(record["preferredRegions"], JOB_REGIONS, PREFERRED_REGIONS_MAX),
    skills: texts(record["skills"], SKILL_NAME_MAX, SKILLS_MAX),
    availability,
    bio,
    aiConsent: record["aiConsent"] === true,
    aiConsentUpdatedAt,
  };
}

function parseSavedJobs(raw: unknown): SavedJob[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SavedJob[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const id = typeof record["id"] === "string" ? record["id"].trim().slice(0, 160) : "";
    const company = typeof record["company"] === "string" ? record["company"].trim().slice(0, 120) : "";
    const title = typeof record["title"] === "string" ? record["title"].trim().slice(0, 200) : "";
    const sourceUrl = typeof record["sourceUrl"] === "string" ? record["sourceUrl"].trim().slice(0, 500) : "";
    if (!id || !company || !title || !/^https?:\/\/[^\s]+$/i.test(sourceUrl) || seen.has(id)) continue;
    const stageRaw = record["stage"];
    const stage =
      typeof stageRaw === "string" && (SAVED_JOB_STAGES as readonly string[]).includes(stageRaw)
        ? (stageRaw as SavedJobStage)
        : "saved";
    const deadlineRaw = record["deadline"];
    const deadline =
      typeof deadlineRaw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(deadlineRaw)
        ? deadlineRaw
        : null;
    const savedAt =
      typeof record["savedAt"] === "string" && record["savedAt"].trim()
        ? record["savedAt"].trim().slice(0, 40)
        : new Date(0).toISOString();
    seen.add(id);
    out.push({ id, company, title, sourceUrl, deadline, stage, savedAt });
    if (out.length >= SAVED_JOBS_MAX) break;
  }
  return out;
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
    takenCourses: texts(record["takenCourses"], REQUIRED_NAME_MAX, TAKEN_COURSES_MAX),
    gradChecksDone: texts(record["gradChecksDone"], 40, GRAD_CHECKS_MAX),
    done: texts(record["done"], 120, DONE_MAX),
    career: parseCareerPlan(record["career"]),
    savedJobs: parseSavedJobs(record["savedJobs"]),
    timetables: parseTimetables(record["timetables"]),
    heardSkipped: texts(record["heardSkipped"], 60, HEARD_SKIPPED_MAX),
    timetableAiConsent: record["timetableAiConsent"] === true,
  };
}

function mergeSavedJobs(remote: readonly SavedJob[], local: readonly SavedJob[]): SavedJob[] {
  const map = new Map<string, SavedJob>();
  for (const item of remote) map.set(item.id, item);
  for (const item of local) {
    if (!map.has(item.id)) map.set(item.id, item);
  }
  return [...map.values()].slice(0, SAVED_JOBS_MAX);
}

/** 계정 값을 우선하고, 비어 있는 것만 이 브라우저 값으로 채운다. 목록은 합친다. */
export function mergePlans(remote: StudentPlan, local: StudentPlan): StudentPlan {
  const useLocalEarned = remote.earned === null || (remote.guessed && local.earned !== null && !local.guessed);
  const rc = remote.career;
  const lc = local.career;
  const rTs = rc.aiConsentUpdatedAt ? Date.parse(rc.aiConsentUpdatedAt) : 0;
  const lTs = lc.aiConsentUpdatedAt ? Date.parse(lc.aiConsentUpdatedAt) : 0;
  const useLocalConsent = lTs > rTs || (lTs === rTs && lTs === 0 && lc.aiConsent && !rc.aiConsent);
  const aiConsent = useLocalConsent ? lc.aiConsent : rc.aiConsent;
  const aiConsentUpdatedAt = useLocalConsent
    ? lc.aiConsentUpdatedAt
    : rc.aiConsentUpdatedAt;
  return {
    answered: remote.answered || local.answered,
    earned: useLocalEarned ? local.earned : remote.earned,
    guessed: useLocalEarned ? local.guessed : remote.guessed,
    load: remote.answered ? remote.load : local.load,
    specs: [...new Set([...remote.specs, ...local.specs])].slice(0, SPECS_MAX),
    required: [...new Set([...remote.required, ...local.required])].slice(0, REQUIRED_MAX),
    takenCourses: [...new Set([...remote.takenCourses, ...local.takenCourses])].slice(0, TAKEN_COURSES_MAX),
    gradChecksDone: [...new Set([...remote.gradChecksDone, ...local.gradChecksDone])].slice(0, GRAD_CHECKS_MAX),
    done: [...new Set([...remote.done, ...local.done])].slice(0, DONE_MAX),
    career: {
      targetRoles: [...new Set([...rc.targetRoles, ...lc.targetRoles])].slice(0, TARGET_ROLES_MAX),
      employmentTypes: [...new Set([...rc.employmentTypes, ...lc.employmentTypes])].slice(0, EMPLOYMENT_TYPES_MAX),
      preferredRegions: [...new Set([...rc.preferredRegions, ...lc.preferredRegions])].slice(0, PREFERRED_REGIONS_MAX),
      skills: [...new Set([...rc.skills, ...lc.skills])].slice(0, SKILLS_MAX),
      availability: rc.availability ?? lc.availability,
      bio: rc.bio || lc.bio,
      aiConsent,
      aiConsentUpdatedAt,
    },
    savedJobs: mergeSavedJobs(remote.savedJobs, local.savedJobs),
    // 같은 학기가 둘 다 있으면 앞에 둔 계정 것이 남는다
    timetables: parseTimetables([...remote.timetables, ...local.timetables]),
    heardSkipped: [...new Set([...remote.heardSkipped, ...local.heardSkipped])].slice(0, HEARD_SKIPPED_MAX),
    timetableAiConsent: remote.timetableAiConsent || local.timetableAiConsent,
  };
}
