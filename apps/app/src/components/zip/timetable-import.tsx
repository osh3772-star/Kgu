import {
  clock,
  defaultPeriod,
  minutesOf,
  sameTerm,
  sortClasses,
  termLabel,
  TERM_LABELS,
  TERMS,
  TIMETABLE_DAYS,
  type ClassCheck,
  type ReadClass,
  type TermKey,
  type Timetable,
} from "@kgu/shared";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { Dropdown } from "@/components/site/dropdown";
import { ClassDialog } from "@/components/zip/class-dialog";
import { HeardCourses, useHeardAnswer } from "@/components/zip/heard-courses";
import { WeekGrid } from "@/components/zip/week-grid";
import { SAMPLE_CAPTURE_URL, SAMPLE_READ_AT, SAMPLE_TIMETABLE } from "@/content/timetable-sample";
import { everytimeLink, requestTimetableRead, type PreparedImage } from "@/lib/timetable-client";
import { monthDay } from "@/lib/campus";
import { prepareTimetableImage } from "@/lib/timetable-image";
import type { ManagerProfile } from "@/lib/manager-engine";
import { coursesToMark, freeTerm, putTimetable, type HeardAnswer } from "@/lib/timetable-plan";
import { readAccessToken } from "@/lib/supabase";
import { useAppHost } from "@/state/app-host";

/** 한 번에 올릴 수 있는 캡처 수(4년 여덟 학기) */
const CAPTURES_MAX = 8;
/** 한 장을 읽는 데 보통 걸리는 시간. 진행 막대를 어림하는 데만 쓴다 */
const READ_PACE_MS = 2_600;

type Term = { readonly year: number; readonly term: TermKey };

/** 읽은 시간표 한 장. 저장하기 전이라 수업마다 확인할 항목이 붙어 있다 */
type ReadTimetable = Omit<Timetable, "classes"> & {
  readonly classes: readonly ReadClass[];
  readonly measured: boolean;
  /** 캡처에 학기가 안 적혀 있어 어림했다(에브리타임의 "이미지로 저장"이 그렇다). 학생이 확인하면 false */
  readonly termGuessed: boolean;
};

type Capture = {
  readonly id: string;
  readonly sample: boolean;
  /** 잘라 낸 그림. 다듬는 중이면 null */
  readonly image: PreparedImage | null;
  /** AI로 보내도 된다(동의했거나 예시 캡처) */
  readonly approved: boolean;
  readonly error: string | null;
  /** 읽은 결과. 학생이 고치면 여기가 바뀐다 */
  readonly read: ReadTimetable | null;
};

export type TimetableImport = ReturnType<typeof useTimetableImport>;

/** 캡처를 받아 다듬고, 동의를 확인하고, 한 장씩 읽는다. 화면을 떠나면 캡처는 사라진다(저장하지 않는다). */
export function useTimetableImport(consent: boolean, today: string) {
  const [captures, setCaptures] = useState<readonly Capture[]>([]);
  const [link, setLink] = useState<string | null>(null);
  /** 한 번에 넣을 수 있는 수를 넘어 빠진 파일 수 */
  const [skipped, setSkipped] = useState(0);
  /** 파일을 화면 위로 끌고 온 동안 true */
  const [dragging, setDragging] = useState(false);
  const busy = useRef(false);
  const alive = useRef(true);
  const latest = useRef(captures);
  latest.current = captures;

  const patch = useCallback((id: string, change: Partial<Capture>) => {
    if (alive.current) setCaptures((prev) => prev.map((item) => (item.id === id ? { ...item, ...change } : item)));
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const add = useCallback(
    async (files: readonly Blob[], sample = false) => {
      setLink(null);
      const room = CAPTURES_MAX - latest.current.length;
      setSkipped(Math.max(0, files.length - Math.max(0, room)));
      const picked = files.slice(0, Math.max(0, room)).map((file) => ({ id: crypto.randomUUID(), file }));
      setCaptures((prev) => [...prev, ...picked.map(({ id }) => ({ id, sample, image: null, approved: false, error: null, read: null }))]);
      for (const { id, file } of picked) {
        const image = await prepareTimetableImage(file).catch(() => null);
        if (!image) {
          patch(id, { error: "이 이미지를 열 수 없어요. PNG나 JPG 캡처로 다시 골라 주세요." });
        } else if (sample) {
          patch(id, { image, approved: true, read: { ...SAMPLE_TIMETABLE, measured: true, termGuessed: false, classes: SAMPLE_TIMETABLE.classes.map((item) => ({ ...item, check: [] })) } });
        } else {
          // 표를 못 찾아 전체가 나가거나 글씨가 작으면, 동의한 뒤에도 한 번 더 묻는다
          patch(id, { image, approved: consent && image.kind === "table" && !image.tooSmall });
        }
      }
    },
    [consent, patch],
  );

  const addSample = useCallback(async () => {
    const blob = await fetch(SAMPLE_CAPTURE_URL)
      .then((response) => (response.ok ? response.blob() : null))
      .catch(() => null);
    if (blob) await add([blob], true);
  }, [add]);

  // 보내도 되는 캡처를 앞에서부터 한 장씩 읽는다
  useEffect(() => {
    const next = captures.find((item) => item.image && item.approved && !item.read && !item.error);
    if (busy.current || !next?.image) return;
    busy.current = true;
    const { id, image } = next;
    void (async () => {
      const result = await requestTimetableRead(process.env.EXPO_PUBLIC_API_URL, (await readAccessToken()) || null, image);
      busy.current = false;
      if (!result.ok) {
        patch(id, { error: result.message });
        return;
      }
      const others = latest.current.flatMap((item) => (item.id !== id && item.read ? [item.read] : []));
      const term = result.reading.semester ?? freeTerm(others, today);
      const { from, to } = defaultPeriod(term.year, term.term);
      patch(id, { read: { ...term, from, to, classes: result.reading.classes, measured: result.reading.measured, termGuessed: !result.reading.semester } });
    })();
  }, [captures, patch, today]);

  // 이 화면 어디서든 복사한 캡처를 붙여 넣을 수 있다. 에브리타임 주소를 붙이면 주소로 가져오는 길을 펼친다(EverytimeGuide).
  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      if (event.target instanceof HTMLInputElement) return;
      const images = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith("image/"));
      if (images.length > 0) {
        event.preventDefault();
        void add(images);
        return;
      }
      const pasted = everytimeLink(event.clipboardData?.getData("text") ?? "");
      if (pasted) setLink(pasted);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [add]);

  // 화면 어디에 놓아도 받는다. 막지 않으면 주머니 밖에 놓았을 때 브라우저가 파일을 열어 화면이 사라진다
  useEffect(() => {
    const hasFiles = (event: DragEvent): boolean => event.dataTransfer?.types.includes("Files") ?? false;
    const onOver = (event: DragEvent): void => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      setDragging(true);
    };
    const onLeave = (event: DragEvent): void => {
      if (event.relatedTarget === null) setDragging(false);
    };
    const onDrop = (event: DragEvent): void => {
      setDragging(false);
      if (!hasFiles(event)) return;
      event.preventDefault();
      const files = [...(event.dataTransfer?.files ?? [])];
      // 이미지가 아닌 파일도 넘겨서 "열 수 없어요"라고 알린다
      if (files.length > 0) void add(files);
    };
    document.addEventListener("dragover", onOver);
    document.addEventListener("dragleave", onLeave);
    document.addEventListener("drop", onDrop);
    return () => {
      document.removeEventListener("dragover", onOver);
      document.removeEventListener("dragleave", onLeave);
      document.removeEventListener("drop", onDrop);
    };
  }, [add]);

  return {
    captures,
    link,
    dragging,
    skipped,
    add,
    addSample,
    approve: () => setCaptures((prev) => prev.map((item) => (item.image ? { ...item, approved: true } : item))),
    retry: (id: string) => patch(id, { error: null, approved: true }),
    remove: (id: string) => setCaptures((prev) => prev.filter((item) => item.id !== id)),
    clear: () => {
      setSkipped(0);
      setCaptures([]);
    },
    change: (id: string, update: (read: ReadTimetable) => ReadTimetable) =>
      setCaptures((prev) => prev.map((item) => (item.id === id && item.read ? { ...item, read: update(item.read) } : item))),
  };
}

// ── 캡처 넣는 주머니 ────────────────────────────────────────────────────────

export function CapturePicker({
  flow,
  className,
  children,
  onPicked,
}: {
  readonly flow: TimetableImport;
  readonly className: string;
  readonly children: string;
  readonly onPicked?: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        className="z-sr"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length === 0) return;
          onPicked?.();
          void flow.add(files);
        }}
      />
      <button type="button" className={className} onClick={() => input.current?.click()}>
        {children}
      </button>
    </>
  );
}

export function CapturePocket({ flow, onManual }: { readonly flow: TimetableImport; readonly onManual: () => void }) {
  const inApp = useAppHost() !== null;
  return (
    <section className={flow.dragging ? "z-pocket z-over" : "z-pocket"} aria-labelledby="pocket-title">
      <h2 id="pocket-title">시간표 캡처를 넣어 주세요</h2>
      <p>요일과 시간이 다 보이게 한 장이면 돼요. 지난 학기까지 여러 장을 한 번에 골라도 돼요.</p>
      <div className="z-pocket-acts">
        <CapturePicker flow={flow} className="z-btn z-o">
          캡처 고르기
        </CapturePicker>
        {inApp ? null : (
          <button type="button" className="z-quiet" onClick={() => void flow.addSample()}>
            예시 캡처로 해 보기
          </button>
        )}
        <button type="button" className="z-quiet" onClick={onManual}>
          직접 넣기
        </button>
      </div>
      <p className="z-mouse-only">화면 아무 데나 끌어다 놓거나, 복사한 캡처를 붙여 넣어도(Ctrl+V) 돼요.</p>
    </section>
  );
}

// ── 보내기 전 확인 → 읽는 중 → 결과 확인 ────────────────────────────────────

function ReadingBar({ done, total }: { readonly done: number; readonly total: number }) {
  const [part, setPart] = useState(0);
  useEffect(() => {
    const startedAt = Date.now();
    setPart(0);
    // 한 장이 끝났다는 소식이 오기 전에는 그 장의 몫을 다 채우지 않는다
    const timer = setInterval(() => setPart(0.94 * (1 - Math.exp(-(Date.now() - startedAt) / READ_PACE_MS))), 200);
    return () => clearInterval(timer);
  }, [done]);
  const percent = Math.floor(((done + part) / total) * 100);
  return (
    <div className="z-jprog">
      <p className="z-jprog-top">
        <span role="status">{total > 1 ? `${total}장 중 ${done + 1}번째 시간표를 읽고 있어요` : "시간표를 읽고 있어요"}</span>
        <b aria-hidden="true">{percent}%</b>
      </p>
      <div
        className="z-jbar"
        role="progressbar"
        aria-label="시간표 읽기 진행률"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        style={{ "--p": percent / 100 } as CSSProperties}
      >
        <i />
        <em />
      </div>
      <p className="z-jhint">시간은 캡처의 칸 위치로 재고, 강의명과 강의실은 AI가 두 번 읽어 맞춰 봐요.</p>
    </div>
  );
}

export function ImportPanel({
  flow,
  profile,
  today,
  onConsent,
  onSave,
  onManual,
}: {
  readonly flow: TimetableImport;
  readonly profile: ManagerProfile;
  readonly today: string;
  readonly onConsent: () => void;
  /** 시간표와, 거기서 찾은 필수과목에 대한 답을 한 번에 저장한다 */
  readonly onSave: (timetables: readonly Timetable[], heard: HeardAnswer) => void;
  /** 읽지 못했을 때 바로 직접 넣기. 이미 시간표가 있으면 그쪽에 "수업 넣기"가 있어서 주지 않는다 */
  readonly onManual: (() => void) | null;
}) {
  const { captures } = flow;
  // 이미 저장된 시간표(같은 학기면 바뀐다고 알려 준다)
  const { timetables: saved, timetableAiConsent: consent } = profile.plan;
  const panel = useRef<HTMLElement>(null);
  const asking = captures.filter((item) => item.image && !item.approved && !item.error);
  const sending = captures.filter((item) => item.approved && !item.sample);
  const waiting = sending.filter((item) => !item.read && !item.error);
  const failed = captures.filter((item) => item.error);
  const ready = captures.flatMap((item) => (item.read ? [{ ...item, read: item.read }] : []));
  const measuring = captures.some((item) => !item.image && !item.error);
  const stage = asking.length > 0 ? "ask" : waiting.length > 0 || measuring ? "read" : ready.length > 0 ? "review" : failed.length > 0 ? "failed" : null;

  // 단계가 바뀌면 그 단계의 제목이 보이는 곳으로 데려간다
  useEffect(() => {
    if (stage) panel.current?.scrollIntoView({ block: "nearest" });
  }, [stage]);

  /** 지금 "넣기"를 누르면 저장될 시간표. 학생이 강의명이나 학기를 고치면 찾은 필수과목도 바로 바뀐다 */
  const next = ready.map(({ read: { year, term, from, to, classes } }): Timetable => ({
    year,
    term,
    from,
    to,
    classes: classes.map(({ name, room, day, start, end }) => ({ name, room, day, start, end })),
  }));
  const all = next.reduce(putTimetable, [...saved]);
  const found = stage === "review" ? coursesToMark(all, profile, today) : [];
  /** 아직 안 끝난 학기의 필수과목. 끝난 뒤에 시간표 화면이 묻는다 */
  const later = stage === "review" ? coursesToMark(all, profile, "9999-12-31").filter((course) => !found.some((item) => item.name === course.name)) : [];
  const heard = useHeardAnswer(found, profile);
  const { reset } = heard;
  useEffect(() => {
    if (!stage) reset();
    // reset은 상태만 비운다. 캡처를 다 치웠을 때 한 번이면 된다
  }, [stage]);
  if (!stage) return null;

  const classCount = ready.reduce((sum, item) => sum + item.read.classes.length, 0);
  const asked = ready.map((item) => openChecks(item.read));
  const checkCount = asked.reduce((sum, item) => sum + item.rows.length, 0);
  const twins = ready.filter((item, index) => ready.some((other, at) => at < index && sameTerm(other.read, item.read)));
  const guessed = ready.filter((item) => item.read.termGuessed);
  /** 고치기 전에는 넣을 수 없는 캡처: 학기가 겹치거나, 수업이 하나도 없거나, 여러 장인데 어림한 학기를 확인하지 않았다 */
  const blocked = twins[0] ?? ready.find((item) => item.read.classes.length === 0) ?? (ready.length > 1 ? guessed[0] : undefined);
  const [only] = ready;
  const toCheck = [guessed.length > 0 ? "학기" : "", asked.some((item) => item.times) ? "시간" : "", checkCount > 0 ? `수업 ${checkCount}개` : ""].filter(Boolean);

  return (
    <section className="z-jcard z-import" aria-labelledby="import-title" ref={panel}>
      {flow.skipped > 0 ? (
        <p className="z-skipped" role="status">
          한 번에 {CAPTURES_MAX}장까지 읽어요. {flow.skipped}장은 빠졌으니, 이번 것을 저장한 뒤 다시 올려 주세요.
        </p>
      ) : null}
      {stage === "ask" ? (
        <div className="z-asking">
          <ul className="z-shots" aria-label="AI에 보낼 그림">
            {asking.map((item, index) => (
              <li key={item.id}>
                <img src={item.image?.table} alt={`AI에 보낼 그림 ${index + 1}`} />
                {item.image?.kind === "whole" ? <p>시간표 칸을 찾지 못해 이미지 전체를 보내요.</p> : null}
                {item.image?.kind === "table" && item.image.tooSmall ? (
                  <p>글씨가 작아서 틀리게 읽을 수 있어요. 시간표를 크게 띄워 다시 캡처하면 더 정확해요.</p>
                ) : null}
                {asking.length > 1 ? (
                  <button type="button" className="z-quiet" onClick={() => flow.remove(item.id)}>
                    이 그림 빼기
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          <div>
            <h2 id="import-title">{consent ? "보내기 전에 한번 봐 주세요" : asking.length > 1 ? `그림 ${asking.length}장을 AI에 보내 읽을게요` : "이 그림을 AI에 보내 읽을게요"}</h2>
            <p className="z-sub">
              {asking.every((item) => item.image?.kind === "table") ? "시간표 표만 잘랐어요. " : ""}이름이나 학번이 보이면 그만두고 다시 캡처해 주세요.
            </p>
            {consent ? null : (
              <dl className="z-sendfacts">
                <div>
                  <dt>보내는 곳</dt>
                  <dd>글자는 DeepSeek V4.1 Flash(중개 Vaaya, 미국), 확인은 TypeSafe Jev(미국)</dd>
                </div>
                <div>
                  <dt>보내는 것</dt>
                  <dd>지금 보이는 그림. 교수 이름이 적혀 있으면 함께 가요.</dd>
                </div>
                <div>
                  <dt>남는 것</dt>
                  <dd>강의명·강의실·요일·시간만. 그림과 교수 이름은 저장하지 않아요.</dd>
                </div>
              </dl>
            )}
            <div className="z-import-acts">
              <button
                type="button"
                className="z-btn z-o"
                onClick={() => {
                  onConsent();
                  flow.approve();
                }}
              >
                {consent ? "그대로 읽기" : "동의하고 읽기"}
              </button>
              <button type="button" className="z-quiet" onClick={flow.clear}>
                그만두기
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {stage === "read" ? (
        <>
          <h2 id="import-title">{measuring ? "캡처에서 시간표를 찾고 있어요" : "읽는 중이에요"}</h2>
          {waiting.length > 0 ? <ReadingBar done={sending.length - waiting.length} total={sending.length} /> : null}
        </>
      ) : null}

      {stage === "review" ? (
        <>
          <h2 id="import-title" tabIndex={-1}>{ready.length > 1 ? `시간표 ${ready.length}장, 수업 ${classCount}개를 읽었어요` : `수업 ${classCount}개를 읽었어요`}</h2>
          <p className="z-sub">
            {twins.length > 0
              ? "같은 학기로 읽은 캡처가 있어요. 학기를 바꾸거나 한 장을 빼 주세요."
              : toCheck.length > 0
                ? `${toCheck.join(", ")}${toCheck.at(-1) === "시간" ? "을" : "를"} 확인해 주세요. 나머지는 캡처와 견줘 보기만 하면 돼요.`
                : "캡처와 맞는지 보고, 틀린 수업은 눌러서 고쳐 주세요."}
          </p>
          {ready.map((item) => (
            <ReviewCard
              key={item.id}
              capture={item}
              many={captures.length > 1}
              replaces={saved.some((entry) => sameTerm(entry, item.read))}
              twin={twins.includes(item)}
              onChange={(update) => flow.change(item.id, update)}
              onRemove={() => flow.remove(item.id)}
            />
          ))}
          {found.length > 0 ? (
            <section className="z-review z-heard" aria-labelledby="import-heard">
              <HeardCourses id="import-heard" found={found} choice={heard} profile={profile} />
            </section>
          ) : null}
          {later.length > 0 ? (
            <p className="z-sub z-heard-later">필수과목 {later.map((course) => course.name).join(", ")}: 학기가 끝나면 들었는지 물어볼게요.</p>
          ) : null}
        </>
      ) : null}

      {stage === "failed" ? <h2 id="import-title">읽지 못한 캡처가 있어요</h2> : null}
      {failed.length > 0 && stage !== "ask" ? (
        <ul className="z-failed">
          {failed.map((item) => (
            <li key={item.id}>
              {item.image ? <img src={item.image.table} alt="" /> : null}
              <p role="alert">{item.error}</p>
              <span>
                <CapturePicker flow={flow} className="z-quiet" onPicked={() => flow.remove(item.id)}>
                  다른 캡처 고르기
                </CapturePicker>
                {item.image ? (
                  <button type="button" className="z-quiet" onClick={() => flow.retry(item.id)}>
                    다시 읽기
                  </button>
                ) : null}
                <button type="button" className="z-quiet" onClick={() => flow.remove(item.id)}>
                  빼기
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {stage === "failed" && onManual ? (
        <div className="z-import-acts">
          <button
            type="button"
            className="z-btn z-n"
            onClick={() => {
              flow.clear();
              onManual();
            }}
          >
            수업 직접 넣기
          </button>
        </div>
      ) : null}

      {stage === "review" ? (
        <div className="z-import-acts z-import-save">
          {heard.answer.courses.length > 0 ? (
            <p>
              필수과목 {heard.answer.courses.length}개 표시{heard.answer.addCredits ? `와 ${heard.credits}학점 더하기` : ""}도 같이 저장돼요
            </p>
          ) : null}
          <button
            type="button"
            className="z-btn z-o"
            onClick={() => {
              if (blocked) {
                const field = document.getElementById(`capture-${blocked.id}-term`);
                field?.scrollIntoView({ block: "center" });
                field?.focus({ preventScroll: true });
                return;
              }
              onSave(next, heard.answer);
              for (const item of ready) flow.remove(item.id);
            }}
          >
            {ready.length > 1 ? `${ready.length}장 모두 넣기` : only?.read.termGuessed ? `${termLabel(only.read)}로 넣기` : "시간표와 캘린더에 넣기"}
          </button>
          <button type="button" className="z-quiet" onClick={flow.clear}>
            그만두기
          </button>
        </div>
      ) : null}
    </section>
  );
}

// ── 학기 한 장 확인 ─────────────────────────────────────────────────────────

/** 학기와 수업 기간을 고르는 칸. 학기를 바꾸면 그 학기의 보통 기간으로 다시 채운다. 날짜는 고칠 때만 펼친다. */
export function TermFields({
  value,
  onChange,
  id,
  error,
  dates = false,
}: {
  readonly value: Term & { readonly from: string; readonly to: string };
  readonly onChange: (next: Term & { readonly from: string; readonly to: string }) => void;
  readonly id: string;
  readonly error?: string | null;
  /** 날짜 칸을 처음부터 펼쳐 둔다 */
  readonly dates?: boolean;
}) {
  const [datesOpen, setDatesOpen] = useState(dates);
  const usual = defaultPeriod(value.year, value.term);
  const untouched = usual.from === value.from && usual.to === value.to;
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 10 }, (_, index) => thisYear + 1 - index);
  return (
    <div className="z-termfields">
      <div className="z-ddbox">
        <label htmlFor={`${id}-term`}>학기</label>
        <Dropdown
          id={`${id}-term`}
          value={`${value.year}-${value.term}`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-err` : undefined}
          onChange={(next) => {
            const [year = "", term = ""] = next.split("-");
            const picked = TERMS.find((key) => key === term) ?? value.term;
            const { from, to } = defaultPeriod(Number(year), picked);
            onChange({ year: Number(year), term: picked, from, to });
          }}
          options={(years.includes(value.year) ? years : [...years, value.year]).flatMap((year) =>
            [...TERMS].reverse().map((term) => ({ value: `${year}-${term}`, label: `${year}년 ${TERM_LABELS[term]}` })),
          )}
        />
      </div>
      {error ? (
        <p className="z-field-err" id={`${id}-err`} role="alert">
          {error}
        </p>
      ) : (
        <p className="z-field-note">
          <b>
            {monthDay(value.from)}~{monthDay(value.to)}
          </b>
          에 캘린더에 떠요.{" "}
          {untouched && usual.official ? "경기대 학사일정 날짜예요. " : untouched ? "개강일부터 15주로 어림했어요. " : ""}
          {datesOpen ? null : (
            <button type="button" className="z-quiet" onClick={() => setDatesOpen(true)}>
              날짜 고치기
            </button>
          )}
        </p>
      )}
      {datesOpen ? (
        <TermDates key={`${value.year}-${value.term}`} id={id} from={value.from} to={value.to} onChange={(period) => onChange({ ...value, ...period })} />
      ) : null}
    </div>
  );
}

const DAY = /^20\d{2}-\d{2}-\d{2}$/;

/** 수업 기간. 앞뒤가 맞는 날짜일 때만 넘긴다. 자판으로 적는 도중의 날짜(0002년)나 뒤집힌 기간을 저장하면 시간표가 통째로 버려진다 */
function TermDates({ id, from, to, onChange }: { readonly id: string; readonly from: string; readonly to: string; readonly onChange: (period: { readonly from: string; readonly to: string }) => void }) {
  const [draft, setDraft] = useState({ from, to });
  const fits = (period: { readonly from: string; readonly to: string }): boolean => DAY.test(period.from) && DAY.test(period.to) && period.from <= period.to;
  const edit = (patch: { readonly from?: string; readonly to?: string }): void => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (fits(next)) onChange(next);
  };
  const wrong = !fits(draft);
  return (
    <>
      <div className="z-termdates">
        <span>
          <label htmlFor={`${id}-from`}>수업 시작</label>
          <input id={`${id}-from`} type="date" value={draft.from} aria-invalid={wrong} aria-describedby={wrong ? `${id}-dates-err` : undefined} onChange={(event) => edit({ from: event.target.value })} />
        </span>
        <span>
          <label htmlFor={`${id}-to`}>수업 끝</label>
          <input id={`${id}-to`} type="date" value={draft.to} aria-invalid={wrong} aria-describedby={wrong ? `${id}-dates-err` : undefined} onChange={(event) => edit({ to: event.target.value })} />
        </span>
      </div>
      {wrong ? (
        <p className="z-field-err" id={`${id}-dates-err`} role="alert">
          끝나는 날을 시작하는 날보다 늦게 골라 주세요. 그 전에는 {monthDay(from)}~{monthDay(to)}로 둘게요.
        </p>
      ) : null}
    </>
  );
}

/** 학생에게 물을 것. 시각이 통째로 애매하면(AI가 읽은 시각이거나 한 시간쯤 밀렸을 수 있으면) 수업마다 묻지 않고 한 번에 묻는다. */
function openChecks(read: ReadTimetable): {
  readonly times: boolean;
  readonly rows: readonly { readonly item: ReadClass; readonly index: number }[];
} {
  const doubtful = read.classes.filter((item) => item.check.includes("time")).length;
  const times = doubtful > 0 && (!read.measured || (doubtful > 1 && doubtful === read.classes.length));
  const rows = read.classes.flatMap((item, index) => {
    const check = times ? item.check.filter((key) => key !== "time") : item.check;
    return read.measured && check.length > 0 ? [{ item: { ...item, check }, index }] : [];
  });
  return { times, rows };
}

const CHECK_WORD: Readonly<Record<ClassCheck, string>> = { time: "시간", name: "강의명", room: "강의실" };

/** 확인할 수업 하나. 캡처에서 오려 낸 그 칸을 옆에 두고, 두 가지로 읽혔으면 고르게 하고 아니면 맞는지 묻는다. */
function CheckRow({
  item,
  shot,
  onSettle,
  onEdit,
}: {
  readonly item: ReadClass;
  readonly shot: string | undefined;
  readonly onSettle: (change: Partial<ReadClass>) => void;
  readonly onEdit: () => void;
}) {
  const only = item.check.length === 1 ? item.check[0] : undefined;
  const either =
    only === "name" && item.otherName
      ? { key: "name" as const, values: [item.name, item.otherName] }
      : only === "room" && item.otherRoom
        ? { key: "room" as const, values: [item.room, item.otherRoom] }
        : null;
  const noRoom = only === "room" && item.room === "";
  return (
    <li>
      {shot ? <img src={shot} alt={`캡처에서 오려 낸 ${item.name} 칸`} /> : null}
      <div>
        <p>
          {TIMETABLE_DAYS[item.day]} {item.start}~{item.end} {item.name}
        </p>
        <strong>
          {either
            ? `${CHECK_WORD[either.key]}이 어느 쪽인가요?`
            : noRoom
              ? "강의실을 읽지 못했어요. 비워 둘까요?"
              : only === "room"
                ? `강의실이 ${item.room} 맞나요?`
                : only === "name"
                  ? `강의명이 ${item.name} 맞나요?`
                  : `${item.check.map((key) => CHECK_WORD[key]).join("·")}이 맞나요?`}
        </strong>
        <span>
          {either ? (
            either.values.map((value) => (
              <button key={value} type="button" onClick={() => onSettle({ [either.key]: value })}>
                {value}
              </button>
            ))
          ) : (
            <button type="button" onClick={() => onSettle({})}>
              {noRoom ? "비워 두기" : "맞아요"}
            </button>
          )}
          <button type="button" className="z-quiet" onClick={onEdit}>
            {either ? "둘 다 아니에요" : noRoom ? "적어 넣기" : "고치기"}
          </button>
        </span>
      </div>
    </li>
  );
}

function ReviewCard({
  capture,
  many,
  replaces,
  twin,
  onChange,
  onRemove,
}: {
  readonly capture: Capture & { readonly read: ReadTimetable };
  readonly many: boolean;
  readonly replaces: boolean;
  readonly twin: boolean;
  readonly onChange: (update: (read: ReadTimetable) => ReadTimetable) => void;
  readonly onRemove: () => void;
}) {
  const { read, image, sample, id } = capture;
  const [folded, setFolded] = useState(many);
  /** 고치는 수업 번호. -1이면 빠진 수업 넣기 */
  const [editing, setEditing] = useState<number | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const setClasses = (next: readonly ReadClass[]): void => onChange((prev) => ({ ...prev, classes: sortClasses(next) }));
  const { times: unsureTimes, rows: checks } = openChecks(read);
  const settle = (index: number, change: Partial<ReadClass>): void =>
    setClasses(
      read.classes.map((item, at) => {
        if (at !== index) return item;
        const { otherName: _name, otherRoom: _room, ...rest } = item;
        return { ...rest, ...change, check: unsureTimes ? item.check.filter((key) => key === "time") : [] };
      }),
    );
  /** 시간표를 통째로 옮긴다. 하루를 벗어나면 옮기지 않는다 */
  const shiftAll = (minutes: number): void => {
    const moved = read.classes.map((item) => ({ item, start: minutesOf(item.start) + minutes, end: minutesOf(item.end) + minutes }));
    if (moved.some(({ start, end }) => start < 0 || end >= 24 * 60)) return;
    setClasses(moved.map(({ item, start, end }) => ({ ...item, start: clock(start), end: clock(end) })));
  };
  const shotOf = (item: ReadClass | undefined): string | undefined => (image?.kind === "table" && item?.cell ? image.cells[item.cell - 1] : undefined);
  const empty = read.classes.length === 0;
  // 여러 학기를 넣을 때 확인할 것이 없는 학기는 접어 둔다. 손볼 것이 있으면 늘 펼친다
  const needsLook = twin || empty || read.termGuessed || unsureTimes || checks.length > 0;
  const open = !many || needsLook || !folded;
  // 고치자마자 카드가 접히면 보던 곳과 키보드 초점을 잃는다. 한 번 펼친 카드는 학생이 접을 때까지 둔다
  useEffect(() => {
    if (needsLook) setFolded(false);
  }, [needsLook]);

  const body = () => (
    <>
      <TermFields
        id={`capture-${id}`}
        value={read}
        error={
          twin
            ? `${termLabel(read)} 캡처가 두 장이에요. 학기를 바꾸거나 한 장을 빼 주세요.`
            : empty
              ? "수업이 하나도 없어요. 빠진 수업을 넣거나 그만둬 주세요."
              : null
        }
        onChange={(next) => onChange((prev) => ({ ...prev, ...next, termGuessed: false }))}
      />
      {read.termGuessed && !twin ? (
        <div className="z-check-all">
          <p>
            <b>{termLabel(read)} 시간표가 맞나요?</b> 캡처에 학기가 안 적혀 있어 어림했어요. 다르면 위에서 바꿔 주세요.
          </p>
          <button type="button" onClick={() => onChange((prev) => ({ ...prev, termGuessed: false }))}>
            맞아요
          </button>
        </div>
      ) : null}
      {replaces && !twin ? <p className="z-field-note">저장해 둔 {termLabel(read)} 시간표가 이걸로 바뀌어요.</p> : null}

      {unsureTimes ? (
        <div className="z-check-all">
          <p>
            <b>시간을 꼭 확인해 주세요.</b>{" "}
            {read.measured ? "시간표가 통째로 한 시간쯤 밀렸을 수 있어요. 첫 수업 시간이 캡처와 같은지 봐 주세요." : "캡처에서 칸 위치를 재지 못해 AI가 읽은 시간을 넣었어요."}
          </p>
          <button type="button" onClick={() => setClasses(read.classes.map((item) => ({ ...item, check: item.check.filter((key) => key !== "time") })))}>
            시간이 모두 맞아요
          </button>
          {read.measured ? (
            <span className="z-shift">
              <button type="button" className="z-quiet" onClick={() => shiftAll(-60)}>
                한 시간 당기기
              </button>
              <button type="button" className="z-quiet" onClick={() => shiftAll(60)}>
                한 시간 늦추기
              </button>
            </span>
          ) : null}
        </div>
      ) : null}
      {checks.length > 0 ? (
        <ul className="z-checks" ref={list}>
          {checks.map(({ item, index }) => (
            <CheckRow
              key={`${item.day}-${item.start}-${index}`}
              item={item}
              shot={shotOf(item)}
              onSettle={(change) => {
                settle(index, change);
                // 답한 줄이 사라져도 초점을 잃지 않게 다음 질문으로, 다 답했으면 제목으로 옮긴다
                requestAnimationFrame(() => (list.current?.querySelector("button") ?? document.getElementById("import-title"))?.focus({ preventScroll: true }));
              }}
              onEdit={() => setEditing(index)}
            />
          ))}
        </ul>
      ) : null}

      <div className="z-compare">
        <figure>
          <figcaption>{sample ? "예시 캡처" : "올린 캡처"}</figcaption>
          <img src={image?.table} alt="올린 시간표 캡처" />
        </figure>
        <div>
          <p className="z-compare-cap">읽은 시간표</p>
          <WeekGrid classes={read.classes} label={`${termLabel(read)}에서 읽은 시간표`} onPick={setEditing} />
        </div>
      </div>
      <div className="z-review-foot">
        <button type="button" className="z-quiet" onClick={() => setEditing(-1)}>
          빠진 수업 넣기
        </button>
        {many ? (
          <button type="button" className="z-quiet" onClick={onRemove}>
            이 캡처 빼기
          </button>
        ) : null}
        <p className="z-jhint z-jmade">
          <b>AI로 읽음</b>
          <span>{sample ? `예시 캡처를 ${SAMPLE_READ_AT.replaceAll("-", ".")}에 미리 읽어 둔 결과예요` : "글자: DeepSeek V4.1 Flash · 확인: Jev · 시간: 캡처에서 잰 값"}</span>
        </p>
      </div>
    </>
  );

  return (
    <article className="z-review" aria-label={termLabel(read)}>
      {many ? (
        <header className="z-review-head">
          <h3>{termLabel(read)}</h3>
          <p>
            수업 {read.classes.length}개
            {needsLook && !twin && !empty ? ` · 확인할 것 ${checks.length + (read.termGuessed ? 1 : 0) + (unsureTimes ? 1 : 0)}개` : ""}
          </p>
          {needsLook ? null : (
            <button type="button" className="z-quiet" aria-expanded={open} onClick={() => setFolded(open)}>
              {open ? "접기" : "펼쳐 보기"}
            </button>
          )}
        </header>
      ) : null}
      {open ? body() : null}
      <ClassDialog
        draft={editing === null ? null : { item: read.classes[editing] ?? null, others: read.classes.filter((_, at) => at !== editing) }}
        shot={editing === null ? undefined : shotOf(read.classes[editing])}
        onClose={() => setEditing(null)}
        onDelete={() => {
          setClasses(read.classes.filter((_, at) => at !== editing));
          setEditing(null);
        }}
        onSave={(classes) => {
          setClasses([...read.classes.filter((_, at) => at !== editing), ...classes.map((item) => ({ ...item, check: [] }))]);
          setEditing(null);
        }}
      />
    </article>
  );
}
