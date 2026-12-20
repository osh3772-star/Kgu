import { useEffect, useRef, useState, type MouseEvent } from "react";

import { NavLink } from "@/components/site/nav-link";
import { AskFlow } from "@/components/zip/ask-flow";
import { FitBoard } from "@/components/zip/fit-board";
import {
  BagMouth,
  DeskCalendar,
  FabricArt,
  PullerArt,
  ResultText,
  Sticker,
  TermList,
  Thread,
  useNow,
  ZipStyle,
} from "@/components/zip/parts";
import {
  CAREER_SPECS,
  DEMO_FACTS,
  DEMO_JOBS,
  DEMO_MAJORS,
  DEMO_STUDENT,
  GRADUATION_CREDITS,
  TOPICS,
  TYPICAL_EARNED,
  ZIP_META,
  ZIP_NAME,
  type DemoStudent,
} from "@/content/zip";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { useScreenTitle } from "@/hooks/use-screen-title";
import {
  bestNextSpec,
  buildDates,
  demoMajor,
  demoProfile,
  demoRemaining,
  demoResults,
  fitGroups,
  nextDate,
  objectParticle,
  rankJobs,
  specLabel,
  splitTerms,
} from "@/lib/campus";
import { SCHOLARSHIP_CATALOG } from "@/content/scholarship-catalog";
import { analyze } from "@/lib/manager-engine";
import { todayKst } from "@/lib/month-grid";
import { mountZip, type ZipStage } from "@/lib/zip-stage";
import { LOADS } from "@/lib/student-plan";
import { useAppStore } from "@/state/app-store";
import { useManager } from "@/state/manager-store";

const LOGO = <img src="/zip/logo.webp" width={372} height={107} alt={ZIP_NAME} />;

/** 대학생zip 첫 화면. 예시 학생으로 보여 주고, 끝까지 내려오면 질문으로 이어진다. */
export function LandingView() {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<ZipStage | null>(null);
  const [student, setStudent] = useState<DemoStudent>(DEMO_STUDENT);
  const { ready, signedIn, state } = useManager();
  const { schedules } = useAppStore();
  const now = useNow();
  useScreenTitle(ZIP_META.title, { full: true });
  useFocusTitleOnNavigate("screen-title-zip");

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const stage = mountZip(root);
    stageRef.current = stage;
    return () => {
      stage.destroy();
      stageRef.current = null;
    };
  }, []);

  const begin = (event: MouseEvent<HTMLAnchorElement>): void => {
    event.preventDefault();
    stageRef.current?.begin();
  };
  const change = (patch: Partial<DemoStudent>): void => setStudent((prev) => ({ ...prev, ...patch }));

  const answered = ready && state.profile.plan.answered;
  const hasScholarshipInfo =
    ready &&
    (state.profile.major.trim() !== "" ||
      state.profile.year.trim() !== "" ||
      state.profile.bracket.trim() !== "");
  const moneyHref = hasScholarshipInfo ? "/recommend" : "/scholarship";
  const today = now === null ? null : todayKst(now);
  const dates = buildDates(schedules, null);
  const example = demoProfile(student);
  const groups = now === null ? null : fitGroups(analyze(SCHOLARSHIP_CATALOG, example, now), example, now);
  const results = demoResults(student, groups, dates, today, now ?? undefined);
  const left = GRADUATION_CREDITS - student.earned;
  const terms = splitTerms(left, student.load, demoRemaining(student));
  const jobs = rankJobs(DEMO_JOBS, student.specs, student.major);
  const gain = bestNextSpec(jobs);

  return (
    <div className="zip z-flying" ref={rootRef}>
      <ZipStyle />
      <a className="z-skip" href="#ask" onClick={begin}>
        바로 내 정보 넣기
      </a>
      <main id="main-content" tabIndex={-1} style={{ outline: 0 }}>
        <div className="z-open" data-zip="hero">
          <header className="z-stage">
            <div className="z-objs">
              {TOPICS.map((topic) => (
                <a key={topic.key} className="z-obj" data-topic={topic.key} href={`#${topic.anchor}`}>
                  <span>{topic.name}</span>
                  <Sticker topic={topic.key} />
                </a>
              ))}
            </div>
            <FabricArt />
            <div className="z-top z-lid">
              {LOGO}
              <nav aria-label="주요 메뉴">
                {TOPICS.map((topic) => (
                  <a key={topic.key} href={`#${topic.anchor}`}>
                    {topic.name}
                  </a>
                ))}
                {answered ? <NavLink href="/my">내 대학생활</NavLink> : null}
                <NavLink href={signedIn ? "/login" : "/login?next=/"}>
                  {signedIn ? "내 계정" : "로그인"}
                </NavLink>
              </nav>
            </div>
            <div className="z-say z-lid">
              <h1 id="screen-title-zip" tabIndex={-1}>
                {"정보 한 번 넣으면\n대학생활이 세팅돼요"}
              </h1>
              <div className="z-start">
                {answered ? (
                  <NavLink className="z-btn z-o" href="/my">
                    내 대학생활 보기
                  </NavLink>
                ) : (
                  <a className="z-btn z-o" href="#ask" onClick={begin}>
                    내 정보 넣고 장학금 찾기
                  </a>
                )}
                <div className="z-start-side">
                  <p>{answered ? "저번에 답한 내용이 남아 있어요." : "질문 다섯 개에 답하면 돼요."}</p>
                  <div className="z-quicklinks" aria-label="바로가기">
                    <NavLink href="/jobs">인턴·취업 AI 추천</NavLink>
                    <NavLink href={moneyHref}>장학금 추천</NavLink>
                    <NavLink href="/calendar">일정 캘린더</NavLink>
                  </div>
                </div>
              </div>
            </div>
            <p className="z-foot z-sole">지퍼를 당기면 예시가 나와요</p>
            <button className="z-pull" type="button" aria-label="지퍼 열고 예시 보기">
              <PullerArt />
            </button>
          </header>
          {/* 휴대폰: 가방이 열리고, 안에 든 것이 보인 채 그대로 아래로 이어진다 */}
          <div className="z-bag" aria-hidden="true">
            {TOPICS.map((topic) => (
              <Sticker key={topic.key} topic={topic.key} className={`z-in-${topic.key}`} />
            ))}
            <BagMouth falling />
          </div>

          <section className="z-me" aria-labelledby="zip-example">
            <h2 id="zip-example">
              <span>
                <select
                  aria-label="예시 전공"
                  value={student.major}
                  onChange={(event) => change({ major: event.target.value })}
                >
                  {DEMO_MAJORS.map((major) => (
                    <option key={major.key} value={major.key}>
                      {major.name}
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
              <span>이만큼 챙겨 줘요</span>
            </h2>
            <div className="z-set z-board" data-board>
              {TOPICS.map((topic) => (
                <a key={topic.key} data-topic={topic.key} href={`#${topic.anchor}`}>
                  <Sticker topic={topic.key} />
                  <ResultText name={topic.name} result={results[topic.key]} />
                </a>
              ))}
            </div>
            <p className="z-note">예시예요. 전공과 학년을 눌러 바꿔 보세요.</p>
          </section>
        </div>

        <section className="z-credits" id="credits" aria-labelledby="zip-credits">
          <Sticker topic="credits" className="z-stick" />
          <h2 id="zip-credits">
            {left > 0 ? (
              <>
                졸업까지 <b>{left}학점</b> 남았어요
              </>
            ) : (
              "졸업 학점을 다 채웠어요"
            )}
          </h2>
          <div className="z-plan" id="plan">
            <div className="z-ph">
              <Sticker topic="books" className="z-stick" />
              <div className="z-pt">
                <h3>필수과목부터 담아요</h3>
                <p>{terms.length > 0 ? `남은 과목을 ${terms.length}학기로 나눴어요. 과목은 예시예요.` : "남은 과목이 없어요."}</p>
              </div>
              <div className="z-load">
                <div className="z-seg" role="group" aria-label="한 학기에 들을 학점">
                  {LOADS.map((load) => (
                    <button
                      key={load}
                      type="button"
                      aria-pressed={student.load === load}
                      onClick={() => change({ load })}
                    >
                      {load}학점씩
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <TermList terms={terms} />
          </div>
        </section>

        <section className="z-find" id="money" aria-labelledby="zip-money">
          <Thread to="right" />
          <div className="z-in">
            <div>
              <Sticker topic="coins" className="z-stick" />
              <h2 id="zip-money">내 조건에 맞는 장학금부터 보여 줘요</h2>
              <p className="z-why">
                지갑이 활짝 열릴수록 조건이 잘 맞는 장학금이에요.{" "}
                <span className="z-wide-only">아는 정보를 켜고 꺼 보세요.</span>
              </p>
              <div className="z-chips z-facts">
                {DEMO_FACTS.map((fact) => {
                  const on = student.facts.includes(fact.key);
                  return (
                    <button
                      key={fact.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        change({
                          facts: on ? student.facts.filter((key) => key !== fact.key) : [...student.facts, fact.key],
                        })
                      }
                    >
                      {fact.label}
                    </button>
                  );
                })}
              </div>
            </div>
            {groups ? <FitBoard groups={groups} /> : <div className="z-fits" />}
            <NavLink className="z-src z-jang" href={moneyHref}>
              <img src="/brand/jangak-logo.png" width={800} height={229} alt="장학닷컴" />
              {hasScholarshipInfo ? "내 추천 보기" : "열기"}
            </NavLink>
          </div>
        </section>

        <section className="z-jobs" id="jobs" aria-labelledby="zip-jobs">
          <Thread to="left" />
          <div className="z-in">
            <div className="z-jl">
              <Sticker topic="career" className="z-stick" />
              <h2 id="zip-jobs">AI가 내 스펙에 맞는 인턴과 채용을 골라요</h2>
              <p className="z-q">가진 스펙을 눌러 보세요</p>
              <div className="z-chips">
                {CAREER_SPECS.map((spec) => {
                  const on = student.specs.includes(spec.key);
                  return (
                    <button
                      key={spec.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        change({
                          specs: on ? student.specs.filter((key) => key !== spec.key) : [...student.specs, spec.key],
                        })
                      }
                    >
                      {spec.label}
                    </button>
                  );
                })}
              </div>
              <p className="z-tip" aria-live="polite">
                {gain
                  ? `${specLabel(gain.key)}${objectParticle(specLabel(gain.key))} 더하면 ${gain.count}곳이 더 맞아요.`
                  : jobs.some((job) => job.missing.length > 0)
                    ? "스펙을 하나 더 고르면 다음에 준비할 것을 알려 줘요."
                    : "지금 스펙으로 모두 지원할 수 있어요."}
              </p>
              <div className="z-act">
                <NavLink className="z-btn z-o" href="/jobs">
                  내 스펙으로 AI 추천 받기
                </NavLink>
              </div>
            </div>
            <div>
              <JobRows jobs={jobs} major={student.major} />
              <p className="z-ex">예시 공고예요. 실제 맞춤 추천은 인턴·취업 AI에서 받아 보세요.</p>
            </div>
          </div>
        </section>

        <section className="z-days" id="days" aria-labelledby="zip-days">
          <Thread to="right" />
          <div className="z-in">
            <DeskCalendar
              dates={dates}
              today={today}
              focus={today ? (nextDate(dates, today)?.to ?? null) : null}
              render={(calendar, list) => (
                <>
                  <div className="z-dl">
                    <Sticker topic="calendar" className="z-stick" />
                    <h2 id="zip-days">놓치면 안 되는 날만 모아요</h2>
                    {list}
                    <NavLink className="z-src" href="/calendar">
                      일정 캘린더 열기
                    </NavLink>
                  </div>
                  {calendar}
                </>
              )}
            />
          </div>
        </section>

        <section className="z-no" aria-labelledby="zip-safe">
          <div className="z-in">
            <h2 id="zip-safe">학교 포털 비밀번호는 묻지 않아요</h2>
            <p>주민등록번호, 계좌번호, 실제 소득 금액도 묻지 않아요. 모르는 질문은 건너뛰어도 돼요.</p>
          </div>
        </section>

        <div className="z-open" data-zip="gate">
          <div className="z-stage">
            <FabricArt />
            <div className="z-say z-lid">
              <h2 className="z-big">
                <span>예시는 끝,</span> <span>이제 내 차례예요</span>
              </h2>
              <p className="z-safe">학교 포털 비밀번호, 주민등록번호, 계좌번호는 묻지 않아요.</p>
            </div>
            <p className="z-tug z-sole">오른쪽으로 당겨 보세요</p>
            <button className="z-pull" type="button" aria-label="지퍼 열고 내 정보 넣기">
              <PullerArt />
            </button>
          </div>
          <div className="z-bag z-bag-end" aria-hidden="true">
            <BagMouth />
          </div>
          <div className="z-last" id="ask" data-zip="ask">
            <AskFlow now={now} />
            <footer>
              {LOGO}
              <nav aria-label="다른 화면">
                <NavLink href="/jobs">인턴·취업 AI</NavLink>
                <NavLink href="/scholarship">장학닷컴</NavLink>
                <NavLink href="/vault">서류함</NavLink>
                <NavLink href="/calendar">일정 캘린더</NavLink>
                <NavLink href="/login">로그인</NavLink>
                <NavLink href="/privacy">개인정보처리방침</NavLink>
                <NavLink href="/terms">이용약관</NavLink>
              </nav>
            </footer>
          </div>
        </div>
      </main>
      {/* 좁은 화면: 어디까지 내려왔든 엄지 자리에서 바로 시작한다 */}
      <div className="z-dock">
        {answered ? (
          <NavLink className="z-btn z-n" href="/my">
            내 대학생활 보기
          </NavLink>
        ) : (
          <a className="z-btn z-n" href="#ask" onClick={begin}>
            내가 놓친 거 확인하기
          </a>
        )}
      </div>
    </div>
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
