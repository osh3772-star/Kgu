import { findKguDepartment } from "@kgu/scholarship-data/departments";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { DepartmentPicker } from "@/components/site/department-picker";
import { NavLink } from "@/components/site/nav-link";
import { CreditZipper, ResultText, Sticker } from "@/components/zip/parts";
import { SPECS, TOPICS, type TopicKey } from "@/content/zip";
import {
  buildDates,
  finaleLines,
  fitGroups,
  graduationCredits,
  myResults,
  specLabel,
  specsOf,
  toggleSpec,
  typicalEarned,
} from "@/lib/campus";
import { analyze, effectiveBracket, withoutReceived, type ManagerProfile } from "@/lib/manager-engine";
import { todayKst } from "@/lib/month-grid";
import { prefersReducedMotion } from "@/lib/page-motion";
import { EARNED_MAX } from "@/lib/student-plan";
import { SMALL_WIDTH } from "@/lib/zipper";
import { useAppStore } from "@/state/app-store";
import { useManager } from "@/state/manager-store";

type Step = "major" | "year" | "earned" | "bracket" | "specs";
const STEPS: readonly Step[] = ["major", "year", "earned", "bracket", "specs"];

const QUESTION: Readonly<Record<Step, { readonly title: string; readonly hint: string }>> = {
  major: { title: "전공이 뭐예요?", hint: "" },
  year: { title: "몇 학년이에요?", hint: "" },
  earned: { title: "지금까지 몇 학점 들었어요?", hint: "지퍼를 밀어 맞춰요. 정확하지 않아도 돼요." },
  bracket: { title: "학자금 지원구간을 알아요?", hint: "한국장학재단에서 알려 주는 소득구간이에요." },
  specs: { title: "가진 스펙을 모두 골라요", hint: "" },
};

const LOCKED: Readonly<Record<TopicKey, string>> = {
  credits: "들은 학점을 알면 나와요",
  books: "전공과 학년을 알면 나와요",
  coins: "지원구간을 알면 나와요",
  career: "스펙을 알면 나와요",
  calendar: "",
};

type Answered = Partial<Record<Step, boolean>>;

/** 장학닷컴에 이미 넣은 정보는 다시 묻지 않는다. */
function alreadyKnown(profile: ManagerProfile): Answered {
  const known: Answered = {};
  if (profile.major.trim()) known.major = true;
  if (/^[1-6]$/.test(profile.year)) known.year = true;
  if (profile.plan.earned !== null) known.earned = true;
  if (effectiveBracket(profile) !== null) known.bracket = true;
  if (profile.plan.answered) return { major: true, year: true, earned: true, bracket: true, specs: true };
  return known;
}

function firstOpen(answered: Answered): number {
  const index = STEPS.findIndex((step) => !answered[step]);
  return index < 0 ? STEPS.length : index;
}

/** 질문 다섯 개를 한 번에 하나씩. 답할 때마다 결과 그림이 하나씩 켜진다. */
export function AskFlow({ now }: { readonly now: number | null }) {
  const { ready, state, catalog, setProfile } = useManager();
  const { schedules } = useAppStore();
  const { profile } = state;
  const [answered, setAnswered] = useState<Answered>({});
  const [at, setAt] = useState(0);
  const [major, setMajor] = useState("");
  const [earned, setEarned] = useState("");
  const [moved, setMoved] = useState(0);
  const [typing, setTyping] = useState(false);
  const loaded = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!ready) {
      loaded.current = false;
      return;
    }
    if (loaded.current) return;
    loaded.current = true;
    const known = alreadyKnown(profile);
    setAnswered(known);
    setAt(firstOpen(known));
    setMajor(profile.major);
  }, [ready, profile]);

  const done = at >= STEPS.length;
  const step = STEPS[at];
  const year = Number(profile.year) || 0;

  // 질문이 바뀌면 새 질문으로 포커스를 옮긴다(사용자가 답했을 때만)
  useLayoutEffect(() => {
    if (moved === 0) return;
    titleRef.current?.focus({ preventScroll: true });
    const box = boxRef.current;
    const screen = window.innerWidth <= SMALL_WIDTH ? box?.closest("[data-zip]") : box;
    if (screen && (screen !== box || screen.getBoundingClientRect().top < 0)) {
      screen.scrollIntoView({ block: "start", behavior: "instant" });
    }
    if (prefersReducedMotion()) return;
    for (const element of [titleRef.current, bodyRef.current]) {
      element?.animate(
        [
          { transform: "translateX(28px)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 240, easing: "ease-out" },
      );
    }
  }, [moved]);

  /** 휴대폰 자판이 올라오면 화면이 반으로 준다. 질문을 맨 위로 올려 입력칸과 목록이 가려지지 않게 한다 */
  const lift = (): void => {
    if (window.innerWidth > SMALL_WIDTH || !window.matchMedia("(pointer: coarse)").matches) return;
    setTyping(true);
    setTimeout(() => titleRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 280);
  };

  // 앱 안 브라우저(카카오톡 등)는 자판이 뜨고 질 때 화면 높이 자체를 바꾼다. 보던 질문을 다시 제자리에 둔다
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const keep = (): void => {
      const box = boxRef.current;
      if (window.innerWidth > SMALL_WIDTH || !box?.contains(document.activeElement)) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const target = typing ? titleRef.current : box.closest("[data-zip]");
        target?.scrollIntoView({ block: "start", behavior: "instant" });
      }, 60);
    };
    window.addEventListener("resize", keep);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", keep);
    };
  }, [typing]);

  const go = (index: number): void => {
    setTyping(false);
    if (STEPS[index] === "earned") setEarned(String(profile.plan.earned ?? typicalEarned(year || 1)));
    setAt(index);
    setMoved((value) => value + 1);
  };

  /** 답을 저장하고, 아직 안 한 질문으로 간다. */
  const answer = (patch: Partial<ManagerProfile>): void => {
    if (!step) return;
    const next = { ...answered, [step]: true };
    const index = firstOpen(next);
    const plan = patch.plan ?? profile.plan;
    const finished = index >= STEPS.length;
    setProfile(finished || patch.plan ? { ...patch, plan: { ...plan, answered: plan.answered || finished } } : patch);
    setAnswered(next);
    setTyping(false);
    if (STEPS[index] === "earned") {
      setEarned(String(plan.earned ?? typicalEarned(Number(patch.year ?? profile.year) || 1)));
    }
    setAt(index);
    setMoved((value) => value + 1);
  };

  const submitMajor = (picked: string = major): void => {
    const name = picked.trim();
    if (!name) {
      boxRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      return;
    }
    const department = findKguDepartment(name);
    answer({ major: name, college: department?.college ?? "", field: department?.field ?? "" });
  };

  const earnedNumber = Math.min(EARNED_MAX, Number(earned) || 0);
  const submitEarned = (): void => answer({ plan: { ...profile.plan, earned: earnedNumber, guessed: false } });

  const bracket = effectiveBracket(profile);
  const specs = specsOf(profile);
  const said: Readonly<Record<Step, string>> = {
    major: profile.major,
    year: `${profile.year}학년`,
    earned: profile.plan.guessed || profile.plan.earned === null ? "학점은 어림으로" : `${profile.plan.earned}학점`,
    bracket: bracket === null ? "구간은 몰라요" : bracket === 0 ? "기초·차상위" : `${bracket}구간`,
    specs: specs.length > 0 ? `스펙 ${specs.length}개` : "스펙은 아직",
  };

  const today = now === null ? null : todayKst(now);
  const preview: ManagerProfile =
    step === "earned" ? { ...profile, plan: { ...profile.plan, earned: earnedNumber, guessed: false } } : profile;
  const groups =
    now === null ? null : fitGroups(analyze(withoutReceived(catalog, state.received, now), preview, now), preview, now);
  const results = myResults(preview, groups, buildDates(schedules, profile), today);
  const open: Readonly<Record<TopicKey, boolean>> = {
    credits: Boolean(answered.earned),
    books: Boolean(answered.major && answered.year),
    coins: Boolean(answered.bracket),
    career: Boolean(answered.specs),
    calendar: true,
  };
  const lines = finaleLines(profile);

  return (
    <section className={`z-ask${typing ? " z-typing" : ""}`} aria-labelledby="zip-question">
      <form
        ref={boxRef}
        className={`z-qbox${done ? " z-done" : ""}`}
        onSubmit={(event) => {
          event.preventDefault();
          if (step === "major") submitMajor();
          if (step === "earned") submitEarned();
        }}
      >
        <p className="z-prog">
          {at > 0 ? (
            <button type="button" className="z-back" onClick={() => go(at - 1)}>
              이전
            </button>
          ) : null}
          {done ? null : <span>{`질문 ${STEPS.length}개 중 ${at + 1}번째`}</span>}
        </p>
        <h2 id="zip-question" data-question tabIndex={-1} ref={titleRef}>
          {step ? (
            QUESTION[step].title
          ) : (
            <>
              <span>{lines[0]}</span> <span>{lines[1]}</span>
            </>
          )}
        </h2>
        <p className="z-hint">{step ? QUESTION[step].hint : "아래 답을 누르면 고칠 수 있어요."}</p>
        <div
          ref={bodyRef}
          onFocus={(event) => {
            if (event.target instanceof HTMLInputElement && event.target.type === "text") lift();
          }}
        >
          {step === "major" ? (
            <>
              <DepartmentPicker
                value={major}
                onChange={setMajor}
                onPick={submitMajor}
                ariaLabel="전공"
                placeholder="예: 경영학전공"
              />
              <div className="z-row">
                <button type="submit" className="z-btn z-n">
                  다음
                </button>
              </div>
            </>
          ) : null}
          {step === "year" ? (
            <div className="z-opts z-two">
              {[1, 2, 3, 4].map((value) => (
                <button
                  key={value}
                  type="button"
                  className="z-opt"
                  aria-pressed={Boolean(answered.year) && year === value}
                  onClick={() => answer({ year: String(value) })}
                >
                  {value}학년
                </button>
              ))}
            </div>
          ) : null}
          {step === "earned" ? (
            <>
              <div className="z-count">
                <button
                  type="button"
                  aria-label="1학점 빼기"
                  onClick={() => setEarned(String(Math.max(0, earnedNumber - 1)))}
                >
                  −
                </button>
                <label>
                  <span className="z-sr">들은 학점</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={3}
                    value={earned}
                    onFocus={(event) => event.target.select()}
                    onChange={(event) => setEarned(event.target.value.replace(/\D/g, ""))}
                  />{" "}
                  학점
                </label>
                <button
                  type="button"
                  aria-label="1학점 더하기"
                  onClick={() => setEarned(String(Math.min(EARNED_MAX, earnedNumber + 1)))}
                >
                  +
                </button>
              </div>
              <CreditZipper
                compact
                earned={earnedNumber}
                total={graduationCredits(profile.major)}
                onChange={(next) => setEarned(String(next))}
              />
              <div className="z-row">
                <button type="submit" className="z-btn z-n">
                  다음
                </button>
                <button
                  type="button"
                  className="z-skipq"
                  onClick={() =>
                    answer({ plan: { ...profile.plan, earned: typicalEarned(year || 1), guessed: true } })
                  }
                >
                  잘 모르겠어요
                </button>
              </div>
            </>
          ) : null}
          {step === "bracket" ? (
            <>
              <div className="z-opts z-five">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((value) => (
                  <button
                    key={value}
                    type="button"
                    className="z-opt"
                    aria-pressed={bracket === value}
                    onClick={() => answer({ bracket: String(value), basic: false, nearPoor: false })}
                  >
                    {value}구간
                  </button>
                ))}
                <button
                  type="button"
                  className="z-opt z-wide"
                  aria-pressed={bracket === 0}
                  onClick={() => answer({ bracket: "0" })}
                >
                  기초생활수급자·차상위계층
                </button>
              </div>
              <div className="z-row">
                <button
                  type="button"
                  className="z-skipq"
                  onClick={() => answer({ bracket: "", basic: false, nearPoor: false })}
                >
                  잘 모르겠어요
                </button>
              </div>
            </>
          ) : null}
          {step === "specs" ? (
            <>
              <div className="z-opts z-three">
                {SPECS.map((spec) => (
                  <button
                    key={spec.key}
                    type="button"
                    className="z-opt"
                    aria-pressed={specs.includes(spec.key)}
                    onClick={() => setProfile(toggleSpec(profile, spec.key))}
                  >
                    {specLabel(spec.key)}
                  </button>
                ))}
              </div>
              <div className="z-row">
                <button type="button" className="z-btn z-n" onClick={() => answer({})}>
                  {specs.length > 0 ? `${specs.length}개 골랐어요` : "아직 없어요"}
                </button>
              </div>
            </>
          ) : null}
          {done ? (
            <>
              <div className="z-row">
                <NavLink href="/my" className="z-btn z-n">
                  내 대학생활 보기
                </NavLink>
              </div>
              <p className="z-after">로그인은 나중에 해도 돼요.</p>
            </>
          ) : null}
        </div>
        <div className="z-sofar" role="group" aria-label="내가 고른 답">
          {STEPS.map((key, index) =>
            answered[key] && index !== at ? (
              <button key={key} type="button" aria-label={`${said[key]}, 다시 고르기`} onClick={() => go(index)}>
                {said[key]}
              </button>
            ) : null,
          )}
        </div>
      </form>
      <div className={`z-set z-mine${done ? " z-done" : ""}`} aria-live="polite">
        {TOPICS.map((topic) => {
          const on = open[topic.key];
          const content = (
            <>
              <Sticker key={String(on)} topic={topic.key} />
              <ResultText
                name={topic.name}
                result={on ? results[topic.key] : { value: "", detail: LOCKED[topic.key] }}
              />
            </>
          );
          return (
            <NavLink
              key={topic.key}
              href={`/my#${topic.tab}`}
              className={on ? undefined : "z-lock"}
              tabIndex={done ? undefined : -1}
              aria-disabled={done ? undefined : true}
            >
              {content}
            </NavLink>
          );
        })}
      </div>
    </section>
  );
}
