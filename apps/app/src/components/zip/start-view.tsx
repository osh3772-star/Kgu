import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { DepartmentPicker } from "@/components/site/department-picker";
import { NavLink } from "@/components/site/nav-link";
import { Sticker, useNow, ZipStyle } from "@/components/zip/parts";
import { START_META, TOPICS, ZIP_NAME, type TopicKey } from "@/content/zip";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { useScreenTitle } from "@/hooks/use-screen-title";
import {
  buildDates,
  CORE_TARGET,
  fitGroups,
  infoHref,
  knowsCore,
  myResultStates,
  scholarshipGaps,
  type CoreStep,
  type InfoTarget,
} from "@/lib/campus";
import { analyze, withAdmissionYear, withMajor, withoutReceived, type ManagerProfile } from "@/lib/manager-engine";
import { todayKst } from "@/lib/month-grid";
import { prefersReducedMotion } from "@/lib/page-motion";
import { isIncoming } from "@/lib/profile-rules";
import { admissionYears } from "@/lib/school-term";
import { EARNED_MAX } from "@/lib/student-plan";
import { SMALL_WIDTH } from "@/lib/zipper";
import { useAppStore } from "@/state/app-store";
import { useManager } from "@/state/manager-store";

/** 시작 질문은 세 개만. 나머지(소득분위·평점·스펙)는 끝 화면에서 내 정보(/info)로 넘긴다 */
type StartStep = Extract<CoreStep, "major" | "year" | "earned">;
const STEPS: readonly StartStep[] = ["major", "year", "earned"];

const STEP: Readonly<
  Record<StartStep, { readonly topic: TopicKey; readonly name: string; readonly title: string; readonly why: string }>
> = {
  major: { topic: "books", name: "학과", title: "전공이 뭐예요?", why: "졸업 학점과 전공필수 과목을 학과 기준으로 찾아요." },
  year: { topic: "calendar", name: "학년", title: "몇 학년이에요?", why: "학년마다 챙길 일정과 장학금이 달라요." },
  earned: { topic: "credits", name: "들은 학점", title: "지금까지 몇 학점 들었어요?", why: "졸업까지 남은 학점과 학기 계획을 계산해요." },
};

/** 이보다 오래 걸렸으면 자리를 비운 것으로 보고 걸린 시간을 말하지 않는다 */
const TOOK_MAX_SECONDS = 600;

/** 41 → "41초", 95 → "1분 35초" */
function spentText(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes === 0 ? `${rest}초` : rest === 0 ? `${minutes}분` : `${minutes}분 ${rest}초`;
}

/** 입학년도를 최근 몇 해까지 보여 줄지 */
const ADMISSION_YEAR_COUNT = 8;

/** 끝 화면에서 "넣으면 열려요"로 보여 줄 것: 무엇을 넣으면, 무엇이 열리는지, 어디서 넣는지 */
type Locked = { readonly key: TopicKey; readonly need: string; readonly opens: string; readonly target: InfoTarget };

function lockedOf(profile: ManagerProfile, candidates: number | null): Locked[] {
  const list: Locked[] = [];
  if (!knowsCore(profile, "earned")) {
    list.push({ key: "credits", need: "들은 학점", opens: "졸업까지 남은 학점과 학기 계획", target: CORE_TARGET.earned });
  }
  const gaps = scholarshipGaps(profile);
  if (gaps.length > 0) {
    list.push({
      key: "coins",
      need: gaps.join("·"),
      opens: candidates === null ? "내가 받을 수 있는 장학금" : `장학금 후보 ${candidates}개 중 내가 받을 수 있는 것`,
      target: gaps[0] === "소득분위" ? CORE_TARGET.bracket : { tab: "grades", field: "gpa" },
    });
  }
  if (!knowsCore(profile, "career")) {
    list.push({ key: "career", need: "스펙·희망 직무", opens: "나에게 맞는 인턴·채용 공고", target: CORE_TARGET.career });
  }
  return list;
}

/** 이미 아는 것은 건너뛰고 처음 비어 있는 질문부터. 셋 다 알면 바로 끝 화면 */
function firstOpen(profile: ManagerProfile): number {
  const index = STEPS.findIndex((step) => !knowsCore(profile, step));
  return index < 0 ? STEPS.length : index;
}

/**
 * 시작 질문 세 개(학과·학년·들은 학점). 한 화면에 하나씩 묻는다.
 * 끝 화면은 지금 실제로 알 수 있는 것과, 더 넣으면 열리는 것을 나눠 보여 주고 내 정보(/info)로 보낸다.
 * 저장은 내 정보와 같은 프로필 하나에 한다.
 */
export function StartView() {
  const { ready, state, catalog, setProfile } = useManager();
  const { schedules } = useAppStore();
  const { profile } = state;
  const now = useNow();
  const [at, setAt] = useState(0);
  const [major, setMajor] = useState("");
  const [earned, setEarned] = useState("");
  const [moved, setMoved] = useState(0);
  /** 질문 세 개를 끝내는 데 실제로 걸린 시간(초). 처음부터 끝까지 이번에 답했을 때만 잰다 */
  const [took, setTook] = useState<number | null>(null);
  const startedAt = useRef<number | null>(null);
  const loaded = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useScreenTitle(START_META.title, { full: true });
  useFocusTitleOnNavigate("screen-title-start");

  useEffect(() => {
    if (!ready || loaded.current) return;
    loaded.current = true;
    const first = firstOpen(profile);
    if (first === 0) startedAt.current = performance.now();
    setAt(first);
    setMajor(profile.major);
    setEarned(profile.plan.earned !== null && !profile.plan.guessed ? String(profile.plan.earned) : "");
  }, [ready, profile]);

  // 질문이 바뀌면 새 질문으로 포커스를 옮기고 살짝 밀려 들어오게 한다
  useLayoutEffect(() => {
    if (moved === 0) return;
    titleRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
    if (prefersReducedMotion()) return;
    for (const element of [titleRef.current, bodyRef.current]) {
      element?.animate(
        [
          { transform: "translateX(24px)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 220, easing: "ease-out" },
      );
    }
  }, [moved]);

  const done = at >= STEPS.length;
  const step = STEPS[at] ?? "earned";
  const info = STEP[step];
  const year = Number(profile.year) || 0;
  /** 입학 전이라 들은 학점을 물을 것이 없다 */
  const incoming = isIncoming(profile, now ?? Date.now());
  const maybeIncoming = !incoming && isIncoming({ ...profile, firstSem: true }, now ?? Date.now());
  const earnedNumber = earned === "" ? null : Math.min(EARNED_MAX, Number(earned));

  const go = (index: number): void => {
    setAt(index);
    setMoved((value) => value + 1);
  };
  /** 다음 질문으로. 세 번째를 마치면 답한 것으로 표시하고 끝 화면을 보여 준다 */
  const next = (patch: Partial<ManagerProfile> = {}, last = at === STEPS.length - 1): void => {
    if (last) {
      if (startedAt.current !== null) {
        const seconds = Math.max(1, Math.round((performance.now() - startedAt.current) / 1000));
        // 화면을 켜 두고 자리를 비운 시간은 걸린 시간이 아니다
        setTook(seconds <= TOOK_MAX_SECONDS ? seconds : null);
        startedAt.current = null;
      }
      setProfile((now) => ({ ...patch, plan: { ...(patch.plan ?? now.plan), answered: true } }));
    } else if (Object.keys(patch).length > 0) {
      setProfile(patch);
    }
    go(last ? STEPS.length : at + 1);
  };

  const submitMajor = (picked: string = major): void => {
    const name = picked.trim();
    if (!name) {
      bodyRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      return;
    }
    next(withMajor(profile, name));
  };
  const submitEarned = (): void => {
    if (earnedNumber === null) {
      bodyRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      return;
    }
    next({ plan: { ...profile.plan, earned: earnedNumber, guessed: false } });
  };

  // 끝 화면: 지금 아는 것과 잠긴 것
  const evaluations = done && now !== null ? analyze(withoutReceived(catalog, state.received, now), profile, now) : null;
  const groups = evaluations && now !== null ? fitGroups(evaluations, profile, now) : null;
  const results = done
    ? myResultStates(profile, groups, buildDates(schedules, profile, evaluations), now === null ? null : todayKst(now), undefined, now ?? undefined)
    : null;
  const known = results
    ? TOPICS.filter((topic) => results[topic.key].state !== "need" && results[topic.key].value.trim() !== "")
    : [];
  const locked = done ? lockedOf(profile, groups ? groups.상.length + groups.중.length + groups.하.length : null) : [];
  const firstLocked = locked[0];

  return (
    <div className="zip z-onboard">
      <ZipStyle />
      <a className="z-skip" href="#main-content">
        본문으로 건너뛰기
      </a>
      <header className="z-on-top">
        <NavLink href="/" aria-label={`${ZIP_NAME} 처음 화면`}>
          <img src="/zip/logo.webp" width={372} height={107} alt={ZIP_NAME} />
        </NavLink>
        <NavLink className="z-on-later" href={done ? "/my?welcome=1" : "/"}>
          {done ? "건너뛰기" : "나중에 할게요"}
        </NavLink>
      </header>
      <main id="main-content" tabIndex={-1} className="z-on" style={{ outline: 0 }}>
        <ol className="z-on-prog" aria-label={done ? "질문을 다 했어요" : `질문 ${STEPS.length}개 중 ${at + 1}번째`}>
          {STEPS.map((key, index) => (
            <li
              key={key}
              className={`${ready && knowsCore(profile, key) ? "z-lit" : ""}${index === at ? " z-cur" : ""}`}
              aria-current={index === at ? "step" : undefined}
            >
              <Sticker topic={STEP[key].topic} />
              <span>{STEP[key].name}</span>
            </li>
          ))}
          <li className={done ? "z-lit z-cur" : ""} aria-current={done ? "step" : undefined}>
            <Sticker topic="coins" />
            <span>내 결과</span>
          </li>
        </ol>

        {done ? (
          <section className="z-on-q z-on-peek" aria-labelledby="screen-title-start">
            <h1 id="screen-title-start" tabIndex={-1} ref={titleRef}>
              벌써 이만큼 나왔어요
            </h1>
            {took !== null && evaluations ? (
              <p className="z-took">
                질문 3개에 <b>{spentText(took)}</b> 걸렸어요. 그사이 장학금 <b>{evaluations.length}개</b>의 조건을 대신 맞춰 봤어요.
              </p>
            ) : null}
            <p className="z-hint">
              {locked.length > 0 ? `${locked.length}가지만 더 넣으면 나머지도 열려요.` : "필요한 정보를 다 넣었어요."}
            </p>
            <div ref={bodyRef}>
              {results ? (
                <ul className="z-got-list">
                  {known.map((topic) => (
                    <li key={topic.key}>
                      <Sticker topic={topic.key} />
                      <span>
                        <em>{topic.name}</em>
                        <strong>{results[topic.key].value}</strong>
                        <i>{results[topic.key].detail}</i>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {locked.length > 0 ? (
                <>
                  <h2 className="z-on-sub">1분만 더 넣으면 열려요</h2>
                  <ul className="z-lock-list">
                    {locked.map((item) => (
                      <li key={item.key}>
                        <NavLink href={infoHref(item.target)}>
                          <Sticker topic={item.key} />
                          <span>
                            <strong>{item.opens}</strong>
                            <i>{item.need} 넣기</i>
                          </span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
            <div className="z-on-act">
              {firstLocked ? (
                <NavLink className="z-btn z-n" href={infoHref(firstLocked.target)}>
                  1분만 더 넣고 다 열기
                </NavLink>
              ) : null}
              <NavLink className={firstLocked ? "z-skipq" : "z-btn z-n"} href="/my?welcome=1">
                {firstLocked ? "지금 결과만 볼게요" : "내 대학생활 보기"}
              </NavLink>
            </div>
          </section>
        ) : (
          <form
            className="z-on-q"
            onSubmit={(event) => {
              event.preventDefault();
              if (step === "major") submitMajor();
              if (step === "earned") submitEarned();
            }}
          >
            <p className="z-on-count">
              {at + 1} / {STEPS.length}
            </p>
            <h1 id="screen-title-start" tabIndex={-1} ref={titleRef}>
              {ready ? info.title : "불러오고 있어요"}
            </h1>
            <p className="z-hint">{info.why}</p>

            <div
              ref={bodyRef}
              className="z-on-body"
              onFocus={(event) => {
                // 휴대폰 자판이 올라오면 보이는 높이가 반으로 준다. 입력칸을 맨 위로 올려 학과 목록이 아래로 넉넉히 열리게 한다
                const field = event.target;
                if (!(field instanceof HTMLInputElement) || window.innerWidth > SMALL_WIDTH) return;
                if (!window.matchMedia("(pointer: coarse)").matches) return;
                setTimeout(() => field.scrollIntoView({ block: "start", behavior: "smooth" }), 320);
              }}
            >
              {ready && step === "major" ? (
                <>
                  <DepartmentPicker
                    value={major}
                    onChange={setMajor}
                    onPick={submitMajor}
                    ariaLabel="전공"
                    placeholder="예: 경영학전공"
                  />
                  <p className="z-on-note">목록에서 고르면 바로 다음 질문으로 가요.</p>
                </>
              ) : null}

              {ready && step === "year" ? (
                <>
                  <div className="z-opts z-two" role="group" aria-label="학년">
                    {[1, 2, 3, 4].map((value) => (
                      <button
                        key={value}
                        type="button"
                        className="z-opt"
                        aria-pressed={year === value}
                        onClick={() => setProfile({ year: String(value) })}
                      >
                        {value}학년
                      </button>
                    ))}
                  </div>
                  <h2 className="z-on-sub">입학년도 (선택)</h2>
                  <div className="z-chips z-on-years" role="group" aria-label="입학년도">
                    {admissionYears(now ?? Date.now(), ADMISSION_YEAR_COUNT).map((value) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={profile.admissionYear === value}
                        onClick={() =>
                          setProfile((current) => withAdmissionYear(current, current.admissionYear === value ? "" : value))
                        }
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                  <p className="z-on-note">학번마다 졸업 학점 기준이 달라서 물어봐요.</p>
                </>
              ) : null}

              {ready && step === "earned" ? (
                <>
                  <div className="z-count">
                    <button
                      type="button"
                      aria-label="3학점 빼기"
                      onClick={() => setEarned(String(Math.max(0, (earnedNumber ?? 0) - 3)))}
                    >
                      −
                    </button>
                    <label>
                      <span className="z-sr">들은 학점</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={3}
                        placeholder="?"
                        value={earned}
                        onFocus={(event) => event.target.select()}
                        onChange={(event) => setEarned(event.target.value.replace(/\D/g, ""))}
                      />{" "}
                      학점
                    </label>
                    <button
                      type="button"
                      aria-label="3학점 더하기"
                      onClick={() => setEarned(String(Math.min(EARNED_MAX, (earnedNumber ?? 0) + 3)))}
                    >
                      +
                    </button>
                  </div>
                  <p className="z-on-note">KUTIS 성적표의 &lsquo;취득학점&rsquo;을 넣으면 돼요.</p>
                </>
              ) : null}
            </div>

            {ready ? (
              <div className="z-on-act">
                {step === "major" ? (
                  <button type="submit" className="z-btn z-n">
                    다음
                  </button>
                ) : null}
                {step === "year" ? (
                  <button type="button" className="z-btn z-n" disabled={year === 0} onClick={() => (incoming ? next({}, true) : next())}>
                    {incoming ? "결과 보기" : "다음"}
                  </button>
                ) : null}
                {step === "earned" ? (
                  <>
                    <button type="submit" className="z-btn z-n" disabled={earnedNumber === null}>
                      결과 보기
                    </button>
                    {maybeIncoming ? (
                      <button type="button" className="z-skipq" onClick={() => next({ firstSem: true })}>
                        아직 입학 전이에요
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="z-skipq"
                      onClick={() => next({ plan: { ...profile.plan, earned: null, guessed: false } })}
                    >
                      모르면 건너뛰기
                    </button>
                  </>
                ) : null}
                {at > 0 ? (
                  <button type="button" className="z-back" onClick={() => go(at - 1)}>
                    이전
                  </button>
                ) : null}
              </div>
            ) : null}
          </form>
        )}
        <p className="z-on-safe">
          학교 포털 비밀번호, 주민등록번호, 계좌번호는 묻지 않아요.{" "}
          <NavLink href="/login?next=/start">로그인</NavLink>하면 넣은 정보가 폰·PC 어디서든 이어져요.
        </p>
      </main>
    </div>
  );
}
