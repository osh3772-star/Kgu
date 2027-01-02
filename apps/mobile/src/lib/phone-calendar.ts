import { buildOverview, type Overview } from "~/lib/build-overview";
import { clearCalendar, matchCalendar, planEvents } from "~/lib/calendar-plan";
import { askCalendar, calendarAllowed, calendarPort } from "~/lib/calendar-port";
import { manager, notices, phoneCalendar } from "~/state";

/** 캘린더를 고치는 일은 하나씩 차례로 한다. 겹치면 같은 일정이 두 번 들어간다 */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work);
  queue = run.catch(() => undefined);
  return run;
}

/** 켜 두었으면 캘린더 앱을 지금 정보에 맞춘다 */
export const fitCalendar = (overview?: Overview): Promise<void> =>
  inTurn(async () => {
    if (!phoneCalendar.get().on || !(await calendarAllowed())) return;
    const { state, catalog, nowMs } = overview ?? buildOverview(manager.get(), notices.get().raw, Date.now());
    await matchCalendar(calendarPort, phoneCalendar, (toGoogle) => planEvents(state, catalog, nowMs, toGoogle), nowMs);
  });

/** 저절로 넣기를 켜거나 끈다. 휴대폰이 허락하지 않으면 false */
export async function turnCalendar(on: boolean): Promise<boolean> {
  if (on && !(await askCalendar())) return false;
  phoneCalendar.set((now) => ({ ...now, on }));
  await (on ? fitCalendar() : inTurn(() => clearCalendar(calendarPort, phoneCalendar)));
  return true;
}
