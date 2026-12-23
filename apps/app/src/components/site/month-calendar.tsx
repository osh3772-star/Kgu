import { classesOn } from "@kgu/shared";
import { appleSubscribeLink, buildIcs, googleCalendarLink, googleSubscribeLink, type ExportEvent } from "@kgu/shared/ics";
import { useEffect, useRef, useState } from "react";

import { EntryDialog, entryToDraft, ScholarshipPicker, type EntryDraft } from "@/components/site/entry-dialog";
import { ExternalLink, NavLink } from "@/components/site/nav-link";
import { usePageRestored } from "@/hooks/use-page-restored";
import {
  entriesInMonth,
  entriesOn,
  entriesToSync,
  entryTitle,
  entryToExport,
  scheduleToExport,
  upcomingToExport,
} from "@/lib/calendar-mine";
import {
  googleSaveOutcome,
  googleSyncMessage,
  syncGoogleCalendarEntries,
  upsertGoogleCalendarEvent,
  type SyncEntryInput,
} from "@/lib/google-calendar";
import { isAppleDevice } from "@/lib/google-calendar-connect";
import { connectGoogleCalendar } from "@/lib/kakao-auth";
import { activeEntries, findEntryByRef, type CalendarEntry } from "@/lib/manager-engine";
import { useAppStore } from "@/state/app-store";
import {
  buildMonth,
  countInMonth,
  eventsOn,
  formatDayTitle,
  monthOf,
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

const MARK_LABEL: Readonly<Record<DayMark, string>> = { end: "마감", start: "시작", during: "신청 기간" };
const MARK_TAG: Readonly<Record<DayMark, string>> = { end: "tag no", start: "tag ok", during: "tag gray" };
/** 큰 화면에서 칸마다 보여 줄 일정 수. 나머지는 "+n" */
const CELL_LIMIT = 2;
/** 큰 화면에서 칸마다 보여 줄 수업 수. 마감이 묻히지 않게 일정 아래에 따로 센다 */
const CLASS_LIMIT = 3;

function dayLabel(date: string, events: readonly DayEvent[], mine: number, lessons: number): string {
  const counts = (["end", "start", "during"] as const)
    .map((mark) => ({ mark, n: events.filter((event) => event.mark === mark).length }))
    .filter((item) => item.n > 0)
    .map((item) => `${MARK_LABEL[item.mark]} ${item.n}개`);
  if (mine > 0) counts.push(`내 일정·메모 ${mine}개`);
  if (lessons > 0) counts.push(`수업 ${lessons}개`);
  return `${formatDayTitle(date)}${counts.length > 0 ? `, ${counts.join(", ")}` : ", 일정 없음"}`;
}

/** 내 일정·메모를 .ics 파일로 내려받게 한다(구글 캘린더 → 설정 → 가져오기). */
function downloadMine(entries: readonly CalendarEntry[]): void {
  const ics = buildIcs({ name: "대학생zip 내 일정", events: entries.map(entryToExport), nowMs: Date.now() });
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "daehaksaeng-zip-calendar.ics";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 공식 일정 구독 주소(kgu-api). 주소가 없으면 null */
function feedUrl(): string | null {
  const base = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
  return base && /^https:\/\//.test(base) ? `${base}/api/calendar.ics` : null;
}

function toSyncInput(entry: CalendarEntry): SyncEntryInput {
  return {
    id: entry.id,
    event: entryToExport(entry),
    googleEventId: entry.googleEventId ?? null,
    deleted: entry.deleted === true,
  };
}

/** 삼성전자서비스의 구글 계정 일정 동기화 안내(2026-12-22 확인) */
const SAMSUNG_SYNC_GUIDE = "https://www.samsungsvc.co.kr/solution/40173";

function CalendarSync({
  entries,
  events,
  today,
}: {
  readonly entries: readonly CalendarEntry[];
  readonly events: readonly CalendarEvent[];
  readonly today: string;
}) {
  const { ready, markEntrySynced, removeEntry, notify } = useManager();
  const {
    googleCalendarToken,
    googleCalendarConnect,
    acknowledgeGoogleCalendarConnect,
    clearGoogleCalendarToken,
  } = useAppStore();
  const [syncing, setSyncing] = useState(false);
  const [connecting, setConnecting] = useState(false);
  // 알림(토스트)은 3초 뒤 사라져 놓치기 쉬우므로 연결·동기화 결과는 이 칸 안에 남겨 둔다.
  const [result, setResult] = useState<{ readonly ok: boolean; readonly text: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const feed = feedUrl();
  const active = activeEntries(entries);
  const waiting = entriesToSync(entries);
  const official = upcomingToExport(events, today);
  const checking = googleCalendarConnect?.status === "checking";

  usePageRestored(() => setConnecting(false));

  const returned = googleCalendarConnect !== null;
  useEffect(() => {
    if (returned) box.current?.scrollIntoView({ block: "center" });
  }, [returned]);

  const handleConnect = async () => {
    setResult(null);
    setConnecting(true);
    const started = await connectGoogleCalendar();
    if (started.status === "redirecting") return;
    setConnecting(false);
    setResult({
      ok: false,
      text:
        started.status === "error"
          ? started.message
          : "지금은 구글 캘린더를 바로 연결할 수 없어요. 아래 다른 방법으로 옮겨 주세요.",
    });
  };

  const send = async (items: readonly SyncEntryInput[], justConnected = false) => {
    if (!googleCalendarToken) return;
    setResult(null);
    setSyncing(true);
    const done = await syncGoogleCalendarEntries(googleCalendarToken, items);
    for (const [id, googleEventId] of Object.entries(done.syncedIds)) {
      markEntrySynced(id, googleEventId, "synced");
    }
    for (const id of done.removedIds) {
      removeEntry(id);
    }
    setSyncing(false);
    if (done.authRequired) clearGoogleCalendarToken();
    setResult({ ok: !done.authRequired && done.failed === 0, text: googleSyncMessage(done, justConnected) });
  };

  // 구글에서 막 돌아왔으면 결과를 알리고, 연결됐으면 밀린 일정을 바로 보낸다(내 일정을 다 불러온 뒤 한 번만).
  useEffect(() => {
    if (googleCalendarConnect?.status === "failed") {
      acknowledgeGoogleCalendarConnect();
      setResult({ ok: false, text: googleCalendarConnect.message });
      return;
    }
    if (googleCalendarConnect?.status !== "connected" || !ready || !googleCalendarToken) return;
    acknowledgeGoogleCalendarConnect();
    if (waiting.length > 0) {
      void send(waiting.map(toSyncInput), true);
    } else {
      setResult({ ok: true, text: "연결했어요. 이제 일정을 담으면 구글 캘린더에도 같이 들어가요." });
    }
  }, [googleCalendarConnect, ready, googleCalendarToken]);

  return (
    <div className="mcal-sync" ref={box}>
      <h3>다른 캘린더로 보기</h3>
      <p className={`mcal-sync-msg${result ? (result.ok ? " ok" : " err") : ""}`} role="status">
        {result?.text}
      </p>
      <ul>
        <li>
          <span>
            <b>구글 캘린더</b> {googleCalendarToken ? <span className="tag ok">연결됨</span> : null}{" "}
            {googleCalendarToken && waiting.length > 0 ? (
              <span className="tag warn">동기화 대기 {waiting.length}건</span>
            ) : null}
            <span className="meta small">
              {" "}
              · 연결하면 담은 일정이 구글에도 들어가고, 고치거나 지운 것도 맞춰져요. 지금 로그인한 계정은 바뀌지 않아요.
            </span>
          </span>
          {googleCalendarToken ? (
            <span className="mcal-sync-btns">
              <button
                type="button"
                className="btn sm primary"
                disabled={syncing || entries.length === 0}
                onClick={() => void send(entries.map(toSyncInput))}
              >
                {syncing
                  ? "동기화 중…"
                  : entries.length === 0
                    ? "담은 일정 없음"
                    : waiting.length > 0
                      ? `지금 동기화 (${waiting.length}건 대기)`
                      : `지금 동기화 (${active.length}개)`}
              </button>
              {official.length > 0 ? (
                <button
                  type="button"
                  className="btn sm"
                  disabled={syncing}
                  onClick={() => void send(official.map((event) => ({ id: event.uid, event })))}
                >
                  공식 일정 넣기 ({official.length}개)
                </button>
              ) : null}
              <button
                type="button"
                className="btn sm"
                disabled={syncing}
                onClick={() => {
                  clearGoogleCalendarToken();
                  setResult({ ok: true, text: "구글 캘린더 연결을 해제했어요. 이미 넣은 일정은 구글에 그대로 있어요." });
                }}
              >
                연결 해제
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="btn sm primary"
              disabled={connecting || checking}
              onClick={() => void handleConnect()}
            >
              {checking ? "연결을 확인하는 중…" : connecting ? "구글로 이동하는 중…" : "구글 캘린더 권한 연결"}
            </button>
          )}
        </li>
        {feed ? (
          <li>
            <span>
              <b>애플 캘린더</b>
              <span className="meta small">
                {" "}
                · 아이폰·아이패드·맥에서 누르면 공식 일정을 구독해요. 새 일정이 생기면 따라 들어와요.
              </span>
            </span>
            <a
              href={appleSubscribeLink(feed)}
              className="btn sm"
              onClick={(event) => {
                if (isAppleDevice(window.navigator.userAgent)) return;
                event.preventDefault();
                setResult({ ok: false, text: "애플 캘린더 구독은 아이폰·아이패드·맥에서 눌러야 열려요." });
              }}
            >
              애플 캘린더에 구독
            </a>
          </li>
        ) : null}
        <li>
          <span>
            <b>삼성 캘린더</b>
            <span className="meta small">
              {" "}
              · 구글 캘린더에 넣은 일정이 함께 보여요. 안 보이면 휴대폰 설정 → 계정 및 백업 → 계정 관리 → 구글 계정 → 계정
              동기화에서 캘린더를 켜 주세요.
            </span>
          </span>
          <ExternalLink href={SAMSUNG_SYNC_GUIDE} className="btn sm" label="삼성 안내 보기 (새 탭)">
            삼성 안내 보기
          </ExternalLink>
        </li>
        {feed ? (
          <li>
            <span>
              <b>구글에서 공식 일정 구독 (컴퓨터만)</b>
              <span className="meta small">
                {" "}
                · 휴대폰의 구글 캘린더 앱은 구독을 지원하지 않아요. 컴퓨터에서 구독하면 새 일정이 생길 때 따라 바뀌어요(바로는
                아니고 시간이 걸려요).
              </span>
            </span>
            <ExternalLink href={googleSubscribeLink(feed)} className="btn sm" label="구글 캘린더에서 공식 일정 구독하기 (새 탭)">
              구글 캘린더에서 구독
            </ExternalLink>
          </li>
        ) : null}
        <li>
          <span>
            <b>내 일정·메모 파일로 받기</b>
            <span className="meta small">
              {" "}
              · 연결 없이 옮기는 방법이에요. 아이폰·삼성은 받은 파일(.ics)을 열고 앱에서 "추가"를 한 번 더 눌러 주세요.
            </span>
          </span>
          <button
            type="button"
            className="btn sm"
            disabled={active.length === 0}
            onClick={() => {
              downloadMine(active);
              notify(`내 일정 ${active.length}개를 .ics 파일로 받았어요`);
            }}
          >
            {active.length === 0 ? "넣은 일정 없음" : `파일로 받기 (${active.length}개)`}
          </button>
        </li>
      </ul>
      {feed ? (
        <p className="meta small">
          구독이 안 열리면 이 주소를 직접 넣어요. 애플은 캘린더 추가 → 구독 캘린더 추가, 구글은 컴퓨터에서 다른 캘린더 + → URL로
          추가: <code>{feed}</code>
        </p>
      ) : null}
    </div>
  );
}

/**
 * 월 달력. 날짜를 누르면 그날 시작·마감하는 일정과 신청 기간 중인 일정을 아래에 보여 준다.
 * 오늘 날짜는 브라우저에서 정한다(정적 HTML에는 달력 칸을 그리지 않아 빌드 날짜와 섞이지 않는다).
 */
/** 화면이 뜨기 전에 쓸 날(빌드와 첫 그림이 같아야 한다) */
const FIRST_DAY = todayKst(DEMO_CLOCK);

export function MonthCalendar({ events }: { readonly events: readonly CalendarEvent[] }) {
  const { state, markEntrySynced } = useManager();
  const entries = state.entries;
  const { timetables } = state.profile.plan;
  const [showClasses, setShowClasses] = useState(true);
  const [draft, setDraft] = useState<EntryDraft | null>(null);
  const [picking, setPicking] = useState(false);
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
  const dayClasses = classesOn(timetables, selected);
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
        <button type="button" className="btn sm" onClick={() => move(-1)} aria-label="이전 달">
          ‹
        </button>
        <h2 id="mcal-title" aria-live="polite">
          {view.year}년 {view.month}월
        </h2>
        <button type="button" className="btn sm" onClick={() => move(1)} aria-label="다음 달">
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
        <span>
          <i className="mcal-key is-end" aria-hidden="true" /> 마감
        </span>
        <span>
          <i className="mcal-key is-start" aria-hidden="true" /> 시작
        </span>
        <span>
          <i className="mcal-key is-during" aria-hidden="true" /> 신청 기간
        </span>
        <span>
          <i className="mcal-key is-mine" aria-hidden="true" /> 내 일정·메모
        </span>
        {timetables.length > 0 ? (
          <label className="mcal-toggle">
            <input type="checkbox" checked={showClasses} onChange={(event) => setShowClasses(event.target.checked)} />
            <i className="mcal-key is-class" aria-hidden="true" /> 수업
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
                const found = eventsOn(events, day.date);
                const marks = found.filter((item) => item.mark !== "during");
                const mine = entriesOn(entries, day.date);
                const lessons = showClasses ? classesOn(timetables, day.date) : [];
                const chips = [
                  ...mine.map((entry) => ({ key: entry.id, title: entryTitle(entry), cls: "is-mine" })),
                  ...marks.map((item) => ({ key: item.event.id, title: item.event.title, cls: `is-${item.mark}` })),
                ];
                const during = found.some((item) => item.mark === "during");
                const classes = [
                  "mcal-day-btn",
                  day.inMonth ? "" : "out",
                  day.weekday === 0 ? "sun" : "",
                  during ? "during" : "",
                  day.date === today ? "today" : "",
                ]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <td key={day.date}>
                    <button
                      type="button"
                      className={classes}
                      aria-pressed={day.date === selected}
                      aria-label={dayLabel(day.date, found, mine.length, lessons.length)}
                      aria-current={day.date === today ? "date" : undefined}
                      onClick={() => {
                        setSelected(day.date);
                        if (!day.inMonth) setView(monthOf(day.date));
                      }}
                    >
                      <span className="num" aria-hidden="true">
                        {day.day}
                      </span>
                      {chips.slice(0, CELL_LIMIT).map((chip) => (
                        <span key={chip.key} className={`mcal-ev ${chip.cls}`} aria-hidden="true">
                          {screenText(chip.title)}
                        </span>
                      ))}
                      {chips.length > CELL_LIMIT ? (
                        <span className="mcal-more" aria-hidden="true">
                          +{chips.length - CELL_LIMIT}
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
                          수업 +{lessons.length - CLASS_LIMIT}
                        </span>
                      ) : null}
                      {chips.length > 0 || lessons.length > 0 ? (
                        <span className="mcal-dots" aria-hidden="true">
                          {chips.slice(0, 3).map((chip) => (
                            <i key={chip.key} className={chip.cls} />
                          ))}
                          {lessons.length > 0 ? <i className="is-class" /> : null}
                        </span>
                      ) : null}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mcal-day" aria-live="polite">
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
              const linkedSid = entry.ref?.startsWith("sch:") ? entry.ref.slice(4) : null;
              const isSubmitted =
                linkedSid !== null &&
                state.prepared.some((item) => item.sid === linkedSid && item.status === "제출 완료");
              return (
                <li key={entry.id}>
                  <span className="tag mine">{entry.ref ? "내 일정" : "메모"}</span>
                  {isSubmitted ? <span className="tag ok">제출 완료</span> : null}
                  {entry.googleSync === "synced" ? (
                    <span className="tag ok">구글 연동됨</span>
                  ) : entry.googleSync === "pending_upsert" ? (
                    <span className="tag warn">동기화 대기</span>
                  ) : null}
                  <span className="t">
                    {entryTitle(entry)}
                    {entry.end ? (
                      <span className="when">
                        {" "}
                        · {formatDayTitle(entry.date)} ~ {formatDayTitle(entry.end)}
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
                    onSaved={(googleEventId) => markEntrySynced(entry.id, googleEventId, "synced")}
                  />
                  {entry.url ? (
                    <ExternalLink href={entry.url} className="btn sm" label={`${entryTitle(entry)} 원문 보기 (새 탭)`}>
                      원문 보기
                    </ExternalLink>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        {dayEvents.length === 0 ? (
          <p className="meta" style={{ marginTop: 6 }}>
            {dayEntries.length === 0
              ? "이날은 시작·마감하거나 신청 중인 일정이 없어요. 메모나 장학금을 넣어 둘 수 있어요."
              : "이날 공식 일정은 없어요."}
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
                      {" "}
                      · {event.start ? formatDayTitle(event.start) : "?"} ~ {event.end ? formatDayTitle(event.end) : "?"}
                    </span>
                  ) : null}
                </span>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    const ref = `sched:${event.id}`.slice(0, 86);
                    const existing = findEntryByRef(entries, ref);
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
                  {findEntryByRef(entries, `sched:${event.id}`.slice(0, 86)) ? "일정 수정" : "메모"}
                </button>
                <GoogleLink event={event} />
                {event.href ? (
                  <ExternalLink href={event.href} className="btn sm" label={`${event.title} 원문 보기 (새 탭)`}>
                    원문 보기
                  </ExternalLink>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <CalendarSync entries={entries} events={events} today={today} />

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

function GoogleLink({ event }: { readonly event: CalendarEvent }) {
  const exported = scheduleToExport(event);
  if (!exported) return null;
  return <GoogleSaveButton event={exported} name={event.title} existingEventId={null} />;
}

/**
 * 목록 줄의 "구글 캘린더" 버튼.
 * 구글 캘린더 권한이 연결돼 있으면 새 탭 없이 바로 저장한다(jangakUid로 찾아 있으면 고치므로 여러 번 눌러도 중복이 생기지 않는다).
 * 연결이 없으면 예전처럼 구글 캘린더 "일정 만들기" 새 탭 링크를 쓰고, 저장에 실패하면 다시 넣기와 새 탭 링크를 함께 보여 준다.
 */
function GoogleSaveButton({
  event,
  name,
  existingEventId,
  onSaved,
}: {
  readonly event: ExportEvent;
  readonly name: string;
  readonly existingEventId: string | null;
  readonly onSaved?: (googleEventId: string) => void;
}) {
  const { googleCalendarToken, clearGoogleCalendarToken } = useAppStore();
  const { notify } = useManager();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const href = googleCalendarLink(event);

  if (!href) return null;
  if (!googleCalendarToken) {
    return (
      <ExternalLink href={href} className="btn sm" label={`${name} 구글 캘린더에 넣기 (새 탭)`}>
        구글 캘린더
      </ExternalLink>
    );
  }

  const save = async () => {
    setSaving(true);
    const result = await upsertGoogleCalendarEvent(googleCalendarToken, event, existingEventId);
    const outcome = googleSaveOutcome(result, name);
    setSaving(false);
    if (outcome.saved && outcome.googleEventId) onSaved?.(outcome.googleEventId);
    if (outcome.clearToken) clearGoogleCalendarToken();
    setFailed(outcome.fallbackToLink && !outcome.clearToken);
    notify(outcome.message);
  };

  return (
    <>
      <button
        type="button"
        className="btn sm"
        disabled={saving}
        aria-label={`${name} 구글 캘린더에 바로 저장${failed ? " 다시 하기" : ""}`}
        onClick={() => void save()}
      >
        {saving ? "넣는 중…" : "구글 캘린더"}
      </button>
      {failed ? (
        <ExternalLink href={href} className="btn sm" label={`${name} 새 탭에서 넣기`}>
          새 탭에서 넣기
        </ExternalLink>
      ) : null}
    </>
  );
}
