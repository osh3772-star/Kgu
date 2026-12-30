import { classesOn } from "@kgu/shared";
import { cellTitle, googleCalendarLink, type ExportEvent } from "@kgu/shared/ics";
import { useEffect, useRef, useState } from "react";

import { CalendarSync } from "@/components/site/calendar-sync";
import { DeadlineAlerts } from "@/components/site/deadline-alerts";
import { EntryDialog, entryToDraft, ScholarshipPicker, type EntryDraft } from "@/components/site/entry-dialog";
import { ExternalLink, NavLink } from "@/components/site/nav-link";
import {
  entriesInMonth,
  entriesOn,
  entryTitle,
  entryToExport,
  eventName,
  marksToExport,
} from "@/lib/calendar-mine";
import {
  googleSaveOutcome,
  upsertGoogleCalendarEvent,
} from "@/lib/google-calendar";
import { findLinkedEntry, isSubmitted, linkedRefs, scheduleRef, type CalendarEntry } from "@/lib/manager-engine";
import { useAppStore } from "@/state/app-store";
import {
  buildMonth,
  countInMonth,
  eventsOn,
  formatDayTitle,
  monthOf,
  nextDeadline,
  shiftMonth,
  todayKst,
  WEEKDAYS,
  type CalendarEvent,
  type DayEvent,
  type DayMark,
} from "@/lib/month-grid";
import { shortRoom } from "@/lib/timetable-plan";
import { useManager } from "@/state/manager-store";
import { DEMO_CLOCK } from "@/content/zip";
import { screenText } from "@/lib/sentences";
import { sourceLinkText } from "@/lib/source-link";

const MARK_LABEL: Readonly<Record<DayMark, string>> = { end: "마감", start: "시작" };
const MARK_TAG: Readonly<Record<DayMark, string>> = { end: "tag no", start: "tag ok" };
/** 큰 화면에서 칸마다 보여 줄 일정 수. 나머지는 "+n" */
const CELL_LIMIT = 3;
/** 큰 화면에서 칸마다 보여 줄 수업 수. 마감이 묻히지 않게 일정 아래에 따로 센다 */
const CLASS_LIMIT = 3;

function dayLabel(date: string, events: readonly DayEvent[], mine: number, lessons: number): string {
  const counts = (["end", "start"] as const)
    .map((mark) => ({ mark, names: events.filter((item) => item.mark === mark).map((item) => eventName(item.event)) }))
    .filter((item) => item.names.length > 0)
    .map((item) => `${MARK_LABEL[item.mark]} ${item.names.length}개(${item.names.join(", ")})`);
  if (mine > 0) counts.push(`내 일정·메모 ${mine}개`);
  if (lessons > 0) counts.push(`수업 ${lessons}개`);
  return `${formatDayTitle(date)}${counts.length > 0 ? `, ${counts.join(", ")}` : ", 일정 없음"}`;
}

type Chip = { readonly key: string; readonly kind: string; readonly title: string; readonly cls: "is-end" | "is-mine" | "is-start" };

/** 그날 칸에 적을 것. 마감이 가장 급하므로 맨 앞에 둔다. 색만으로 뜻을 전하지 않게 "마감·시작"을 글자로도 적는다 */
function chipsOf(marks: readonly DayEvent[], mine: readonly CalendarEntry[], date: string): Chip[] {
  const official = (mark: DayMark, cls: Chip["cls"]): Chip[] =>
    marks
      .filter((item) => item.mark === mark)
      .map((item) => ({ key: item.event.id, kind: MARK_LABEL[mark], title: eventName(item.event), cls }));
  return [
    ...official("end", "is-end"),
    ...mine.map((entry): Chip => ({
      key: entry.id,
      kind: entry.end && entry.end !== entry.date ? (entry.date === date ? "시작" : "끝") : entry.ref ? "일정" : "메모",
      title: cellTitle(entryTitle(entry)),
      cls: "is-mine",
    })),
    ...official("start", "is-start"),
  ];
}

/** 날짜 옆에 붙이는 이름표. 같은 종류는 하나로 모아 개수를 적는다 */
function tagsOf(chips: readonly Chip[]): { readonly cls: Chip["cls"]; readonly kind: string; readonly n: number }[] {
  const tags: { cls: Chip["cls"]; kind: string; n: number }[] = [];
  for (const chip of chips) {
    const same = tags.find((tag) => tag.cls === chip.cls && tag.kind === chip.kind);
    if (same) same.n += 1;
    else tags.push({ cls: chip.cls, kind: chip.kind, n: 1 });
  }
  return tags;
}

/**
 * 월 달력. 날짜를 누르면 그날 시작하거나 마감하는 일정만 아래에 보여 준다.
 * 오늘 날짜는 브라우저에서 정한다(정적 HTML에는 달력 칸을 그리지 않아 빌드 날짜와 섞이지 않는다).
 */
/** 화면이 뜨기 전에 쓸 날(빌드와 첫 그림이 같아야 한다) */
const FIRST_DAY = todayKst(DEMO_CLOCK);

export function MonthCalendar({ events }: { readonly events: readonly CalendarEvent[] }) {
  const { state, catalog, markEntrySynced } = useManager();
  const entries = state.entries;
  const { timetables } = state.profile.plan;
  const [showClasses, setShowClasses] = useState(true);
  const [draft, setDraft] = useState<EntryDraft | null>(null);
  const [picking, setPicking] = useState(false);
  const dayPanel = useRef<HTMLDivElement>(null);
  // 정적 HTML에도 달력을 그려 두려고 정해 둔 기준일로 시작하고, 화면이 뜨면 오늘로 바꾼다(그래야 뜰 때 화면이 밀리지 않는다)
  const [today, setToday] = useState<string | null>(FIRST_DAY);
  const [view, setView] = useState<{ readonly year: number; readonly month: number } | null>(monthOf(FIRST_DAY));
  const [selected, setSelected] = useState<string | null>(FIRST_DAY);

  useEffect(() => {
    const now = todayKst(Date.now());
    if (now === FIRST_DAY) return;
    setToday(now);
    setView(monthOf(now));
    setSelected(now);
  }, []);

  if (!today || !view || !selected) {
    return (
      <section className="card mcal" aria-labelledby="mcal-title">
        <h2 id="mcal-title">달력</h2>
        <p className="meta">달력을 준비하는 중이에요…</p>
      </section>
    );
  }

  const weeks = buildMonth(view.year, view.month);
  const inMonth = countInMonth(events, view.year, view.month);
  const mineInMonth = entriesInMonth(entries, view.year, view.month);
  const dayEvents = eventsOn(events, selected);
  const dayEntries = entriesOn(entries, selected);
  const upcoming = nextDeadline(events, selected);
  const dayClasses = classesOn(timetables, selected);
  // 휴대폰에서는 칸에 이름이 안 들어가므로 이번 달 것을 달력 바로 아래에 목록으로 적는다
  const agenda = weeks
    .flat()
    .filter((day) => day.inMonth)
    .flatMap(({ date }) => chipsOf(eventsOn(events, date), entriesOn(entries, date), date).map((chip) => ({ ...chip, date })));
  const move = (delta: number) => {
    const next = shiftMonth(view.year, view.month, delta);
    setView(next);
    // 옮긴 달의 1일(이번 달이면 오늘)을 고른다.
    const first = `${next.year}-${String(next.month).padStart(2, "0")}-01`;
    setSelected(today.startsWith(first.slice(0, 8)) ? today : first);
  };

  return (
    <section className="card mcal" aria-labelledby="mcal-title">
      <div className="mcal-head">
        <button type="button" className="btn sm nav" onClick={() => move(-1)} aria-label="이전 달">
          ‹
        </button>
        <h2 id="mcal-title" aria-live="polite">
          {view.year}년 {view.month}월
        </h2>
        <button type="button" className="btn sm nav" onClick={() => move(1)} aria-label="다음 달">
          ›
        </button>
        <span className="grow" />
        <button
          type="button"
          className="btn sm"
          onClick={() => {
            setView(monthOf(today));
            setSelected(today);
          }}
        >
          오늘
        </button>
      </div>
      <p className="mcal-legend">
        <span>
          이번 달 시작·마감 {inMonth}개{mineInMonth > 0 ? ` · 내 일정 ${mineInMonth}개` : ""}
        </span>
        {timetables.length > 0 ? (
          <label className="mcal-toggle">
            <input type="checkbox" checked={showClasses} onChange={(event) => setShowClasses(event.target.checked)} />
            <span className="mcal-line" aria-hidden="true" />
            수업도 보기
          </label>
        ) : (
          <NavLink href="/timetable">시간표를 넣으면 강의실까지 같이 떠요</NavLink>
        )}
      </p>

      <table className="mcal-grid">
        <caption className="sr-only">
          {view.year}년 {view.month}월 일정 달력. 날짜를 누르면 아래에 그날 일정이 나와요.
        </caption>
        <thead>
          <tr>
            {WEEKDAYS.map((name, index) => (
              <th key={name} scope="col" className={index === 0 ? "sun" : undefined}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]?.date ?? "week"}>
              {week.map((day) => {
                const marks = eventsOn(events, day.date);
                const mine = entriesOn(entries, day.date);
                const lessons = showClasses ? classesOn(timetables, day.date) : [];
                const chips = chipsOf(marks, mine, day.date);
                const tags = tagsOf(chips);
                const classes = [
                  "mcal-day-btn",
                  day.inMonth ? "" : "out",
                  day.weekday === 0 ? "sun" : "",
                  day.date === today ? "today" : "",
                  day.inMonth && chips[0] ? chips[0].cls.replace("is-", "has-") : "",
                ]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <td key={day.date}>
                    <button
                      type="button"
                      className={classes}
                      aria-pressed={day.date === selected}
                      aria-label={dayLabel(day.date, marks, mine.length, lessons.length)}
                      aria-current={day.date === today ? "date" : undefined}
                      onClick={() => {
                        setSelected(day.date);
                        if (!day.inMonth) setView(monthOf(day.date));
                      }}
                    >
                      <span className="mcal-top" aria-hidden="true">
                        <span className="num">{day.day}</span>
                        {tags.map((tag) => (
                          <span key={`${tag.cls}-${tag.kind}`} className={`mcal-tag ${tag.cls}`}>
                            {tag.kind}
                            {tag.n > 1 ? <i> {tag.n}</i> : null}
                          </span>
                        ))}
                      </span>
                      {chips.slice(0, CELL_LIMIT).map((chip) => (
                        <span key={chip.key} className={`mcal-ev ${chip.cls}`} aria-hidden="true">
                          <span>
                            {tags.length > 1 ? <b>{chip.kind} </b> : null}
                            {screenText(chip.title)}
                          </span>
                        </span>
                      ))}
                      {chips.length > CELL_LIMIT ? (
                        <span className="mcal-more" aria-hidden="true">
                          {chips.length - CELL_LIMIT}개 더
                        </span>
                      ) : null}
                      {lessons.slice(0, CLASS_LIMIT).map((item) => (
                        <span key={`${item.start}-${item.name}`} className="mcal-class" aria-hidden="true">
                          <b>{item.name}</b>
                          {item.room ? <i>{shortRoom(item.room)}</i> : null}
                        </span>
                      ))}
                      {lessons.length > CLASS_LIMIT ? (
                        <span className="mcal-more" aria-hidden="true">
                          수업 {lessons.length - CLASS_LIMIT}개 더
                        </span>
                      ) : null}
                      {lessons.length > 0 ? <span className="mcal-line" aria-hidden="true" /> : null}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {agenda.length > 0 ? (
        <ul className="mcal-agenda" aria-label={`${view.month}월 일정`}>
          {agenda.map((item) => (
            <li key={`${item.date}-${item.key}-${item.kind}`}>
              <button
                type="button"
                className={item.date < today ? "past" : undefined}
                onClick={() => {
                  setSelected(item.date);
                  dayPanel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
                }}
              >
                <span className={`mcal-tag ${item.cls}`}>{item.kind}</span>
                <span className="d">{formatDayTitle(item.date).replace(/^\d+월 /, "")}</span>
                <span className="t">{screenText(item.title)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mcal-day" aria-live="polite" ref={dayPanel}>
        <div className="mcal-day-head">
          <h3>{formatDayTitle(selected)}</h3>
          <span className="grow" />
          <button
            type="button"
            className="btn sm primary"
            onClick={() => setDraft({ title: "", date: selected, memo: "", url: null, ref: null })}
          >
            이 날에 메모 추가
          </button>
          <button type="button" className="btn sm" onClick={() => setPicking(true)}>
            장학금 넣기
          </button>
        </div>
        {dayClasses.length > 0 ? (
          <>
            <ul className="mcal-lessons" aria-label="이날 수업">
              {dayClasses.map((item) => (
                <li key={`${item.start}-${item.name}`}>
                  <span className="tag lesson">수업</span>
                  <span className="at">
                    {item.start}~{item.end}
                  </span>
                  <span className="t">
                    {item.name}
                    {item.room ? <span className="room"> {item.room}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mcal-lessons-more">
              <NavLink href="/timetable">시간표에서 보기</NavLink>
            </p>
          </>
        ) : null}
        {dayEntries.length > 0 ? (
          <ul className="mcal-mine" aria-label="내 일정·메모">
            {dayEntries.map((entry) => {
              const exported = entryToExport(entry);
              const refs = linkedRefs(entry.ref, catalog);
              const card = catalog.find((item) => refs.includes(`sch:${item.id}`));
              const submitted = card !== undefined && isSubmitted(state.prepared.find((item) => item.sid === card.id), card);
              return (
                <li key={entry.id}>
                  <span className="tag mine">{entry.ref ? "내 일정" : "메모"}</span>
                  {submitted ? <span className="tag ok">제출 완료</span> : null}
                  {entry.googleSync === "synced" ? (
                    <span className="tag ok">구글에도 있음</span>
                  ) : entry.googleSync === "pending_upsert" ? (
                    <span className="tag warn">구글에 보내기 전</span>
                  ) : null}
                  <span className="t">
                    {entryTitle(entry)}
                    {entry.end ? (
                      <span className="when">
                        {screenText(` · ${formatDayTitle(entry.date)} ~ ${formatDayTitle(entry.end)}`)}
                      </span>
                    ) : null}
                    {entry.memo && entry.title ? <span className="memo">{entry.memo}</span> : null}
                  </span>
                  <button type="button" className="btn sm" onClick={() => setDraft(entryToDraft(entry))}>
                    고치기
                  </button>
                  <GoogleSaveButton
                    event={exported}
                    name={entryTitle(entry)}
                    existingEventId={entry.googleEventId ?? null}
                    onSync={(googleEventId, sync) => markEntrySynced(entry.id, googleEventId, sync)}
                  />
                  {entry.url ? (
                    <ExternalLink href={entry.url} className="btn sm" label={`${entryTitle(entry)} ${sourceLinkText(entry.url, "원문 보기")} (새 탭)`}>
                      {sourceLinkText(entry.url, "원문 보기")}
                    </ExternalLink>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        {dayEvents.length === 0 ? (
          <p className="meta" style={{ marginTop: 6 }}>
            이날 시작하거나 마감하는 일정은 없어요.
            {upcoming?.end ? (
              <>
                {" "}
                다음 마감은{" "}
                <button
                  type="button"
                  className="cs-link"
                  onClick={() => {
                    if (!upcoming.end) return;
                    setView(monthOf(upcoming.end));
                    setSelected(upcoming.end);
                  }}
                >
                  {screenText(`${formatDayTitle(upcoming.end)} ${eventName(upcoming)}`)}
                </button>
              </>
            ) : null}
          </p>
        ) : (
          <ul>
            {dayEvents.map(({ event, mark }) => (
              <li key={event.id}>
                <span className={MARK_TAG[mark]}>{MARK_LABEL[mark]}</span>
                <span className="tag">{event.label}</span>
                <span className="t">
                  {screenText(event.title)}
                  {event.start || event.end ? (
                    <span className="when">
                      {screenText(
                        ` · ${event.start ? formatDayTitle(event.start) : "?"} ~ ${event.end ? formatDayTitle(event.end) : "?"}`,
                      )}
                    </span>
                  ) : null}
                </span>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    const ref = scheduleRef(event.id);
                    const existing = findLinkedEntry(entries, ref, catalog);
                    if (existing) {
                      setDraft(entryToDraft(existing));
                      return;
                    }
                    setDraft({
                      title: event.title,
                      date: selected,
                      end: null,
                      memo: "",
                      url: event.href,
                      ref,
                    });
                  }}
                >
                  {findLinkedEntry(entries, scheduleRef(event.id), catalog) ? "일정 수정" : "메모"}
                </button>
                <GoogleLink event={event} mark={mark} />
                {event.href ? (
                  <ExternalLink href={event.href} className="btn sm" label={`${event.title} ${sourceLinkText(event.href, "원문 보기")} (새 탭)`}>
                    {sourceLinkText(event.href, "원문 보기")}
                  </ExternalLink>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <DeadlineAlerts />
      <CalendarSync entries={entries} events={events.filter((event) => !event.fixed)} today={today} />

      <EntryDialog draft={draft} onClose={() => setDraft(null)} />
      <ScholarshipPicker
        open={picking}
        fallbackDate={selected}
        onClose={() => setPicking(false)}
        onPick={(picked) => {
          setPicking(false);
          setDraft(picked);
        }}
      />
    </section>
  );
}

function GoogleLink({ event, mark }: { readonly event: CalendarEvent; readonly mark: DayMark }) {
  // 신청 기간 전체가 아니라 마감일 하루를 넣는다(마감일이 없으면 시작일).
  // 수강신청처럼 시작하는 날이 더 중요한 학사일정은 지금 보고 있는 날을 넣는다
  const marks = marksToExport([event], "");
  const exported = event.fixed === "academic" && mark === "start" ? marks[0] : marks.at(-1);
  if (!exported) return null;
  return <GoogleSaveButton event={exported} name={event.title} existingEventId={null} />;
}

/**
 * 목록 줄의 "구글 캘린더" 버튼.
 * 구글 캘린더 권한이 연결돼 있으면 새 탭 없이 바로 저장한다(jangakUid로 찾아 있으면 고치므로 여러 번 눌러도 중복이 생기지 않는다).
 * 연결이 없으면 아래 연결 단추로 데려가고, 연결되면 그 일정이 바로 들어간다. 새 탭에서 직접 넣은 일정은 나중에 연결해도
 * 같은 일정인지 알 수 없어 두 번 들어가므로, 새 탭 링크는 바로 저장이 실패했을 때만 보여 준다.
 */
function GoogleSaveButton({
  event,
  name,
  existingEventId,
  onSync,
}: {
  readonly event: ExportEvent;
  readonly name: string;
  readonly existingEventId: string | null;
  /** 내 일정의 구글 상태를 적는다. 공식 일정은 내 목록에 없으므로 주지 않는다 */
  readonly onSync?: (googleEventId: string | null, sync: "synced" | "pending_upsert") => void;
}) {
  const { googleCalendarToken, clearGoogleCalendarToken, askGoogleCalendar } = useAppStore();
  const { notify } = useManager();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const href = googleCalendarLink(event);

  if (!href) return null;

  // 내 일정은 "보내기 전"으로 적어 두면 연결하자마자 같이 들어간다. 공식 일정은 일정째로 넘긴다
  const askConnect = () => {
    onSync?.(existingEventId, "pending_upsert");
    askGoogleCalendar(event.title, onSync ? null : event);
  };

  const save = async () => {
    if (!googleCalendarToken) {
      askConnect();
      return;
    }
    setSaving(true);
    const result = await upsertGoogleCalendarEvent(googleCalendarToken, event, existingEventId);
    const outcome = googleSaveOutcome(result, name);
    setSaving(false);
    if (outcome.saved && outcome.googleEventId) onSync?.(outcome.googleEventId, "synced");
    setFailed(outcome.fallbackToLink);
    notify(outcome.message);
    if (outcome.clearToken) {
      clearGoogleCalendarToken();
      askConnect();
    }
  };

  return (
    <>
      <button
        type="button"
        className="btn sm"
        disabled={saving}
        aria-label={`${name} 구글 캘린더에 ${googleCalendarToken ? `바로 저장${failed ? " 다시 하기" : ""}` : "넣기 (먼저 연결해요)"}`}
        onClick={() => void save()}
      >
        {saving ? "넣는 중…" : "구글 캘린더"}
      </button>
      {failed && googleCalendarToken ? (
        <ExternalLink href={href} className="btn sm" label={`${name} 새 탭에서 넣기`}>
          새 탭에서 넣기
        </ExternalLink>
      ) : null}
    </>
  );
}
