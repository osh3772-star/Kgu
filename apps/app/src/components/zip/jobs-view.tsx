import {
  computeSkillImpact,
  JOB_SCORE_PARTS,
  jobLimit,
  rankJobPostings,
  rolesFromMajor,
  type AiJobRecommendation,
  type EvaluatedJob,
  type JobCategory,
  type JobEmploymentType,
  type JobPosting,
  type JobRegion,
  type JobSourcesMeta,
} from "@kgu/shared";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { DepartmentPicker } from "@/components/site/department-picker";
import { ExternalLink, NavLink } from "@/components/site/nav-link";
import { Sentences, Units } from "@/components/site/readable-text";
import { TopMenu } from "@/components/site/top-menu";
import { AiProgress } from "@/components/zip/ai-progress";
import { DemoBanner } from "@/components/zip/demo-banner";
import { Sticker, useNow, ZipStyle } from "@/components/zip/parts";
import { DEMO_JOB_AI } from "@/content/demo-job-ai";
import {
  CAREER_AVAILABILITY_OPTIONS,
  DEMO_JOB_POSTINGS,
  JOB_CATEGORY_LABELS,
  JOB_CATEGORY_OPTIONS,
  JOB_EMPLOYMENT_TYPE_LABELS,
  JOB_EMPLOYMENT_TYPE_OPTIONS,
  JOB_REGION_LABELS,
  JOB_REGION_OPTIONS,
  JOB_SOURCE_LABELS,
  COMMON_SKILLS,
  ROLE_SKILL_PRESETS,
  roleOptionsFor,
  SAVED_JOB_STAGE_LABELS,
  SAVED_JOB_STAGE_OPTIONS,
} from "@/content/job-catalog";
import { CAREER_NOTICE_URL, CAREER_SPECS, JOBS_META, ZIP_NAME } from "@/content/zip";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { useScreenTitle } from "@/hooks/use-screen-title";
import { useViewportWidth } from "@/hooks/use-viewport-width";
import { specLabel, specsOf, toggleSpec } from "@/lib/campus";
import { AI_DONE_HOLD_MS, type AiRun } from "@/lib/ai-progress";
import { isDemoCareer, showsDemoJobs } from "@/lib/demo-job-ai";
import {
  buildCareerProfilePayload,
  fetchLiveJobs,
  findMiraeJobkkiBenefitForItem,
  jobLimitGroups,
  requestAiJobRecommendations,
  type AiDailyUsage,
  type JobsFeedResult,
} from "@/lib/jobs-client";
import {
  CAREER_BIO_MAX,
  SKILL_NAME_MAX,
  SKILLS_MAX,
  type CareerPlan,
  type SavedJob,
  type SavedJobStage,
  EMPLOYMENT_TYPES_MAX,
  PREFERRED_REGIONS_MAX,
  TARGET_ROLES_MAX,
  togglePick,
} from "@/lib/student-plan";
import { readAccessToken } from "@/lib/supabase";
import { findLinkedEntry, withMajor } from "@/lib/manager-engine";
import { screenText } from "@/lib/sentences";
import { jobSourceUrl, sourceLinkText } from "@/lib/source-link";
import { useAppHost, useGo } from "@/state/app-host";
import { useManager, type ProfilePatch } from "@/state/manager-store";
import { layout } from "@/theme/tokens";

type ListTab = "matched" | "deadline" | "saved";

/** 한 번에 펼치는 공고 수. 실제 공고가 300건이라 다 그리면 휴대폰에서 끝없이 길어진다 */
const LIST_STEP = 30;

const LOGO = <img src="/zip/logo.webp" width={372} height={107} alt={ZIP_NAME} />;

function ddayText(entry: EvaluatedJob): string {
  if (entry.phase === "closed") return "마감";
  if (entry.daysLeft === null) {
    return entry.job.deadlineType === "until_filled" ? "채용 시 마감" : "상시";
  }
  if (entry.daysLeft === 0) return "오늘 마감";
  if (entry.daysLeft < 0) return "마감";
  return `${entry.daysLeft}일 남음`;
}

/** AI가 준 항목을 소제목 아래 한 줄에 하나씩 보여 준다. 이어 붙이면 휴대폰에서 한 덩어리로 뭉친다 */
function AiNotes({
  title,
  tone,
  items,
  folded = false,
}: {
  readonly title: string;
  readonly tone: "ok" | "check" | "tip";
  readonly items: readonly string[];
  /** 접어 두고 누르면 펼친다 */
  readonly folded?: boolean;
}) {
  if (items.length === 0) return null;
  const list = (
    <ul>
      {items.map((item, index) => (
        <li key={index}>{screenText(item)}</li>
      ))}
    </ul>
  );
  return (
    <div className={`z-jai-notes z-n-${tone}`}>
      {folded ? (
        <details>
          <summary>
            {title} {items.length}개
          </summary>
          {list}
        </details>
      ) : (
        <>
          <h4>{title}</h4>
          {list}
        </>
      )}
    </div>
  );
}

function deadlineDateOnly(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * 인턴·취업 AI 추천 전용 워크스페이스(/jobs).
 * - 세팅 전에도 무장벽으로 진입해 30초 입력 → 1차 규칙 추천(비로그인 즉시) → 2차 Gemini AI 추천(로그인).
 * - 이름·학번·연락처·캠퍼스·소득정보는 외부 AI로 절대 전송하지 않는다.
 */
const GUEST_TRIAL_STORAGE_KEY = "kgu_jobs_guest_trial_date_v1";

function kstTodayKey(): string {
  return new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
}

function readGuestTrialUsedToday(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(GUEST_TRIAL_STORAGE_KEY) === kstTodayKey();
  } catch {
    return false;
  }
}

function markGuestTrialUsedToday(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GUEST_TRIAL_STORAGE_KEY, kstTodayKey());
  } catch {
    // 저장 불가 환경은 서버 일일 한도로 방어한다.
  }
}

/** 모델 이름을 학생이 알아볼 만큼만 줄인다: "solar-mini-4-5" → "Solar" */
function aiName(model: string): string {
  return /^solar/i.test(model) ? "Solar" : model;
}

const NO_JOBS: readonly JobPosting[] = [];

export function JobsView() {
  const manager = useManager();
  const { ready, signedIn, state, files, setProfile, addEntry, notify, toast, isDemoPreset, clearDemoStudent } = manager;
  const go = useGo();
  const inApp = useAppHost() !== null;
  const { profile } = state;
  const { career, savedJobs } = profile.plan;
  const now = useNow();
  const width = useViewportWidth();
  const apiBase = process.env.EXPO_PUBLIC_API_URL?.trim();

  const [liveMode, setLiveMode] = useState<"live" | "demo">("demo");
  const [feedLoading, setFeedLoading] = useState(true);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [feedTry, setFeedTry] = useState(0);
  const [liveSources, setLiveSources] = useState<JobSourcesMeta | null>(null);
  const [liveJobs, setLiveJobs] = useState<readonly JobPosting[]>(DEMO_JOB_POSTINGS);

  // 이미 내 정보로 알고 있으면 조건 칸은 접고 요약만 보여 준다(다시 넣게 하지 않는다)
  const [profileOpenChoice, setProfileOpenChoice] = useState<boolean | null>(null);
  const [initializedFold, setInitializedFold] = useState(false);
  const [skillInput, setSkillInput] = useState("");
  const [majorDraft, setMajorDraft] = useState("");
  /** 여기서 전공·학년을 고르기 시작했다. 한 글자만 적어도 "내 정보에서 가져왔어요"로 바뀌면 더 적을 수 없다 */
  const [pickingBasics, setPickingBasics] = useState(false);

  const [listTab, setListTab] = useState<ListTab>("matched");
  const [typeFilter, setTypeFilter] = useState<JobEmploymentType | "all">("all");
  const [searchText, setSearchText] = useState("");
  const [shownCount, setShownCount] = useState(LIST_STEP);
  const [selectedJob, setSelectedJob] = useState<EvaluatedJob | null>(null);

  /** 지금 도는 AI 분석. 없으면 null */
  const [aiRun, setAiRun] = useState<AiRun | null>(null);
  const aiLoading = aiRun !== null;
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiModel, setAiModel] = useState<string | null>(null);
  const [aiCached, setAiCached] = useState(false);
  const [aiDemo, setAiDemo] = useState(false);
  const [aiRec, setAiRec] = useState<AiJobRecommendation | null>(null);
  const [aiJobs, setAiJobs] = useState<readonly JobPosting[]>([]);
  const [aiDailyUsage, setAiDailyUsage] = useState<AiDailyUsage | null>(null);
  const [aiDailyExhausted, setAiDailyExhausted] = useState(false);
  const [guestTrialUsed, setGuestTrialUsed] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);

  /** 방금 띄운 캘린더 알림 문구. 이 알림에만 '캘린더 보기'를 붙인다 */
  const [calendarToast, setCalendarToast] = useState("");

  const modalCloseRef = useRef<HTMLButtonElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  useScreenTitle(JOBS_META.title, { full: true });
  useFocusTitleOnNavigate("screen-title-jobs");

  useEffect(() => {
    if (!ready || initializedFold) return;
    setInitializedFold(true);
    setMajorDraft(profile.major);
    setConsentChecked(career.aiConsent);
    setGuestTrialUsed(readGuestTrialUsedToday());
  }, [ready, initializedFold, profile.major, career.aiConsent]);

  useEffect(() => {
    let cancelled = false;
    setFeedLoading(true);
    const show = (result: JobsFeedResult) => {
      if (cancelled) return;
      setLiveMode(result.mode);
      setLiveJobs(result.jobs);
      setLiveSources(result.sources);
      setLiveError(result.error ?? null);
      setFeedLoading(false);
    };
    void fetchLiveJobs(apiBase, fetch, show).then(show);
    return () => {
      cancelled = true;
    };
  }, [apiBase, feedTry]);

  // 보는 기준을 바꾸면 처음부터 다시 펼친다
  useEffect(() => setShownCount(LIST_STEP), [listTab, typeFilter, searchText]);

  // 창이 열려 있는 동안 뒤 화면은 누르거나 Tab으로 갈 수 없게 하고, 닫으면 열었던 자리로 돌아간다
  const modalOpen = selectedJob !== null;
  useEffect(() => {
    const modal = modalRef.current;
    if (!modalOpen || !modal) return undefined;
    const opener = document.activeElement;
    const behind = [...(modal.parentElement?.children ?? [])].filter(
      (element): element is HTMLElement => element instanceof HTMLElement && element !== modal && element.getAttribute("role") !== "status",
    );
    for (const element of behind) element.inert = true;
    modalCloseRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedJob(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      for (const element of behind) element.inert = false;
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, [modalOpen]);

  /** 이 화면에서 내 정보를 고친다. 고르는 도중에 조건 칸이 저절로 접히지 않게, 처음 고칠 때의 모양을 그대로 둔다 */
  const editProfile = (patch: ProfilePatch) => {
    setProfileOpenChoice((prev) => prev ?? profileOpen);
    setProfile(patch);
  };

  // AI 분석을 기다리는 동안 저장한 공고나 바꾼 직무를 옛 값으로 덮지 않게, 저장하는 순간의 계획 위에 고친 것만 얹는다
  const setCareer = (patch: Partial<CareerPlan>) => {
    editProfile(({ plan }) => ({ plan: { ...plan, career: { ...plan.career, ...patch } } }));
  };

  const setSavedJobs = (update: (now: readonly SavedJob[]) => readonly SavedJob[]) => {
    setProfile(({ plan }) => ({ plan: { ...plan, savedJobs: update(plan.savedJobs) } }));
  };

  const selectedInCalendar =
    selectedJob !== null && Boolean(findLinkedEntry(state.entries, `job:${selectedJob.job.id}`, manager.catalog));

  const savedMap = useMemo(
    () => new Map(savedJobs.map((item) => [item.id, item])),
    [savedJobs],
  );

  const careerProfile = useMemo(() => buildCareerProfilePayload(profile), [profile]);
  // 데모 학생에게는 예시 공고만 보여 준다. 미리 받아 둔 AI 결과와 목록이 맞고, 시연에 가상 데이터만 쓰게 된다
  const demoStudent = !signedIn && showsDemoJobs(profile, careerProfile, isDemoPreset);
  const feedMode = demoStudent ? "demo" : liveMode;
  /** 앱에서는 예시 공고를 보여 주지 않는다. 인터넷 없이 여는 일이 잦아서, 진짜 공고로 착각한다 */
  const noFeed = inApp && !demoStudent && liveMode === "demo";
  const jobs = demoStudent ? DEMO_JOB_POSTINGS : noFeed ? NO_JOBS : liveJobs;
  const sources = demoStudent ? null : liveSources;
  const feedError = demoStudent ? null : liveError;
  /** 방금 받은 결과가 없을 때만 보여 주는, 데모 학생용으로 미리 받아 둔 결과 */
  const storedAi = demoStudent && aiRec === null ? DEMO_JOB_AI : null;
  const storedNote = isDemoCareer(careerProfile) ? "" : " 방금 바꾼 자격증·스펙은 안 들어가 있어요.";
  const shownRec = aiRec ?? storedAi?.recommendation ?? null;
  /** 결과 맨 아래에 두는 출처: 언제·무엇으로 받았는지, 오늘 몇 번 썼는지 */
  const aiSource = storedAi
    ? `데모 학생과 예시 공고로 ${storedAi.generatedAt.replaceAll("-", ".")}에 받은 결과예요.${storedNote} ${aiName(storedAi.model)} AI가 쓰고 Jev AI가 한 번 더 확인했어요.`
    : [
        `${aiName(aiModel ?? "solar")} AI가 썼어요`,
        aiCached ? "저장된 결과" : null,
        aiDailyUsage === null
          ? null
          : !signedIn
            ? "비로그인 1회 체험 완료"
            : `오늘 AI 분석 ${aiDailyUsage.used}/${aiDailyUsage.limit}회${aiDailyUsage.used >= aiDailyUsage.limit ? "(모두 사용)" : " 사용"}`,
      ]
        .filter(Boolean)
        .join(" · ");
  const specs = specsOf(profile);
  const nowIso = now === null ? "2026-12-20T09:00:00+09:00" : new Date(now).toISOString();

  const limitGroups = useMemo(() => jobLimitGroups(profile), [profile]);
  const evaluatedAll = useMemo(
    () => rankJobPostings(jobs, careerProfile, nowIso, limitGroups),
    [jobs, careerProfile, nowIso, limitGroups],
  );
  /** 저장했지만 지금 목록에 없는 공고. 말없이 빼면 위의 개수와 어긋나고, 지울 수도 없다 */
  const goneJobs = useMemo(() => {
    const listed = new Set(jobs.map((job) => job.id));
    return savedJobs.filter((job) => !listed.has(job.id));
  }, [jobs, savedJobs]);
  const showGone = listTab === "saved" && !feedLoading && (feedError === null || noFeed) && goneJobs.length > 0;
  /** 장애인·보훈 학생이 지원할 수 있는 대상 제한 공고 수. AI는 이 정보를 몰라 추천에 넣지 못한다 */
  const limitedForMe = limitGroups.length === 0 ? 0 : evaluatedAll.filter((entry) => entry.eligible && entry.phase !== "closed" && jobLimit(entry.job)).length;

  const skillImpacts = useMemo(() => computeSkillImpact(evaluatedAll, 5), [evaluatedAll]);

  const filteredJobs = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    let list = evaluatedAll;
    if (listTab === "saved") {
      list = list.filter((entry) => savedMap.has(entry.job.id));
    }
    if (typeFilter !== "all") {
      list = list.filter((entry) => entry.job.employmentType === typeFilter);
    }
    if (query) {
      list = list.filter((entry) => {
        const hay = `${entry.job.company} ${entry.job.title} ${entry.job.summary} ${entry.job.preferredSkills.join(" ")}`.toLowerCase();
        return hay.includes(query);
      });
    }
    if (listTab === "deadline") {
      // 지원할 수 있는 공고 → 대상이 아닌 공고 → 마감된 공고
      const order = (entry: EvaluatedJob) => (entry.phase === "closed" ? 2 : entry.eligible ? 0 : 1);
      return [...list].sort((a, b) => order(a) - order(b) || (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999));
    }
    return list;
  }, [evaluatedAll, listTab, savedMap, searchText, typeFilter]);

  const recommendedSkills = useMemo(() => {
    // 희망 직무가 없으면 전공으로 짐작한다(경영·회계면 회계·재무, 컴퓨터면 개발 …)
    const roles: readonly JobCategory[] =
      career.targetRoles.length > 0
        ? career.targetRoles
        : rolesFromMajor(profile.major).length > 0
          ? rolesFromMajor(profile.major)
          : ["other"];
    const pool = [...roles.flatMap((role) => ROLE_SKILL_PRESETS[role]), ...COMMON_SKILLS];
    return [...new Set(pool)].slice(0, 12);
  }, [career.targetRoles, profile.major]);

  const handleAddSkill = (event: FormEvent) => {
    event.preventDefault();
    const cleaned = skillInput.trim().slice(0, SKILL_NAME_MAX);
    if (!cleaned) return;
    if (!career.skills.includes(cleaned) && career.skills.length < SKILLS_MAX) {
      setCareer({ skills: [...career.skills, cleaned] });
    }
    setSkillInput("");
  };

  const applyMajor = (value: string) => {
    setPickingBasics(true);
    setMajorDraft(value);
    editProfile((now) => withMajor(now, value));
  };

  const updateJobStage = (job: JobPosting, stage: SavedJobStage | null) => {
    if (stage === null) {
      setSavedJobs((now) => now.filter((item) => item.id !== job.id));
      notify("관심 공고에서 뺐어요");
      return;
    }
    const existing = savedMap.get(job.id);
    const nextItem: SavedJob = {
      id: job.id,
      company: job.company,
      title: job.title,
      sourceUrl: jobSourceUrl(job),
      deadline: deadlineDateOnly(job.endsAt),
      stage,
      savedAt: existing?.savedAt ?? new Date().toISOString(),
    };
    setSavedJobs((now) =>
      now.some((item) => item.id === job.id)
        ? now.map((item) => (item.id === job.id ? nextItem : item))
        : [nextItem, ...now],
    );
    notify(`'${SAVED_JOB_STAGE_LABELS[stage]}' 상태로 저장했어요`);
  };

  const addJobToCalendar = (entry: EvaluatedJob) => {
    const day = deadlineDateOnly(entry.job.endsAt);
    if (!day) {
      notify("마감일이 정해지지 않은 공고예요");
      return;
    }
    const created = addEntry({
      date: day,
      end: null,
      title: `[취업] ${entry.job.company} · ${entry.job.title}`,
      memo: `지원 마감일 (대학생zip 인턴·취업 AI에서 추가)`,
      url: jobSourceUrl(entry.job),
      ref: `job:${entry.job.id}`,
      reminderDays: [7, 3, 1],
    });
    if (!created && !findLinkedEntry(state.entries, `job:${entry.job.id}`, manager.catalog)) {
      notify("캘린더에 담지 못했어요. 일정이 너무 많으면 지난 일정을 지워 주세요");
      return;
    }
    const [, month, date] = day.split("-").map(Number);
    const message = created
      ? `${month}월 ${date}일 마감을 캘린더에 담았어요`
      : "이미 캘린더에 담긴 공고예요";
    setCalendarToast(message);
    notify(message);
  };

  const handleRunAi = async () => {
    if (!career.aiConsent && !consentChecked) {
      setAiError("먼저 외부 AI 전송 안내를 확인해 주세요.");
      return;
    }
    const token = (await readAccessToken()) || null;
    if (!token && guestTrialUsed) {
      setAiError(
        "비로그인 AI 맞춤 분석 체험(1회)을 모두 썼어요. 로그인하면 하루 20회까지 계속 이용할 수 있어요.",
      );
      return;
    }
    setAiRun({ stage: null, done: null });
    setAiError(null);
    const candidatePayload =
      token && feedMode === "demo" && !noFeed
        ? evaluatedAll
            .filter((entry) => entry.phase !== "closed")
            .slice(0, 20)
            .map((entry) => entry.job)
        : undefined;
    const request = {
      profile: careerProfile,
      ...(career.employmentTypes.length > 0 || career.targetRoles.length > 0
        ? {
            filters: {
              ...(career.employmentTypes.length > 0 ? { employmentTypes: [...career.employmentTypes] } : {}),
              ...(career.targetRoles.length > 0 ? { categories: [...career.targetRoles] } : {}),
            },
          }
        : {}),
      ...(candidatePayload ? { candidates: candidatePayload } : {}),
    };
    const outcome = await requestAiJobRecommendations(apiBase, token, request, fetch, (stage) =>
      setAiRun({ stage, done: null }),
    );
    if (outcome.ok) {
      // 막대가 끝까지 찬 것을 보여 준 다음 결과로 바꾼다
      setAiRun((run) => ({ stage: run?.stage ?? null, done: outcome.cached ? "cached" : "fresh" }));
      await new Promise((resolve) => setTimeout(resolve, AI_DONE_HOLD_MS));
    }
    setAiRun(null);
    if (!outcome.ok) {
      if (outcome.reason === "guest_trial_limit") {
        markGuestTrialUsedToday();
        setGuestTrialUsed(true);
      } else if (outcome.reason === "daily_limit") {
        setAiDailyExhausted(true);
      }
      setAiError(outcome.message);
      return;
    }
    if (!career.aiConsent) {
      setCareer({ aiConsent: true, aiConsentUpdatedAt: new Date().toISOString() });
    }
    if (!token || outcome.guestTrial) {
      markGuestTrialUsedToday();
      setGuestTrialUsed(true);
    }
    setAiModel(outcome.model);
    setAiCached(outcome.cached);
    setAiDemo(outcome.demoCandidates);
    setAiJobs(outcome.jobs ?? []);
    if (outcome.dailyUsage) {
      setAiDailyUsage(outcome.dailyUsage);
      setAiDailyExhausted(outcome.dailyUsage.used >= outcome.dailyUsage.limit);
    }
    setAiRec(outcome.recommendation);
  };

  const startWithMyInfo = async () => {
    await clearDemoStudent();
    go("/start");
  };

  const handleRevokeAiConsent = () => {
    setCareer({ aiConsent: false, aiConsentUpdatedAt: new Date().toISOString() });
    setConsentChecked(false);
    setAiRec(null);
    setAiJobs([]);
    setAiModel(null);
    setAiCached(false);
    setAiDemo(false);
    notify("외부 AI 전송 동의를 철회했어요");
  };

  const vaultChecks = useMemo(() => {
    const hasCat = (cat: string) => files.some((file) => file.cat === cat);
    return [
      { key: "essay", label: "자기소개서", ok: hasCat("essay") },
      { key: "cert", label: "자격증 사본", ok: hasCat("cert") },
      { key: "lang", label: "어학 성적표", ok: hasCat("lang") },
      { key: "activity", label: "활동·포폴 증빙", ok: hasCat("activity") },
    ];
  }, [files]);

  const jobById = useMemo(() => {
    const map = new Map(evaluatedAll.map((entry) => [entry.job.id, entry]));
    if (aiJobs.length > 0) {
      const evaluatedExtras = rankJobPostings(aiJobs, careerProfile, nowIso, limitGroups);
      for (const entry of evaluatedExtras) {
        if (!map.has(entry.job.id)) map.set(entry.job.id, entry);
      }
    }
    return map;
  }, [evaluatedAll, aiJobs, careerProfile, nowIso, limitGroups]);

  const openCount = evaluatedAll.filter((entry) => entry.phase !== "closed").length;
  const knowsBasics = ready && profile.major.trim() !== "" && profile.year.trim() !== "";
  const profileOpen = profileOpenChoice ?? !(knowsBasics && (career.targetRoles.length > 0 || specs.length > 0));
  const setProfileOpen = (update: (prev: boolean) => boolean) => setProfileOpenChoice(update(profileOpen));
  const profileSummaryBits = [
    profile.major ? profile.major : null,
    profile.year ? `${profile.year}학년` : null,
    career.targetRoles.length > 0
      ? career.targetRoles.map((r) => JOB_CATEGORY_LABELS[r]).join(" · ")
      : null,
    career.skills.length > 0 ? `기술 ${career.skills.length}개` : null,
    specs.filter((k) => k !== "job").length > 0
      ? `스펙 ${specs.filter((k) => k !== "job").length}개`
      : null,
  ].filter(Boolean);

  return (
    <div className="zip z-jobspage">
      <ZipStyle />
      <a className="z-skip" href="#main-content">
        본문으로 건너뛰기
      </a>

      <header className="z-jhead">
        <div className="z-bar">
          <NavLink href="/" aria-label={`${ZIP_NAME} 처음 화면`}>
            {LOGO}
          </NavLink>
          <TopMenu />
        </div>

        <section className="z-jhero" aria-labelledby="screen-title-jobs">
          <div>
            <p className="z-jeyebrow">
              {feedMode === "live"
                ? `실제 공고 ${openCount}건 연동 중`
                : `예시 공고 체험 모드 · ${openCount}건`}
            </p>
            <h1 id="screen-title-jobs" tabIndex={-1}>
              인턴·취업 AI 추천
            </h1>
            <p className="z-when">
              내 전공·스펙·희망 직무만 넣으면 맞는 공고를 먼저 골라 주고, 부족한 자격증은 미래잡끼 장학금까지 이어 줘요.
            </p>
          </div>
          <Sticker topic="career" className="z-nowimg" />
        </section>
      </header>

      <main id="main-content" className="z-jmain" tabIndex={-1}>
        {isDemoPreset ? (
          <DemoBanner
            note={demoStudent ? "공고도 예시예요. 내 정보를 넣으면 실제 공고가 나와요." : undefined}
            onCleared={() => setMajorDraft("")}
          />
        ) : demoStudent ? (
          <div className="z-jnotice z-sample" role="status">
            <span>
              데모 학생 정보라서 예시 공고를 보여 줘요. <NavLink href="/info">내 정보로 바꾸면</NavLink> 실제 공고가 나와요.
            </span>
          </div>
        ) : noFeed ? (
          feedLoading ? null : (
            <div className="z-jnotice" role="status">
              <span>
                {feedError ? "공고를 받지 못했어요. 인터넷을 확인해 주세요." : "지금 올라온 공고가 없어요."}{" "}
                <button type="button" className="z-jtoggle" onClick={() => setFeedTry((count) => count + 1)}>
                  다시 받기
                </button>
              </span>
            </div>
          )
        ) : feedError ? (
          <div className="z-jnotice" role="status">
            <span>{feedError}</span>
          </div>
        ) : feedMode === "demo" && !feedLoading ? (
          <div className="z-jnotice z-sample" role="status">
            <span>
              <strong>예시 공고 체험 모드</strong>예요. 실제 공고가 등록·연동되면 바로 이 자리에 표시돼요.{" "}
              <ExternalLink href={CAREER_NOTICE_URL}>경기대 인재개발처 공지</ExternalLink>
            </span>
          </div>
        ) : null}

        {/* 1. 커리어 프로필 입력 (무장벽, 자동 저장) */}
        <section className="z-jcard" aria-labelledby="career-profile-heading">
          <div className="z-jcard-head">
            <div>
              <h2 id="career-profile-heading">내 커리어 조건</h2>
              <p className="z-sub">
                {profileSummaryBits.length > 0
                  ? screenText(profileSummaryBits.join(" · "))
                  : "희망 직무와 스펙을 고르면 바로 순위가 바뀌어요."}
              </p>
            </div>
            <div className="z-jcard-actions">
              <NavLink className="z-src" href="/info?tab=grades&field=specs">
                내 정보에서 고치기
              </NavLink>
              <button
                type="button"
                className="z-jtoggle"
                aria-expanded={profileOpen}
                onClick={() => setProfileOpen((prev) => !prev)}
              >
                {profileOpen ? "접기" : "조건 바꾸기"}
              </button>
            </div>
          </div>

          {profileOpen ? (
            <div className="z-jform">
              {knowsBasics && !pickingBasics ? (
                <p className="z-jknown">
                  전공·학년은 내 정보에서 가져왔어요: <b>{profile.major} · {profile.year}학년</b>. 여기서 바꾼 직무·스펙도
                  내 정보에 같이 저장돼요.
                </p>
              ) : (
              <div className="z-jgrid2">
                <div className="z-jfield">
                  <label className="z-jlabel">전공 (내 정보와 자동 연동)</label>
                  <DepartmentPicker
                    value={majorDraft}
                    onChange={applyMajor}
                    ariaLabel="전공"
                    placeholder="예: 경영학부, AI컴퓨터공학부"
                  />
                </div>
                <div className="z-jfield">
                  <span className="z-jlabel">학년</span>
                  <div className="z-chips">
                    {[1, 2, 3, 4].map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        aria-pressed={Number(profile.year) === yr}
                        onClick={() => {
                          setPickingBasics(true);
                          editProfile({ year: String(yr) });
                        }}
                      >
                        {yr}학년
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              )}

              <div className="z-jfield">
                <span className="z-jlabel">희망 직무 (최대 {TARGET_ROLES_MAX}개)</span>
                {(() => {
                  const { near, rest } = roleOptionsFor(profile.major);
                  const chip = (opt: (typeof JOB_CATEGORY_OPTIONS)[number]) => (
                    <button
                      key={opt.key}
                      type="button"
                      aria-pressed={career.targetRoles.includes(opt.key)}
                      onClick={() =>
                        setCareer({ targetRoles: togglePick(career.targetRoles, opt.key, TARGET_ROLES_MAX) })
                      }
                    >
                      {opt.label}
                    </button>
                  );
                  return near.length > 0 ? (
                    <>
                      <span className="z-jnear">전공과 가까운 직무</span>
                      <div className="z-chips">{near.map(chip)}</div>
                      <span className="z-jnear">다른 직무</span>
                      <div className="z-chips">{rest.map(chip)}</div>
                    </>
                  ) : (
                    <div className="z-chips">{rest.map(chip)}</div>
                  );
                })()}
              </div>

              <div className="z-jgrid2">
                <div className="z-jfield">
                  <span className="z-jlabel">희망 채용 유형</span>
                  <div className="z-chips">
                    {JOB_EMPLOYMENT_TYPE_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        aria-pressed={career.employmentTypes.includes(opt.key)}
                        onClick={() =>
                          setCareer({
                            employmentTypes: togglePick<JobEmploymentType>(career.employmentTypes, opt.key, EMPLOYMENT_TYPES_MAX),
                          })
                        }
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="z-jfield">
                  <span className="z-jlabel">희망 근무 지역 (최대 {PREFERRED_REGIONS_MAX}개)</span>
                  <div className="z-chips">
                    {JOB_REGION_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        aria-pressed={career.preferredRegions.includes(opt.key)}
                        onClick={() =>
                          setCareer({
                            preferredRegions: togglePick<JobRegion>(career.preferredRegions, opt.key, PREFERRED_REGIONS_MAX),
                          })
                        }
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="z-jgrid2">
                <div className="z-jfield">
                  <span className="z-jlabel">보유 스펙</span>
                  <div className="z-chips">
                    {CAREER_SPECS.map((spec) => (
                      <button
                        key={spec.key}
                        type="button"
                        aria-pressed={specs.includes(spec.key)}
                        onClick={() => editProfile((now) => toggleSpec(now, spec.key))}
                      >
                        {specLabel(spec.key)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="z-jfield">
                  <span className="z-jlabel">근무 가능 시기</span>
                  <div className="z-chips">
                    {CAREER_AVAILABILITY_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        aria-pressed={career.availability === opt.key}
                        onClick={() =>
                          setCareer({
                            availability: career.availability === opt.key ? null : opt.key,
                          })
                        }
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="z-jfield">
                <span className="z-jlabel">보유 기술 · 역량 태그</span>
                <div className="z-chips">
                  {recommendedSkills.map((skill) => {
                    const on = career.skills.includes(skill);
                    return (
                      <button
                        key={skill}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setCareer({
                            skills: on
                              ? career.skills.filter((item) => item !== skill)
                              : [...career.skills, skill].slice(0, SKILLS_MAX),
                          })
                        }
                      >
                        {skill}
                      </button>
                    );
                  })}
                </div>
                <form className="z-addform z-jadd" onSubmit={handleAddSkill}>
                  <input
                    type="text"
                    value={skillInput}
                    maxLength={SKILL_NAME_MAX}
                    placeholder="직접 추가 (예: Next.js, SPSS, 전산회계)"
                    aria-label="기술 또는 역량 직접 추가"
                    onChange={(event) => setSkillInput(event.target.value)}
                  />
                  <button type="submit" className="z-btn z-n">
                    추가
                  </button>
                </form>
                {career.skills.length > 0 ? (
                  <div className="z-jtagrow" aria-label="내가 선택한 기술 태그">
                    {career.skills.map((skill) => (
                      <button
                        key={skill}
                        type="button"
                        className="z-jtag"
                        aria-label={`${skill} 지우기`}
                        onClick={() =>
                          setCareer({ skills: career.skills.filter((item) => item !== skill) })
                        }
                      >
                        {skill} ×
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="z-jfield">
                <label className="z-jlabel" htmlFor="career-bio">
                  경험 · 관심 메모 (선택, 최대 {CAREER_BIO_MAX}자)
                </label>
                <textarea
                  id="career-bio"
                  className="z-jtextarea"
                  maxLength={CAREER_BIO_MAX}
                  rows={2}
                  value={career.bio}
                  placeholder="예: 교내 캡스톤에서 React 프론트엔드와 API 연동을 맡았어요. 실무 협업 경험을 쌓고 싶어요."
                  onChange={(event) => setCareer({ bio: event.target.value })}
                />
                <p className="z-jhint">
                  이름·학번·연락처·이메일은 적지 마세요. 전송 전에 이메일·전화번호 패턴은 자동으로 제외돼요.
                </p>
              </div>
            </div>
          ) : null}
        </section>

        {/* 2. Gemini 온디맨드 AI 맞춤 분석 & 미래잡끼 교차 로드맵 */}
        <section className="z-jcard z-jai" aria-labelledby="ai-rec-heading">
          <div className="z-jcard-head">
            <div>
              <h2 id="ai-rec-heading">AI 맞춤 분석 & 스펙 로드맵</h2>
              <p className="z-sub">
                내 조건에 맞는 상위 공고 중에서 전공·경험과 가장 잘 맞는 곳과 보강할 스펙을 골라 줘요.
              </p>
            </div>
            {storedAi ? (
              isDemoPreset ? (
                <button type="button" className="z-btn z-o" onClick={() => void startWithMyInfo()}>
                  내 정보로 추천 받기
                </button>
              ) : (
                <NavLink className="z-btn z-o" href="/info">
                  내 정보로 바꾸기
                </NavLink>
              )
            ) : signedIn ? (
              <button
                type="button"
                className="z-btn z-o"
                disabled={aiLoading || openCount === 0}
                onClick={() => void handleRunAi()}
              >
                {aiLoading ? "분석하는 중…" : aiRec ? "다시 AI 분석하기" : "AI 맞춤 공고 추천 받기"}
              </button>
            ) : guestTrialUsed ? (
              <NavLink className="z-btn z-o" href="/login?next=/jobs">
                로그인하고 하루 20회 추천 받기
              </NavLink>
            ) : (
              <button
                type="button"
                className="z-btn z-o"
                disabled={aiLoading || openCount === 0}
                onClick={() => void handleRunAi()}
              >
                {aiLoading ? "분석하는 중…" : "로그인 없이 1회 AI 체험하기"}
              </button>
            )}
          </div>

          {!career.aiConsent && !shownRec && (signedIn || !guestTrialUsed) ? (
            <div className="z-jconsent">
              <label>
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(event) => setConsentChecked(event.target.checked)}
                />
                <span>
                  <b>외부 AI 전송에 동의해요</b>
                  <small>
                    내 조건만 보내요. <span className="z-nw">이름·학번·연락처·소득분위는</span>{" 안\u00a0보내요."}
                  </small>
                </span>
              </label>
              <details>
                <summary>보내는 항목 자세히 보기</summary>
                <ul>
                  <li>
                    <b>보내는 것</b> 전공·계열·학년·학적·평점, 자격증·어학 성적·스펙, 희망 직무·채용 유형·근무 지역·근무
                    가능 시기, 보유 기술·경험 메모
                  </li>
                  <li>
                    <b>보내는 곳</b> 외부 AI(Upstage Solar·TypeSafe Jev)
                  </li>
                  <li>
                    <b>가리는 것</b> 메모 속 이메일·전화번호는 자동으로 가려요.
                  </li>
                  <li>
                    <b>안 보내는 것</b> 이름·학번·연락처·소득분위
                  </li>
                </ul>
              </details>
            </div>
          ) : null}

          {career.aiConsent && !storedAi && (signedIn || !guestTrialUsed || aiRec) ? (
            <p className="z-jhint">
              외부 AI 전송에 동의한 상태예요.{" "}
              <button
                type="button"
                className="z-jmirae"
                style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }}
                onClick={handleRevokeAiConsent}
              >
                AI 전송 동의 철회
              </button>
            </p>
          ) : null}

          {!signedIn && !storedAi ? (
            <p className="z-jhint">
              {guestTrialUsed
                ? "비로그인 1회 체험을 마쳤어요. 로그인하면 하루 20회까지 AI 맞춤 분석을 계속 쓸 수 있어요."
                : "로그인 없이도 AI 맞춤 분석을 1회 체험해 볼 수 있어요. 로그인하면 하루 20회까지 이용할 수 있어요."}
            </p>
          ) : null}

          {limitedForMe > 0 && !storedAi ? (
            <p className="z-jhint">
              장애인·보훈 등 정해진 대상만 뽑는 공고 {limitedForMe}건은 아래 목록에 있어요. 이 정보는 AI에 보내지 않아서 AI 추천에는 안 나와요.
            </p>
          ) : null}

          {aiRun ? <AiProgress run={aiRun} /> : null}

          {aiError ? (
            <p className="z-jerr" role="alert">
              {aiError}
            </p>
          ) : null}

          {shownRec ? (
            <div className="z-jai-body" aria-live="polite">
              <p className="z-jhint z-jmade">
                <b>AI로 생성됨</b>
                {storedAi ? <span>미리 받아 둔 예시 결과예요</span> : aiDemo ? <span>예시 공고로 분석했어요</span> : null}
              </p>
              <Sentences className="z-jai-sum" text={shownRec.overallSummary} />
              {signedIn && aiDailyExhausted && !aiError ? (
                <p className="z-jerr" role="status">
                  오늘 AI 맞춤 분석 횟수({aiDailyUsage?.limit ?? 20}회)를 모두 썼어요. 밤 12시(자정)가 지나면 다시 쓸 수 있어요. 아래 조건별 추천 공고는 제한 없이 볼 수 있어요.
                </p>
              ) : null}

              <ol className="z-jai-list">
                {shownRec.recommendations.map((rec) => {
                  const matchedEntry = jobById.get(rec.jobId);
                  if (!matchedEntry) return null;
                  return (
                    <li key={rec.jobId} className="z-jai-item">
                      <div className="z-jai-top">
                        <div className="z-jai-scores">
                          <span className={`z-jgrade ${rec.matchGrade === "강력 추천" ? "z-best" : rec.matchGrade === "도전" ? "z-try" : ""}`}>
                            AI {rec.matchGrade}
                          </span>
                          <span className="z-jcond-chip">
                            적합도 {matchedEntry.score}점
                          </span>
                        </div>
                        <span className="z-jdday">{ddayText(matchedEntry)}</span>
                      </div>
                      <h3>{screenText(matchedEntry.job.title)}</h3>
                      <p className="z-jcomp">{matchedEntry.job.company}</p>
                      <p className="z-jai-why">{screenText(rec.headlineReason)}</p>
                      <AiNotes title="맞는 점" tone="ok" items={rec.strengths} />
                      <AiNotes title="확인할 점" tone="check" items={rec.gaps} />
                      {/* 휴대폰에서는 추천 하나가 한 화면에 들어오게 접어 둔다 */}
                      <AiNotes title="준비 팁" tone="tip" items={rec.prepTips} folded={width < layout.compactBreakpoint} />
                      <div className="z-jacts">
                        <button
                          type="button"
                          className="z-jtoggle"
                          onClick={() => setSelectedJob(matchedEntry)}
                        >
                          상세 보기
                        </button>
                        <ExternalLink className="z-src" href={jobSourceUrl(matchedEntry.job)}>
                          {sourceLinkText(jobSourceUrl(matchedEntry.job), "원문 공고 보기")}
                        </ExternalLink>
                      </div>
                    </li>
                  );
                })}
              </ol>

              {shownRec.skillRoadmap.length > 0 ? (
                <div className="z-jroad">
                  <h3>지금 보강하면 좋은 스펙</h3>
                  <ul>
                    {shownRec.skillRoadmap.map((step) => {
                      const benefit = findMiraeJobkkiBenefitForItem(step.item, profile);
                      return (
                        <li key={step.item}>
                          <strong>{step.item}</strong>
                          <p>{step.why}</p>
                          <p className="z-jroad-do">
                            <b>해 볼 것</b>
                            {step.action}
                          </p>
                          {benefit ? (
                            <NavLink className="z-jmirae" href={benefit.href}>
                              {`${screenText(benefit.label)}\u00a0→`}
                            </NavLink>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
              <div className="z-jhint z-jai-foot">
                <p>{shownRec.caution}</p>
                <p>
                  <Units text={aiSource} />
                </p>
              </div>
            </div>
          ) : skillImpacts.length > 0 ? (
            <div className="z-jroad z-jroad-mini">
              <h3>지금 하나만 더하면 유리해지는 스펙</h3>
              <p>보유 기술·스펙에 추가하면 추천 순위에 바로 반영돼요.</p>
              <ul>
                {skillImpacts.slice(0, 3).map((impact) => {
                  const benefit = findMiraeJobkkiBenefitForItem(impact.label, profile);
                  return (
                    <li key={impact.key}>
                      <strong>
                        {impact.label} <small>· {impact.count}곳 관련</small>
                      </strong>
                      {benefit ? (
                        <NavLink className="z-jmirae" href={benefit.href}>
                          {`${screenText(benefit.label)}\u00a0→`}
                        </NavLink>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </section>

        {/* 3. 전체 공고 탐색 & 지원 현황 관리 */}
        <section className="z-jcard" aria-labelledby="job-explorer-heading">
          <div className="z-jcard-head">
            <h2 id="job-explorer-heading">맞춤 공고 목록</h2>
            <p className="z-sub">
              {noFeed
                ? feedLoading ? "불러오는 중…" : "아직 받은 공고가 없어요"
                : sources
                ? `검수 ${sources.db} · 잡알리오 ${sources.alio.count}${sources.saramin.count > 0 ? ` · 사람인 ${sources.saramin.count}` : ""}${feedMode === "demo" ? " (현재 예시 체험)" : ""}`
                : feedLoading
                  ? "불러오는 중…"
                  : `예시 체험 ${jobs.length}건`}
            </p>
            <details className="z-jhow">
              <summary>적합도 점수는 이렇게 매겨요</summary>
              <dl>
                {JOB_SCORE_PARTS.map((part) => (
                  <div key={part.label}>
                    <dt>{part.label}</dt>
                    <dd>{part.max}점</dd>
                  </div>
                ))}
                <div>
                  <dt>모두 더하면</dt>
                  <dd>100점</dd>
                </div>
              </dl>
              <p>AI가 아니라 정해 둔 규칙으로 매기고, 합격 가능성을 뜻하지 않아요.</p>
              <p>장애인 전형처럼 내가 지원할 수 없는 공고는 “대상 아님”으로 적고 뒤에 둬요.</p>
              <p>AI는 점수가 높은 공고를 골라 맞는 이유와 준비할 것을 글로 풀어 줘요.</p>
            </details>
          </div>

          <div className="z-jfilters">
            <div className="z-seg" role="tablist" aria-label="공고 보기 기준">
              <button
                type="button"
                role="tab"
                aria-selected={listTab === "matched"}
                onClick={() => setListTab("matched")}
              >
                맞춤 추천순
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={listTab === "deadline"}
                onClick={() => setListTab("deadline")}
              >
                마감 임박순
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={listTab === "saved"}
                onClick={() => setListTab("saved")}
              >
                내 관심 공고 {savedJobs.length}
              </button>
            </div>
            <input
              type="search"
              className="z-jsearch"
              value={searchText}
              placeholder="기업명·직무·기술 검색"
              aria-label="공고 검색"
              onChange={(event) => setSearchText(event.target.value)}
            />
          </div>

          <div className="z-chips z-jtypes" role="group" aria-label="채용 유형 필터">
            <button
              type="button"
              aria-pressed={typeFilter === "all"}
              onClick={() => setTypeFilter("all")}
            >
              전체
            </button>
            {JOB_EMPLOYMENT_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={typeFilter === opt.key}
                onClick={() => setTypeFilter(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {filteredJobs.length === 0 && (showGone || (noFeed && listTab !== "saved")) ? null : filteredJobs.length === 0 ? (
            <p className="z-jempty">
              {listTab === "saved"
                ? "아직 저장한 공고가 없어요. 마음에 드는 공고를 눌러 저장해 보세요."
                : "조건에 맞는 공고가 없어요. 검색어나 유형 필터를 넓혀 보세요."}
            </p>
          ) : (
            <ol className="z-jlist">
              {filteredJobs.slice(0, shownCount).map((entry) => {
                const { job } = entry;
                const saved = savedMap.get(job.id);
                const hot = entry.phase !== "closed" && entry.daysLeft !== null && entry.daysLeft <= 7;
                return (
                  <li
                    key={job.id}
                    className={`z-jitem${entry.phase === "closed" ? " z-closed" : entry.score >= 75 && entry.eligible ? " z-strong" : ""}`}
                  >
                    <div className="z-jitem-main">
                      <div className="z-jbadges">
                        <span className="z-jb-type">{JOB_EMPLOYMENT_TYPE_LABELS[job.employmentType]}</span>
                        <span className={`z-jb-src${job.source === "demo" ? " z-sample" : ""}`}>
                          {JOB_SOURCE_LABELS[job.source]}
                        </span>
                        <span className={`z-jdday${hot ? " z-hot" : ""}`}>{ddayText(entry)}</span>
                        {saved ? (
                          <span className="z-jb-saved">{SAVED_JOB_STAGE_LABELS[saved.stage]}</span>
                        ) : null}
                      </div>
                      <h3>{screenText(job.title)}</h3>
                      <p className="z-jcomp">
                        {job.company}
                        {job.regions.length > 0
                          ? ` · ${job.regions.map((r) => JOB_REGION_LABELS[r]).join(", ")}`
                          : ""}
                      </p>
                      <div className="z-need">
                        {entry.matched.slice(0, 4).map((m) => (
                          <i key={m} className="z-y">
                            {m}
                          </i>
                        ))}
                        {entry.missingSpecs.map((spec) => (
                          <i key={spec}>{specLabel(spec)} 필요</i>
                        ))}
                        {entry.missingCerts.slice(0, 2).map((cert) => (
                          <i key={cert}>{cert}</i>
                        ))}
                      </div>
                      {!entry.eligible && entry.ineligibleReasons.length > 0 ? (
                        <p className="z-jwarn">{entry.ineligibleReasons.join(" · ")}</p>
                      ) : null}
                    </div>
                    <div className="z-jitem-side">
                      {entry.phase !== "closed" && !entry.eligible ? (
                        <strong className="z-jscore z-off">대상 아님</strong>
                      ) : (
                        <strong
                          className="z-jscore"
                          aria-label={entry.phase === "closed" ? "종료" : `적합도 ${entry.score}점`}
                        >
                          {entry.phase === "closed" ? "종료" : `${entry.score}점`}
                        </strong>
                      )}
                      <div className="z-jacts">
                        <button
                          type="button"
                          className="z-jtoggle"
                          onClick={() => setSelectedJob(entry)}
                        >
                          상세 보기
                        </button>
                        <button
                          type="button"
                          className={`z-jsave${saved ? " z-on" : ""}`}
                          onClick={() => updateJobStage(job, saved ? null : "saved")}
                        >
                          {saved ? "저장됨" : "저장"}
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {filteredJobs.length > shownCount ? (
            <button
              type="button"
              className="z-jtoggle z-jmore"
              onClick={() => setShownCount((count) => count + LIST_STEP)}
            >
              공고 {filteredJobs.length - shownCount}개 더 보기
            </button>
          ) : null}
          {showGone ? (
            <section className="z-jgone" aria-labelledby="jobs-gone">
              <h3 id="jobs-gone">{noFeed ? "저장한" : "지금 목록에 없는"} 공고 {goneJobs.length}개</h3>
              <p>{noFeed ? "공고를 새로 받지 못해서 저장해 둔 내용만 보여 드려요." : "마감됐거나 올린 곳에서 내려간 공고예요. 저장한 내용은 그대로 있어요."}</p>
              <ul>
                {goneJobs.map((job) => (
                  <li key={job.id}>
                    <span>
                      <strong>{job.company}</strong> {job.title}
                      <em>
                        {SAVED_JOB_STAGE_LABELS[job.stage]}
                        {job.deadline ? ` · 마감 ${job.deadline}` : ""}
                      </em>
                    </span>
                    <ExternalLink className="z-src" href={jobSourceUrl(job)} label={`${job.title} 원문 보기 (새 탭)`}>
                      원문 보기
                    </ExternalLink>
                    <button
                      type="button"
                      onClick={() => {
                        setSavedJobs((now) => now.filter((item) => item.id !== job.id));
                        notify("관심 공고에서 뺐어요");
                      }}
                    >
                      빼기
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </section>

        <footer className="z-own">
          <p>
            <ExternalLink href={CAREER_NOTICE_URL}>경기대 인재개발처 공지</ExternalLink> ·{" "}
            <ExternalLink href="https://job.alio.go.kr/">잡알리오 공공기관 채용</ExternalLink>
          </p>
          <div>
            <NavLink href="/my">내 대학생활</NavLink>
            <NavLink href="/recommend">장학·지원금</NavLink>
            <NavLink href="/calendar">일정 캘린더</NavLink>
            <NavLink href="/vault">서류함</NavLink>
            <NavLink href="/info">내 정보</NavLink>
            <NavLink href="/privacy">개인정보처리방침</NavLink>
            <NavLink href="/terms">이용약관</NavLink>
          </div>
        </footer>
      </main>

      {/* 공고 상세 모달 */}
      {selectedJob ? (
        <div
          ref={modalRef}
          className="z-jmodal-bg"
          role="dialog"
          aria-modal="true"
          aria-labelledby="job-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedJob(null);
          }}
        >
          <div className="z-jmodal">
            <div className="z-jmodal-head">
              <div>
                <div className="z-jbadges">
                  <span className="z-jb-type">
                    {JOB_EMPLOYMENT_TYPE_LABELS[selectedJob.job.employmentType]}
                  </span>
                  <span className={`z-jb-src${selectedJob.job.source === "demo" ? " z-sample" : ""}`}>
                    {JOB_SOURCE_LABELS[selectedJob.job.source]}
                  </span>
                  <span className="z-jdday">{ddayText(selectedJob)}</span>
                </div>
                <h2 id="job-modal-title">{screenText(selectedJob.job.title)}</h2>
                <p className="z-jcomp">{selectedJob.job.company}</p>
              </div>
              <button
                ref={modalCloseRef}
                type="button"
                className="z-jtoggle"
                onClick={() => setSelectedJob(null)}
              >
                닫기
              </button>
            </div>

            <p className="z-jmodal-sum">{selectedJob.job.summary}</p>
            {selectedJob.eligible ? null : <p className="z-jwarn">{selectedJob.ineligibleReasons.join(" · ")}</p>}
            {(() => {
              const selectedAiRec =
                shownRec?.recommendations.find((item) => item.jobId === selectedJob.job.id) ?? null;
              return (
                <>
                  <dl className="z-jdl">
                    <div>
                      <dt>급여·보상</dt>
                      <dd>{selectedJob.job.compensation ?? "공고 원문 확인"}</dd>
                    </div>
                    <div>
                      <dt>마감일</dt>
                      <dd>
                        {deadlineDateOnly(selectedJob.job.endsAt) ??
                          (selectedJob.job.deadlineType === "until_filled" ? "채용 시 마감" : "상시 채용")}
                      </dd>
                    </div>
                    <div>
                      <dt>지역</dt>
                      <dd>
                        {selectedJob.job.regions.length > 0
                          ? selectedJob.job.regions.map((r) => JOB_REGION_LABELS[r]).join(", ")
                          : "원문 확인"}
                      </dd>
                    </div>
                    <div>
                      <dt>적합도</dt>
                      <dd>{selectedJob.eligible ? `${selectedJob.score}점` : "대상 아님"}</dd>
                    </div>
                    {selectedAiRec ? (
                      <div>
                        <dt>AI 추천 등급</dt>
                        <dd>{selectedAiRec.matchGrade}</dd>
                      </div>
                    ) : null}
                  </dl>
                </>
              );
            })()}

            {selectedJob.job.requirements.length > 0 ? (
              <div className="z-jsec">
                <h3>지원 자격</h3>
                <ul>
                  {selectedJob.job.requirements.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {selectedJob.job.preferred.length > 0 ? (
              <div className="z-jsec">
                <h3>우대 사항</h3>
                <ul>
                  {selectedJob.job.preferred.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="z-jsec">
              <h3>지원 현황 기록</h3>
              <div className="z-chips">
                <button
                  type="button"
                  aria-pressed={!savedMap.has(selectedJob.job.id)}
                  onClick={() => updateJobStage(selectedJob.job, null)}
                >
                  저장 안 함
                </button>
                {SAVED_JOB_STAGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={savedMap.get(selectedJob.job.id)?.stage === opt.key}
                    onClick={() => updateJobStage(selectedJob.job, opt.key)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="z-jsec">
              <h3>내 서류함 준비 체크</h3>
              <ul className="z-jvault">
                {vaultChecks.map((item) => (
                  <li key={item.key} className={item.ok ? "z-ok" : undefined}>
                    <span>{item.label}</span>
                    <b>{item.ok ? "서류함에 있어요" : "없음"}</b>
                  </li>
                ))}
              </ul>
              <NavLink className="z-src" href="/vault">
                서류함 열기
              </NavLink>
            </div>

            <div className="z-jmodal-foot">
              <button
                type="button"
                className={`z-btn z-n${selectedInCalendar ? " z-jadded" : ""}`}
                onClick={() => addJobToCalendar(selectedJob)}
                disabled={!deadlineDateOnly(selectedJob.job.endsAt)}
              >
                {selectedInCalendar ? (
                  <>
                    <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden="true">
                      <path d="M5 12.5l4.6 4.6L19 7.5" />
                    </svg>
                    캘린더에 담겼어요
                  </>
                ) : (
                  "마감일 캘린더에 담기"
                )}
              </button>
              <ExternalLink className="z-btn z-o" href={jobSourceUrl(selectedJob.job)}>
                {sourceLinkText(jobSourceUrl(selectedJob.job), "원문 공고 보기")}
              </ExternalLink>
            </div>
          </div>
        </div>
      ) : null}

      <div className={`z-toast z-jtoast${toast ? " z-on" : ""}`} role="status">
        {toast ? (
          <>
            <span>{toast}</span>
            {toast === calendarToast ? (
              <NavLink className="z-jtoast-go" href="/calendar">
                캘린더 보기
              </NavLink>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
