import {
  addDays,
  classesOn,
  defaultPeriod,
  guessTerm,
  sameTerm,
  sortClasses,
  termLabel,
  TERM_LABELS,
  TIMETABLE_DAYS,
  weekdayOf,
  type Timetable,
} from "@kgu/shared";
import { useEffect, useState } from "react";

import { NavLink } from "@/components/site/nav-link";
import { TopMenu } from "@/components/site/top-menu";
import { ClassDialog } from "@/components/zip/class-dialog";
import { DemoBanner } from "@/components/zip/demo-banner";
import { EverytimeGuide } from "@/components/zip/everytime-guide";
import { HeardCourses, useHeardAnswer } from "@/components/zip/heard-courses";
import { Sticker, useNow, ZipStyle } from "@/components/zip/parts";
import { CapturePicker, CapturePocket, ImportPanel, TermFields, useTimetableImport } from "@/components/zip/timetable-import";
import { WeekGrid } from "@/components/zip/week-grid";
import { SAMPLE_CLASSES } from "@/content/timetable-sample";
import { DEMO_CLOCK, TIMETABLE_META, ZIP_NAME } from "@/content/zip";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { useScreenTitle } from "@/hooks/use-screen-title";
import { leftText, monthDay } from "@/lib/campus";
import { formatDayTitle, todayKst } from "@/lib/month-grid";
import type { ManagerProfile } from "@/lib/manager-engine";
import type { StudentPlan } from "@/lib/student-plan";
import { clockKst, coursesToMark, heardCredits, mainTimetable, markHeard, nextClass, putTimetable, type HeardAnswer, type HeardCourse } from "@/lib/timetable-plan";
import { useAppHost } from "@/state/app-host";
import { useManager } from "@/state/manager-store";

const UNDO_MS = 7_000;

/** 시간표(/timetable): 캡처를 넣으면 강의명·강의실을 읽어 주간 표로 보여 주고, 같은 자료가 캘린더에도 뜬다. */
export function TimetableView() {
  useScreenTitle(TIMETABLE_META.title, { full: true });
  useFocusTitleOnNavigate("screen-title-timetable");
  const { ready, signedIn, state, setProfile, isDemoPreset } = useManager();
  const inApp = useAppHost() !== null;
  const { plan } = state.profile;
  const { timetables } = plan;
  const nowMs = useNow() ?? DEMO_CLOCK;
  const today = todayKst(nowMs);
  const flow = useTimetableImport(plan.timetableAiConsent, today);

  /** 보고 있는 학기. 고르지 않았으면 지금 학기 */
  const [picked, setPicked] = useState<Pick<Timetable, "year" | "term"> | null>(null);
  const [undo, setUndo] = useState<{ readonly text: string; readonly plan: Partial<StudentPlan>; readonly label?: string } | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    if (!undo && !added) return undefined;
    const timer = setTimeout(() => {
      setUndo(null);
      setAdded(null);
    }, UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo, added]);

  const setPlan = (change: Partial<StudentPlan>): void => setProfile((now) => ({ plan: { ...now.plan, ...change } }));
  const shown = timetables.find((item) => picked && sameTerm(item, picked)) ?? mainTimetable(timetables, today);
  // 캡처를 확인하는 동안에는 그 화면이 같이 묻는다
  const reviewing = flow.captures.some((item) => item.read);
  const toMark = reviewing ? [] : coursesToMark(timetables, state.profile, today);

  /** 답을 저장하고 알린다. 되돌리기는 과목 표시와 학점만 돌려놓는다(넣은 시간표는 남는다) */
  const mark = (heard: HeardAnswer, extra: Partial<StudentPlan> = {}, intro = ""): void => {
    const change = markHeard(plan, heard);
    const left = leftText({ ...state.profile, plan: { ...plan, ...change } });
    const did = heard.courses.length > 0 ? `필수과목 ${heard.courses.length}개를 표시했어요.` : "표시하지 않았어요.";
    const credits = heard.addCredits ? ` ${heardCredits(heard.courses)}학점을 더해 ${left === "0학점" ? "졸업 학점을 다 채웠어요" : `졸업까지 ${left} 남았어요`}.` : "";
    setAdded(null);
    setUndo({
      text: `${intro}${did}${credits}`,
      // 들은 과목이 되면 직접 적은 남은 과목에서도 빠진다. 같이 되돌린다
      plan: { takenCourses: plan.takenCourses, required: plan.required, heardSkipped: plan.heardSkipped, earned: plan.earned },
      ...(intro ? { label: "표시 되돌리기" } : {}),
    });
    setPlan({ ...extra, ...change });
  };
  const save = (next: readonly Timetable[], heard: HeardAnswer): void => {
    const merged = { timetables: next.reduce(putTimetable, [...timetables]) };
    const newest = [...next].sort((a, b) => b.from.localeCompare(a.from))[0];
    if (newest) setPicked(newest);
    const text = next.length > 1 ? `시간표 ${next.length}장을 넣었어요` : newest ? `${termLabel(newest)} 시간표를 넣었어요` : null;
    if (heard.courses.length > 0) {
      mark(heard, merged, text ? `${text}. ` : "");
    } else {
      setPlan({ ...merged, ...markHeard(plan, heard) });
      setUndo(null);
      setAdded(text);
    }
    // 확인 칸이 접히면서 화면이 엉뚱한 곳에 멈추지 않게, 방금 넣은 시간표의 처음으로 데려간다
    requestAnimationFrame(() => document.getElementById("week-title")?.closest("section")?.scrollIntoView({ block: "start" }));
  };
  /** 지우거나 바꾼 뒤에는 되돌릴 수 있게 지금 것을 들고 있는다 */
  const replace = (next: readonly Timetable[], undoText: string | null): void => {
    setAdded(null);
    setUndo(undoText ? { text: undoText, plan: { timetables } } : null);
    setPlan({ timetables: next });
  };
  const startManual = (): void => {
    const term = guessTerm(today);
    const { from, to } = defaultPeriod(term.year, term.term);
    setPicked(term);
    setPlan({ timetables: putTimetable(timetables, { ...term, from, to, classes: [] }) });
  };

  return (
    <div className="zip z-jobspage z-ttpage">
      <ZipStyle />
      <a className="z-skip" href="#main-content">
        본문으로 건너뛰기
      </a>
      <header className="z-jhead">
        <div className="z-bar">
          <NavLink href="/" aria-label={`${ZIP_NAME} 처음 화면`}>
            <img src="/zip/logo.webp" width={372} height={107} alt={ZIP_NAME} />
          </NavLink>
          <TopMenu />
        </div>
        <section className="z-jhero" aria-labelledby="screen-title-timetable">
          <div>
            <h1 id="screen-title-timetable" tabIndex={-1}>
              시간표
            </h1>
            <p className="z-when">캡처 한 장이면 강의명과 강의실이 주간 시간표와 캘린더에 들어가요.</p>
          </div>
          <Sticker topic="calendar" className="z-nowimg" />
        </section>
      </header>

      {flow.dragging ? (
        <div className="z-dropzone" aria-hidden="true">
          <p>여기에 놓으면 시간표를 읽어요</p>
        </div>
      ) : null}
      <main id="main-content" className="z-jmain" tabIndex={-1}>
        {isDemoPreset ? <DemoBanner note="아래 시간표도 예시예요." /> : null}
        <ImportPanel
          flow={flow}
          profile={state.profile}
          today={today}
          onConsent={() => {
            if (!plan.timetableAiConsent) setPlan({ timetableAiConsent: true });
          }}
          onSave={save}
          onManual={timetables.length === 0 ? startManual : null}
        />
        {toMark.length > 0 ? <HeardCard key={toMark.map((course) => course.name).join()} found={toMark} profile={state.profile} onSave={mark} /> : null}
        {ready && shown ? (
          <SavedTimetable
            key={termLabel(shown)}
            timetable={shown}
            timetables={timetables}
            today={today}
            time={clockKst(nowMs)}
            onPick={setPicked}
            onChange={(next, undoText = null) => {
              setPicked(next);
              replace(putTimetable(timetables.filter((item) => !sameTerm(item, shown)), next), undoText);
            }}
            onDelete={() => {
              setPicked(null);
              replace(
                timetables.filter((item) => !sameTerm(item, shown)),
                `${termLabel(shown)} 시간표를 지웠어요`,
              );
            }}
            picker={
              flow.captures.length === 0 ? (
                <CapturePicker flow={flow} className="z-btn z-o">
                  캡처 더 넣기
                </CapturePicker>
              ) : null
            }
          />
        ) : null}
        {ready && shown && flow.captures.length === 0 ? (
          <details className="z-jcard z-guide-more" open={flow.link !== null}>
            <summary>다른 학기 시간표도 에브리타임에서 가져오기</summary>
            <EverytimeGuide flow={flow} />
          </details>
        ) : null}
        {!(ready && shown) && flow.captures.length === 0 ? (
          <div className="z-ttstart">
            <CapturePocket flow={flow} onManual={startManual} />
            <EverytimeGuide flow={flow} />
            <section className="z-ttsample" aria-labelledby="sample-title">
              <h2 id="sample-title">예시예요. 넣으면 이렇게 정리돼요</h2>
              <WeekGrid classes={SAMPLE_CLASSES} label="예시 시간표" />
            </section>
          </div>
        ) : null}
        <footer className="z-own">
          <p>
            {signedIn ? (
              "시간표는 내 계정에 저장돼요. 캡처는 저장하지 않아요."
            ) : (
              <>
                시간표는 {inApp ? "이 휴대폰" : "이 브라우저"}에만 저장돼요. <NavLink href="/login?next=/timetable">로그인하면</NavLink> 다른 기기에서도 볼 수 있어요.
              </>
            )}
          </p>
          <div>
            <NavLink href="/privacy">개인정보처리방침</NavLink>
            <NavLink href="/terms">이용약관</NavLink>
            <NavLink href="/contact">문의하기</NavLink>
          </div>
        </footer>
      </main>

      <div className={`z-toast z-jtoast${undo || added ? " z-on" : ""}`} role="status">
        {undo ? (
          <>
            <span>{undo.text}</span>
            <button
              type="button"
              onClick={() => {
                setPlan(undo.plan);
                setUndo(null);
              }}
            >
              {undo.label ?? "되돌리기"}
            </button>
          </>
        ) : added ? (
          <>
            <span>{added}</span>
            <NavLink className="z-jtoast-go" href="/calendar">
              캘린더에서 보기
            </NavLink>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** 저장한 뒤에 학기가 끝났거나 수업을 직접 넣어서, 캡처 확인 때 묻지 못한 필수과목 */
function HeardCard({
  found,
  profile,
  onSave,
}: {
  readonly found: readonly HeardCourse[];
  readonly profile: ManagerProfile;
  readonly onSave: (heard: HeardAnswer) => void;
}) {
  const choice = useHeardAnswer(found, profile);
  return (
    <section className="z-jcard z-heard" aria-labelledby="saved-heard">
      <HeardCourses id="saved-heard" found={found} choice={choice} profile={profile} />
      <button type="button" className="z-btn z-n" onClick={() => onSave(choice.answer)}>
        저장
      </button>
    </section>
  );
}

function SavedTimetable({
  timetable,
  timetables,
  today,
  time,
  picker,
  onPick,
  onChange,
  onDelete,
}: {
  readonly timetable: Timetable;
  readonly timetables: readonly Timetable[];
  readonly today: string;
  /** 지금 시각 HH:MM */
  readonly time: string;
  readonly picker: React.ReactNode;
  readonly onPick: (term: Pick<Timetable, "year" | "term">) => void;
  readonly onChange: (next: Timetable, undoText?: string | null) => void;
  readonly onDelete: () => void;
}) {
  const { classes } = timetable;
  // 직접 넣기로 막 만든 빈 시간표면 수업 넣는 창부터 연다
  const [editing, setEditing] = useState<number | null>(classes.length === 0 ? -1 : null);
  const [termOpen, setTermOpen] = useState(false);
  const [termError, setTermError] = useState<string | null>(null);
  const running = timetable.from <= today && today <= timetable.to;

  return (
    <div className="z-ttsaved">
      <section className="z-jcard z-ttcard" aria-labelledby="week-title">
        <div className="z-jcard-head">
          <div>
            <h2 id="week-title">{termLabel(timetable)}</h2>
            <p className="z-sub">
              <span className="z-nw">
                {monthDay(timetable.from)}~{monthDay(timetable.to)}
                {classes.length > 0 ? "," : ""}
              </span>
              {classes.length > 0 ? (
                <>
                  {" "}
                  <span className="z-nw">과목 {new Set(classes.map((item) => item.name)).size}개</span>
                </>
              ) : null}
            </p>
          </div>
          {picker}
        </div>
        {timetables.length > 1 ? (
          <div className="z-termtabs" role="group" aria-label="학기 고르기">
            {timetables.map((item) => (
              <button key={`${item.year}-${item.term}`} type="button" aria-pressed={item === timetable} onClick={() => onPick(item)}>
                {String(item.year).slice(2)}년 {TERM_LABELS[item.term]}
              </button>
            ))}
          </div>
        ) : null}
        {termOpen ? (
          <TermFields
            id="saved"
            dates
            value={timetable}
            error={termError}
            onChange={(next) => {
              const taken = timetables.some((item) => item !== timetable && sameTerm(item, next));
              setTermError(taken ? `${termLabel(next)} 시간표가 이미 있어요. 다른 학기를 골라 주세요.` : null);
              if (!taken) onChange({ ...timetable, ...next });
            }}
          />
        ) : null}
        {classes.length > 0 ? (
          <WeekGrid classes={classes} label={`${termLabel(timetable)} 시간표`} today={running ? weekdayOf(today) : null} onPick={setEditing} />
        ) : (
          <p className="z-jempty">아직 넣은 수업이 없어요. 캡처를 넣거나 수업을 직접 넣어 주세요.</p>
        )}
        <div className="z-review-foot">
          <button type="button" className="z-quiet" onClick={() => setEditing(-1)}>
            수업 넣기
          </button>
          <button type="button" className="z-quiet" aria-expanded={termOpen} onClick={() => setTermOpen((open) => !open)}>
            학기·기간 고치기
          </button>
          <button type="button" className="z-quiet" onClick={onDelete}>
            이 시간표 지우기
          </button>
        </div>
      </section>

      <TodayCard timetable={timetable} timetables={timetables} today={today} time={time} />

      <ClassDialog
        draft={editing === null ? null : { item: classes[editing] ? { ...classes[editing], check: [] } : null, others: classes.filter((_, at) => at !== editing) }}
        onClose={() => setEditing(null)}
        onDelete={() => {
          const gone = editing === null ? undefined : classes[editing];
          onChange({ ...timetable, classes: classes.filter((_, at) => at !== editing) }, gone ? `${gone.name} 수업을 지웠어요` : null);
          setEditing(null);
        }}
        onSave={(next) => {
          onChange({ ...timetable, classes: sortClasses([...classes.filter((_, at) => at !== editing), ...next]) });
          setEditing(null);
        }}
      />
    </div>
  );
}

/** 오늘 어느 강의실로 가야 하는지. 수업이 없으면 다음 수업을, 학기가 끝났으면 끝난 날을 알려 준다. */
function TodayCard({
  timetable,
  timetables,
  today,
  time,
}: {
  readonly timetable: Timetable;
  readonly timetables: readonly Timetable[];
  readonly today: string;
  readonly time: string;
}) {
  const list = classesOn(timetables, today);
  const next = nextClass(timetables, today, time);
  const when = next ? (next.date === today ? "오늘" : next.date === addDays(today, 1) ? "내일" : `${TIMETABLE_DAYS[weekdayOf(next.date)]}요일`) : "";
  return (
    <section className="z-jcard z-today" aria-labelledby="today-title">
      <p className="z-today-date">{formatDayTitle(today)}</p>
      <h2 id="today-title">{list.length > 0 ? `오늘 수업 ${list.length}개` : "오늘은 수업이 없어요"}</h2>
      {list.length > 0 ? (
        <ol>
          {list.map((item) => {
            const now = item.start <= time && time < item.end;
            return (
              <li key={`${item.start}-${item.name}`} className={item.end <= time ? "z-past" : now ? "z-now-class" : undefined}>
                <span className="z-at">
                  {item.start}
                  <small>~{item.end}</small>
                </span>
                <span>
                  <strong>{item.name}</strong>
                  {item.room || "강의실 없음"}
                  {now ? <em>지금 수업 중</em> : null}
                </span>
              </li>
            );
          })}
        </ol>
      ) : next ? (
        <p className="z-today-next">
          다음 수업은 {when} {next.item.start}
          <b>{next.item.name}</b>
          {next.item.room}
        </p>
      ) : timetable.to < today ? (
        <p className="z-today-next">
          {termLabel(timetable)} 수업은 {monthDay(timetable.to)}에 끝났어요.
        </p>
      ) : timetable.from > today ? (
        <p className="z-today-next">
          {termLabel(timetable)} 수업은 {monthDay(timetable.from)}에 시작해요.
        </p>
      ) : null}
      <NavLink className="z-src" href="/calendar">
        캘린더에서 보기
      </NavLink>
    </section>
  );
}
