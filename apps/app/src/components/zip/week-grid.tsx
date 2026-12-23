import { minutesOf, TIMETABLE_DAYS, type ClassCheck, type TimetableClass, type Weekday } from "@kgu/shared";
import type { CSSProperties } from "react";

import { cellText } from "@/lib/sentences";
import { classTone, weekLayout } from "@/lib/timetable-plan";

type GridClass = TimetableClass & { readonly check?: readonly ClassCheck[] };

/** 주간 시간표. 요일마다 목록 하나라 화면 낭독기로도 요일 순서대로 들린다. onPick이 있으면 수업을 눌러 고칠 수 있다. */
export function WeekGrid({
  classes,
  label,
  today = null,
  onPick,
}: {
  readonly classes: readonly GridClass[];
  readonly label: string;
  /** 오늘 요일. 머리글에 표시한다 */
  readonly today?: Weekday | null;
  readonly onPick?: (index: number) => void;
}) {
  const { days, fromHour, toHour } = weekLayout(classes);
  const hours = Array.from({ length: toHour - fromHour }, (_, index) => fromHour + index);
  const place = (item: GridClass): CSSProperties =>
    ({
      "--from": (minutesOf(item.start) - fromHour * 60) / 60,
      "--long": (minutesOf(item.end) - minutesOf(item.start)) / 60,
    }) as CSSProperties;

  return (
    <div className="z-week" role="group" aria-label={label} style={{ "--days": days.length, "--hours": hours.length } as CSSProperties}>
      <div className="z-week-hours" aria-hidden="true">
        {hours.map((hour) => (
          <span key={hour}>{((hour + 11) % 12) + 1}</span>
        ))}
      </div>
      {days.map((day) => (
        <section key={day} className={day === today ? "z-week-day z-week-today" : "z-week-day"} aria-label={`${TIMETABLE_DAYS[day]}요일`}>
          <b aria-hidden="true">{TIMETABLE_DAYS[day]}</b>
          <ul>
            {classes.map((item, index) => {
              if (item.day !== day) return null;
              const unsure = (item.check?.length ?? 0) > 0;
              const tone = `z-cls z-cls-${classTone(classes, item.name)}${unsure ? " z-cls-check" : ""}`;
              const body = (
                <>
                  <strong>{cellText(item.name)}</strong>
                  {item.room ? <span>{cellText(item.room)}</span> : null}
                  {unsure ? <em>확인</em> : null}
                </>
              );
              return (
                <li key={`${item.start}-${item.name}-${index}`} style={place(item)}>
                  {onPick ? (
                    <button
                      type="button"
                      className={tone}
                      aria-label={`${item.start}부터 ${item.end}까지 ${item.name}${item.room ? `, ${item.room}` : ""}${unsure ? ", 확인이 필요해요" : ""}. 고치기`}
                      onClick={() => onPick(index)}
                    >
                      {body}
                    </button>
                  ) : (
                    <div className={tone}>
                      <span className="z-sr">
                        {item.start}부터 {item.end}까지
                      </span>
                      {body}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
