/**
 * 일정 캘린더의 달력(월 보기) 계산. 날짜는 모두 한국 시간(KST) 기준 YYYY-MM-DD 문자열로 다룬다.
 * 브라우저·React에 기대지 않는 순수 함수만 둔다(node --test로 검사).
 */

export type CalendarDay = {
  /** YYYY-MM-DD */
  readonly date: string;
  readonly day: number;
  /** 0=일 … 6=토 */
  readonly weekday: number;
  /** 보고 있는 달에 속한 날 */
  readonly inMonth: boolean;
};

export type CalendarEvent = {
  readonly id: string;
  readonly title: string;
  /** 분류 이름(예: 국가장학금) */
  readonly label: string;
  /** 시작일 YYYY-MM-DD. 모르면 null */
  readonly start: string | null;
  /** 마감일 YYYY-MM-DD. 모르면 null */
  readonly end: string | null;
  /** 마감 시각 HH:MM(한국 시간). 공지에 시각이 없으면 null */
  readonly endTime?: string | null;
  readonly href: string | null;
  /** 검수한 공고가 아니라 앱에 적어 둔 날(학사일정, 국가장학금 서류). 휴대폰으로 보내는 장학금 일정 묶음에는 넣지 않는다 */
  readonly fixed?: "academic" | "deadline";
};

/** 그날이 일정의 어떤 날인지. 사이의 날은 표시하지 않는다(몇 주짜리 공고가 매일 떠서 마감이 묻힌다) */
export type DayMark = "end" | "start";

export type DayEvent = { readonly event: CalendarEvent; readonly mark: DayMark };

const DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 3_600_000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const WEEKDAYS: readonly string[] = ["일", "월", "화", "수", "목", "금", "토"];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** ISO 시각을 한국 날짜(YYYY-MM-DD)로 바꾼다. 읽을 수 없으면 null. */
export function kstDay(iso: string | null): string | null {
  if (!iso) return null;
  if (DATE_PATTERN.test(iso)) return iso;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** ISO 시각의 한국 시간(HH:MM). 날짜만 있거나 자정(시각을 모름)이거나 읽을 수 없으면 null. */
export function kstTime(iso: string | null): string | null {
  if (!iso || DATE_PATTERN.test(iso)) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const time = new Date(ms + KST_OFFSET_MS).toISOString().slice(11, 16);
  return time === "00:00" ? null : time;
}

/** 지금 한국 날짜 */
export function todayKst(nowMs: number): string {
  return new Date(nowMs + KST_OFFSET_MS).toISOString().slice(0, 10);
}

export function monthOf(date: string): { readonly year: number; readonly month: number } {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

/** month는 1~12. delta만큼 달을 옮긴다. */
export function shiftMonth(year: number, month: number, delta: number): { readonly year: number; readonly month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** 일요일로 시작하는 주 단위 달력. 앞뒤 달 날짜로 빈칸을 채운다(4~6주). */
export function buildMonth(year: number, month: number): CalendarDay[][] {
  const first = Date.UTC(year, month - 1, 1);
  const firstWeekday = new Date(first).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const weeks: CalendarDay[][] = [];
  for (let index = 0; index < cells; index += 1) {
    const date = new Date(first + (index - firstWeekday) * DAY_MS);
    const day: CalendarDay = {
      date: `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`,
      day: date.getUTCDate(),
      weekday: date.getUTCDay(),
      inMonth: date.getUTCMonth() === month - 1,
    };
    if (index % 7 === 0) weeks.push([]);
    weeks[weeks.length - 1]?.push(day);
  }
  return weeks;
}

const MARK_ORDER: Readonly<Record<DayMark, number>> = { end: 0, start: 1 };

/** 그날의 일정. 마감 → 시작 → 신청 기간 중 순서. 시작·마감이 같은 날이면 마감으로 본다. */
export function eventsOn(events: readonly CalendarEvent[], date: string): DayEvent[] {
  const found: DayEvent[] = [];
  for (const event of events) {
    const { start, end } = event;
    let mark: DayMark | null = null;
    if (end === date) mark = "end";
    else if (start === date) mark = "start";
    if (mark) found.push({ event, mark });
  }
  return found.sort((a, b) => MARK_ORDER[a.mark] - MARK_ORDER[b.mark] || a.event.title.localeCompare(b.event.title, "ko"));
}

/** 그날 다음으로 다가오는 마감. 고른 날에 일정이 없을 때 알려 준다 */
export function nextDeadline(events: readonly CalendarEvent[], date: string): CalendarEvent | null {
  return (
    events
      .filter((event) => event.end !== null && event.end > date)
      .sort((a, b) => (a.end ?? "").localeCompare(b.end ?? "") || a.title.localeCompare(b.title, "ko"))[0] ?? null
  );
}

/** 그 달에 시작하거나 마감하는 일정 수(달력 머리의 요약에 쓴다) */
export function countInMonth(events: readonly CalendarEvent[], year: number, month: number): number {
  const prefix = `${year}-${pad(month)}-`;
  return events.filter((event) => event.start?.startsWith(prefix) || event.end?.startsWith(prefix)).length;
}

export function formatDayTitle(date: string): string {
  const { year, month } = monthOf(date);
  const day = Number(date.slice(8, 10));
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return `${month}월 ${day}일 (${WEEKDAYS[weekday]})`;
}
