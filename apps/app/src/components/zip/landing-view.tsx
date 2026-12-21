import { useEffect, useRef, useState, type ReactNode } from "react";

import { NavLink } from "@/components/site/nav-link";
import { BagMouth, DeskCalendar, ResultText, Sticker, TermList, useNow, ZipStyle } from "@/components/zip/parts";
import { SCHOLARSHIP_CATALOG } from "@/content/scholarship-catalog";
import {
  DEMO_CLOCK,
  DEMO_JOBS,
  DEMO_MAJORS,
  DEMO_STUDENT,
  GRADUATION_CREDITS,
  MY_CTA,
  START_CTA,
  TOPICS,
  TYPICAL_EARNED,
  ZIP_META,
  ZIP_NAME,
  type DemoStudent,
  type TopicKey,
} from "@/content/zip";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { useScreenTitle } from "@/hooks/use-screen-title";
import {
  buildDates,
  demoMajor,
  demoProfile,
  demoRemaining,
  demoResults,
  fitGroups,
  nextDate,
  rankJobs,
  specLabel,
  splitTerms,
  type FitGroups,
} from "@/lib/campus";
import { analyze } from "@/lib/manager-engine";
import { todayKst } from "@/lib/month-grid";
import { useAppStore } from "@/state/app-store";
import { useManager } from "@/state/manager-store";

const LOGO = <img src="/zip/logo.webp" width={372} height={107} alt={ZIP_NAME} />;
/** 첫 화면 숫자 세 개: 남은 학점·장학금·다음 마감 */
const PEEK: readonly TopicKey[] = ["credits", "coins", "calendar"];

/**
 * 대학생zip 첫 화면. 약속 한 줄과 예시 학생의 숫자 세 개를 먼저 보여 주고, 단추 하나로 시작 질문(/start)에 보낸다.
 * 예시 결과는 카드 한 장에 모으고, 줄을 누르면 그 자리에서 펼친다.
 * 정적 HTML에도 숫자가 보이게, 화면이 뜨기 전에는 정해 둔 기준일(DEMO_CLOCK)로 계산한다.
 */
export function LandingView() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [student, setStudent] = useState<DemoStudent>(DEMO_STUDENT);
  const [open, setOpen] = useState<TopicKey | null>(null);
  const { ready, signedIn, state } = useManager();
  const { schedules } = useAppStore();
  const now = useNow();
  useScreenTitle(ZIP_META.title, { full: true });
  useFocusTitleOnNavigate("screen-title-zip");

  // 휴대폰: 첫 단추가 화면 밖으로 나가면 같은 단추를 아래에 띄우고, 마지막 단추가 보이면 내린다
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const marks = [...root.querySelectorAll<HTMLElement>("[data-cta]")];
    const seen = new Map<Element, boolean>();
    const watch = new IntersectionObserver((entries) => {
      for (const entry of entries) seen.set(entry.target, entry.isIntersecting);
      root.classList.toggle("z-docked", marks.every((mark) => seen.get(mark) === false));
    });
    for (const mark of marks) watch.observe(mark);
    return () => watch.disconnect();
  }, []);

  const change = (patch: Partial<DemoStudent>): void => setStudent((prev) => ({ ...prev, ...patch }));
  const answered = ready && state.profile.plan.answered;
  const cta = (
    <NavLink className="z-btn z-n" href={answered ? "/my" : "/start"}>
      {answered ? MY_CTA : START_CTA}
    </NavLink>
  );

  const clock = now ?? DEMO_CLOCK;
  const today = todayKst(clock);
  const dates = buildDates(schedules, null);
  const example = demoProfile(student);
  const groups = fitGroups(analyze(SCHOLARSHIP_CATALOG, example, clock), example, clock);
  const results = demoResults(student, groups, dates, today, clock);
  const left = GRADUATION_CREDITS - student.earned;
  const terms = splitTerms(left, student.load, demoRemaining(student));
  const jobs = rankJobs(DEMO_JOBS, student.specs, student.major);
  const major = demoMajor(student.major);
  const next = nextDate(dates, today, clock);

  const detail: Readonly<Record<TopicKey, () => ReactNode>> = {
    credits: () => (
      <>
        <p>
          한 학기 {student.load}학점씩 들으면 {terms.length}학기면 채워요. 필수과목을 먼저 담았어요.
        </p>
        <TermList terms={terms} />
      </>
    ),
    books: () => (
      <>
        <p>들은 과목을 체크하면 남은 과목만 남아요.</p>
        <ul className="z-pills">
          {demoRemaining(student).map((course) => (
            <li key={course}>{course}</li>
          ))}
        </ul>
      </>
    ),
    coins: () => <TopFits groups={groups} />,
    career: () => <JobRows jobs={jobs.slice(0, 3)} major={student.major} />,
    calendar: () => (
      <DeskCalendar
        dates={dates}
        today={today}
        focus={next ? (next.kind === "deadline" ? next.to : next.from) : null}
        render={(_calendar, list) => <div className="z-days z-dlist">{list}</div>}
      />
    ),
  };

  return (
    <div className="zip z-land" ref={rootRef}>
      <ZipStyle />
      <a className="z-skip" href={answered ? "/my" : "/start"}>
        {answered ? MY_CTA : START_CTA}
      </a>
      <header className="z-lbar">
        {LOGO}
        <nav aria-label="주요 메뉴">
          <NavLink href="/recommend">장학·지원금</NavLink>
          <NavLink href="/jobs">인턴·취업</NavLink>
          <NavLink href="/calendar">캘린더</NavLink>
          {answered ? <NavLink href="/my">내 대학생활</NavLink> : null}
          <NavLink href={signedIn ? "/login" : "/login?next=/"}>{signedIn ? "내 계정" : "로그인"}</NavLink>
        </nav>
      </header>

      <main id="main-content" tabIndex={-1} style={{ outline: 0 }}>
        <section className="z-hero" aria-labelledby="screen-title-zip">
          <div className="z-hero-text">
            <h1 id="screen-title-zip" tabIndex={-1}>
              {"정보 한 번 넣으면\n대학생활이 세팅돼요"}
            </h1>
            <p className="z-lead">남은 학점, 장학금, 인턴·취업, 마감일을 한 화면에 모아 줘요.</p>
            <div className="z-peek">
              <p className="z-tag">
                예시 학생 · {major.name} {student.year}학년
              </p>
              <dl>
                {PEEK.map((key) => {
                  const topic = TOPICS.find((item) => item.key === key);
                  return (
                    <div key={key}>
                      <dt>{key === "calendar" ? "다음 마감" : topic?.name}</dt>
                      <dd>{results[key].value}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>
            <div className="z-cta" data-cta>
              {cta}
              <p>{answered ? "저번에 넣은 정보로 보여 줘요." : "질문 3개 · 로그인 없이"}</p>
            </div>
          </div>
          <div className="z-bag" aria-hidden="true">
            {TOPICS.map((topic) => (
              <Sticker key={topic.key} topic={topic.key} className={`z-in-${topic.key}`} />
            ))}
            <BagMouth falling />
          </div>
        </section>

        <section className="z-demo" id="example" aria-labelledby="zip-example">
          <div className="z-demo-in">
            <h2 id="zip-example">
              <span>
                <select
                  aria-label="예시 전공"
                  value={student.major}
                  onChange={(event) => change({ major: event.target.value })}
                >
                  {DEMO_MAJORS.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.name}
                    </option>
                  ))}
                </select>{" "}
                <select
                  aria-label="예시 학년"
                  value={student.year}
                  onChange={(event) => {
                    const year = Number(event.target.value);
                    change({ year, earned: TYPICAL_EARNED[year] ?? student.earned });
                  }}
                >
                  {[1, 2, 3, 4].map((year) => (
                    <option key={year} value={year}>
                      {year}학년
                    </option>
                  ))}
                </select>
                이라면
              </span>{" "}
              <span>이렇게 정리돼요</span>
            </h2>
            <ul className="z-receipt">
              {TOPICS.map((topic) => {
                const shown = open === topic.key;
                return (
                  <li key={topic.key} className={shown ? "z-shown" : undefined}>
                    <button
                      type="button"
                      aria-expanded={shown}
                      aria-controls={`zip-row-${topic.key}`}
                      onClick={() => setOpen(shown ? null : topic.key)}
                    >
                      <Sticker topic={topic.key} />
                      <ResultText name={topic.name} result={results[topic.key]} />
                      <i className="z-caret" aria-hidden="true" />
                    </button>
                    <div id={`zip-row-${topic.key}`} className="z-row-more" hidden={!shown}>
                      {shown ? detail[topic.key]() : null}
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="z-note">줄을 누르면 자세히 볼 수 있어요. 전공과 학년도 바꿔 보세요.</p>
          </div>
        </section>

        <section className="z-end" aria-labelledby="zip-end">
          <h2 id="zip-end">
            <span>예시는 끝,</span> <span>이제 내 차례예요</span>
          </h2>
          <p>학교 포털 비밀번호, 주민등록번호, 계좌번호는 묻지 않아요. 모르는 질문은 건너뛰어도 돼요.</p>
          <div className="z-cta" data-cta>
            {cta}
          </div>
        </section>
      </main>

      <footer>
        {LOGO}
        <nav aria-label="다른 화면">
          <NavLink href="/recommend">장학·지원금</NavLink>
          <NavLink href="/jobs">인턴·취업 AI</NavLink>
          <NavLink href="/vault">서류함</NavLink>
          <NavLink href="/calendar">일정 캘린더</NavLink>
          <NavLink href="/privacy">개인정보처리방침</NavLink>
          <NavLink href="/terms">이용약관</NavLink>
          <NavLink href="/contact">문의하기</NavLink>
        </nav>
        <small className="z-copy">© 2026 대학생zip</small>
      </footer>
      <div className="z-dock">{cta}</div>
    </div>
  );
}

/** 예시 학생에게 조건이 다 맞는 장학금 세 개와 나머지 개수 */
function TopFits({ groups }: { readonly groups: FitGroups }) {
  const top = groups.상.slice(0, 3);
  return (
    <>
      <p>
        조건이 다 맞는 장학금 {groups.상.length}개, 하나만 더 확인하면 되는 장학금 {groups.중.length}개예요.
      </p>
      <ul className="z-fitlist">
        {top.map((item) => (
          <li key={item.id}>
            <b>{item.amount}</b>
            <span>
              {item.name} · {item.kind}
            </span>
          </li>
        ))}
      </ul>
      <NavLink className="z-src" href="/recommend">
        장학·지원금 전체 보기
      </NavLink>
    </>
  );
}

function JobRows({ jobs, major }: { readonly jobs: ReturnType<typeof rankJobs>; readonly major: string }) {
  return (
    <ol className="z-list">
      {jobs.map((job) => (
        <li key={job.id} className={job.missing.length === 0 ? "z-fit" : undefined}>
          <div>
            <strong>{job.title}</strong>
            <span className="z-need">
              {job.major ? <i className="z-y">{demoMajor(major).short}</i> : null}
              {job.needs.map((need) => (
                <i key={need} className={job.missing.includes(need) ? undefined : "z-y"}>
                  {specLabel(need)}
                  {job.missing.includes(need) ? <span className="z-sr"> 없음</span> : null}
                </i>
              ))}
            </span>
          </div>
          <b>{job.missing.length === 0 ? "모두 맞아요" : `${job.missing.length}개 부족`}</b>
        </li>
      ))}
    </ol>
  );
}
