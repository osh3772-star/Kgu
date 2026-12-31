import {
  aiJobRecommendationSchema,
  careerProfileSchema,
  JOB_RECOMMEND_STREAM_TYPE,
  jobPostingSchema,
  jobRecommendStreamEventSchema,
  JOBS_PAGE_COUNT,
  jobSourcesMetaSchema,
  uniqueJobPostings,
  type AiJobRecommendation,
  type AiJobRecommendRequest,
  type CareerProfile,
  type CareerSpecKey,
  type JobLimitGroup,
  type JobPosting,
  type JobRecommendStage,
  type JobSourcesMeta,
} from "@kgu/shared";

import { getDemoJobPostings } from "../content/job-catalog.ts";
import { findCertificate } from "./certificates.ts";
import type { ManagerProfile } from "./manager-engine.ts";
import { activeCerts, activeLangs, CONTEST_POINTS, man, MIRAE_TYPE1_HREF, MIRAE_TYPE2_HREF } from "./mirae-jobkki.ts";
import { secondMajorOf } from "./profile-rules.ts";

/**
 * 인턴·취업 공고 피드 조회 & 비식별 AI 추천 클라이언트.
 *
 * 보안 원칙(AGENTS.md 5장):
 * - 이름(realName)·학번(studentId)·연락처(phone)·캠퍼스(campus)·소득분위·취약계층 플래그는
 *   buildCareerProfilePayload에서 절대 읽지 않는다.
 * - 경험 메모(bio)에 실수로 적은 이메일·전화번호 패턴은 전송 전 자동 마스킹한다.
 */

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_PATTERN = /\b01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}\b/g;

export function sanitizeCareerBio(raw: string): string {
  return raw
    .replace(EMAIL_PATTERN, "[이메일 제외]")
    .replace(PHONE_PATTERN, "[연락처 제외]")
    .trim()
    .slice(0, 300);
}

function readCareerSpecs(profile: ManagerProfile): CareerSpecKey[] {
  const specs: CareerSpecKey[] = [];
  if (profile.hasCert) specs.push("cert");
  if (profile.hasLang) specs.push("lang");
  for (const key of ["folio", "award", "intern"] as const) {
    if (profile.plan.specs.includes(key)) specs.push(key);
  }
  return specs;
}

/**
 * ManagerProfile에서 비식별 커리어 매칭/AI 전송용 객체만 생성한다.
 * 개인 식별자(realName/studentId/phone/campus) 및 소득/취약계층 정보는 구조적으로 포함되지 않는다.
 */
export function buildCareerProfilePayload(profile: ManagerProfile): CareerProfile {
  const yearNum = Number(profile.year);
  const year = Number.isInteger(yearNum) && yearNum >= 1 && yearNum <= 6 ? yearNum : null;
  const gpaNum = Number(profile.gpa);
  const gpa =
    profile.gpa.trim() !== "" && Number.isFinite(gpaNum) && gpaNum >= 0 && gpaNum <= 4.5
      ? Math.round(gpaNum * 100) / 100
      : null;

  const candidate = {
    major: profile.major.trim().slice(0, 80),
    major2: secondMajorOf(profile).slice(0, 80),
    field: profile.field.trim().slice(0, 40),
    year,
    status: profile.status,
    gpa,
    gpaMax: profile.gpaMax,
    certs: activeCerts(profile).map((c) => c.trim().slice(0, 80)).filter(Boolean).slice(0, 30),
    langScores: activeLangs(profile)
      .map((entry) => ({
        test: entry.test.trim().slice(0, 40),
        score: entry.score.trim().slice(0, 40),
      }))
      .filter((entry) => entry.test && entry.score)
      .slice(0, 10),
    specs: readCareerSpecs(profile),
    targetRoles: [...profile.plan.career.targetRoles],
    employmentTypes: [...profile.plan.career.employmentTypes],
    preferredRegions: [...profile.plan.career.preferredRegions],
    skills: profile.plan.career.skills.map((s) => s.trim().slice(0, 40)).filter(Boolean).slice(0, 20),
    availability: profile.plan.career.availability,
    bio: sanitizeCareerBio(profile.plan.career.bio),
  };

  return careerProfileSchema.parse(candidate);
}

/**
 * 장애인·보훈처럼 정해진 사람만 뽑는 공고에 이 학생이 드는지. 목록 순서를 정할 때 화면 안에서만 쓴다.
 * 민감한 정보라 buildCareerProfilePayload에는 넣지 않고, 서버와 AI로도 보내지 않는다.
 */
export function jobLimitGroups(profile: ManagerProfile): JobLimitGroup[] {
  return (["disabled", "veteran", "basic", "singleParent"] as const).filter(
    (key) => profile[key] || (key === "basic" && (profile.nearPoor || profile.bracket === "0")),
  );
}

export type JobsFeedResult = {
  readonly mode: "live" | "demo";
  readonly jobs: readonly JobPosting[];
  readonly sources: JobSourcesMeta | null;
  readonly error?: string;
};

const EMPTY_SOURCES: JobSourcesMeta = {
  db: 0,
  alio: { status: "not_configured", count: 0 },
  saramin: { status: "not_configured", count: 0 },
};

type JobsPage = { readonly jobs: readonly JobPosting[]; readonly sources: JobSourcesMeta };

/** GET /api/jobs 한 쪽. 실패하면 화면에 보여 줄 안내 문구를 돌려준다. */
async function fetchJobsPage(
  base: string,
  page: number,
  fetchImpl: typeof fetch,
): Promise<JobsPage | string> {
  try {
    const response = await fetchImpl(`${base}/api/jobs${page > 1 ? `?page=${page}` : ""}`, {
      headers: { accept: "application/json" },
    });
    if (!response.ok) return "지금 공고를 받지 못해서 예시 공고를 보여 드려요.";
    const raw: unknown = await response.json().catch(() => null);
    if (typeof raw !== "object" || raw === null || !("jobs" in raw)) {
      return "지금 공고를 받지 못해서 예시 공고를 보여 드려요.";
    }
    const record = raw as { jobs?: unknown; sources?: unknown };
    const jobs: JobPosting[] = [];
    if (Array.isArray(record.jobs)) {
      for (const item of record.jobs) {
        const parsed = jobPostingSchema.safeParse(item);
        if (parsed.success) jobs.push(parsed.data);
      }
    }
    const parsedSources = jobSourcesMetaSchema.safeParse(record.sources);
    return { jobs, sources: parsedSources.success ? parsedSources.data : EMPTY_SOURCES };
  } catch {
    return "인터넷이 끊겨서 예시 공고를 보여 드려요.";
  }
}

/** 지금까지 받은 쪽(아직이면 undefined, 실패면 안내 문구)을 목록 하나로 합친다. */
function mergeJobsPages(results: readonly (JobsPage | string | undefined)[]): JobsFeedResult {
  const pages = results.filter((result) => typeof result === "object");
  const firstPage = pages[0];
  if (!firstPage) {
    const error = results.find((result) => typeof result === "string");
    return { mode: "demo", jobs: getDemoJobPostings(), sources: null, ...(error ? { error } : {}) };
  }
  const jobs = uniqueJobPostings(pages.flatMap((page) => page.jobs));
  // DB·사람인 건수는 1쪽에만 있고, 잡알리오 건수는 합친 목록에서 센다
  const sources: JobSourcesMeta = {
    ...firstPage.sources,
    alio: {
      ...firstPage.sources.alio,
      count: jobs.filter((job) => job.source === "job_alio").length,
    },
  };
  if (jobs.length === 0) {
    return { mode: "demo", jobs: getDemoJobPostings(), sources };
  }
  return { mode: "live", jobs, sources };
}

/** 이만큼 기다려도 안 온 쪽이 있으면 받은 쪽부터 보여 준다. 보통은 그 전에 다 와서 목록이 한 번만 바뀐다. */
const PARTIAL_AFTER_MS = 1_500;

/**
 * Workers API GET /api/jobs를 쪽마다 함께 불러 합친다. 늦는 쪽이 있으면 onPartial로 받은 쪽부터 알려 주고,
 * 끝내 못 받은 쪽은 빼고 돌려준다.
 * 서버가 미설정이거나 실제 공고가 0건이면 명시적 demo 모드로 DEMO_JOB_POSTINGS를 반환한다
 * (UI에 "예시 체험" 배지 필수 표시).
 */
export async function fetchLiveJobs(
  apiBase: string | undefined,
  fetchImpl: typeof fetch = fetch,
  onPartial: (feed: JobsFeedResult) => void = () => {},
): Promise<JobsFeedResult> {
  const base = apiBase?.trim().replace(/\/+$/, "");
  if (!base) {
    return { mode: "demo", jobs: getDemoJobPostings(), sources: EMPTY_SOURCES };
  }
  const results = new Array<JobsPage | string | undefined>(JOBS_PAGE_COUNT).fill(undefined);
  let late = false;
  const showReceived = () => {
    if (!late || !results.includes(undefined)) return;
    const feed = mergeJobsPages(results);
    if (feed.mode === "live") onPartial(feed);
  };
  const timer = setTimeout(() => {
    late = true;
    showReceived();
  }, PARTIAL_AFTER_MS);
  await Promise.all(
    results.map(async (_, i) => {
      results[i] = await fetchJobsPage(base, i + 1, fetchImpl);
      showReceived();
    }),
  );
  clearTimeout(timer);
  return mergeJobsPages(results);
}

export type AiDailyUsage = {
  readonly used: number;
  readonly limit: number;
};

export type AiJobRecommendResult =
  | {
      readonly ok: true;
      readonly model: string;
      readonly recommendation: AiJobRecommendation;
      readonly demoCandidates: boolean;
      readonly cached: boolean;
      readonly guestTrial?: boolean;
      readonly jobs?: readonly JobPosting[];
      readonly dailyUsage?: AiDailyUsage;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unauthorized"
        | "rate_limited"
        | "daily_limit"
        | "guest_trial_limit"
        | "not_configured"
        | "unavailable";
      readonly message: string;
    };

const sessionJobRecCache = new Map<string, Extract<AiJobRecommendResult, { readonly ok: true }>>();

/**
 * 추천 응답을 읽는다. 서버가 단계를 보내면 오는 대로 onStage로 알리고 마지막 줄을 결과로 쓴다.
 * 단계를 보내지 않는 서버(JSON 하나)면 그대로 읽는다. 결과 줄 없이 끊기면 502로 본다.
 */
async function readRecommendResponse(
  response: Response,
  onStage: (stage: JobRecommendStage) => void,
): Promise<{ readonly status: number; readonly raw: unknown }> {
  if (!response.headers.get("content-type")?.includes(JOB_RECOMMEND_STREAM_TYPE) || !response.body) {
    return { status: response.status, raw: await response.json().catch(() => null) };
  }
  let result: { status: number; raw: unknown } = { status: 502, raw: null };
  const readLine = (line: string) => {
    if (!line.trim()) return;
    let json: unknown = null;
    try {
      json = JSON.parse(line);
    } catch {
      return;
    }
    const event = jobRecommendStreamEventSchema.safeParse(json);
    if (!event.success) return;
    if (event.data.type === "stage") onStage(event.data.stage);
    else result = { status: event.data.status, raw: event.data.body };
  };
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop() ?? "";
    lines.forEach(readLine);
    if (done) break;
  }
  readLine(rest);
  return result;
}

export async function requestAiJobRecommendations(
  apiBase: string | undefined,
  userJwt: string | null,
  payload: AiJobRecommendRequest,
  fetchImpl: typeof fetch = fetch,
  onStage: (stage: JobRecommendStage) => void = () => {},
): Promise<AiJobRecommendResult> {
  const base = apiBase?.trim().replace(/\/+$/, "");
  if (!base) {
    return {
      ok: false,
      reason: "not_configured",
      message: "지금은 AI 추천을 쓸 수 없어서, 내 조건에 맞는 공고만 골라 보여 드려요.",
    };
  }
  const token = userJwt?.trim() ?? "";
  const cacheKey = `${token ? "user" : "guest"}:${JSON.stringify(payload)}`;
  const hit = sessionJobRecCache.get(cacheKey);
  if (hit) return { ...hit, cached: true };

  try {
    const headers: Record<string, string> = {
      accept: `${JOB_RECOMMEND_STREAM_TYPE}, application/json`,
      "content-type": "application/json",
    };
    if (token) {
      headers["authorization"] = `Bearer ${token}`;
    }
    const response = await fetchImpl(`${base}/api/jobs/recommend`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    const { status, raw } = await readRecommendResponse(response, onStage);
    const serverMsg =
      typeof raw === "object" &&
      raw !== null &&
      "message" in raw &&
      typeof (raw as { message?: unknown }).message === "string"
        ? (raw as { message: string }).message.trim()
        : "";
    const serverError =
      typeof raw === "object" &&
      raw !== null &&
      "error" in raw &&
      typeof (raw as { error?: unknown }).error === "string"
        ? (raw as { error: string }).error.trim()
        : "";
    const serverReason =
      typeof raw === "object" &&
      raw !== null &&
      "reason" in raw &&
      typeof (raw as { reason?: unknown }).reason === "string"
        ? (raw as { reason: string }).reason.trim()
        : "";
    if (status < 200 || status > 299) {
      if (status === 401) {
        return {
          ok: false,
          reason: "unauthorized",
          message: serverMsg || "로그인이 만료됐어요. 다시 로그인해 주세요.",
        };
      }
      if (status === 429) {
        if (serverError === "guest_trial_limit") {
          return {
            ok: false,
            reason: "guest_trial_limit",
            message:
              serverMsg ||
              "비로그인 AI 맞춤 분석 체험(1회)을 모두 썼어요. 로그인하면 하루 20회까지 계속 이용할 수 있어요.",
          };
        }
        if (serverError === "daily_user_limit") {
          return {
            ok: false,
            reason: "daily_limit",
            message:
              serverMsg ||
              "오늘 AI 맞춤 분석 횟수(20회)를 모두 썼어요. 밤 12시(자정)가 지나면 다시 쓸 수 있어요. 아래 조건별 추천 공고는 제한 없이 볼 수 있어요.",
          };
        }
        if (serverError === "daily_global_limit") {
          return {
            ok: false,
            reason: "daily_limit",
            message:
              serverMsg ||
              "오늘 전체 AI 분석 한도에 도달했어요. 밤 12시(자정)가 지나면 다시 이용할 수 있어요.",
          };
        }
        return {
          ok: false,
          reason: "rate_limited",
          message: serverMsg || "요청이 많았어요. 잠시 뒤 다시 시도해 주세요.",
        };
      }
      if (status === 503) {
        return {
          ok: false,
          reason: "not_configured",
          message: serverMsg || "AI 추천 기능이 아직 준비되지 않았어요.",
        };
      }
      const friendlyByReason = serverReason.startsWith("network:")
        ? "AI가 너무 오래 걸려서 멈췄어요. 잠시 뒤 다시 누르거나 아래 추천 공고를 먼저 봐 주세요."
        : serverReason.includes("HTTP 503") || serverReason.includes("HTTP 429") || serverReason.toLowerCase().includes("high demand")
          ? "지금 AI 서버에 요청이 몰려 있어요. 잠시 뒤 다시 눌러 보시거나 아래 조건별 추천 공고를 먼저 확인해 주세요."
          : serverReason.startsWith("auth:")
            ? "AI 서버 설정을 확인하고 있어요. 아래 조건별 추천 공고를 먼저 확인해 주세요."
            : "";
      return {
        ok: false,
        reason: "unavailable",
        message:
          friendlyByReason ||
          serverMsg ||
          "AI 맞춤 분석을 만들지 못했어요. 아래 조건별 추천 공고를 먼저 확인해 주세요.",
      };
    }

    if (
      typeof raw !== "object" ||
      raw === null ||
      (raw as { status?: unknown }).status !== "ok"
    ) {
      return {
        ok: false,
        reason: "unavailable",
        message: "AI의 답을 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.",
      };
    }
    const recRecord = raw as {
      model?: unknown;
      recommendation?: unknown;
      demoCandidates?: unknown;
      cached?: unknown;
      guestTrial?: unknown;
      jobs?: unknown;
      dailyUsage?: unknown;
    };
    const parsedRec = aiJobRecommendationSchema.safeParse(recRecord.recommendation);
    if (!parsedRec.success) {
      return {
        ok: false,
        reason: "unavailable",
        message: "AI 추천 형식이 올바르지 않아요.",
      };
    }
    const returnedJobs: JobPosting[] = [];
    if (Array.isArray(recRecord.jobs)) {
      for (const item of recRecord.jobs) {
        const parsedJob = jobPostingSchema.safeParse(item);
        if (parsedJob.success) returnedJobs.push(parsedJob.data);
      }
    }
    let dailyUsage: AiDailyUsage | undefined;
    if (typeof recRecord.dailyUsage === "object" && recRecord.dailyUsage !== null) {
      const u = recRecord.dailyUsage as { used?: unknown; limit?: unknown };
      if (
        typeof u.used === "number" &&
        Number.isFinite(u.used) &&
        typeof u.limit === "number" &&
        Number.isFinite(u.limit) &&
        u.limit > 0
      ) {
        dailyUsage = { used: u.used, limit: u.limit };
      }
    }
    const success: Extract<AiJobRecommendResult, { readonly ok: true }> = {
      ok: true,
      model: typeof recRecord.model === "string" ? recRecord.model : "solar-mini-4-5",
      recommendation: parsedRec.data,
      demoCandidates: recRecord.demoCandidates === true,
      cached: recRecord.cached === true,
      ...(recRecord.guestTrial === true ? { guestTrial: true } : {}),
      ...(returnedJobs.length > 0 ? { jobs: returnedJobs } : {}),
      ...(dailyUsage ? { dailyUsage } : {}),
    };
    sessionJobRecCache.set(cacheKey, success);
    return success;
  } catch {
    return {
      ok: false,
      reason: "unavailable",
      message: "인터넷이 끊겨서 추천을 받지 못했어요. 연결한 뒤 다시 눌러 주세요.",
    };
  }
}

export type MiraeBenefitLink = {
  readonly label: string;
  readonly detail: string;
  readonly href: string;
};

const LANG_KEYWORD = /(토익|toeic|토스|토익스피킹|오픽|opic|teps|텝스|ielts|jlpt|hsk|어학)/i;

/** 기술 이름과 그 기술을 증명하는 목록표 자격증. 이름이 분명히 이어지는 것만 둔다 */
const SKILL_CERTIFICATES: readonly (readonly [RegExp, string])[] = [
  [/^sql/i, "SQLD"],
  [/^(excel|엑셀)/i, "컴퓨터활용능력 1급"],
  [/^데이터\s*분석/, "ADsP"],
  [/^(linux|리눅스)/i, "리눅스 마스터 2급"],
  [/^(photoshop|포토샵)/i, "GTQ 1급"],
  [/^(illustrator|일러스트)/i, "GTQ i 1급"],
  [/^erp$/i, "ERP회계정보관리사 1급"],
  [/^전산회계$/, "전산회계 1급"],
  [/^한국사능력검정$/, "한국사능력검정시험 1급"],
];

/**
 * AI가 추천하거나 부족 스펙으로 뜬 자격증·어학·기술을 경기대 미래잡끼 유형Ⅰ 장학금과 잇는다.
 * SQL처럼 기술 이름이면 그 기술의 자격증(SQLD)으로, 공모전 수상은 KGU+ 포인트(유형Ⅱ)로 이어 준다.
 */
export function findMiraeJobkkiBenefitForItem(label: string, profile?: ManagerProfile): MiraeBenefitLink | null {
  const text = label.trim();
  const direct = findCertificate(text);
  const cert = direct ?? findCertificate(SKILL_CERTIFICATES.find(([pattern]) => pattern.test(text))?.[1] ?? "");
  if (cert) {
    // 이미 딴 자격증을 "따면 30만원"이라고 하지 않는다
    if (profile && activeCerts(profile).some((mine) => findCertificate(mine)?.label === cert.label)) return null;
    return {
      label: `${direct ? "" : `${cert.label} 따면 `}미래잡끼 유형Ⅰ ${cert.grade}등급 · ${man(cert.amount)}`,
      detail: `${cert.label} 취득 시 신청 가능(입학 후 취득·예산 내 선착순)`,
      href: MIRAE_TYPE1_HREF,
    };
  }
  if (LANG_KEYWORD.test(text)) {
    return {
      label: "미래잡끼 유형Ⅰ 어학 장학금 최대 60만원",
      detail: "학번·계열별 등급 기준 충족 시 장학금 신청 가능",
      href: MIRAE_TYPE1_HREF,
    };
  }
  if (/공모전|수상/.test(text)) {
    return {
      label: `수상하면 KGU+ 포인트 ${CONTEST_POINTS}점`,
      detail: "포인트를 모으면 미래잡끼 유형Ⅱ 장학금을 받아요",
      href: MIRAE_TYPE2_HREF,
    };
  }
  return null;
}
