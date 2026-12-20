import { computeSkillImpact, rankJobPostings, type EvaluatedJob, type JobPosting } from "@kgu/shared";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";

import { ExternalLink, NavLink } from "@/components/site/nav-link";
import { FitBoard } from "@/components/zip/fit-board";
import { DeskCalendar, GradZipper, Sticker, TermList, useNow, ZipStyle } from "@/components/zip/parts";
import { DEMO_JOB_POSTINGS, JOB_EMPLOYMENT_TYPE_LABELS, JOB_SOURCE_LABELS } from "@/content/job-catalog";
import {
  CAREER_NOTICE_URL,
  GRADUATION_SOURCE_URL,
  MY_META,
  SPECS,
  TOPICS,
  ZIP_NAME,
  type TopicKey,
} from "@/content/zip";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { useScreenTitle } from "@/hooks/use-screen-title";
import {
  buildDates,
  buildTodos,
  earnedCredits,
  fitCount,
  fitGroups,
  graduationCredits,
  isGuessed,
  leftCredits,
  leftText,
  myResults,
  nextDate,
  quickNeeds,
  specLabel,
  specsOf,
  splitTerms,
  toggleSpec,
  type FitGroups,
  type Todo,
  type TodoGroup,
} from "@/lib/campus";
import {
  buildCareerProfilePayload,
  fetchLiveJobs,
  findMiraeJobkkiBenefitForItem,
} from "@/lib/jobs-client";
import {
  analyze,
  effectiveBracket,
  withoutReceived,
  type ManagerProfile,
} from "@/lib/manager-engine";
import { todayKst } from "@/lib/month-grid";
import {
  DEFAULT_PLAN,
  EARNED_MAX,
  LOADS,
  REQUIRED_MAX,
  REQUIRED_NAME_MAX,
  type StudentPlan,
} from "@/lib/student-plan";
import { useAppStore } from "@/state/app-store";
import { useManager } from "@/state/manager-store";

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
    saveError,
    retrySave,
    pendingMerge,
    resolveMerge,
    isDemoPreset,
    loadDemoStudent,
    clearDemoStudent,
  } = useManager();
  const { schedules } = useAppStore();
  const { profile, prepared } = state;
  const { plan } = profile;
  const now = useNow();
  const [tab, setTab] = useState<Tab>("todo");
  const [undo, setUndo] = useState<Todo | null>(null);
  const [wiping, setWiping] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [jobFeedMode, setJobFeedMode] = useState<"live" | "demo">("demo");
  const [jobList, setJobList] = useState<readonly JobPosting[]>(DEMO_JOB_POSTINGS);
  const workRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const apiBase = process.env.EXPO_PUBLIC_API_URL?.trim();
  useScreenTitle(MY_META.title, { full: true });
  useFocusTitleOnNavigate("screen-title-my");

  useEffect(() => {
    let cancelled = false;
    void fetchLiveJobs(apiBase).then((result) => {
      if (cancelled) return;
      setJobFeedMode(result.mode);
      setJobList(result.jobs);
    });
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

  useEffect(() => {
    if (!undo) return undefined;
    const timer = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(timer);
  }, [undo]);

  const today = now === null ? null : todayKst(now);
  const dates = useMemo(() => buildDates(schedules, profile), [schedules, profile]);
  const todos = useMemo(
    () =>
      now === null
        ? EMPTY_TODOS
        : buildTodos({
            profile,
            schedules,
            prepared,
            nameOf: (sid) => catalog.find((item) => item.id === sid)?.name ?? null,
            nowMs: now,
          }),
    [profile, schedules, prepared, catalog, now],
  );

  const groups = useMemo(
    () =>
      now === null ? null : fitGroups(analyze(withoutReceived(catalog, state.received, now), profile, now), profile, now),
    [catalog, state.received, profile, now],
  );

  const rankedJobs = useMemo(
    () =>
      rankJobPostings(
        jobList,
        buildCareerProfilePayload(profile),
        now === null ? "2026-12-20T09:00:00+09:00" : new Date(now).toISOString(),
      ),
    [jobList, profile, now],
  );
  const openRankedJobs = useMemo(
    () => rankedJobs.filter((entry) => entry.phase !== "closed"),
    [rankedJobs],
  );

  const setPlan = (patch: Partial<StudentPlan>): void => setProfile({ plan: { ...plan, ...patch } });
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
            {ready ? "질문 다섯 개에 먼저 답해 주세요" : "내 대학생활"}
          </h1>
          {ready ? (
            <>
              <p>답하면 지금 할 일과 남은 학점, 장학금을 여기에 모아 보여 줘요.</p>
              <p style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center" }}>
                <a className="z-btn z-o" href="/#ask">
                  내 정보 넣기
                </a>
                <button
                  type="button"
                  className="z-btn"
                  disabled={demoBusy}
                  onClick={() => {
                    setDemoBusy(true);
                    void loadDemoStudent().finally(() => setDemoBusy(false));
                  }}
                >
                  {demoBusy ? "불러오는 중…" : "데모 학생으로 10초 체험하기"}
                </button>
              </p>
            </>
          ) : (
            <p>불러오고 있어요.</p>
          )}
        </main>
      </div>
    );
  }

  const first = todos.now[0];
  const after = todos.soon[0];
  const results = myResults(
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
    credits: () => <CreditsPane profile={profile} setPlan={setPlan} />,
    plan: () => <CoursesPane profile={profile} setPlan={setPlan} />,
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
              ? `${next.kind === "deadline" ? "다음 마감은" : "다음 일정은"} ${results.calendar.value}${results.calendar.value === "오늘" ? "이에요" : "예요"}`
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
            <span>{profile.major}</span> <span>{profile.year}학년</span>
            <NavLink href="/info">내 정보 고치기</NavLink>
            <NavLink href="/jobs">인턴·취업 AI</NavLink>
            <NavLink href="/recommend">장학닷컴</NavLink>
          </p>
          <NavLink className="z-login" href={signedIn ? "/login" : "/login?next=/my"}>
            {signedIn ? "내 계정" : "로그인"}
          </NavLink>
        </div>
        {isDemoPreset ? (
          <div
            role="status"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              padding: "10px 14px",
              marginTop: 10,
              borderRadius: 12,
              background: "#FFF4CC",
              border: "1px solid #D9A400",
              color: "#5C3A00",
              fontSize: 14,
            }}
          >
            <span>데모 학생(경기대 3학년 예시)으로 체험 중이에요.</span>
            <button
              type="button"
              className="z-did"
              disabled={demoBusy}
              onClick={() => {
                setDemoBusy(true);
                void clearDemoStudent().finally(() => setDemoBusy(false));
              }}
            >
              {demoBusy ? "초기화 중…" : "데모 초기화"}
            </button>
          </div>
        ) : null}
        <section className="z-now" aria-live="polite" aria-labelledby="screen-title-my">
          <div>
            <h1 id="screen-title-my" tabIndex={-1} ref={headRef}>
              {first ? first.headline : todos.done.length > 0 ? "지금 할 일은 다 했어요" : "지금 급한 일은 없어요"}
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
                {first.sourceUrl ? (
                  <ExternalLink className="z-src" href={first.sourceUrl} label={`${first.title} 공지 원문 보기 (새 탭)`}>
                    공지 원문 보기
                  </ExternalLink>
                ) : null}
              </div>
            ) : null}
          </div>
          <Sticker topic={first?.topic ?? "calendar"} className="z-nowimg" />
        </section>
        <GradZipper
          earned={earnedCredits(profile)}
          total={graduationCredits(profile.major)}
          guessed={isGuessed(profile)}
        />
      </header>

      {pendingMerge ? (
        <div className="z-alert" role="alert">
          <div>
            <span>로그인하기 전에 이 브라우저에서 넣은 정보가 있어요.</span>
            <button type="button" onClick={() => void resolveMerge("merge")}>
              내 계정에 합치기
            </button>
            <button type="button" onClick={() => void resolveMerge("keep-account")}>
              계정 정보만 쓰기
            </button>
          </div>
        </div>
      ) : null}
      {saveError ? (
        <div className="z-alert" role="alert">
          <div>
            <span>내 계정에 저장하지 못했어요. 연결을 확인해 주세요.</span>
            <button type="button" onClick={() => void retrySave()}>
              다시 저장
            </button>
          </div>
        </div>
      ) : null}

      <div className="z-work" ref={workRef}>
        <nav className="z-rail" aria-label="내 대학생활">
          {TABS.map(({ key, name, topic }) => (
            <a key={key} href={`#${key}`} aria-current={tab === key ? "page" : undefined}>
              {topic ? <Sticker topic={topic} /> : <img src="/zip/idcard.webp" width={564} height={454} alt="" />}
              <span>
                <em>{name}</em>
                <strong>
                  {topic
                    ? results[topic].value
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
            "답한 내용은 내 계정에 저장돼요."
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
                  setProfile({ plan: DEFAULT_PLAN });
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
              <strong>{todo.title}</strong>
              <em>{todo.sub}</em>
              {todo.more ? <em className="z-more">{todo.more}</em> : null}
            </div>
            {todo.right ? <b>{todo.right}</b> : <span />}
            {todo.sourceUrl ? (
              <ExternalLink className="z-src" href={todo.sourceUrl} label={`${todo.title} 원문 보기 (새 탭)`}>
                원문 보기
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
  const groups = [
    ["now", "지금 할 수 있어요"],
    ["soon", "곧 시작해요"],
    ["prep", "틈날 때 준비해요"],
  ] as const;
  return (
    <>
      <h2>할 일</h2>
      {groups.map(([key, title]) =>
        todos[key].length > 0 ? (
          <div key={key}>
            <h3>{title}</h3>
            <TodoRows items={todos[key]} onDone={onDone} />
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

type PlanPaneProps = { readonly profile: ManagerProfile; readonly setPlan: (patch: Partial<StudentPlan>) => void };

function CreditsPane({ profile, setPlan }: PlanPaneProps) {
  const { plan } = profile;
  const earned = earnedCredits(profile);
  const left = leftCredits(profile);
  const total = graduationCredits(profile.major);
  const [typing, setTyping] = useState<string | null>(null);
  const put = (value: number): void => setPlan({ earned: Math.min(EARNED_MAX, Math.max(0, value)), guessed: false });
  return (
    <>
      <h2>{left > 0 ? `졸업까지 ${leftText(profile)} 남았어요` : "졸업 학점을 다 채웠어요"}</h2>
      <p className="z-sub">
        {isGuessed(profile) ? "학년으로 어림한 값이에요. 들은 학점을 맞게 고쳐 주세요. " : ""}
        졸업 학점은 {total}학점으로 계산했어요. 학과마다 다를 수 있으니{" "}
        <ExternalLink href={GRADUATION_SOURCE_URL} label="학교 졸업요건 보기 (새 탭)">
          학교 졸업요건
        </ExternalLink>
        도 확인해 주세요.
      </p>
      <div className="z-set2">
        <div>
          <h3>지금까지 들은 학점</h3>
          <div className="z-count">
            <button type="button" aria-label="3학점 빼기" onClick={() => put(earned - 3)}>
              −
            </button>
            <label>
              <span className="z-sr">들은 학점</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={3}
                value={typing ?? String(earned)}
                onFocus={(event) => event.target.select()}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, "");
                  setTyping(digits);
                  put(Number(digits) || 0);
                }}
                onBlur={() => setTyping(null)}
              />{" "}
              학점
            </label>
            <button type="button" aria-label="3학점 더하기" onClick={() => put(earned + 3)}>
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
      </div>
      {left > 0 ? (
        <>
          <h3>{Math.ceil(left / plan.load)}학기면 다 채워요</h3>
          <TermList terms={splitTerms(left, plan.load, plan.required)} rowsFrom={6} />
        </>
      ) : null}
    </>
  );
}

/** 학과별 공식 과목표가 들어오기 전까지는 학생이 남은 필수과목을 직접 적는다(지어내지 않는다). */
function CoursesPane({ profile, setPlan }: PlanPaneProps) {
  const { plan } = profile;
  const [name, setName] = useState("");
  const terms = splitTerms(leftCredits(profile), plan.load, plan.required);
  const termOf = (course: string): string =>
    terms.find((term) => term.blocks.some((block) => block.required && block.name === course))?.name ?? "";
  const add = (event: FormEvent): void => {
    event.preventDefault();
    const course = name.trim().slice(0, REQUIRED_NAME_MAX);
    if (!course) return;
    setPlan({ required: [...new Set([...plan.required, course])].slice(0, REQUIRED_MAX) });
    setName("");
  };
  return (
    <>
      <h2>{plan.required.length > 0 ? `필수과목이 ${plan.required.length}개 남았어요` : "남은 필수과목을 적어 주세요"}</h2>
      <p className="z-sub">
        적어 두면 학기마다 나눠 담고, 수강신청 때 알려 줘요. 학과별 과목표는 준비하고 있어서 지금은 직접 적어야 해요.
      </p>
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
              onClick={() => setPlan({ required: plan.required.filter((item) => item !== course) })}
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
  readonly setProfile: (patch: Partial<ManagerProfile>) => void;
}) {
  if (!groups) return <h2>장학금</h2>;
  const bracket = effectiveBracket(profile);
  const quick = quickNeeds(groups);
  return (
    <>
      <h2>신청해 볼 장학금이 {fitCount(groups)}개예요</h2>
      <p className="z-sub">조건에 안 맞는 장학금은 뺐어요. 최종 자격과 금액은 공고에서 확인해요.</p>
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
          <label>
            학자금 지원구간
            <select
              value={bracket === null ? "" : String(bracket)}
              onChange={(event) => setProfile({ bracket: event.target.value, basic: false, nearPoor: false })}
            >
              <option value="">잘 모르겠어요</option>
              <option value="0">기초·차상위</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((value) => (
                <option key={value} value={value}>
                  {value}구간
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <FitBoard groups={groups} />
      <div className="z-links">
        <NavLink className="z-src" href="/recommend">
          장학닷컴에서 자세히 보기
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
  readonly setProfile: (patch: Partial<ManagerProfile>) => void;
  readonly rankedJobs: readonly EvaluatedJob[];
  readonly demoMode: boolean;
}) {
  const specs = specsOf(profile);
  const topImpact = computeSkillImpact(rankedJobs, 1)[0] ?? null;
  const topBenefit = topImpact ? findMiraeJobkkiBenefitForItem(topImpact.label) : null;
  const savedCount = profile.plan.savedJobs.length;
  return (
    <>
      <h2>
        {demoMode
          ? `추천 후보 ${rankedJobs.length}곳을 미리 보고 있어요`
          : `내 조건에 맞는 공고가 ${rankedJobs.length}곳 있어요`}
      </h2>
      <p className="z-sub">
        {demoMode
          ? "지금은 예시 체험 공고예요. 인턴·취업 AI 화면에서 희망 직무·기술을 넣고 AI 분석을 받아 보세요."
          : "희망 직무·스펙과 1차로 맞춘 순서예요. AI 맞춤 분석과 지원 현황 관리는 전용 화면에서 할 수 있어요."}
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
            onClick={() => setProfile(toggleSpec(profile, spec.key))}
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
              <strong>{entry.job.title}</strong>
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
            <ExternalLink className="z-src" href={entry.job.sourceUrl}>
              원문 보기
            </ExternalLink>
          </li>
        ))}
      </ol>
    </>
  );
}
