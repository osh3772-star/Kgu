import type { ExportEvent } from "@kgu/shared/ics";

/** 학생이 쓰는 캘린더 */
export type CalendarApp = "galaxy" | "iphone" | "google";

/** 휴대폰이면 그 휴대폰의 캘린더를 미리 고른다. 컴퓨터는 알 수 없으니 null(학생이 고른다) */
export function guessCalendarApp(userAgent: string): CalendarApp | null {
  if (/iPhone|iPad|iPod/.test(userAgent)) return "iphone";
  if (/Android/.test(userAgent)) return "galaxy";
  return null;
}

/**
 * 캘린더 앱에 넘기는 파일. 내용은 둘 다 iCalendar이고 형식 이름만 다르다.
 * 갤럭시 S23(One UI 8)에서 확인했다(2026-12-23).
 * - text/calendar로 주면 앱을 고르는 창에 "캘린더"가 두 개(삼성·구글) 나오고, 구글을 고르면 "일정을 실행할 수 없습니다"로 끝난다.
 * - text/x-vcalendar는 구글 캘린더가 받지 않아 삼성 캘린더만 남는다.
 */
export const CALENDAR_FILES = {
  galaxy: { type: "text/x-vcalendar", name: "대학생zip-일정.vcs" },
  other: { type: "text/calendar;charset=utf-8", name: "대학생zip-일정.ics" },
} as const;

/**
 * 휴대폰에 한 번에 넣을 일정: 내가 담은 것 + 확인된 공식 일정.
 * 공식 일정을 같은 날짜로 이미 담았으면(이름표에 sched:번호가 있으면) 공식 쪽을 빼서 두 번 들어가지 않게 한다.
 * 장학금 카드에서 담은 것도 알아보게, 이름표는 linkedRefs로 모은 것을 받는다.
 * 날짜가 다르면 둘 다 넣는다. 시작하는 날에 메모만 남겼는데 마감일이 빠지면 안 된다.
 */
export function phoneEvents(
  mine: readonly { readonly refs: readonly string[]; readonly event: ExportEvent }[],
  official: readonly ExportEvent[],
): ExportEvent[] {
  const saved = new Set(
    mine.flatMap(({ refs, event }) =>
      refs.filter((ref) => ref.startsWith("sched:")).map((ref) => `${ref.slice(6)}@jangak ${event.end ?? event.start}`),
    ),
  );
  return [...mine.map(({ event }) => event), ...official.filter((event) => !saved.has(`${event.uid} ${event.start}`))];
}
