import { checkNotice } from "@kgu/shared/notice-assist";
import { useRouter, type Href } from "expo-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Dropdown } from "@/components/site/dropdown";
import { ExternalLink, NavLink } from "@/components/site/nav-link";
import { TopMenu } from "@/components/site/top-menu";
import { CertThread } from "@/components/zip/cert-path";
import { FitBoard } from "@/components/zip/fit-board";
import { DeskCalendar, HeroBag, Sticker, TermList, useNow, ZipStyle } from "@/components/zip/parts";
import { DEMO_NOTICE_TITLE, demoNotice } from "@/content/demo-notice";
import { SCHOLARSHIP_CATALOG } from "@/content/scholarship-catalog";
import {
  CAREER_SPECS,
  DEMO_CLOCK,
  DEMO_FACTS,
  DEMO_JOBS,
  DEMO_MAJORS,
  DEMO_STUDENT,
  HOW_EXAMPLE,
  MY_CTA,
  NOT_OFFICIAL,
  START_CTA,
  TIME_AFTER,
  TIME_BEFORE,
  TOPICS,
  TYPICAL_EARNED,
  USUAL_PLACES,
  ZIP_META,
  ZIP_NAME,
  type DemoStudent,
  type TopicKey,
} from "@/content/zip";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { useScreenTitle } from "@/hooks/use-screen-title";
import {
  bestNextSpec,
  buildDates,
  demoCredits,
  demoMajor,
  demoCertificate,
  demoProfile,
  demoRemaining,
  demoResults,
  fitGroups,
  grantResult,
  incomeBand,
  monthDay,
  nextDate,
  objectParticle,
  rankJobs,
  specLabel,
  splitTerms,
} from "@/lib/campus";
import { SEED_SCHEDULES } from "@/lib/calendar-engine";
import { certPath } from "@/lib/cert-path";
import { demoTapStep, takeDemoTap } from "@/lib/demo-tap";
import { analyze, effectiveBracket } from "@/lib/manager-engine";
import { todayKst } from "@/lib/month-grid";
import { screenText } from "@/lib/sentences";
import { LOADS } from "@/lib/student-plan";
import { useAppStore } from "@/state/app-store";
import { useManager } from "@/state/manager-store";

const LOGO = <img src="/zip/logo.webp" width={372} height={107} alt={ZIP_NAME} />;
/** 장학팀 화면이 가상 공지를 점검한 결과. 체험 화면(/admin)과 같은 규칙으로 센다 */
const NOTICE_ITEMS = checkNotice(demoNotice(new Set()));
const NOTICE_GAPS = NOTICE_ITEMS.filter((item) => item.state !== "ok");
/** 무엇을 해 주는지 한 줄씩. 첫 화면 목록과 아래 섹션 제목이 같은 말을 쓴다 */
const DOES: Readonly<Record<TopicKey, string>> = {
  credits: "졸업까지 남은 학점을 학기별로 나눠 줘요",
  books: "아직 안 들은 필수과목을 골라 줘요",
  coins: "받을 수 있는 장학금을 상·중·하로 알려 줘요",
  career: "내 스펙에 맞는 인턴·채용을 골라 줘요",
  calendar: "놓치면 안 되는 마감일을 모아 줘요",
};

/**
 * 대학생zip 첫 화면. 약속 한 줄과 예시 학생의 숫자 세 개를 먼저 보여 주고, 단추 하나로 시작 질문(/start)에 보낸다.
 * 예시 결과는 카드 한 장에 모으고, 줄을 누르면 그 자리에서 펼친다.
 * 정적 HTML에도 숫자가 보이게, 화면이 뜨기 전에는 정해 둔 기준일(DEMO_CLOCK)로 계산한다.
 */
export function LandingView() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [student, setStudent] = useState<DemoStudent>(DEMO_STUDENT);
  const { ready, signedIn, hasUserData, state, loadDemoStudent } = useManager();
  const router = useRouter();
  const [demoWanted, setDemoWanted] = useState(false);
  const demoOpening = useRef(false);
  const { schedules, scheduleSource } = useAppStore();
  const now = useNow();
  useScreenTitle(ZIP_META.title, { full: true });
  useFocusTitleOnNavigate("screen-title-zip");

  // 코드가 다 오기 전에 누른 데모 단추를 넘겨받는다. 단추 글자가 깜빡이지 않게 화면을 그리기 전에 한다
  useLayoutEffect(() => {
    if (takeDemoTap(document.documentElement)) setDemoWanted(true);
  }, []);

  // 데모 단추를 누른 뒤 저장된 정보를 다 읽으면 한 번만 연다. 열리면 화면이 바뀌므로 그때까지 "불러오는 중…"을 둔다
  useEffect(() => {
    if (!demoWanted || demoOpening.current) return;
    const step = demoTapStep({ ready, signedIn, hasUserData });
    if (step === "wait") return;
    demoOpening.current = true;
    const open = async (): Promise<void> => {
      if (step === "open" || (await loadDemoStudent())) {
        router.push("/my" as Href);
        return;
      }
      demoOpening.current = false;
      setDemoWanted(false);
    };
    void open();
  }, [demoWanted, ready, signedIn, hasUserData, loadDemoStudent, router]);

  // 휴대폰: 첫 단추가 화면 밖으로 나가면 같은 단추를 아래에 띄우고, 마지막 단추가 보이면 내린다.
  // 단추가 아래 끝에 조금만 걸쳐 글자를 못 읽을 때(56px 이하)는 아직 안 보이는 것으로 친다
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const marks = [...root.querySelectorAll<HTMLElement>("[data-cta]")];
    const seen = new Map<Element, boolean>();
    const watch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) seen.set(entry.target, entry.isIntersecting);
        root.classList.toggle("z-docked", marks.every((mark) => seen.get(mark) === false));
      },
      { rootMargin: "0px 0px -56px 0px" },
    );
    for (const mark of marks) watch.observe(mark);
    return () => watch.disconnect();
  }, []);

  // 다음 칸으로: 칸이 화면에 들어올 때 살짝 떠오르고, "다음" 단추는 다음 칸 맨 위로 부드럽게 데려간다.
  // 스크롤은 손으로만 움직이고 저절로 끌어당기지 않는다. 움직임 줄이기를 켜면 둘 다 없이 바로 보인다.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[data-next]") : null;
      const target = link ? document.querySelector(link.getAttribute("href") ?? "") : null;
      if (!link || !target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    };
    root.addEventListener("click", onClick);
    if (still) return () => root.removeEventListener("click", onClick);
    const parts = [...root.querySelectorAll<HTMLElement>("main > section:not(.z-hero)")];
    const show = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("z-seen");
          show.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    for (const part of parts) {
      if (part.getBoundingClientRect().top < window.innerHeight) part.classList.add("z-seen");
      else show.observe(part);
    }
    root.classList.add("z-rise");
    return () => {
      root.removeEventListener("click", onClick);
      show.disconnect();
    };
  }, []);

  const nextLink = (href: string, label: string) => (
    <a className="z-next" href={href} data-next>
      다음: {label}
      <i aria-hidden="true" />
    </a>
  );

  const change = (patch: Partial<DemoStudent>): void => setStudent((prev) => ({ ...prev, ...patch }));
  // 이 브라우저에 넣어 둔 정보가 있으면 덮어쓰지 않게 데모 단추를 숨긴다
  const canTryDemo = !signedIn && !hasUserData;
  const answered = ready && state.profile.plan.answered;
  const cta = (
    <NavLink className="z-btn z-n" href={answered ? "/my" : "/start"}>
      {answered ? MY_CTA : START_CTA}
    </NavLink>
  );
  // 첫 칸과 마지막 칸이 같은 단추를 쓴다. 어느 쪽을 눌러도 둘 다 "불러오는 중…"이 된다
  const demoCta =
    canTryDemo || demoWanted ? (
      <button
        type="button"
        className="z-btn z-line"
        data-demo-open=""
        disabled={demoWanted}
        aria-busy={demoWanted}
        onClick={() => setDemoWanted(true)}
      >
        <span>데모 학생으로 바로 보기</span>
        <span className="z-wait">불러오는 중…</span>
      </button>
    ) : null;

  const clock = now ?? DEMO_CLOCK;
  const today = todayKst(clock);
  // 서버 일정이 오기 전에는 앱에 든 공식 일정을 쓴다. 비워 두면 국가장학금 1차가 빠져 더 늦은 날이 "다음 마감"으로 보인다
  const dates = buildDates(scheduleSource === "loading" ? SEED_SCHEDULES : schedules, null);
  const next = nextDate(dates, today, clock);
  const example = demoProfile(student);
  const groups = fitGroups(analyze(SCHOLARSHIP_CATALOG, example, clock), example, clock);
  const computed = demoResults(student, groups, dates, today, clock);
  // 미리 그린 HTML은 오늘이 며칠인지 몰라 "15일 남음"을 맞힐 수 없다. 지금 시각을 알기 전에는 날짜("1월 7일")로 적는다
  const results =
    now === null && next
      ? { ...computed, calendar: { ...computed.calendar, value: monthDay(next.kind === "deadline" ? next.to : next.from) } }
      : computed;
  // 첫 화면 숫자 세 개. 장학금은 개수보다 금액이 무엇을 얻는지 바로 보여 준다(개수에는 확인할 조건이 남은 것도 들어 있다)
  const peek: readonly (readonly [name: string, value: string])[] = [
    ["국가장학금", grantResult(incomeBand(effectiveBracket(example))).value],
    ["남은 학점", results.credits.value],
    ["다음 마감", results.calendar.value],
  ];
  const left = demoCredits(student) - student.earned;
  const terms = splitTerms(left, student.load, demoRemaining(student));
  const jobs = rankJobs(DEMO_JOBS, student.specs, student.major);
  const gain = bestNextSpec(jobs);
  const major = demoMajor(student.major);


  return (
    <div className="zip z-land" ref={rootRef}>
      <ZipStyle />
      <a className="z-skip" href={answered ? "/my" : "/start"}>
        {answered ? MY_CTA : START_CTA}
      </a>
      <header className="z-lbar">
        {/* 이미 첫 화면이라 NavLink로는 아무 일도 없다. 일반 링크로 새로고침한다 */}
        <a href="/" aria-label={`${ZIP_NAME} 새로고침`}>
          {LOGO}
        </a>
        <TopMenu />
      </header>

      <main id="main-content" tabIndex={-1} style={{ outline: 0 }}>
        <section className="z-hero" aria-labelledby="screen-title-zip">
          <div className="z-hero-text">
            <h1 id="screen-title-zip" tabIndex={-1}>
              {"정보 한 번 넣으면\n대학생활이 세팅돼요"}
            </h1>
            <p className="z-lead">
              경기대생의 장학금, 남은 학점, 마감일을 대신 찾아 줘요.
            </p>
            <div className="z-peek">
              <p className="z-tag">
                예시 학생 · {major.name} {student.year}학년
              </p>
              <dl>
                {peek.map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="z-cta" data-cta>
              {cta}
              {demoCta}
              <a className="z-next z-peek-next" href="#example" data-next>
                뭘 해 주는지 보기
                <i aria-hidden="true" />
              </a>
              <p>
                {answered ? "저번에 넣은 정보로 보여 줘요." : "질문 3개면 바로 결과가 나와요."}{" "}
                <NavLink href="/login">로그인</NavLink>하면 폰·PC 어디서든 이어 봐요.
              </p>
            </div>
          </div>
          <HeroBag />
          <div className="z-versus">
            <div className="z-vs-old">
              <strong>기존엔 {USUAL_PLACES.length}곳</strong>
              <p>경기대생은 학기마다 장학금, 졸업 학점, 마감일을 따로따로 찾다가 때를 놓쳐요.</p>
              <ul>
                {USUAL_PLACES.map((place) => (
                  <li key={place}>{place}</li>
                ))}
              </ul>
            </div>
            <div className="z-vs-new">
              <img src="/zip/phone.webp" width={266} height={420} alt="" loading="lazy" decoding="async" />
              <div>
                <strong>{ZIP_NAME}은 1곳</strong>
                <p>조건을 대신 맞춰 보고 장학금과 남은 학점, 인턴·취업, 마감일을 한 화면에 보여 줘요.</p>
              </div>
            </div>
            <div className="z-vs-time">
              <div>
                <strong>
                  <span className="z-nw">직접 재 보니</span>{" "}
                  <span className="z-nw">
                    {TIME_BEFORE}분이 {TIME_AFTER}분으로 줄었어요
                  </span>
                </strong>
                <p>
                  내 정보를 정리하고 장학금 9개와 공고 8건에서 맞는 것을 고른 시간이에요.{" "}
                  <NavLink href="/making">자세히 보기</NavLink>
                </p>
              </div>
              <dl>
                <div>
                  <dt>직접</dt>
                  <dd>
                    <i style={{ flexGrow: TIME_BEFORE }} />
                    <b>{TIME_BEFORE}분</b>
                  </dd>
                </div>
                <div>
                  <dt>{ZIP_NAME}</dt>
                  <dd>
                    <i style={{ flexGrow: TIME_AFTER }} />
                    <b style={{ flexGrow: TIME_BEFORE - TIME_AFTER }}>{TIME_AFTER}분</b>
                  </dd>
                </div>
              </dl>
            </div>
            <p className="z-vs-note">
              일정은 <NavLink href="/calendar">캘린더</NavLink>에 모으고, 에브리타임{" "}
              <NavLink href="/timetable">시간표</NavLink>는 캡처로 옮겨요. 신청은 각 사이트에서 해요.
            </p>
          </div>
        </section>

        <section className="z-demo" id="example" aria-labelledby="zip-example">
          <div className="z-demo-in">
            <div className="z-demo-head">
              <h2 id="zip-example">이런 걸 대신 챙겨 줘요</h2>
              <p className="z-pick">
                예시{" "}
                <Dropdown
                  auto
                  aria-label="예시 전공"
                  value={student.major}
                  onChange={(major) => change({ major })}
                  options={DEMO_MAJORS.map((item) => ({ value: item.key, label: item.name }))}
                />{" "}
                <Dropdown
                  auto
                  aria-label="예시 학년"
                  value={String(student.year)}
                  onChange={(value) => {
                    const year = Number(value);
                    change({ year, earned: TYPICAL_EARNED[year] ?? student.earned });
                  }}
                  options={[1, 2, 3, 4].map((year) => ({ value: String(year), label: `${year}학년` }))}
                />{" "}
                학생이라면
              </p>
            </div>
            <ul className="z-receipt">
              {TOPICS.map((topic) => (
                <li key={topic.key}>
                  <a href={`#${topic.anchor}`} data-next>
                    <Sticker topic={topic.key} />
                    <span>
                      <em>{screenText(DOES[topic.key])}</em>
                      <i>{results[topic.key].detail}</i>
                      <strong>{results[topic.key].value}</strong>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
            <p className="z-note">줄을 누르면 아래에서 자세히 보여 줘요. 전공과 학년도 바꿔 보세요.</p>
          </div>
        </section>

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
          <p className="z-sub">들은 학점만 알려 주면 졸업까지 몇 학기가 남았는지 바로 계산해 줘요.</p>
          <div className="z-plan" id="plan">
            <div className="z-ph">
              <Sticker topic="books" className="z-stick" />
              <div className="z-pt">
                <h3>안 들은 필수과목부터 학기에 담아 줘요</h3>
                <p>
                  {terms.length > 0
                    ? `남은 과목을 ${terms.length}학기로 나눴어요. 과목은 예시예요.`
                    : "남은 과목이 없어요."}
                </p>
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
          {nextLink("#money", "장학금 상·중·하")}
        </section>

        <section className="z-find" id="money" aria-labelledby="zip-money">
          <div className="z-in">
            <div>
              <Sticker topic="coins" className="z-stick" />
              <h2 id="zip-money">
                받을 수 있는 장학금을 <span className="z-nw">상·중·하로</span> 알려 줘요
              </h2>
              <p className="z-why">
                공식 기준을 다 맞췄으면 <b>상</b>, 하나만 더 확인하면 <b>중</b>, 더 필요하면 <b>하</b>예요. 마감된
                장학금은 빼고 보여 줘요. 지갑이 활짝 열릴수록 잘 맞는 장학금이에요.
              </p>
              <p className="z-q">아는 정보를 켜고 꺼 보세요</p>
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
                      {fact.key === "cert" ? `${demoCertificate(student)} 있음` : fact.label}
                    </button>
                  );
                })}
              </div>
              <NavLink className="z-src" href="/recommend">
                장학·지원금 전체 보기
              </NavLink>
            </div>
            <div>
              <FitBoard groups={groups} linked={["mj1", "mj2"]} />
              <section className="z-path z-path-row" aria-labelledby="zip-cert-path">
                <h3 id="zip-cert-path">자격증 하나가 여기까지 이어져요</h3>
                <CertThread steps={certPath(example)} brief />
              </section>
            </div>
          </div>
          {nextLink("#jobs", "인턴·취업")}
        </section>

        <section className="z-jobs" id="jobs" aria-labelledby="zip-jobs">
          <div className="z-in">
            <div className="z-jl">
              <Sticker topic="career" className="z-stick" />
              <h2 id="zip-jobs">{screenText("AI가 내 스펙에 맞는 인턴·채용을 골라 줘요")}</h2>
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
          {nextLink("#days", "마감일")}
        </section>

        <section className="z-days" id="days" aria-labelledby="zip-days">
          <div className="z-in">
            <DeskCalendar
              dates={dates}
              today={today}
              focus={next ? (next.kind === "deadline" ? next.to : next.from) : null}
              render={(calendar, list) => (
                <>
                  <div className="z-dl">
                    <Sticker topic="calendar" className="z-stick" />
                    <h2 id="zip-days">놓치면 안 되는 마감일만 모아 줘요</h2>
                    <p className="z-sub">장학금·국가장학금·근로장려금 신청일을 한 달력에 모으고, 원문 링크도 같이 붙여요.</p>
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
          {nextLink("#how", "AI가 하는 일")}
        </section>

        <section className="z-how" id="how" aria-labelledby="zip-how">
          <div className="z-in">
            <div>
              <h2 id="zip-how">
                <span>판정은 규칙이,</span> <span>글은 AI가,</span> <span>공개는 사람이 해요</span>
              </h2>
              <p>AI가 자격을 정하지 않아요. 그래서 왜 맞고 무엇을 더 확인할지 늘 보여 줄 수 있어요.</p>
              <NavLink className="z-src" href="/making">
                만든 과정과 빌드로그 보기
              </NavLink>
            </div>
            <div className="z-slip">
              <p>
                <strong>{HOW_EXAMPLE.name}</strong>
                <span>실제 공지를 예시 학생 조건으로 본 결과예요</span>
              </p>
              <dl>
                <div>
                  <dt>규칙</dt>
                  <dd>
                    {HOW_EXAMPLE.rule.split(" (")[0]} <b className="z-nw">({HOW_EXAMPLE.rule.split(" (")[1]}</b>
                    <span>조건에 맞아요. 교수 추천은 더 확인해야 해서 적합도 {HOW_EXAMPLE.fit}이에요</span>
                  </dd>
                </div>
                <div>
                  <dt>AI</dt>
                  <dd>
                    “{HOW_EXAMPLE.ai}”<span>AI로 생성됨</span>
                  </dd>
                </div>
                <div>
                  <dt>사람</dt>
                  <dd>
                    공지 원문과 맞춰 보고 공개했어요.
                    <span>
                      <ExternalLink href={HOW_EXAMPLE.sourceUrl} label={`${HOW_EXAMPLE.name} 원문 보기 (새 탭)`}>
                        원문 보기
                      </ExternalLink>
                    </span>
                  </dd>
                </div>
              </dl>
            </div>
          </div>
          <div className="z-in">
            <div>
              <h3>장학팀은 공지를 붙여 넣기만 하면 돼요</h3>
              <p>학생이 다시 물어볼 내용을 미리 찾아 주고, 학생 화면과 안내 글까지 만들어요.</p>
              <NavLink className="z-btn z-o" href="/admin">
                장학팀 화면 체험하기
              </NavLink>
            </div>
            <div className="z-slip z-slip-gaps">
              <p>
                <strong>
                  {NOTICE_ITEMS.length}가지 중 {NOTICE_GAPS.length}가지가 없거나 모자라요
                </strong>
                <span>{DEMO_NOTICE_TITLE}</span>
              </p>
              <dl>
                {NOTICE_GAPS.map((item) => (
                  <div key={item.key}>
                    <dt>{screenText(item.label)}</dt>
                    <dd>{item.state === "missing" ? "없음" : "모자람"}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
          {nextLink("#go", "이제 내 차례")}
        </section>

        <section className="z-no" aria-labelledby="zip-safe">
          <div className="z-in">
            <h2 id="zip-safe">학교 포털 비밀번호는 묻지 않아요</h2>
            <ul className="z-safe">
              <li>주민등록번호, 계좌번호, 실제 소득 금액도 묻지 않아요.</li>
              <li>
                <NavLink href="/vault">서류함</NavLink>에 직접 올리는 파일은 예외예요. 등본·통장 사본은 번호를 가리고 올려
                주세요. 로그인하면 해외 업체(Supabase) 서버에 나만 볼 수 있게 저장돼요.
              </li>
              <li>
                <NavLink href="/login">로그인</NavLink>하면 폰·PC 어디서든 이어 보고, 인턴·취업 AI 추천도 하루 20회까지 받아요.
              </li>
            </ul>
          </div>
        </section>

        <section className="z-end" id="go" aria-labelledby="zip-end">
          {/* 장식 그림. 넓은 화면은 양옆에, 좁은 화면은 제목 위 한 줄로 놓는다 */}
          <div className="z-end-art" aria-hidden="true">
            {TOPICS.map((topic) => (
              <Sticker key={topic.key} topic={topic.key} className={`z-out-${topic.key}`} />
            ))}
          </div>
          <h2 id="zip-end">
            <span>예시는 끝,</span> <span>이제 내 차례예요</span>
          </h2>
          {answered ? (
            <p>저번에 넣은 정보로 보여 줘요.</p>
          ) : (
            <>
              <p>
                <span>학과, 학년, 들은 학점만 고르면 빈칸이 채워져요.</span> <span>모르는 건 건너뛰어도 돼요.</span>
              </p>
              <div className="z-peek z-blank" aria-hidden="true">
                <p className="z-tag">내 결과</p>
                <dl>
                  <div>
                    <dt>장학금 후보</dt>
                    <dd>
                      <i>?</i>개
                    </dd>
                  </div>
                  <div>
                    <dt>남은 학점</dt>
                    <dd>
                      <i>?</i>학점
                    </dd>
                  </div>
                  <div>
                    <dt>다음 마감</dt>
                    <dd>
                      <i>?</i>일 남음
                    </dd>
                  </div>
                </dl>
              </div>
            </>
          )}
          <div className="z-cta" data-cta>
            {cta}
            {demoCta}
          </div>
          {demoCta ? <p>먼저 둘러보고 싶으면 다 채워진 데모 학생 화면을 열어 봐요.</p> : null}
        </section>
      </main>

      <footer>
        {LOGO}
        <nav aria-label="다른 화면">
          <NavLink href="/recommend">장학·지원금</NavLink>
          <NavLink href="/jobs">인턴·취업 AI</NavLink>
          <NavLink href="/vault">서류함</NavLink>
          <NavLink href="/timetable">시간표</NavLink>
          <NavLink href="/calendar">일정 캘린더</NavLink>
          <NavLink href="/privacy">개인정보처리방침</NavLink>
          <NavLink href="/terms">이용약관</NavLink>
          <NavLink href="/contact">문의하기</NavLink>
          <NavLink href="/admin">장학팀 화면</NavLink>
          <NavLink href="/making">만든 과정</NavLink>
        </nav>
        <small className="z-copy">{NOT_OFFICIAL}</small>
        <small className="z-copy">© 2026 대학생zip · 기룡이를 뺀 그림은 AI로 생성됨(Gemini)</small>
      </footer>
      <div className="z-dock">{cta}</div>
    </div>
  );
}

function JobRows({ jobs, major }: { readonly jobs: ReturnType<typeof rankJobs>; readonly major: string }) {
  return (
    <ol className="z-list">
      {jobs.map((job) => (
        <li key={job.id} className={job.missing.length === 0 ? "z-fit" : undefined}>
          <div>
            <strong>{screenText(job.title)}</strong>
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
