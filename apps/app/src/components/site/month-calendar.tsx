import { useEffect, useState } from "react";

import { ExternalLink } from "@/components/site/nav-link";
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

const MARK_LABEL: Readonly<Record<DayMark, string>> = { end: "마감", start: "시작", during: "신청 기간" };
const MARK_TAG: Readonly<Record<DayMark, string>> = { end: "tag no", start: "tag ok", during: "tag gray" };
/** 큰 화면에서 칸마다 보여 줄 일정 수. 나머지는 "+n" */
const CELL_LIMIT = 2;

function dayLabel(date: string, events: readonly DayEvent[]): string {
  const counts = (["end", "start", "during"] as const)
    .map((mark) => ({ mark, n: events.filter((event) => event.mark === mark).length }))
    .filter((item) => item.n > 0)
    .map((item) => `${MARK_LABEL[item.mark]} ${item.n}개`);
  return `${formatDayTitle(date)}${counts.length > 0 ? `, ${counts.join(", ")}` : ", 일정 없음"}`;
}

/**
 * 월 달력. 날짜를 누르면 그날 시작·마감하는 일정과 신청 기간 중인 일정을 아래에 보여 준다.
 * 오늘 날짜는 브라우저에서 정한다(정적 HTML에는 달력 칸을 그리지 않아 빌드 날짜와 섞이지 않는다).
 */
export function MonthCalendar({ events }: { readonly events: readonly CalendarEvent[] }) {
  const [today, setToday] = useState<string | null>(null);
  const [view, setView] = useState<{ readonly year: number; readonly month: number } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const now = todayKst(Date.now());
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
  const dayEvents = eventsOn(events, selected);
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
        <span>이번 달 시작·마감 {inMonth}개</span>
        <span>
          <i className="mcal-key is-end" aria-hidden="true" /> 마감
        </span>
        <span>
          <i className="mcal-key is-start" aria-hidden="true" /> 시작
        </span>
        <span>
          <i className="mcal-key is-during" aria-hidden="true" /> 신청 기간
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
                      aria-label={dayLabel(day.date, found)}
                      aria-current={day.date === today ? "date" : undefined}
                      onClick={() => {
                        setSelected(day.date);
                        if (!day.inMonth) setView(monthOf(day.date));
                      }}
                    >
                      <span className="num" aria-hidden="true">
                        {day.day}
                      </span>
                      {marks.slice(0, CELL_LIMIT).map((item) => (
                        <span key={item.event.id} className={`mcal-ev is-${item.mark}`} aria-hidden="true">
                          {item.event.title}
                        </span>
                      ))}
                      {marks.length > CELL_LIMIT ? (
                        <span className="mcal-more" aria-hidden="true">
                          +{marks.length - CELL_LIMIT}
                        </span>
                      ) : null}
                      {marks.length > 0 ? (
                        <span className="mcal-dots" aria-hidden="true">
                          {marks.slice(0, 3).map((item) => (
                            <i key={item.event.id} className={`is-${item.mark}`} />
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
        <h3>{formatDayTitle(selected)}</h3>
        {dayEvents.length === 0 ? (
          <p className="meta" style={{ marginTop: 6 }}>
            이날은 시작·마감하거나 신청 중인 일정이 없어요.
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
    </section>
  );
}
