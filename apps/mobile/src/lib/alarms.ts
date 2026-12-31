import { shortTitle } from "@/lib/campus.ts";
import { daysBefore, remindedDeadlines } from "@/lib/reminders.ts";
import type { ManagerState, Scholarship } from "@/lib/manager-engine.ts";
import { plainNumerals } from "@/lib/sentences.ts";

import { dayOf } from "~/lib/today.ts";

/** 휴대폰에 예약할 알림 하나 */
export type Alarm = {
  readonly id: string;
  readonly at: number;
  readonly title: string;
  readonly body: string;
  /** 알림에서 "신청했어요"를 누르면 끝낼 장학금. 직접 넣은 일정이면 null */
  readonly sid: string | null;
  /** 이 알림이 말하는 마감. 학생이 적은 마감일은 공고의 것과 다를 수 있다 */
  readonly end?: string;
  readonly endTime?: string | null;
};

/** 아이폰은 앱마다 64개까지만 예약해 둔다. "내일 다시"로 더해질 자리를 남긴다 */
export const ALARM_MAX = 60;
/** 같은 시각에 이보다 많이 겹치면 하나로 묶는다. 아침마다 알림이 줄줄이 오면 꺼 버리게 된다 */
const SAME_TIME_MAX = 2;
/** 마감 시각이 있으면 이만큼 전에 마지막으로 한 번 더 알린다 */
const LAST_CALL_HOURS = 2;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

const kst = (day: string, time: string): number => Date.parse(`${day}T${time}:00+09:00`);
const clock = (time: string): string => {
  const [hour = "", minute = ""] = time.split(":");
  return minute === "00" ? `${Number(hour)}시` : `${Number(hour)}시 ${Number(minute)}분`;
};

function leftText(days: number, event: boolean): string {
  if (days > 1) return event ? `${days}일 뒤` : `${days}일 남음`;
  const when = days === 1 ? "내일" : "오늘";
  return event ? when : `${when} 마감`;
}

/** 가까운 마감을 앞에 두고 "외 2개"로 묶는다. 무엇을 신청했는지 알 수 없으니 "신청했어요" 단추는 없다 */
function bundled(alarms: readonly Alarm[]): readonly Alarm[] {
  const [first, ...rest] = alarms;
  if (!first || alarms.length <= SAME_TIME_MAX) return alarms;
  const nameOf = ({ title }: Alarm): string => title.slice(title.indexOf(": ") + 2);
  return [{ id: `many:${first.at}`, at: first.at, title: `${first.title} 외 ${rest.length}개`, body: rest.map(nameOf).join(", "), sid: null }];
}

/** 남은 마감마다 며칠 전·당일 아침·마지막 두 시간 전 알림을 정한다. 묶기 전이라 장학금마다 따로 있다 */
function eachAlarm(state: ManagerState, catalog: readonly Scholarship[], hour: number, nowMs: number): Alarm[] {
  const morning = `${String(hour).padStart(2, "0")}:00`;
  return remindedDeadlines(state, catalog, nowMs)
    .flatMap(({ days, end, endTime, title: full, event, sid }) => {
      const title = plainNumerals(shortTitle(full));
      // 한 장학금에 공고의 마감과 학생이 적은 마감이 따로 있을 수 있다
      const key = `${sid ?? full}@${end}`;
      const [, month, day] = end.split("-").map(Number);
      const until = `${month}월 ${day}일${endTime ? ` ${clock(endTime)}` : ""}까지`;
      // 알림을 끈 일정(빈 목록)에는 당일 알림도 넣지 않는다
      const when = days.length > 0 && !event ? [...new Set([...days, 0])] : days;
      const alarms: Alarm[] = when.map((before) => ({
        id: `${key}:${before}`,
        at: kst(daysBefore(end, before), morning),
        title: `${leftText(before, event)}: ${title}`,
        body: event ? "내 캘린더에 넣은 일정이에요" : until,
        sid,
        end,
        endTime,
      }));
      if (endTime && days.length > 0) {
        alarms.push({ id: `${key}:last`, at: kst(end, endTime) - LAST_CALL_HOURS * HOUR_MS, title: `2시간 뒤 마감: ${title}`, body: `오늘 ${clock(endTime)}에 끝나요. 아직 안 했으면 지금 해요`, sid, end, endTime });
      }
      // 마감이 지난 뒤에 울릴 것은 뺀다(아침 9시 마감인데 9시에 알리는 일정)
      const closes = endTime ? kst(end, endTime) : kst(end, "23:59");
      return alarms.filter(({ at }) => at > nowMs && at < closes);
    })
    .sort((a, b) => a.at - b.at);
}

/** 휴대폰에 예약할 알림. 가까운 것부터 ALARM_MAX개 */
export function planAlarms(state: ManagerState, catalog: readonly Scholarship[], hour: number, nowMs: number): Alarm[] {
  // 같은 날 같은 이름으로 두 번 넣은 일정은 한 번만 알린다
  const alarms = [...new Map(eachAlarm(state, catalog, hour, nowMs).map((alarm) => [alarm.id, alarm])).values()];
  const sameTime = new Map<number, Alarm[]>();
  for (const alarm of alarms) sameTime.set(alarm.at, [...(sameTime.get(alarm.at) ?? []), alarm]);
  return [...sameTime.values()].flatMap(bundled).slice(0, ALARM_MAX);
}

/** 마감 직전에 "내일 다시"를 누르면 남은 시간의 가운데에 알린다. 그마저 이보다 짧으면 알리지 않는다 */
const SOON_MS = 10 * 60_000;

/**
 * "내일 다시": 내일, 학생이 고른 시각에 다시 알린다. 그때 이미 마감이면 마감 전으로 당긴다.
 * 그때 울릴 알림이 이미 있거나 마감 전에 알릴 틈이 없으면 null. "3일 남음"은 하루 지나면 틀리므로 글도 새로 쓴다.
 */
export function laterAlarm(alarm: Alarm, state: ManagerState, catalog: readonly Scholarship[], hour: number, nowMs: number): Alarm | null {
  const name = alarm.title.slice(alarm.title.indexOf(": ") + 2);
  const tomorrow = kst(dayOf(nowMs + DAY_MS), `${String(hour).padStart(2, "0")}:00`);
  const card = catalog.find(({ id }) => id === alarm.sid);
  const end = alarm.end ?? card?.deadline;
  if (!end) return { ...alarm, at: tomorrow, title: `다시 알림: ${name}` };
  const endTime = (alarm.end ? alarm.endTime : card?.deadlineTime) ?? null;
  const closes = kst(end, endTime ?? "23:59");
  const lastCall = closes - LAST_CALL_HOURS * HOUR_MS;
  const at = tomorrow < closes ? tomorrow : lastCall > nowMs + SOON_MS ? lastCall : nowMs + Math.floor((closes - nowMs) / 2);
  if (at < nowMs + SOON_MS || eachAlarm(state, catalog, hour, nowMs).some((planned) => planned.sid === alarm.sid && planned.at === at)) return null;
  const days = Math.round((kst(end, "00:00") - kst(dayOf(at), "00:00")) / DAY_MS);
  return { ...alarm, at, title: `${leftText(days, false)}: ${name}` };
}
