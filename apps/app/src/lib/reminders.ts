import { REMINDER_MAX, reminderTitle, type ReminderItem } from "@kgu/shared";

import { analyze, findLinkedEntry, urgentDeadlines, withoutReceived, type ManagerState, type Scholarship } from "./manager-engine.ts";
import { todayKst } from "./month-grid.ts";

/** 마감 며칠 전에 알릴지. 캘린더에서 따로 고른 일정은 그 값을 쓴다 */
export const REMIND_DAYS: readonly number[] = [7, 3, 1];
/** 이만큼 앞까지 적어 둔다. 한 학기 동안 사이트에 다시 들어오지 않아도 알림이 간다 */
const AHEAD_DAYS = 150;
/** 서버는 09:00~10:55에 보낸다(workers/api/src/crons.ts). 11시가 지나면 오늘 것은 이미 끝났다 */
const SENT_BY_HOUR = 11;

function daysBefore(date: string, days: number): string {
  return new Date(Date.parse(date) - days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * 언제 무엇을 알릴지. 화면의 "마감 임박"과 같은 계산이라 이미 내거나 받은 것은 알리지 않는다.
 * 앱이 조건을 판정하지 못하는 공고는 준비함이나 캘린더에 담았을 때만 알린다. 해당하지 않는 학생을 부르지 않으려는 것이다.
 */
export function buildReminders(state: ManagerState, catalog: readonly Scholarship[], nowMs: number): ReminderItem[] {
  const nextRun = todayKst(nowMs + (24 - SENT_BY_HOUR) * 3_600_000);
  const prepared = new Set(state.prepared.map((item) => item.sid));
  return urgentDeadlines({
    evaluations: analyze(withoutReceived(catalog, state.received, nowMs), state.profile, nowMs),
    prepared: state.prepared,
    entries: state.entries,
    nowMs,
    withinDays: AHEAD_DAYS,
    catalog,
  })
    .flatMap(({ title, deadline, scholarship, entry }) => {
      const mine = entry ?? (scholarship ? findLinkedEntry(state.entries, `sch:${scholarship.id}`, catalog) : null);
      if (scholarship && !mine && !prepared.has(scholarship.id) && (scholarship.generic || scholarship.rules.unverifiedCriteria)) return [];
      return (mine?.reminderDays ?? REMIND_DAYS).map((days) => ({
        day: daysBefore(deadline, days),
        end: deadline,
        title: reminderTitle(title),
        event: scholarship === undefined,
      }));
    })
    .filter(({ day }) => day >= nextRun)
    .sort((a, b) => a.day.localeCompare(b.day) || a.end.localeCompare(b.end))
    .slice(0, REMINDER_MAX);
}
