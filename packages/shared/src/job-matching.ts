import { judgeLanguage } from "./job-language.ts";
import type { CareerSpecKey, JobRegion } from "./enums.ts";
import { jobLimit, studentLimit, type JobLimitGroup } from "./job-limits.ts";
import type { CareerProfile, JobPosting } from "./jobs.ts";
import { rolesFromMajor } from "./major-roles.ts";

/**
 * 1차 결정론적 인턴·취업 공고 매칭 엔진(0원 · 즉시 계산).
 * 브라우저와 Cloudflare Workers 양쪽에서 같은 기준으로 동작하도록 순수 함수만 둔다.
 */

const KST_OFFSET_MS = 9 * 3_600_000;
const DAY_MS = 86_400_000;

export const CAREER_SPEC_LABEL: Readonly<Record<CareerSpecKey, string>> = {
  cert: "자격증",
  lang: "어학 성적",
  folio: "포트폴리오",
  award: "공모전 수상",
  intern: "인턴 경험",
};

export type JobPhase = "open" | "upcoming" | "closed";

export type EvaluatedJob = {
  readonly job: JobPosting;
  readonly score: number;
  readonly eligible: boolean;
  readonly phase: JobPhase;
  /** 마감까지 남은 일수(KST 날짜 기준). 마감일 미정·상시면 null */
  readonly daysLeft: number | null;
  readonly matched: readonly string[];
  readonly missingSpecs: readonly CareerSpecKey[];
  readonly missingSkills: readonly string[];
  readonly missingCerts: readonly string[];
  readonly checkItems: readonly string[];
  readonly ineligibleReasons: readonly string[];
};

export type SkillImpactItem = {
  readonly key: string;
  readonly label: string;
  readonly kind: "spec" | "skill" | "cert";
  readonly count: number;
};

function kstDateKey(iso: string): string | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);
}

function dayDiffKst(fromIso: string, toIso: string): number | null {
  const from = kstDateKey(fromIso);
  const to = kstDateKey(toIso);
  if (!from || !to) return null;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[\s()_\-·,/]/g, "");
}

const SKILL_ALIASES: Readonly<Record<string, string>> = {
  js: "javascript",
  ts: "typescript",
  py: "python",
  node: "nodejs",
  reactjs: "react",
  nextjs: "nextjs",
  vuejs: "vue",
  "c++": "cpp",
  "c#": "csharp",
  ga: "googleanalytics",
  ga4: "googleanalytics",
  googleanalytics: "googleanalytics",
  포토샵: "photoshop",
  일러스트: "illustrator",
  엑셀: "excel",
  컴활: "컴퓨터활용능력",
  파이썬: "python",
  자바: "java",
  자바스크립트: "javascript",
  타입스크립트: "typescript",
  springboot: "spring",
};

function normalizeSkill(value: string): string {
  const cleaned = value.toLowerCase().replace(/[\s()_\-·,/.]/g, "");
  return SKILL_ALIASES[cleaned] ?? cleaned;
}

function tokenMatchesWithMinLen(a: string, b: string, minSubstrLen = 3): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length < minSubstrLen || b.length < minSubstrLen) return false;
  return a.includes(b) || b.includes(a);
}

function stripMajorSuffix(normalized: string): string {
  let s = normalized.replace(/(학전공|학부|학과|전공|계열)$/, "");
  if (s.length >= 3 && s.endsWith("학")) {
    s = s.slice(0, -1);
  }
  return s;
}

function jobMajorMatches(studentMajor: string, jobMajor: string): boolean {
  if (!studentMajor || !jobMajor) return false;
  if (studentMajor === jobMajor) return true;
  const smStem = stripMajorSuffix(studentMajor);
  const njStem = stripMajorSuffix(jobMajor);
  if (smStem && njStem && smStem === njStem) return true;
  // 단방향 포함만 허용: 학생 전공("경영학부", "회계세무학전공", "응용통계학과")이 공고의 2글자 이상 전공 토큰("경영", "회계", "통계")을 포함할 때만 일치.
  if (njStem.length >= 2 && smStem.includes(njStem)) return true;
  return false;
}

function extractCertGrade(normalized: string): string | null {
  const match = normalized.match(/(\d)급/);
  return match?.[1] ?? null;
}

function certTokenMatches(studentCert: string, requiredCert: string): boolean {
  const reqGrade = extractCertGrade(requiredCert);
  if (reqGrade !== null && extractCertGrade(studentCert) !== reqGrade) {
    return false;
  }
  return tokenMatchesWithMinLen(studentCert, requiredCert, 3);
}

/** 자격증 이름에서 급수와 괄호를 뗀 줄기와 급수. "전산회계 1급/2급" → 전산회계, 1급 */
function certStem(name: string): { readonly stem: string; readonly grade: number | null } {
  const plain = name.replace(/\([^()]*\)/g, " ");
  const grade = /(\d)\s*급/.exec(plain)?.[1];
  return {
    stem: normalizeToken(plain.replace(/[\d,/\s]*\d\s*\+?\s*급/g, " ")),
    grade: grade === undefined ? null : Number(grade),
  };
}

/**
 * 공고 글에 이름이 적힌 내 자격증. 없으면 null.
 * 공고가 "자격증 소지자"를 찾는다고 해서 내 자격증이 맞는 것은 아니다(의사 면허를 찾는 공고에 전산회계가 맞을 수 없다).
 */
function certNamedIn(job: JobPosting, certs: readonly string[]): string | null {
  const text = normalizeToken([...job.requirements, ...job.preferred, job.evidenceQuote].join(" "));
  const named = certs.find((name) => {
    const { stem, grade } = certStem(name);
    const at = stem.length >= 3 ? text.indexOf(stem) : -1;
    if (at < 0) return false;
    const asked = /^(\d)급/.exec(text.slice(at + stem.length))?.[1];
    // 급수가 적혀 있으면 내 급수가 같거나 더 높아야(숫자가 작아야) 한다
    return asked === undefined || (grade !== null && grade <= Number(asked));
  });
  return named ?? null;
}

function normalizeGpaTo45(gpa: number, scale: CareerProfile["gpaMax"]): number {
  if (scale === "4.3") return (gpa / 4.3) * 4.5;
  if (scale === "4.0") return (gpa / 4.0) * 4.5;
  return gpa;
}

function regionMatches(preferred: readonly JobRegion[], jobRegions: readonly JobRegion[]): boolean {
  if (preferred.length === 0 || jobRegions.length === 0) return true;
  if (preferred.includes("nationwide") || jobRegions.includes("nationwide")) return true;
  if (preferred.includes("remote_hybrid") && jobRegions.includes("remote_hybrid")) return true;
  for (const p of preferred) {
    if (jobRegions.includes(p)) return true;
    if (p === "metro_any" && (jobRegions.includes("seoul") || jobRegions.includes("gyeonggi_incheon"))) {
      return true;
    }
    if (
      (p === "seoul" || p === "gyeonggi_incheon") &&
      jobRegions.includes("metro_any")
    ) {
      return true;
    }
  }
  return false;
}

function computePhase(job: JobPosting, nowIso: string): { phase: JobPhase; daysLeft: number | null } {
  const nowMs = Date.parse(nowIso);
  if (Number.isNaN(nowMs)) {
    return { phase: "open", daysLeft: null };
  }
  if (job.startsAt) {
    const startMs = Date.parse(job.startsAt);
    if (!Number.isNaN(startMs) && startMs > nowMs) {
      const daysLeft = job.endsAt ? dayDiffKst(nowIso, job.endsAt) : null;
      return { phase: "upcoming", daysLeft };
    }
  }
  if (job.deadlineType === "fixed" && job.endsAt) {
    const endMs = Date.parse(job.endsAt);
    const daysLeft = dayDiffKst(nowIso, job.endsAt);
    if (!Number.isNaN(endMs) && endMs < nowMs) {
      return { phase: "closed", daysLeft };
    }
    return { phase: "open", daysLeft };
  }
  if (job.endsAt) {
    const endMs = Date.parse(job.endsAt);
    const daysLeft = dayDiffKst(nowIso, job.endsAt);
    if (!Number.isNaN(endMs) && endMs < nowMs) {
      return { phase: "closed", daysLeft };
    }
    return { phase: "open", daysLeft };
  }
  return { phase: "open", daysLeft: null };
}

/** 적합도 100점의 구성. 화면에서 점수 근거로 그대로 보여 주므로, 아래 계산을 바꾸면 같이 고친다. */
export const JOB_SCORE_PARTS: readonly { readonly label: string; readonly max: number }[] = [
  { label: "희망 직무", max: 30 },
  { label: "채용 유형", max: 15 },
  { label: "전공·계열", max: 15 },
  { label: "스펙·자격증·어학·기술", max: 25 },
  { label: "지역·시기", max: 15 },
];

const ROLE_WANTED = "희망 직무 일치";
const ROLE_NEAR_MAJOR = "전공과 가까운 직무";

/**
 * 공고 하나와 학생의 비식별 커리어 프로필을 비교해 적합도(JOB_SCORE_PARTS)와 갭을 계산한다.
 * groups는 장애인·보훈처럼 정해진 사람만 뽑는 공고에 이 학생이 드는지 볼 때만 쓴다. 민감한 정보라 프로필에 넣지 않고 앱 안에서만 넘긴다.
 */
export function evaluateJobForStudent(
  job: JobPosting,
  profile: CareerProfile,
  nowIso: string,
  groups: readonly JobLimitGroup[] = [],
): EvaluatedJob {
  const { phase, daysLeft } = computePhase(job, nowIso);
  const matched: string[] = [];
  const missingSpecs: CareerSpecKey[] = [];
  const missingSkills: string[] = [];
  const missingCerts: string[] = [];
  const checkItems: string[] = [];
  const ineligibleReasons: string[] = [];

  // ── 자격 하드 체크 ─────────────────────────────────────────────────────────
  if (
    profile.status &&
    job.allowedStatuses.length > 0 &&
    !job.allowedStatuses.includes(profile.status)
  ) {
    ineligibleReasons.push(`학적 조건(${job.allowedStatuses.join("·")})과 달라요`);
  }

  const limit = jobLimit(job);
  if (limit && !limit.groups.some((group) => groups.includes(group))) ineligibleReasons.push(limit.reason);

  // 학적을 안 넣었어도 학년이 있으면 다니는 학생으로 본다
  const status = profile.status ?? (profile.year === null ? null : "재학");
  const closedTo = studentLimit(job);
  if (
    (status === "재학" && closedTo.enrolled) ||
    (status === "휴학" && closedTo.onLeave) ||
    (status === "졸업예정" && closedTo.graduating)
  ) {
    ineligibleReasons.push(`${status === "졸업예정" ? "졸업예정자는" : `${status}생은`} 지원할 수 없는 공고예요`);
  } else if (closedTo.enrolled) {
    checkItems.push("재학생을 받지 않는 공고예요. 지원할 수 있는지 확인");
  }

  // 공공기관 공고의 학력 칸. "학력무관"이 하나라도 있으면 보지 않는다
  const education = job.education?.includes("학력무관") ? [] : (job.education ?? []);
  if (education.length > 0 && education.every((level) => /석사|박사/.test(level))) {
    ineligibleReasons.push(`${education.join("·")} 학위가 있어야 지원할 수 있는 공고예요`);
  } else if (education.length > 0 && education.every((level) => /고졸|중졸/.test(level))) {
    checkItems.push("고졸 채용이에요. 대학생도 지원할 수 있는지 확인");
  } else if (education.some((level) => level.startsWith("대졸")) && !education.includes("고졸") && status !== "졸업예정" && (profile.year ?? 4) < 4) {
    checkItems.push("대학을 졸업했거나 곧 졸업하는 사람을 뽑아요. 졸업 시기 확인");
  }

  if (job.minGpa !== null) {
    if (profile.gpa === null) {
      checkItems.push(`최소 평점 ${job.minGpa} 확인 필요`);
    } else {
      const normalized = normalizeGpaTo45(profile.gpa, profile.gpaMax);
      if (normalized + 1e-6 < job.minGpa) {
        ineligibleReasons.push(`최소 평점 기준(${job.minGpa})보다 낮아요`);
      } else {
        matched.push(`평점 ${job.minGpa} 이상`);
      }
    }
  }

  if (job.targetGrades.length > 0) {
    if (profile.year === null) {
      checkItems.push(`대상 학년(${job.targetGrades.join(", ")}학년) 확인 필요`);
    } else if (job.targetGrades.includes(profile.year)) {
      matched.push(`${profile.year}학년 대상`);
    } else {
      checkItems.push(`권장 학년(${job.targetGrades.join(", ")}학년)과 달라요`);
    }
  }

  // ── 1) 희망 직무군 (30점) ─────────────────────────────────────────────────
  let roleScore = 20;
  // 희망 직무를 아직 안 골랐으면 학과와 가까운 직무를 앞에 둔다. 고른 것이 아니므로 만점은 주지 않는다
  const nearRoles = profile.targetRoles.length > 0 ? [] : rolesFromMajor(profile.major);
  if (profile.targetRoles.length > 0 || nearRoles.length > 0) {
    if (job.jobCategories.length === 0 || job.jobCategories.includes("other")) {
      roleScore = 15;
    } else if (job.jobCategories.some((cat) => profile.targetRoles.includes(cat))) {
      roleScore = 30;
      matched.push(ROLE_WANTED);
    } else if (job.jobCategories.some((cat) => nearRoles.includes(cat))) {
      // 가장 가까운 직무를 조금 더 앞에 둔다
      roleScore = job.jobCategories.some((cat) => cat === nearRoles[0]) ? 26 : 23;
      matched.push(ROLE_NEAR_MAJOR);
    } else {
      roleScore = 6;
    }
  }

  // ── 2) 채용 유형 (15점) ───────────────────────────────────────────────────
  let typeScore = 10;
  if (profile.employmentTypes.length > 0) {
    if (profile.employmentTypes.includes(job.employmentType)) {
      typeScore = 15;
      matched.push("희망 채용 유형 일치");
    } else {
      typeScore = 4;
    }
  }

  // ── 3) 전공 · 계열 적합도 (15점) ───────────────────────────────────────────
  let majorScore = 12;
  const studentMajors = [profile.major, profile.major2]
    .map(normalizeToken)
    .filter((value) => value.length > 0);
  if (job.majors.length > 0) {
    if (studentMajors.length === 0) {
      majorScore = 8;
      checkItems.push(`우대 전공(${job.majors.slice(0, 2).join(", ")}) 확인 필요`);
    } else {
      const hit = job.majors.some((jm) => {
        const nj = normalizeToken(jm);
        return studentMajors.some((sm) => jobMajorMatches(sm, nj));
      });
      if (hit) {
        majorScore = 15;
        matched.push("전공 우대·일치");
      } else {
        majorScore = 5;
        checkItems.push(`관련 전공(${job.majors.slice(0, 2).join(", ")}) 우대`);
      }
    }
  } else if (job.fields.length > 0 && profile.field.trim()) {
    const hitField = job.fields.some(
      (f) => normalizeToken(f) === normalizeToken(profile.field),
    );
    if (hitField) {
      majorScore = 15;
      matched.push(`${profile.field} 계열 일치`);
    } else {
      majorScore = 7;
    }
  }

  // ── 4) 스펙 · 자격증 · 어학 · 기술 스택 (25점) ────────────────────────────
  const specSet = new Set<CareerSpecKey>(profile.specs);
  if (profile.certs.length > 0) specSet.add("cert");
  if (profile.langScores.length > 0) specSet.add("lang");

  const certTokens = profile.certs.map(normalizeToken).filter(Boolean);
  const skillSet = new Set(profile.skills.map(normalizeSkill).filter(Boolean));

  let criteriaTotal = 0;
  let criteriaHit = 0;

  for (const spec of job.requiredSpecs) {
    // 자격증 이름까지 적힌 공고는 아래에서 이름으로 맞춘다
    if (spec === "cert" && job.requiredCerts.length > 0) continue;
    criteriaTotal += 1;
    if (spec === "cert" && specSet.has("cert")) {
      const named = certNamedIn(job, profile.certs);
      if (named) {
        criteriaHit += 1;
        matched.push(named);
      } else {
        criteriaHit += 0.3;
        checkItems.push("공고가 찾는 자격증이 내 자격증인지 확인");
      }
    } else if (specSet.has(spec)) {
      criteriaHit += 1;
      matched.push(CAREER_SPEC_LABEL[spec]);
    } else {
      missingSpecs.push(spec);
    }
  }

  for (const cert of job.requiredCerts) {
    criteriaTotal += 1;
    const target = normalizeToken(cert);
    const hasIt = certTokens.some((ct) => certTokenMatches(ct, target));
    if (hasIt) {
      criteriaHit += 1;
      matched.push(cert);
    } else {
      missingCerts.push(cert);
    }
  }

  if (job.requiredLang) {
    criteriaTotal += 1;
    const verdict = judgeLanguage(job.requiredLang, profile.langScores);
    if (verdict?.met) {
      criteriaHit += 1;
      matched.push(`어학 기준(${verdict.need}) 충족`);
    } else if (verdict) {
      if (!missingSpecs.includes("lang")) missingSpecs.push("lang");
      checkItems.push(`어학 기준(${verdict.need})보다 낮아요. 내 점수 ${verdict.mine}`);
    } else if (profile.langScores.length > 0 || specSet.has("lang")) {
      criteriaHit += 0.85;
      checkItems.push(`어학 기준(${job.requiredLang}) 점수 확인 필요`);
    } else {
      if (!missingSpecs.includes("lang")) missingSpecs.push("lang");
      checkItems.push(`어학 조건(${job.requiredLang})`);
    }
  }

  for (const skill of job.preferredSkills) {
    criteriaTotal += 0.6;
    const target = normalizeSkill(skill);
    const hasSkill =
      (target.length > 0 && skillSet.has(target)) ||
      certTokens.some((ct) => (target.length >= 3 ? ct.includes(target) : ct === target));
    if (hasSkill) {
      criteriaHit += 0.6;
      matched.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }

  const specScore =
    criteriaTotal === 0 ? 18 : Math.round((criteriaHit / criteriaTotal) * 25);

  // ── 5) 지역 · 시기 (15점) ─────────────────────────────────────────────────
  let regionScore = 12;
  if (profile.preferredRegions.length > 0 && job.regions.length > 0) {
    if (regionMatches(profile.preferredRegions, job.regions)) {
      regionScore = 15;
      matched.push("희망 근무 지역");
    } else {
      regionScore = 5;
    }
  } else if (profile.preferredRegions.length > 0) {
    regionScore = 10;
  }

  if (
    profile.availability === "semester" &&
    (job.employmentType === "entry_fulltime" || job.employmentType === "intern_hire")
  ) {
    regionScore = Math.max(0, regionScore - 3);
    checkItems.push("학기 병행 가능 여부 확인 필요");
  }

  const rawScore = roleScore + typeScore + majorScore + specScore + regionScore;
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  return {
    job,
    score,
    eligible: ineligibleReasons.length === 0,
    phase,
    daysLeft,
    matched: [...new Set(matched)],
    missingSpecs,
    missingSkills,
    missingCerts,
    checkItems: [...new Set(checkItems)],
    ineligibleReasons,
  };
}

/**
 * 공고 목록을 평가하고 정렬한다:
 * 1) 진행 중/예정 + 자격 충족 → 점수 높은 순 → 마감 임박 순
 * 2) 자격 미충족(진행 중) → 점수 높은 순
 * 3) 마감된 공고 → 맨 뒤
 */
export function rankJobPostings(
  jobs: readonly JobPosting[],
  profile: CareerProfile,
  nowIso: string,
  groups: readonly JobLimitGroup[] = [],
): EvaluatedJob[] {
  const evaluated = jobs.map((job) => evaluateJobForStudent(job, profile, nowIso, groups));
  return evaluated.sort((a, b) => {
    const bucket = (item: EvaluatedJob): number => {
      if (item.phase === "closed") return 2;
      if (!item.eligible) return 1;
      return 0;
    };
    const bucketDiff = bucket(a) - bucket(b);
    if (bucketDiff !== 0) return bucketDiff;
    if (b.score !== a.score) return b.score - a.score;
    const da = a.daysLeft ?? 9999;
    const db = b.daysLeft ?? 9999;
    if (da !== db) return da - db;
    return a.job.title.localeCompare(b.job.title, "ko");
  });
}

/**
 * 하나를 보강하면 가장 많은 공고에 유리해지는 스펙·자격증·기술 랭킹.
 * 내 직무와 가까운 진행 중 공고에서 세고, 거기서 부족한 것이 없으면 전체에서 센다.
 * 처음부터 전체를 세면 간호사 면허를 찾는 공고까지 더해 "자격증을 더하면 135곳"처럼 부풀려진다.
 */
export function computeSkillImpact(
  evaluated: readonly EvaluatedJob[],
  limit = 6,
): SkillImpactItem[] {
  const open = evaluated.filter((item) => item.phase !== "closed" && item.eligible);
  const near = open.filter((item) => item.matched.includes(ROLE_WANTED) || item.matched.includes(ROLE_NEAR_MAJOR));
  const nearImpact = countMissing(near);
  return (nearImpact.length > 0 ? nearImpact : countMissing(open)).slice(0, limit);
}

function countMissing(jobs: readonly EvaluatedJob[]): SkillImpactItem[] {
  const map = new Map<string, SkillImpactItem>();

  const bump = (key: string, label: string, kind: SkillImpactItem["kind"]): void => {
    map.set(key, { key, label, kind, count: (map.get(key)?.count ?? 0) + 1 });
  };

  for (const item of jobs) {
    for (const spec of item.missingSpecs) {
      bump(`spec:${spec}`, CAREER_SPEC_LABEL[spec], "spec");
    }
    for (const cert of item.missingCerts) {
      bump(`cert:${normalizeToken(cert)}`, cert, "cert");
    }
    for (const skill of item.missingSkills) {
      bump(`skill:${normalizeToken(skill)}`, skill, "skill");
    }
  }

  return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ko"));
}
