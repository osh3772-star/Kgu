import { REMINDER_MAX, reminderTitle, type ReminderItem } from "@kgu/shared";

import { isPrepTicked, isTicked } from "./campus.ts";
import { activeEntries, analyze, linkedRefs, urgentDeadlines, withoutReceived, type ManagerState, type Scholarship } from "./manager-engine.ts";
import { todayKst } from "./month-grid.ts";

/** 마감 며칠 전에 알릴지. 캘린더에서 따로 고른 일정은 그 값을 쓴다 */
export const REMIND_DAYS: readonly number[] = [7, 3, 1];
/** 이만큼 앞까지 적어 둔다. 한 학기 동안 사이트에 다시 들어오지 않아도 알림이 간다 */
const AHEAD_DAYS = 150;
/** 서버는 09:00~10:55에 보낸다(workers/api/src/crons.ts). 11시가 지나면 오늘 것은 이미 끝났다 */
const SENT_BY_HOUR = 11;

export function daysBefore(date: string, days: number): string {
  return new Date(Date.parse(date) - days * 86_400_000).toISOString().slice(0, 10);
}

/** 아직 남은 마감과, 며칠 전에 알릴지. 앱은 장학금 번호와 마감 시각까지 써서 "신청했어요" 단추와 마지막 알림을 만든다 */
export type RemindedDeadline = Omit<ReminderItem, "day"> & {
  readonly days: readonly number[];
  readonly sid: string | null;
  readonly endTime: string | null;
};

/**
 * 알림을 보낼 마감. 화면의 "마감 임박"과 같은 계산이라 이미 냈거나, 받았거나, 할 일에서 끝낸 것은 빠진다.
 * 앱이 조건을 판정하지 못하는 공고는 준비함이나 캘린더에 담았을 때만 알린다. 해당하지 않는 학생을 부르지 않으려는 것이다.
 */
export function remindedDeadlines(state: ManagerState, catalog: readonly Scholarship[], nowMs: number): RemindedDeadline[] {
  const prepared = new Set(state.prepared.map((item) => item.sid));
  const evaluations = analyze(withoutReceived(catalog, state.received, nowMs), state.profile, nowMs);
  const open = new Set(evaluations.filter((item) => item.eligible).map((item) => item.scholarship.id));
  return urgentDeadlines({
    evaluations,
    prepared: state.prepared,
    entries: state.entries,
    nowMs,
    withinDays: AHEAD_DAYS,
    catalog,
  }).flatMap(({ title, deadline, deadlineTime, scholarship, entry }) => {
    const refs = scholarship ? linkedRefs(`sch:${scholarship.id}`, catalog) : [];
    const linked = activeEntries(state.entries).filter((item) => item.ref !== null && refs.includes(item.ref));
    // 고른 알림 날은 그 마감에 넣은 일정일 때만 따른다. 따로 정한 목표일이나 다음 공고 확인의 알림은 그 일정의 것이다
    const mine = entry ?? linked.find((item) => (item.end ?? item.date) === deadline) ?? null;
    const box = state.prepared.find((item) => item.sid === scholarship?.id && item.deadline === deadline);
    if (box && scholarship?.deadline !== deadline && isPrepTicked(box, state.profile.plan)) return [];
    if (scholarship && isTicked(scholarship, state.profile.plan)) return [];
    // 다자녀 장학금처럼 다른 장학금의 신청서로 같이 신청하는 것은 할 일처럼 한 번만 알린다
    if (scholarship?.appliedWith && open.has(scholarship.appliedWith) && linked.length === 0) return [];
    if (scholarship && linked.length === 0 && !prepared.has(scholarship.id) && (scholarship.generic || scholarship.rules.unverifiedCriteria)) return [];
    return [
      {
        end: deadline,
        title: reminderTitle(title),
        event: scholarship === undefined,
        days: mine?.reminderDays ?? REMIND_DAYS,
        sid: scholarship?.id ?? null,
        endTime: deadlineTime,
      },
    ];
  });
}

/** 서버가 보낼 웹 알림 목록: 언제 무엇을 알릴지 */
export function buildReminders(state: ManagerState, catalog: readonly Scholarship[], nowMs: number): ReminderItem[] {
  const nextRun = todayKst(nowMs + (24 - SENT_BY_HOUR) * 3_600_000);
  return remindedDeadlines(state, catalog, nowMs)
    .flatMap(({ days, end, title, event }) => days.map((before) => ({ day: daysBefore(end, before), end, title, event })))
    .filter(({ day }) => day >= nextRun)
    .sort((a, b) => a.day.localeCompare(b.day) || a.end.localeCompare(b.end))
    .slice(0, REMINDER_MAX);
}
