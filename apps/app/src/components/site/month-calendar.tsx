import { buildIcs, googleCalendarLink, googleSubscribeLink, type ExportEvent } from "@kgu/shared/ics";
import { useEffect, useState } from "react";

import { EntryDialog, entryToDraft, ScholarshipPicker, type EntryDraft } from "@/components/site/entry-dialog";
import { ExternalLink } from "@/components/site/nav-link";
import { entriesInMonth, entriesOn, entryTitle, entryToExport, scheduleToExport } from "@/lib/calendar-mine";
import { googleSaveOutcome, syncGoogleCalendarEntries, upsertGoogleCalendarEvent } from "@/lib/google-calendar";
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
import { useManager } from "@/state/manager-store";
import { DEMO_CLOCK } from "@/content/zip";

const MARK_LABEL: Readonly<Record<DayMark, string>> = { end: "마감", start: "시작", during: "신청 기간" };
const MARK_TAG: Readonly<Record<DayMark, string>> = { end: "tag no", start: "tag ok", during: "tag gray" };
/** 큰 화면에서 칸마다 보여 줄 일정 수. 나머지는 "+n" */
const CELL_LIMIT = 2;

function dayLabel(date: string, events: readonly DayEvent[], mine: number): string {
  const counts = (["end", "start", "during"] as const)
    .map((mark) => ({ mark, n: events.filter((event) => event.mark === mark).length }))
    .filter((item) => item.n > 0)
    .map((item) => `${MARK_LABEL[item.mark]} ${item.n}개`);
  if (mine > 0) counts.push(`내 일정·메모 ${mine}개`);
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

function CalendarSync({ entries }: { readonly entries: readonly CalendarEntry[] }) {
  const { markEntrySynced, removeEntry, notify } = useManager();
  const { googleCalendarToken, clearGoogleCalendarToken } = useAppStore();
  const [syncing, setSyncing] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const feed = feedUrl();
  const active = activeEntries(entries);
  const pendingCount = entries.filter(
    (entry) =>
      entry.googleSync === "pending_upsert" ||
      entry.googleSync === "pending_delete" ||
      (entry.deleted !== true && !entry.googleEventId),
  ).length;
  const syncTargetCount = entries.length;

  const handleConnect = async () => {
    setConnecting(true);
    const result = await connectGoogleCalendar();
    if (result.status === "unavailable") {
      setConnecting(false);
      notify("Supabase 구글 로그인 설정이 있어야 바로 연동할 수 있어요. 지금은 아래 버튼으로 보내세요");
      return;
    }
    if (result.status === "error") {
      setConnecting(false);
      notify(result.message);
    }
  };

  const handleDirectSync = async () => {
    if (!googleCalendarToken || syncTargetCount === 0) return;
    setSyncing(true);
    const result = await syncGoogleCalendarEntries(
      googleCalendarToken,
      entries.map((entry) => ({
        id: entry.id,
        event: entryToExport(entry),
        googleEventId: entry.googleEventId ?? null,
        deleted: entry.deleted === true,
      })),
    );
    for (const [id, googleEventId] of Object.entries(result.syncedIds)) {
      markEntrySynced(id, googleEventId, "synced");
    }
    for (const id of result.removedIds) {
      removeEntry(id);
    }
    setSyncing(false);
    if (result.authRequired) {
      clearGoogleCalendarToken();
      notify("구글 캘린더 권한이 만료되었거나 허용되지 않았어요. 다시 연결해 주세요");
      return;
    }
    const base = `구글 캘린더 동기화 완료 (추가 ${result.created} · 갱신 ${result.updated} · 삭제 ${result.deleted})`;
    notify(result.failed > 0 ? `${base} · 실패 ${result.failed}` : base);
  };

  return (
    <div className="mcal-sync">
      <h3>구글 캘린더로 보기</h3>
      <ul>
        <li>
          <span>
            <b>구글 캘린더 바로 연동</b>{" "}
            {googleCalendarToken ? <span className="tag ok">연결됨</span> : null}
            {pendingCount > 0 ? <span className="tag warn">동기화 대기 {pendingCount}건</span> : null}
            <span className="meta small">
              {" "}
              · 구글 계정으로 일정 권한(calendar.events)을 연결하면 중복 없이 추가·수정·삭제까지 동기화해요.
            </span>
          </span>
          {googleCalendarToken ? (
            <span className="row" style={{ gap: 6 }}>
              <button
                type="button"
                className="btn sm primary"
                disabled={syncing || syncTargetCount === 0}
                onClick={() => void handleDirectSync()}
              >
                {syncing
                  ? "동기화 중…"
                  : syncTargetCount === 0
                    ? "동기화할 일정 없음"
                    : pendingCount > 0
                      ? `지금 동기화 (${pendingCount}건 대기)`
                      : `구글 캘린더 동기화 (${active.length}개)`}
              </button>
              <button
                type="button"
                className="btn sm"
                disabled={syncing}
                onClick={() => {
                  clearGoogleCalendarToken();
                  notify("이 탭에서 구글 캘린더 연결을 해제했어요");
                }}
              >
                연결 해제
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="btn sm primary"
              disabled={connecting}
              onClick={() => void handleConnect()}
            >
              {connecting ? "구글로 이동하는 중…" : "구글 캘린더 권한 연결"}
            </button>
          )}
        </li>
        {feed ? (
          <li>
            <span>
              <b>공식 일정 구독</b>
              <span className="meta small">
                {" "}
                · 검수한 장학금·국가장학금 일정이 구글 캘린더에 들어가고, 새 일정이 생기면 따라 바뀌어요(구글이 몇 시간마다 다시 읽어요).
              </span>
            </span>
            <ExternalLink href={googleSubscribeLink(feed)} className="btn sm" label="구글 캘린더에서 공식 일정 구독하기 (새 탭)">
              구글 캘린더에서 구독
            </ExternalLink>
          </li>
        ) : null}
        <li>
          <span>
            <b>내 일정·메모 보내기</b>
            <span className="meta small">
              {" "}
              · 권한 연결 없이도 날짜를 눌러 나온 목록의 "구글 캘린더" 버튼이나 .ics 파일 가져오기로 옮길 수 있어요.
            </span>
            <span className="meta small">
              {" "}
              · 삼성·애플 캘린더: 받은 .ics 파일을 열고 앱에서 &quot;추가&quot;를 1번 더 눌러야 해요(웹에서 바로 저장할 수 없어요).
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
          구독이 안 되면 구글 캘린더 → 다른 캘린더 + → URL로 추가에 이 주소를 넣어요: <code>{feed}</code>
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
                      aria-label={dayLabel(day.date, found, mine.length)}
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
                          {chip.title}
                        </span>
                      ))}
                      {chips.length > CELL_LIMIT ? (
                        <span className="mcal-more" aria-hidden="true">
                          +{chips.length - CELL_LIMIT}
                        </span>
                      ) : null}
                      {chips.length > 0 ? (
                        <span className="mcal-dots" aria-hidden="true">
                          {chips.slice(0, 3).map((chip) => (
                            <i key={chip.key} className={chip.cls} />
                          ))}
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
                  {event.title}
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

      <CalendarSync entries={entries} />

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
 * 연결이 없거나 저장에 실패하면 예전처럼 구글 캘린더 "일정 만들기" 새 탭 링크를 쓴다.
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

  if (!googleCalendarToken || failed) {
    if (!href) return null;
    return (
      <ExternalLink href={href} className="btn sm" label={`${name} 구글 캘린더에 넣기 (새 탭)`}>
        {failed ? "새 탭에서 넣기" : "구글 캘린더"}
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
    if (outcome.fallbackToLink && !outcome.clearToken) setFailed(true);
    notify(outcome.message);
  };

  return (
    <button
      type="button"
      className="btn sm"
      disabled={saving}
      aria-label={`${name} 구글 캘린더에 바로 저장`}
      onClick={() => void save()}
    >
      {saving ? "넣는 중…" : "구글 캘린더"}
    </button>
  );
}
