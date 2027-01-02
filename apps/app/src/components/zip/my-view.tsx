import { kosafTitle } from "@kgu/shared/kosaf-match";
import {
  findMajorGraduation,
  generalEducationFor,
  generalRequiredCoursesFor,
  KGU_COMMON_GRADUATION,
  KGU_CORE_BASIS,
  KGU_CURRICULUM_URL,
  KGU_GRAD_CERT_AREAS,
  resolveCreditRule,
  uncountedGeneralEducation,
  courseKey,
} from "@kgu/scholarship-data/graduation";
import {
  computeSkillImpact,
  formatYouthPolicyRegionLabel,
  rankJobPostings,
  rankYouthPolicies,
  studentSido,
  type EvaluatedJob,
  type JobPosting,
} from "@kgu/shared";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";

import { Dropdown } from "@/components/site/dropdown";
import { ExternalLink, NavLink } from "@/components/site/nav-link";
import { StaleInfoNotice } from "@/components/site/stale-info";
import { TopMenu } from "@/components/site/top-menu";
import { CertPath } from "@/components/zip/cert-path";
import { DemoBanner } from "@/components/zip/demo-banner";
import { FitBoard } from "@/components/zip/fit-board";
import { DeskCalendar, GradZipper, Sticker, TermList, useNow, ZipStyle } from "@/components/zip/parts";
import { DEMO_JOB_POSTINGS, JOB_EMPLOYMENT_TYPE_LABELS, JOB_SOURCE_LABELS } from "@/content/job-catalog";
import {
  CAREER_NOTICE_URL,
  GRADUATION_SOURCE_URL,
  MY_META,
  SPECS,
  TOPICS,
  START_CTA,
  ZIP_NAME,
  type TopicKey,
} from "@/content/zip";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { usePublicScholarships } from "@/hooks/use-public-scholarships";
import { useScreenTitle } from "@/hooks/use-screen-title";
import { useYouthPolicies } from "@/hooks/use-youth-policies";
import {
  buildDates,
  buildTodos,
  CORE_LABEL,
  CORE_OPENS,
  CORE_STEPS,
  CORE_TARGET,
  CORE_TOPIC,
  coreProgress,
  coreEducation,
  earnedCredits,
  fitCount,
  fitGroups,
  gradCertCheck,
  graduationCredits,
  isGuessed,
  leftCredits,
  hasCareerInfo,
  infoHref,
  monthDay,
  knowsEarned,
  leftText,
  myResultStates,
  nextDate,
  objectParticle,
  quickNeeds,
  remainingRequiredCourses,
  secondMajorPlan,
  scholarshipGaps,
  specLabel,
  specsOf,
  splitTerms,
  toggleCoreArea,
  toggleSpec,
  type FitGroups,
  type Todo,
  type TodoGroup,
} from "@/lib/campus";
import { graduationCertsOf } from "@/lib/cert-guide";
import { showsDemoJobs } from "@/lib/demo-job-ai";
import {
  buildCareerProfilePayload,
  fetchLiveJobs,
  findMiraeJobkkiBenefitForItem,
  jobLimitGroups,
  type JobsFeedResult,
} from "@/lib/jobs-client";
import { myFoundations } from "@/lib/kosaf-student";
import {
  ageRangeFromBirthYear,
  analyze,
  effectiveBracket,
  withAdmissionYear,
  withoutReceived,
  type ManagerProfile,
} from "@/lib/manager-engine";
import { todayKst } from "@/lib/month-grid";
import { admissionYears } from "@/lib/school-term";
import { courseText, screenText } from "@/lib/sentences";
import { jobSourceUrl, sourceLinkText } from "@/lib/source-link";
import {
  DEFAULT_PLAN,
  EARNED_MAX,
  LOADS,
  REQUIRED_MAX,
  REQUIRED_NAME_MAX,
  type StudentPlan,
} from "@/lib/student-plan";
import { youthCodesOf } from "@/lib/youth-student";
import { useAppStore } from "@/state/app-store";
import { useDeadlineAlerts } from "@/state/deadline-alerts";
import { useManager, type ProfilePatch } from "@/state/manager-store";

type Tab = "todo" | "credits" | "plan" | "money" | "jobs" | "days";
const TABS: readonly { readonly key: Tab; readonly name: string; readonly topic: TopicKey | null }[] = [
  { key: "todo", name: "할 일", topic: null },
  ...TOPICS.map((topic) => ({ key: topic.tab as Tab, name: topic.name, topic: topic.key })),
];
const EMPTY_TODOS: Record<TodoGroup, Todo[]> = { now: [], soon: [], prep: [], done: [] };

function tabFromHash(): Tab {
  const hash = window.location.hash.slice(1);
  return TABS.find((tab) => tab.key === hash)?.key ?? "todo";
}

/** 내 대학생활: 지금 할 일 하나를 크게, 나머지는 목록에서 고른다. */
export function MyView() {
  const {
    ready,
    signedIn,
    state,
    catalog,
    setProfile,
    accountDown,
    saveError,
    retrySave,
    pendingMerge,
    resolveMerge,
    isDemoPreset,
  } = useManager();
  const { schedules } = useAppStore();
  const { profile, prepared } = state;
  const { plan } = profile;
  const now = useNow();
  const router = useRouter();
  const params = useLocalSearchParams<{ welcome?: string }>();
  const [welcome, setWelcome] = useState(false);
  const [tab, setTab] = useState<Tab>("todo");
  const [undo, setUndo] = useState<Todo | null>(null);
  const [wiping, setWiping] = useState(false);
  const [liveMode, setLiveMode] = useState<"live" | "demo">("demo");
  const [liveJobs, setLiveJobs] = useState<readonly JobPosting[]>(DEMO_JOB_POSTINGS);
  const workRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const apiBase = process.env.EXPO_PUBLIC_API_URL?.trim();
  useScreenTitle(MY_META.title, { full: true });
  useFocusTitleOnNavigate("screen-title-my");

  useEffect(() => {
    let cancelled = false;
    const show = (result: JobsFeedResult) => {
      if (cancelled) return;
      setLiveMode(result.mode);
      setLiveJobs(result.jobs);
    };
    void fetchLiveJobs(apiBase, fetch, show).then(show);
    return () => {
      cancelled = true;
    };
  }, [apiBase]);

  useEffect(() => {
    setTab(tabFromHash());
    const onHash = () => {
      setTab(tabFromHash());
      const small = window.innerWidth <= 820;
      const box = small ? paneRef.current : workRef.current;
      if (box && (small || box.getBoundingClientRect().top < 0)) {
        window.scrollTo({ top: box.getBoundingClientRect().top + window.scrollY - 12, behavior: "instant" });
      }
      paneRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // 답하지 않았으면 빈 안내 대신 시작 질문으로 보낸다(이미 아는 질문은 거기서 건너뛴다)
  useEffect(() => {
    if (ready && !plan.answered) router.replace("/start" as Href);
  }, [ready, plan.answered, router]);

  // 시작 질문을 막 마치고 왔으면 한 번만 "이만큼 세팅됐어요"를 보여 준다
  useEffect(() => {
    if (params.welcome !== "1") return;
    setWelcome(true);
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.hash);
  }, [params.welcome]);

  useEffect(() => {
    if (!undo) return undefined;
    const timer = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(timer);
  }, [undo]);

  const today = now === null ? null : todayKst(now);
  // 장학금 목록, 할 일, 다음 날짜가 모두 이 판정 하나를 쓴다
  const evaluations = useMemo(
    () => (now === null ? null : analyze(withoutReceived(catalog, state.received, now), profile, now)),
    [catalog, state.received, profile, now],
  );
  const dates = useMemo(() => buildDates(schedules, profile, evaluations), [schedules, profile, evaluations]);
  const todos = useMemo(
    () =>
      now === null || evaluations === null
        ? EMPTY_TODOS
        : buildTodos({
            profile,
            schedules,
            evaluations,
            prepared,
            nameOf: (sid) => catalog.find((item) => item.id === sid)?.name ?? null,
            nowMs: now,
          }),
    [profile, schedules, evaluations, prepared, catalog, now],
  );

  const groups = useMemo(
    () => (now === null || evaluations === null ? null : fitGroups(evaluations, profile, now)),
    [evaluations, profile, now],
  );

  const careerProfile = useMemo(() => buildCareerProfilePayload(profile), [profile]);
  // 데모 학생은 /jobs와 같은 예시 공고로 본다
  const demoStudent = !signedIn && showsDemoJobs(profile, careerProfile, isDemoPreset);
  const jobFeedMode = demoStudent ? "demo" : liveMode;
  const jobList = demoStudent ? DEMO_JOB_POSTINGS : liveJobs;
  const rankedJobs = useMemo(
    () =>
      rankJobPostings(
        jobList,
        careerProfile,
        now === null ? "2026-12-20T09:00:00+09:00" : new Date(now).toISOString(),
        jobLimitGroups(profile),
      ),
    [jobList, careerProfile, now, profile],
  );
  const openRankedJobs = useMemo(
    () => rankedJobs.filter((entry) => entry.phase !== "closed"),
    [rankedJobs],
  );

  const setPlan = (patch: Partial<StudentPlan>): void => setProfile((now) => ({ plan: { ...now.plan, ...patch } }));
  const setDone = (todo: Todo, done: boolean): void => {
    setPlan({ done: done ? [...new Set([...plan.done, todo.id])] : plan.done.filter((id) => id !== todo.id) });
    setUndo(done ? todo : null);
  };

  if (!ready || !plan.answered) {
    return (
      <div className="zip z-mypage">
        <ZipStyle />
        <a className="z-skip" href="#main-content">
          본문으로 건너뛰기
        </a>
        <main className="z-first" id="main-content" tabIndex={-1} style={{ outline: 0 }}>
          <NavLink href="/" aria-label={`${ZIP_NAME} 처음 화면`}>
            <img src="/zip/logo.webp" width={372} height={107} alt={ZIP_NAME} />
          </NavLink>
          <h1 id="screen-title-my" tabIndex={-1}>
            {ready ? "내 정보를 넣는 화면으로 가요" : "내 대학생활"}
          </h1>
          <p>
            {ready ? (
              <NavLink className="z-btn z-n" href="/start">
                {START_CTA}
              </NavLink>
            ) : (
              "불러오고 있어요."
            )}
          </p>
        </main>
      </div>
    );
  }

  const first = todos.now[0];
  const after = todos.soon[0];
  const progress = coreProgress(profile);
  const results = myResultStates(
    profile,
    groups,
    dates,
    today,
    {
      count: openRankedJobs.length,
      topTitle: openRankedJobs[0]?.job.title ?? null,
      demo: jobFeedMode === "demo",
    },
    now ?? undefined,
  );
  const pane: Readonly<Record<Tab, () => ReactNode>> = {
    todo: () => <TodoPane todos={todos} onDone={setDone} />,
    credits: () => <CreditsPane profile={profile} setProfile={setProfile} setPlan={setPlan} />,
    plan: () => <CoursesPane profile={profile} setProfile={setProfile} setPlan={setPlan} />,
    money: () => <MoneyPane profile={profile} groups={groups} setProfile={setProfile} />,
    jobs: () => (
      <JobsPane
        profile={profile}
        setProfile={setProfile}
        rankedJobs={openRankedJobs}
        demoMode={jobFeedMode === "demo"}
      />
    ),
    days: () => {
      const next = today ? nextDate(dates, today, now ?? undefined) : null;
      return (
        <>
          <h2>
            {next
              ? results.calendar.value === "오늘"
                ? `${next.kind === "deadline" ? "다음 마감은" : "다음 일정은"} 오늘이에요`
                : next.kind === "deadline"
                  ? `다음 마감까지 ${results.calendar.value.replace("남음", "남았어요")}`
                  : `다음 일정은 ${results.calendar.value}예요`
              : "다가오는 날이 없어요"}
          </h2>
          <p className="z-sub">{results.calendar.detail}</p>
          <div className="z-cal">
            <DeskCalendar
              dates={dates}
              today={today}
              focus={next ? (next.kind === "deadline" ? next.to : next.from) : null}
              render={(calendar, list) => (
                <>
                  {calendar}
                  <div className="z-days">{list}</div>
                </>
              )}
            />
          </div>
          <div className="z-links">
            <NavLink className="z-src" href="/calendar">
              일정 캘린더 열기
            </NavLink>
          </div>
        </>
      );
    },
  };

  return (
    <div className="zip z-mypage">
      <ZipStyle />
      <a className="z-skip" href="#main-content">
        본문으로 건너뛰기
      </a>
      <header className={`z-head${tab === "todo" ? "" : " z-min"}`}>
        <div className="z-bar">
          <NavLink href="/" aria-label={`${ZIP_NAME} 처음 화면`}>
            <img src="/zip/logo.webp" width={372} height={107} alt={ZIP_NAME} />
          </NavLink>
          <p className="z-whoami">
            {profile.major ? <span>{profile.major}</span> : null} {profile.year ? <span>{profile.year}학년</span> : null}
            <NavLink href="/info">내 정보 고치기</NavLink>
          </p>
          <TopMenu />
        </div>
        {progress.missing.length > 0 || welcome ? (
          <div className={`z-fill${welcome ? " z-hello" : ""}`} role="status">
            {progress.missing[0] ? <Sticker topic={CORE_TOPIC[progress.missing[0]]} /> : null}
            <div className="z-fill-text">
              <p className="z-fill-step">
                <span className="z-fill-bar" aria-hidden="true">
                  {CORE_STEPS.map((step) => (
                    <i key={step} className={progress.missing.includes(step) ? undefined : "z-filled"} />
                  ))}
                </span>
                내 정보 {progress.done}/{CORE_STEPS.length}
                {welcome ? " · 답한 만큼 세팅했어요" : ""}
              </p>
              <p className="z-fill-main">
                {progress.missing[0]
                  ? `${CORE_LABEL[progress.missing[0]]}${progress.missing.length === 1 ? "만" : "부터"} 넣으면 ${CORE_OPENS[progress.missing[0]]}`
                  : "다 세팅했어요. 아래 할 일부터 챙겨요."}
              </p>
            </div>
            {progress.missing[0] ? (
              <NavLink className="z-btn z-n" href={infoHref(CORE_TARGET[progress.missing[0]])}>
                {CORE_LABEL[progress.missing[0]]} {progress.missing[0] === "career" ? "고르기" : "넣기"}
              </NavLink>
            ) : null}
          </div>
        ) : null}
        <DemoBanner
          note={
            <>
              AI가 쓴 글은 <NavLink href="/jobs">인턴·취업</NavLink>과 <NavLink href="/recommend">장학·지원금</NavLink>에서 볼 수 있어요.
            </>
          }
        />
        <section className="z-now" aria-live="polite" aria-labelledby="screen-title-my">
          <div>
            <h1 id="screen-title-my" tabIndex={-1} ref={headRef}>
              {first ? screenText(first.headline) : todos.done.length > 0 ? "지금 할 일은 다 했어요" : "지금 급한 일은 없어요"}
            </h1>
            <p className="z-when">
              {first
                ? `${first.sub}, ${first.right}`
                : after
                  ? `다음 할 일은 ${after.title}예요. ${after.sub}`
                  : "새 일정이 나오면 여기에 먼저 보여 줄게요"}
            </p>
            {first ? (
              <div className="z-acts">
                {first.action ? <ActionLink action={first.action} className="z-btn z-o" /> : null}
                <button
                  type="button"
                  className="z-did"
                  onClick={() => {
                    setDone(first, true);
                    headRef.current?.focus({ preventScroll: true });
                  }}
                >
                  다 했어요
                </button>
                {first.prep ? <ActionLink action={{ ...first.prep, external: false }} className="z-src" /> : null}
                {first.sourceUrl ? (
                  <ExternalLink className="z-src" href={first.sourceUrl} label={`${first.title} ${sourceLinkText(first.sourceUrl, "공지 원문 보기")} (새 탭)`}>
                    {sourceLinkText(first.sourceUrl, "공지 원문 보기")}
                  </ExternalLink>
                ) : null}
              </div>
            ) : null}
          </div>
          <Sticker topic={first?.topic ?? "calendar"} className="z-nowimg" />
        </section>
        {knowsEarned(profile) ? (
          <GradZipper
            earned={earnedCredits(profile)}
            total={graduationCredits(profile.major, profile.admissionYear)}
            guessed={isGuessed(profile)}
          />
        ) : null}
      </header>

      <StaleInfoNotice nowMs={now} look="zip" />
      {pendingMerge ? (
        <div className="z-alert" role="alert">
          <div>
            <span>로그인하기 전에 이 브라우저에서 넣은 정보가 있어요.</span>
            <button type="button" onClick={() => void resolveMerge("merge")}>
              내 계정에 합치기
            </button>
            <button type="button" onClick={() => void resolveMerge("later")}>
              나중에
            </button>
          </div>
        </div>
      ) : null}
      {accountDown || saveError ? (
        <div className="z-alert" role="alert">
          <div>
            <span>
              {accountDown
                ? "내 계정을 아직 열지 못했어요. 저장된 정보는 그대로 있어요. 연결되면 저절로 열려요."
                : "아직 내 계정에 저장하지 못했어요. 연결되면 저절로 저장해요."}
            </span>
            <button type="button" onClick={() => void retrySave()}>
              {accountDown ? "다시 열기" : "다시 저장"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="z-work" ref={workRef}>
        <nav className="z-rail" aria-label="내 대학생활">
          {TABS.map(({ key, name, topic }) => (
            <a
              key={key}
              href={`#${key}`}
              aria-current={tab === key ? "page" : undefined}
              className={topic && results[topic].state !== "ok" ? `z-${results[topic].state}` : undefined}
            >
              {topic ? <Sticker topic={topic} /> : <img src="/zip/idcard.webp" width={564} height={454} alt="" />}
              <span>
                <em>{name}</em>
                <strong>
                  {topic
                    ? results[topic].value || "정보 필요"
                    : todos.now.length > 0
                      ? `지금 ${todos.now.length}개`
                      : todos.done.length > 0
                        ? "다 했어요"
                        : "지금은 없어요"}
                </strong>
              </span>
            </a>
          ))}
        </nav>
        <main className="z-pane z-mypane" id="main-content" tabIndex={-1}>
          <div ref={paneRef} tabIndex={-1} style={{ outline: 0 }}>
            {pane[tab]()}
          </div>
        </main>
      </div>

      <footer className="z-own">
        <p>
          {signedIn ? (
            <>
              답한 내용은 내 계정에 저장돼요. <NavLink href="/login">계정 관리</NavLink>
            </>
          ) : (
            <>
              답한 내용은 이 브라우저에만 저장돼요. <NavLink href="/login">로그인하면</NavLink> 다른 기기에서도 볼 수 있어요.
            </>
          )}
        </p>
        <div>
          {wiping ? (
            <>
              <span>내 대학생활에서 답한 학점·필수과목·할 일과 인턴·취업 희망 조건·저장 공고를 지울까요? 내 정보(학과·자격증·어학)는 그대로 남아요.</span>
              <button
                type="button"
                onClick={() => {
                  // 시간표는 이 화면에서 답한 것이 아니라 남긴다(지우기는 /timetable에 따로 있다)
                  setProfile(({ plan: now }) => ({
                    plan: { ...DEFAULT_PLAN, timetables: now.timetables, timetableAiConsent: now.timetableAiConsent },
                  }));
                  setWiping(false);
                }}
              >
                지우기
              </button>
              <button type="button" onClick={() => setWiping(false)}>
                그만두기
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setWiping(true)}>
              답한 내용 지우기
            </button>
          )}
          <NavLink href="/privacy">개인정보처리방침</NavLink>
          <NavLink href="/terms">이용약관</NavLink>
          <NavLink href="/contact">문의하기</NavLink>
        </div>
      </footer>
      <div className={`z-toast${undo ? " z-on" : ""}`} role="status">
        {undo ? (
          <>
            <span>다 한 일로 옮겼어요: {undo.title}</span>
            <button type="button" onClick={() => setDone(undo, false)}>
              되돌리기
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

function ActionLink({
  action,
  className,
}: {
  readonly action: NonNullable<Todo["action"]>;
  readonly className: string;
}) {
  if (action.external) {
    return (
      <ExternalLink className={className} href={action.href}>
        {action.label}
      </ExternalLink>
    );
  }
  return action.href.startsWith("#") ? (
    <a className={className} href={action.href}>
      {action.label}
    </a>
  ) : (
    <NavLink className={className} href={action.href}>
      {action.label}
    </NavLink>
  );
}

function TodoRows({
  items,
  onDone,
}: {
  readonly items: readonly Todo[];
  readonly onDone: (todo: Todo, done: boolean) => void;
}) {
  return (
    <ul className="z-tasks">
      {items.map((todo) => {
        const done = todo.group === "done";
        return (
          <li key={todo.id} className={`z-g-${todo.group}${todo.hot ? " z-hot" : ""}`}>
            <button
              type="button"
              className="z-tick"
              aria-pressed={done}
              aria-label={`${todo.title}, ${done ? "아직 안 했어요로 되돌리기" : "다 했어요"}`}
              onClick={() => onDone(todo, !done)}
            />
            <div>
              <strong>{screenText(todo.title)}</strong>
              <em>{screenText(todo.sub)}</em>
              {todo.more ? <em className="z-cond">{screenText(todo.more)}</em> : null}
              {todo.prep ? <ActionLink action={{ ...todo.prep, external: false }} className="z-prep" /> : null}
            </div>
            {todo.right ? <b>{todo.right}</b> : <span />}
            {todo.sourceUrl ? (
              <ExternalLink className="z-src" href={todo.sourceUrl} label={`${todo.title} ${sourceLinkText(todo.sourceUrl, "원문 보기")} (새 탭)`}>
                {sourceLinkText(todo.sourceUrl, "원문 보기")}
              </ExternalLink>
            ) : todo.action ? (
              <ActionLink action={todo.action} className="z-src" />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function TodoPane({
  todos,
  onDone,
}: {
  readonly todos: Readonly<Record<TodoGroup, readonly Todo[]>>;
  readonly onDone: (todo: Todo, done: boolean) => void;
}) {
  // 확실한 일부터 놓는 순서라 마감이 더 급한 일이 아래에 올 수 있다. 제목으로 나눠 왜 아래에 있는지 보이게 한다
  const groups: readonly { readonly key: string; readonly title: string; readonly items: readonly Todo[] }[] = [
    { key: "now", title: "지금 할 수 있어요", items: todos.now.filter((todo) => todo.sureness === 0) },
    { key: "check", title: "조건을 먼저 확인해요", items: todos.now.filter((todo) => todo.sureness > 0) },
    { key: "soon", title: "곧 시작해요", items: todos.soon },
    { key: "prep", title: "틈날 때 준비해요", items: todos.prep },
  ];
  const alerts = useDeadlineAlerts();
  return (
    <>
      <h2>할 일</h2>
      {process.env.EXPO_PUBLIC_API_URL && !alerts?.here ? (
        <p className="z-sub">
          마감이 다가오면 휴대폰으로 알려 드려요. <NavLink href="/calendar#alerts">알림 받기</NavLink>
        </p>
      ) : null}
      {groups.map(({ key, title, items }) =>
        items.length > 0 ? (
          <div key={key}>
            <h3>{title}</h3>
            <TodoRows items={items} onDone={onDone} />
          </div>
        ) : null,
      )}
      {todos.done.length > 0 ? (
        <details>
          <summary>다 한 일 {todos.done.length}개</summary>
          <TodoRows items={todos.done} onDone={onDone} />
        </details>
      ) : null}
    </>
  );
}

type PlanPaneProps = {
  readonly profile: ManagerProfile;
  readonly setProfile: (patch: ProfilePatch) => void;
  readonly setPlan: (patch: Partial<StudentPlan>) => void;
};

const ADMISSION_YEAR_COUNT = 13;

export function CreditsPane({ profile, setProfile, setPlan }: PlanPaneProps) {
  const { plan } = profile;
  const earned = earnedCredits(profile);
  const left = leftCredits(profile);
  const total = graduationCredits(profile.major, profile.admissionYear);
  const reqCourses = remainingRequiredCourses(profile);
  const spec = findMajorGraduation(profile.major);
  const resolved = resolveCreditRule(profile.major, profile.admissionYear);
  const ge = generalEducationFor(profile.major, profile.admissionYear);
  const rule = resolved?.rule ?? null;
  const second = secondMajorPlan(profile);
  const [typing, setTyping] = useState<string | null>(null);
  const known = knowsEarned(profile);
  const put = (value: number): void => setPlan({ earned: Math.min(EARNED_MAX, Math.max(0, value)), guessed: false });

  const doneSet = new Set(plan.gradChecksDone);
  const toggleGradCheck = (id: string): void => {
    const next = doneSet.has(id)
      ? plan.gradChecksDone.filter((item) => item !== id)
      : [...plan.gradChecksDone, id];
    setPlan({ gradChecksDone: next });
  };
  // 어학 점수나 KGU+ 포인트가 기준을 넘은 영역은 학생이 체크하지 않아도 채운 것으로 센다
  const certAreas = KGU_GRAD_CERT_AREAS.map((area) => {
    const check = gradCertCheck(area.id, profile);
    return { area, check, filled: check?.met === true || doneSet.has(`cert:${area.id}`) };
  });
  const certDoneCount = certAreas.filter((item) => item.filled).length;

  return (
    <>
      <h2>
        {!known
          ? "들은 학점을 넣으면 남은 학점이 나와요"
          : left > 0
            ? `졸업까지 ${leftText(profile)} 남았어요`
            : "졸업 학점을 다 채웠어요"}
      </h2>
      <p className="z-sub">
        {rule ? (
          <>
            {spec ? spec.majorName : profile.major || "기본"} 기준 졸업 학점은 <strong>{total}학점</strong>이에요
            {resolved?.matchedYear
              ? ` (${resolved.matchedYear}학번 기준)`
              : resolved?.fallbackToLatest && profile.admissionYear
                ? ` (${profile.admissionYear}학번 기준 확인 전 · 최신 기준 참고)`
                : resolved?.variesByYear
                  ? " (입학년도를 고르면 정확해져요)"
                  : ""}
            .
          </>
        ) : (
          <>
            {profile.major ? `${spec ? spec.majorName : profile.major}의 공개 졸업학점 기준이 아직 없어` : "학과를 넣으면 그 학과 기준으로 계산해요. 지금은"}{" "}
            <strong>약 {total}학점(확인 필요)</strong>으로 어림했어요.
          </>
        )}{" "}
        참고용이며 최종 졸업사정은 경기대학교(KUTIS) 기준이에요.{" "}
        <ExternalLink href={GRADUATION_SOURCE_URL} label="학교 졸업요건 보기 (새 탭)">
          학교 졸업요건
        </ExternalLink>
        {" · "}
        <ExternalLink href={KGU_CURRICULUM_URL} label="교육과정 구성 보기 (새 탭)">
          교육과정 구성
        </ExternalLink>
      </p>
      <div className="z-set2">
        <div>
          <h3>지금까지 들은 학점</h3>
          <div className="z-count">
            <button type="button" aria-label="3학점 빼기" onClick={() => put((known ? earned : 0) - 3)}>
              −
            </button>
            <label>
              <span className="z-sr">들은 학점</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={3}
                placeholder="?"
                value={typing ?? (known ? String(earned) : "")}
                onFocus={(event) => event.target.select()}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, "");
                  setTyping(digits);
                  if (digits === "") {
                    setPlan({ earned: null, guessed: false });
                  } else {
                    put(Number(digits));
                  }
                }}
                onBlur={() => setTyping(null)}
              />{" "}
              학점
            </label>
            <button type="button" aria-label="3학점 더하기" onClick={() => put((known ? earned : 0) + 3)}>
              +
            </button>
          </div>
        </div>
        <div>
          <h3>한 학기에 들을 학점</h3>
          <div className="z-seg" role="group" aria-label="한 학기에 들을 학점">
            {LOADS.map((load) => (
              <button key={load} type="button" aria-pressed={plan.load === load} onClick={() => setPlan({ load })}>
                {load}학점
              </button>
            ))}
          </div>
        </div>
        <div>
          <h3>입학년도</h3>
          <div className="z-ddbox z-year-select">
            <Dropdown
              aria-label="입학년도 선택"
              value={profile.admissionYear}
              onChange={(admissionYear) => setProfile((now) => withAdmissionYear(now, admissionYear))}
              options={[
                { value: "", label: "모름 (최신 기준)" },
                ...admissionYears(Date.now(), ADMISSION_YEAR_COUNT).map((year) => ({ value: year, label: `${year}학번` })),
              ]}
            />
          </div>
        </div>
      </div>

      {known && left > 0 ? (
        <>
          <h3>{Math.ceil(left / plan.load)}학기면 다 채워요</h3>
          <TermList terms={splitTerms(left, plan.load, reqCourses)} rowsFrom={6} />
        </>
      ) : null}

      <section className="z-grad-card" aria-label="내 학과 졸업요건 요약">
        <div className="z-grad-head">
          <h3>내 학과 졸업요건 요약</h3>
          {spec ? <span className="z-grad-basis">{spec.curriculumBasis}</span> : null}
        </div>
        {rule ? (
          <dl className="z-grad-stats">
            <div>
              <dt>졸업 최소</dt>
              <dd>{rule.graduation}학점</dd>
            </div>
            <div>
              <dt>단일전공</dt>
              <dd>{rule.single !== null ? `${rule.single}학점` : "확인 필요"}</dd>
            </div>
            <div>
              <dt>복수전공</dt>
              <dd>{rule.double !== null ? `${rule.double}학점` : "확인 필요"}</dd>
            </div>
            <div>
              <dt>부전공</dt>
              <dd>{rule.minor !== null ? `${rule.minor}학점` : "확인 필요"}</dd>
            </div>
            <div>
              <dt>교양 최소</dt>
              <dd>{rule.ge !== null ? `${rule.ge}학점` : ge ? `${ge.minCredits}학점` : "확인 필요"}</dd>
            </div>
            {rule.msc !== null ? (
              <div>
                <dt>MSC 최소</dt>
                <dd>{rule.msc}학점</dd>
              </div>
            ) : null}
          </dl>
        ) : (
          <p className="z-sub">
            {spec
              ? "이 모집단위는 세부 전공 선택 후 졸업학점이 정해지거나 공개 자료가 아직 없어요."
              : "공식 학과 목록에서 전공을 고르면 졸업학점·단일전공·교양 최소학점을 바로 보여 줘요."}
          </p>
        )}
        {rule?.note ? <p className="z-grad-note">{screenText(rule.note)}</p> : null}
        {second ? (
          <div className="z-grad-detail">
            <strong>복수전공 {second.name}</strong>
            <p>
              {screenText(
                second.credits !== null
                  ? `학과 표에 적힌 복수전공 이수학점은 ${second.credits}학점이에요. 주전공도 단일전공이 아니라 복수전공 학점을 봐요.`
                  : "공개된 표에서 복수전공 이수학점을 찾지 못했어요. 학과에 확인해 주세요.",
              )}{" "}
              <ExternalLink href={second.sourceUrl} label={`${second.name} 교과과정 원문 보기 (새 탭)`}>
                원문 보기
              </ExternalLink>
            </p>
            {second.notes.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        ) : null}
        {ge ? (
          <div className="z-grad-detail">
            <strong>
              {ge.label}{" "}
              {rule?.ge !== null && rule?.ge !== undefined && rule.ge !== ge.minCredits
                ? `(공통 교양표 최소 ${ge.minCredits}학점 · 학과 표와 다르면 교육과정 원문 우선)`
                : `(최소 ${ge.minCredits}학점)`}
            </strong>
            <ul className="z-ge">
              {ge.required.map((item) => (
                <li key={item.name}>
                  {item.name} <b>{item.credits}학점</b>
                </li>
              ))}
            </ul>
            {ge.note ? <p className="z-grad-note">{screenText(ge.note)}</p> : null}
          </div>
        ) : null}
        {spec?.assessment ? (
          <div className="z-grad-detail">
            <strong>학과 고유 졸업조건</strong>
            <p>{spec.assessment}</p>
            {graduationCertsOf(profile).map((item) => (
              <p key={item.label} className="z-grad-mine">
                내 {item.label}: {item.use}
              </p>
            ))}
          </div>
        ) : null}
        {spec?.accreditation ? (
          <div className="z-grad-detail">
            <strong>공학·건축학 인증</strong>
            <p>{spec.accreditation}</p>
          </div>
        ) : null}
        {spec?.teacherCert ? (
          <div className="z-grad-detail">
            <strong>교직과정</strong>
            <p>{spec.teacherCert}</p>
          </div>
        ) : null}
        {spec?.notes && spec.notes.length > 0 ? (
          <ul className="z-grad-notes">
            {spec.notes.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
        <div className="z-links" style={{ marginTop: 14 }}>
          {spec ? (
            <ExternalLink className="z-src" href={spec.sourceUrl} label={`${spec.majorName} 공식 교육과정 보기 (새 탭)`}>
              학과 교육과정 원문 보기
            </ExternalLink>
          ) : null}
          {ge ? (
            <ExternalLink className="z-src" href={ge.sourceUrl} label={`${ge.label} 원문 보기 (새 탭)`}>
              교양 기준 원문 보기
            </ExternalLink>
          ) : null}
        </div>
      </section>

      <section className="z-grad-card" aria-label="공통 졸업요건 체크리스트">
        <div className="z-grad-head">
          <h3>공통 졸업요건 체크</h3>
          <span className={`z-grad-basis${certDoneCount >= KGU_COMMON_GRADUATION.gradCertRequiredCount ? " z-ok" : ""}`}>
            졸업인증제 {certDoneCount} / {KGU_COMMON_GRADUATION.gradCertRequiredCount}영역
          </span>
        </div>
        <ul className="z-grad-checklist">
          {KGU_COMMON_GRADUATION.requirements.map((item) => {
            const checked = doneSet.has(item.id);
            return (
              <li key={item.id}>
                <button type="button" aria-pressed={checked} onClick={() => toggleGradCheck(item.id)}>
                  <span className="z-check-box" aria-hidden="true">{checked ? "✓" : ""}</span>
                  <span>
                    <strong>{item.name}</strong>
                    <em>{screenText(item.rule)}</em>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="z-grad-note" style={{ marginTop: 14 }}>
          졸업인증제 (2017학번 이후, 5개 영역 중 2개 이상 선택)
        </p>
        <ul className="z-grad-checklist">
          {certAreas.map(({ area, check, filled }) => (
            <li key={area.id}>
              <button
                type="button"
                aria-pressed={filled}
                disabled={check?.met === true}
                onClick={() => toggleGradCheck(`cert:${area.id}`)}
              >
                <span className="z-check-box" aria-hidden="true">{filled ? "✓" : ""}</span>
                <span>
                  <strong>{area.name}</strong>
                  <em>{screenText(area.rule)}</em>
                  {area.tourismRule ? <em>{screenText(area.tourismRule)}</em> : null}
                  {check ? <em className="z-grad-hint">{screenText(check.text)}</em> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** 공식 학과 필수과목(학부·전공) + 필수·핵심교양 + 지정 전공선택 풀 + 학생이 직접 적은 남은 과목을 함께 관리한다. */
export function CoursesPane({ profile, setPlan }: PlanPaneProps) {
  const { plan } = profile;
  const [name, setName] = useState("");
  const spec = findMajorGraduation(profile.major);
  const takenSet = new Set(plan.takenCourses);
  /** 직접 적은 과목을 들었다. 학교 목록에도 있으면 그 이름으로 적어, 위의 필수과목에서도 같이 끝나게 한다 */
  const heardOwn = (course: string): void => {
    const official = remainingRequiredCourses({ ...profile, plan: { ...plan, required: [] } }).find((item) => courseKey(item.name) === courseKey(course));
    setPlan({ required: plan.required.filter((item) => item !== course), takenCourses: [...takenSet, official?.name ?? course] });
  };
  const reqCourses = remainingRequiredCourses(profile);
  const terms = splitTerms(leftCredits(profile), plan.load, reqCourses);
  const termOf = (course: string): string =>
    terms.find((term) => term.blocks.some((block) => block.required && block.name === course))?.name ?? "";

  const toggleTaken = (courseName: string): void => {
    const next = takenSet.has(courseName)
      ? plan.takenCourses.filter((item) => item !== courseName)
      : [...plan.takenCourses, courseName];
    setPlan({ takenCourses: next });
  };

  const add = (event: FormEvent): void => {
    event.preventDefault();
    const course = name.trim().slice(0, REQUIRED_NAME_MAX);
    if (!course) return;
    setPlan({ required: [...new Set([...plan.required, course])].slice(0, REQUIRED_MAX) });
    setName("");
  };

  const second = secondMajorPlan(profile);
  const secondRequired = second?.required ?? [];
  const facultyRequired = spec?.facultyRequired ?? [];
  const majorRequired = spec?.majorRequired ?? null;
  const officialList = [
    ...facultyRequired.map((item) => ({ ...item, kindLabel: "학부필수" as const })),
    ...(majorRequired ?? []).map((item) => ({ ...item, kindLabel: "전공필수" as const })),
  ];
  const general = generalEducationFor(profile.major, profile.admissionYear);
  const generalCourses = generalRequiredCoursesFor(profile.major, profile.admissionYear);
  const generalTaken = generalCourses.filter((item) => takenSet.has(item.name)).length;
  const uncounted = general ? uncountedGeneralEducation(general) : [];
  const core = coreEducation(profile);
  const accredited = core?.accredited.join("·") ?? "";
  const officialRemaining = officialList.filter((item) => !takenSet.has(item.name)).length;
  const facElecTaken = spec?.facultyElective
    ? spec.facultyElective.courses.filter((item) => takenSet.has(item.name)).length
    : 0;
  const desElecTaken = spec?.designatedElectives
    ? spec.designatedElectives.courses.filter((item) => takenSet.has(item.name)).length
    : 0;

  return (
    <>
      <h2>
        {reqCourses.length > 0 && plan.takenCourses.length === 0 && plan.required.length === 0
          ? `필수과목은 ${reqCourses.length}개예요`
          : reqCourses.length > 0
            ? `남은 필수과목이 ${reqCourses.length}개예요`
          : officialList.length > 0 || generalCourses.length > 0
            ? core === null || core.left === 0
              ? "공식 필수과목을 다 챙겼어요"
              : core.accreditedDone
                ? "공학인증 대상자면 필수과목을 다 챙겼어요"
                : core.done > 0
                  ? `핵심교양이 ${core.left}영역 남았어요`
                  : "필수과목은 다 챙겼어요. 핵심교양도 체크해 주세요"
            : "남은 필수과목을 적어 주세요"}
      </h2>
      <p className="z-sub">
        {spec
          ? `${spec.majorName} · ${spec.curriculumBasis} 기준이에요. ${plan.takenCourses.length === 0 ? "이미 들은 과목을 눌러 주세요. 그래야 남은 과목이 나와요." : "이미 들은 과목을 누르면 남은 학기 계획에서 빠져요."}`
          : "공식 학과 목록에서 전공을 고르면 필수과목을 자동으로 보여 줘요. 지금은 직접 적어 둘 수 있어요."}{" "}
        {spec ? (
          <ExternalLink href={spec.sourceUrl} label={`${spec.majorName} 교과과정 원문 보기 (새 탭)`}>
            원문 보기
          </ExternalLink>
        ) : null}
      </p>

      {officialList.length > 0 ? (
        <section className="z-grad-card" aria-label="공식 필수과목">
          <div className="z-grad-head">
            <h3>공식 필수과목 ({officialList.length - officialRemaining} / {officialList.length} 완료)</h3>
          </div>
          <ul className="z-courses">
            {officialList.map((course) => {
              const taken = takenSet.has(course.name);
              const plannedTerm = taken ? "" : termOf(course.name);
              return (
                <li key={`${course.kindLabel}-${course.name}`}>
                  <button type="button" aria-pressed={taken} onClick={() => toggleTaken(course.name)}>
                    <span className="z-check-box" aria-hidden="true">{taken ? "✓" : ""}</span>
                    <span>
                      <strong>{courseText(course.name)}</strong>
                      <span className="z-course-meta">
                        {course.kindLabel}
                        {course.credits !== null ? ` · ${course.credits}학점` : ""}
                        {course.term ? ` · ${course.term}` : ""}
                      </span>
                    </span>
                    <em>{taken ? "이수 완료" : plannedTerm || "미이수"}</em>
                  </button>
                </li>
              );
            })}
          </ul>
          {spec && majorRequired === null ? (
            <p className="z-grad-note">
              학부 공통 필수과목이에요. 세부 전공을 고르면 전공필수 과목까지 함께 표시돼요.
            </p>
          ) : null}
        </section>
      ) : spec && majorRequired !== null ? (
        <p className="z-grad-note" style={{ marginTop: 14 }}>
          공식 교육과정 표 기준 별도 전공필수·학부필수 과목이 없어요.
        </p>
      ) : spec && majorRequired === null ? (
        <p className="z-grad-note" style={{ marginTop: 14 }}>
          아직 공개된 공식 전공필수 과목표가 없어요(또는 세부 전공 선택 전). 아래에서 직접 추가해 관리할 수 있어요.
        </p>
      ) : null}

      {second ? (
        <section className="z-grad-card" aria-label="복수전공 필수과목">
          <div className="z-grad-head">
            <h3>
              복수전공 필수과목
              {secondRequired.length > 0
                ? ` (${secondRequired.filter((item) => takenSet.has(item.name)).length} / ${secondRequired.length} 완료)`
                : ""}
            </h3>
            <span className="z-grad-basis">{second.name}</span>
          </div>
          {secondRequired.length > 0 ? (
            <ul className="z-courses">
              {secondRequired.map((course) => {
                const taken = takenSet.has(course.name);
                return (
                  <li key={course.name}>
                    <button type="button" aria-pressed={taken} onClick={() => toggleTaken(course.name)}>
                      <span className="z-check-box" aria-hidden="true">{taken ? "✓" : ""}</span>
                      <span>
                        <strong>{courseText(course.name)}</strong>
                        <span className="z-course-meta">
                          전공필수
                          {course.credits !== null ? ` · ${course.credits}학점` : ""}
                          {course.term ? ` · ${course.term}` : ""}
                        </span>
                      </span>
                      <em>{taken ? "이수 완료" : termOf(course.name) || "미이수"}</em>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <p className="z-grad-note">
            {secondRequired.length > 0
              ? "학과의 전공필수 과목이에요. 복수전공에서 꼭 들어야 하는 과목은 학과마다 달라서 학과에 확인해 주세요."
              : "이 학과는 공개된 전공필수 과목이 없어요. 복수전공에서 들어야 하는 과목은 학과에 확인해 주세요."}
          </p>
        </section>
      ) : null}

      {general && generalCourses.length > 0 ? (
        <section className="z-grad-card" aria-label="필수교양">
          <div className="z-grad-head">
            <h3>
              필수교양 ({generalTaken} / {generalCourses.length} 완료)
            </h3>
            <span className="z-grad-basis">{general.label}</span>
          </div>
          <ul className="z-courses">
            {generalCourses.map((course) => {
              const taken = takenSet.has(course.name);
              return (
                <li key={course.name}>
                  <button type="button" aria-pressed={taken} onClick={() => toggleTaken(course.name)}>
                    <span className="z-check-box" aria-hidden="true">{taken ? "✓" : ""}</span>
                    <span>
                      <strong>{courseText(course.name)}</strong>
                      <span className="z-course-meta">
                        필수교양{course.credits !== null ? ` · ${course.credits}학점` : ""}
                        {course.hint ? screenText(` · ${course.hint}`) : ""}
                      </span>
                    </span>
                    <em>{taken ? "이수 완료" : termOf(course.name) || "미이수"}</em>
                  </button>
                </li>
              );
            })}
          </ul>
          {uncounted.length > 0 ? (
            <p className="z-grad-note">
              {uncounted.map((item) => `${item.name} ${item.credits}학점`).join(", ")}은 고를 수 있는 과목이 많아서 여기서 세지 않아요. KUTIS에서
              확인해 주세요.
            </p>
          ) : null}
          {profile.admissionYear === "" ? <p className="z-grad-note">입학년도를 고르면 내 학번 기준으로 바뀌어요.</p> : null}
          <ExternalLink className="z-src" href={general.sourceUrl} label={`${general.label} 원문 보기 (새 탭)`}>
            교양 기준 원문 보기
          </ExternalLink>
        </section>
      ) : null}

      {core ? (
        <section className="z-grad-card" aria-label="핵심교양">
          <div className="z-grad-head">
            <h3>
              핵심교양 ({Math.min(core.done, core.needed)} / {core.needed}영역 완료)
            </h3>
            <span className="z-grad-basis">{KGU_CORE_BASIS}</span>
          </div>
          <p className="z-grad-note">
            {core.needed === core.areas.length ? "영역마다 1과목 이상" : `${core.areas.length}개 영역 중 ${core.needed}개에서 1과목 이상씩`}, 합쳐서{" "}
            {screenText(`${core.credits}학점 이상`)} 들어야 해요. {accredited ? `공학인증 대상자는 그 대신 ${accredited}${objectParticle(accredited)} 들어요. ` : ""}들은 영역을 누르거나 아래에서 과목을 골라 주세요.
          </p>
          <ul className="z-courses">
            {core.areas.map((item) => (
              <li key={item.area.id}>
                <button type="button" aria-pressed={item.done} onClick={() => setPlan(toggleCoreArea(plan, item))}>
                  <span className="z-check-box" aria-hidden="true">{item.done ? "✓" : ""}</span>
                  <span>
                    <strong>{item.area.name}</strong>
                    <span className="z-course-meta">
                      {item.heard.length > 0 ? item.heard.join(", ") : item.done ? "직접 체크했어요" : `고를 과목 ${item.area.courses.length}개`}
                    </span>
                  </span>
                  <em>{item.done ? "이수 완료" : core.left > 0 ? "미이수" : "선택"}</em>
                </button>
              </li>
            ))}
          </ul>
          {core.accreditedDone ? (
            <p className="z-core-accredited">
              {accredited}{objectParticle(accredited)} 모두 들었어요. 공학인증 대상자면 핵심교양을 다 채운 거예요. 아니면 다른 영역에서 {core.left}과목이 더 필요해요.
            </p>
          ) : null}
          <details className="z-core-more">
            <summary>들은 과목 이름으로 고르기</summary>
            {core.areas.map(({ area }) => (
              <div key={area.id}>
                <h4>{area.name}</h4>
                <div className="z-pool-chips">
                  {area.courses.map((course) => (
                    <button key={course.name} type="button" aria-pressed={takenSet.has(course.name)} onClick={() => toggleTaken(course.name)}>
                      {course.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </details>
          <p className="z-grad-note">
            학기마다 열리는 과목이 달라요. 목록에 없는 과목을 들었으면 영역을 직접 눌러 주세요. 어느 영역으로 인정되는지는 KUTIS에서 확인해 주세요.
          </p>
          <ExternalLink className="z-src" href={KGU_CURRICULUM_URL} label="학교 교육과정 원문 보기 (새 탭)">
            학교 교육과정 원문 보기
          </ExternalLink>
        </section>
      ) : null}

      {spec?.facultyElective ? (
        <section className="z-grad-card" aria-label="학부기초선택">
          <div className="z-grad-head">
            <h3>학부기초선택 ({facElecTaken} / {spec.facultyElective.choose}과목 선택)</h3>
          </div>
          <div className="z-pool-chips">
            {spec.facultyElective.courses.map((course) => (
              <button
                key={course.name}
                type="button"
                aria-pressed={takenSet.has(course.name)}
                onClick={() => toggleTaken(course.name)}
              >
                {course.name}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {spec?.designatedElectives ? (
        <section className="z-grad-card" aria-label="지정 전공선택">
          <div className="z-grad-head">
            <h3>지정 전공선택 ({desElecTaken} / {spec.designatedElectives.choose}과목 선택)</h3>
          </div>
          {spec.designatedElectives.note ? (
            <p className="z-grad-note">{screenText(spec.designatedElectives.note)}</p>
          ) : null}
          <div className="z-pool-chips">
            {spec.designatedElectives.courses.map((course) => (
              <button
                key={course.name}
                type="button"
                aria-pressed={takenSet.has(course.name)}
                onClick={() => toggleTaken(course.name)}
              >
                {course.name}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <h3>직접 추가한 남은 과목</h3>
      <form className="z-addform" onSubmit={add}>
        <input
          type="text"
          value={name}
          maxLength={REQUIRED_NAME_MAX}
          placeholder="과목 이름"
          aria-label="남은 필수과목 이름"
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className="z-btn z-n">
          담기
        </button>
      </form>
      <ul className="z-own-courses">
        {plan.required.map((course) => (
          <li key={course}>
            <strong>{course}</strong>
            <em>{termOf(course) ? `${termOf(course)}에 담아요` : "학기를 더 잡아야 해요"}</em>
            <button
              type="button"
              aria-label={`${course} 들었어요`}
              onClick={() => heardOwn(course)}
            >
              들었어요
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function MoneyPane({
  profile,
  groups,
  setProfile,
}: {
  readonly profile: ManagerProfile;
  readonly groups: FitGroups | null;
  readonly setProfile: (patch: ProfilePatch) => void;
}) {
  const youthState = useYouthPolicies(studentSido(profile.region, profile.campus));
  const today = useMemo(() => todayKst(Date.now()), []);
  const youthTop = useMemo(() => {
    if (youthState.status !== "ready") return [];
    return rankYouthPolicies(youthState.data.items, {
      region: profile.region,
      campus: profile.campus,
      ageRange: ageRangeFromBirthYear(profile.birthYear),
      hideOtherRegions: true,
      codes: youthCodesOf(profile, Date.now()),
      today,
    }).slice(0, 4);
  }, [youthState, profile, today]);

  const foundations = usePublicScholarships();
  const mine = foundations.status === "ready" ? myFoundations(foundations.list.items, profile, Date.now()) : [];

  if (!groups) return <h2>장학·지원금</h2>;
  const bracket = effectiveBracket(profile);
  const quick = quickNeeds(groups);
  const gaps = scholarshipGaps(profile);
  const gapsText = gaps.join("·");
  const gapsLast = gaps[gaps.length - 1] ?? "";
  return (
    <>
      <h2>{gaps.length > 0 ? `장학금 후보가 ${fitCount(groups)}개예요` : `신청해 볼 장학금이 ${fitCount(groups)}개예요`}</h2>
      <p className="z-sub">
        {gaps.length > 0
          ? `${gapsText}${objectParticle(gapsLast)} 넣으면 나에게 맞는 것만 남겨요. 바로 아래에서 넣을 수 있어요.`
          : screenText(`조건에 안 맞는 장학금은 뺐어요. 아래에 ${mine.length > 0 ? `재단·기업 장학금 ${mine.length}건과 ` : ""}온통청년 청년정책·지원금도 있어요.`)}
      </p>
      <div className="z-quick">
        <h3>
          {quick.count > 0
            ? `${quick.labels.join(", ")}을 알려 주면 ${quick.count}개의 결과가 정해져요`
            : "판정에 쓰는 정보예요"}
        </h3>
        <div>
          <label>
            지난 학기 평점
            <input
              type="text"
              inputMode="decimal"
              maxLength={4}
              placeholder="예: 3.8"
              value={profile.gpa}
              onChange={(event) => setProfile({ gpa: event.target.value.replace(/[^0-9.]/g, "") })}
            />
          </label>
          <label>
            지난 학기 이수학점
            <input
              type="text"
              inputMode="numeric"
              maxLength={2}
              placeholder="예: 18"
              value={profile.credits}
              onChange={(event) => setProfile({ credits: event.target.value.replace(/\D/g, "") })}
            />
          </label>
          <label className="z-ddbox">
            학자금 지원구간
            <Dropdown
              aria-label="학자금 지원구간"
              value={bracket === null ? "" : String(bracket)}
              onChange={(value) => setProfile({ bracket: value })}
              options={[
                { value: "", label: "잘 모르겠어요" },
                { value: "0", label: "기초·차상위" },
                ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((value) => ({ value: String(value), label: `${value}구간` })),
              ]}
            />
          </label>
        </div>
      </div>
      <FitBoard groups={groups} linked={["mj1", "mj2"]}>
        <CertPath profile={profile} setProfile={setProfile} />
      </FitBoard>
      {mine.length > 0 ? (
        <section className="z-grad-card" aria-label="재단·기업 장학금">
          <div className="z-grad-head">
            <h3>재단·기업 장학금</h3>
            <span className="z-grad-basis">내 학년·계열에 맞는 {mine.length}건</span>
          </div>
          <ul className="z-mini">
            {mine.slice(0, 4).map((item) => (
              <li key={`${item.name}|${item.org ?? ""}|${item.end}`}>
                <div>
                  <strong>{screenText(kosafTitle(item))}</strong>
                  <em>
                    {monthDay(item.end)}까지{item.support ? ` · ${screenText(item.support)}` : ""}
                  </em>
                </div>
                <NavLink className="z-src" href="/recommend#public" aria-label={`${kosafTitle(item)} 대상 보기`}>
                  대상 보기
                </NavLink>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {youthTop.length > 0 ? (
        <section className="z-grad-card" aria-label="온통청년 맞춤 청년정책">
          <div className="z-grad-head">
            <h3>온통청년 · 내 지역·전국 맞춤 정책</h3>
            <span className="z-grad-basis">상위 {youthTop.length}건</span>
          </div>
          <ul className="z-mini">
            {youthTop.map(({ policy, daysLeft }) => (
              <li key={policy.plcyNo}>
                <div>
                  <strong>{screenText(policy.title)}</strong>
                  <em>
                    {policy.lclsfNm || "청년정책"} · {formatYouthPolicyRegionLabel(policy)}
                    {daysLeft !== null ? screenText(daysLeft === 0 ? " · 오늘 마감" : ` · ${daysLeft}일 남음`) : ""}
                  </em>
                </div>
                <ExternalLink
                  className="z-src"
                  href={policy.sourceUrl}
                  label={`${policy.title} 원문 보기 (새 탭)`}
                >
                  원문 보기
                </ExternalLink>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="z-links">
        <NavLink className="z-src" href="/recommend">
          장학·지원금 전체 보기
        </NavLink>
        <NavLink className="z-src" href="/info">
          내 정보 더 채우기
        </NavLink>
      </div>
    </>
  );
}

function JobsPane({
  profile,
  setProfile,
  rankedJobs,
  demoMode,
}: {
  readonly profile: ManagerProfile;
  readonly setProfile: (patch: ProfilePatch) => void;
  readonly rankedJobs: readonly EvaluatedJob[];
  readonly demoMode: boolean;
}) {
  const specs = specsOf(profile);
  const topImpact = computeSkillImpact(rankedJobs, 1)[0] ?? null;
  const topBenefit = topImpact ? findMiraeJobkkiBenefitForItem(topImpact.label, profile) : null;
  const savedCount = profile.plan.savedJobs.length;
  return (
    <>
      <h2>
        {!hasCareerInfo(profile)
          ? "스펙이나 희망 직무를 고르면 맞는 공고를 찾아요"
          : demoMode
          ? `추천 후보 ${rankedJobs.length}곳을 미리 보고 있어요`
          : `진행 중인 공고가 ${rankedJobs.length}곳이에요`}
      </h2>
      <p className="z-sub">
        {demoMode
          ? "지금은 예시 체험 공고예요. 인턴·취업 AI 화면에서 희망 직무·기술을 넣고 AI 분석을 받아 보세요."
          : "희망 직무·스펙에 맞춰 정리한 순서예요. AI 맞춤 분석과 지원 현황 관리는 전용 화면에서 할 수 있어요."}
        {savedCount > 0 ? ` 관심 저장한 공고는 ${savedCount}개예요.` : ""}
      </p>
      <div className="z-links" style={{ marginTop: 12 }}>
        <NavLink className="z-btn z-n" href="/jobs">
          인턴·취업 AI 추천 자세히 보기
        </NavLink>
        <ExternalLink className="z-src" href={CAREER_NOTICE_URL} label="인재개발처 공지 열기 (새 탭)">
          인재개발처 공지 열기
        </ExternalLink>
      </div>
      <h3>내 스펙</h3>
      <div className="z-chips">
        {SPECS.map((spec) => (
          <button
            key={spec.key}
            type="button"
            aria-pressed={specs.includes(spec.key)}
            onClick={() => setProfile((now) => toggleSpec(now, spec.key))}
          >
            {spec.label}
          </button>
        ))}
      </div>
      {topImpact ? (
        <p className="z-sub" style={{ marginTop: 14 }}>
          지금 <strong>{topImpact.label}</strong>을 더하면 {topImpact.count}곳에 더 유리해져요.
          {topBenefit ? (
            <>
              {" "}
              <NavLink href={topBenefit.href}>{topBenefit.label} 보기 →</NavLink>
            </>
          ) : null}
        </p>
      ) : null}
      <h3>{demoMode ? "추천 미리보기 (예시)" : "우선 추천 공고"}</h3>
      <ol className="z-jobs2">
        {rankedJobs.slice(0, 5).map((entry) => (
          <li
            key={entry.job.id}
            className={entry.score >= 75 && entry.eligible ? "z-fit" : undefined}
          >
            <div>
              <strong>{screenText(entry.job.title)}</strong>
              <span className="z-need">
                <i className="z-y">{entry.job.company}</i>
                <i>{JOB_EMPLOYMENT_TYPE_LABELS[entry.job.employmentType]}</i>
                <i>{JOB_SOURCE_LABELS[entry.job.source]}</i>
                {entry.missingSpecs.map((need) => (
                  <i key={need}>{specLabel(need)} 필요</i>
                ))}
              </span>
            </div>
            <b>{entry.score}점</b>
            <ExternalLink
              className="z-src"
              href={jobSourceUrl(entry.job)}
              label={`${entry.job.title} ${sourceLinkText(jobSourceUrl(entry.job), "원문 보기")} (새 탭)`}
            >
              {sourceLinkText(jobSourceUrl(entry.job), "원문 보기")}
            </ExternalLink>
          </li>
        ))}
      </ol>
    </>
  );
}
