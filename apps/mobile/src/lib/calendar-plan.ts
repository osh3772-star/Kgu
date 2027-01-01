import { activeEntries, linkedRefs, type ManagerState, type Scholarship } from "@/lib/manager-engine.ts";
import { remindedDeadlines } from "@/lib/reminders.ts";
import { plainNumerals } from "@/lib/sentences.ts";

import { dayOf } from "~/lib/today.ts";

/** 캘린더 앱에 넣을 하루짜리 일정 하나 */
export type PhoneEvent = { readonly key: string; readonly title: string; readonly day: string; readonly notes: string };
/** 넣어 둔 일정: 캘린더 앱이 준 번호와, 그때의 내용. 내용이 달라지면 고친다 */
export type Made = Readonly<Record<string, { readonly id: string; readonly print: string }>>;

export const keyOf = (sid: string | null, title: string, end: string): string => `${sid ?? plainNumerals(title)}@${end}`;
const printOf = ({ title, day, notes }: PhoneEvent): string => JSON.stringify([title, day, notes]);

function clock(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  return minute ? `${hour}시 ${minute}분` : `${hour}시`;
}

/** 이미 웹에서 구글 캘린더에 넣은 일정인지. 같은 구글 달력에 또 넣으면 두 번 보인다 */
function inGoogle(state: ManagerState, catalog: readonly Scholarship[], sid: string | null, title: string, end: string): boolean {
  const refs = sid ? linkedRefs(`sch:${sid}`, catalog) : [];
  return activeEntries(state.entries).some((entry) => entry.googleEventId && (entry.end ?? entry.date) === end && (entry.ref ? refs.includes(entry.ref) : plainNumerals(entry.title) === plainNumerals(title)));
}

/**
 * 캘린더 앱에 있어야 할 일정. 마감 알림과 같은 규칙이라, 신청했거나 받은 것은 빠지고 알림과 캘린더가 늘 같은 말을 한다.
 * 학사 일정은 넣지 않는다. 학생의 달력이 학교 일정으로 덮인다.
 */
export function planEvents(state: ManagerState, catalog: readonly Scholarship[], nowMs: number, toGoogle: boolean): PhoneEvent[] {
  const events = remindedDeadlines(state, catalog, nowMs)
    .filter(({ sid, title, end }) => !toGoogle || !inGoogle(state, catalog, sid, title, end))
    .map(({ sid, title: full, end, endTime, event }): PhoneEvent => {
      const title = plainNumerals(full);
      const url = catalog.find(({ id }) => id === sid)?.sourceUrl;
      return {
        key: keyOf(sid, full, end),
        title: event ? title : `${title} 마감${endTime ? ` ${clock(endTime)}` : ""}`,
        day: end,
        notes: event ? "대학생zip에 넣은 내 일정이에요" : ["대학생zip이 넣었어요. 날짜와 자격은 원문에서 꼭 확인해 주세요", url].filter(Boolean).join("\n"),
      };
    });
  return [...new Map(events.map((event) => [event.key, event])).values()];
}

/** 넣어 둔 것과 있어야 할 것을 견줘, 더하고 고치고 지울 것만 고른다. 지난 날의 것은 학생의 기록이니 지우지 않는다 */
export function diffEvents(made: Made, wanted: readonly PhoneEvent[], today: string): { readonly add: readonly PhoneEvent[]; readonly change: readonly PhoneEvent[]; readonly remove: readonly string[] } {
  const keys = new Set(wanted.map(({ key }) => key));
  return {
    add: wanted.filter(({ key }) => !made[key]),
    change: wanted.filter((event) => made[event.key] && made[event.key]?.print !== printOf(event)),
    remove: Object.keys(made).filter((key) => !keys.has(key) && key.slice(key.lastIndexOf("@") + 1) >= today),
  };
}

/** 휴대폰의 캘린더가 해 주는 일. 진짜는 calendar-port.ts, PC 미리보기는 calendar-port.web.ts */
export type CalendarPort = {
  /** 넣을 달력을 찾거나 만든다. before는 지난번에 쓴 달력 */
  readonly place: (before: string | null) => Promise<{ readonly id: string; readonly google: boolean }>;
  readonly create: (calendarId: string, event: PhoneEvent) => Promise<string>;
  readonly update: (eventId: string, event: PhoneEvent) => Promise<void>;
  /** 학생이 이미 지운 것이면 조용히 끝난다 */
  readonly remove: (eventId: string) => Promise<void>;
};
export type PhoneCalendar = { readonly on: boolean; readonly calendarId: string | null; readonly made: Made };

/**
 * 캘린더 앱을 지금 정보에 맞춘다. 하나 할 때마다 적어 두어, 도중에 앱이 꺼져도 같은 일정이 두 번 들어가지 않는다.
 * 학생이 캘린더 앱에서 지운 일정은 내용이 바뀌기 전에는 되살리지 않는다.
 */
export async function matchCalendar(
  port: CalendarPort,
  store: { readonly get: () => PhoneCalendar; readonly set: (change: (now: PhoneCalendar) => PhoneCalendar) => void },
  plan: (toGoogle: boolean) => readonly PhoneEvent[],
  nowMs: number,
): Promise<void> {
  const before = store.get();
  const { id: calendarId, google } = await port.place(before.calendarId);
  // 달력이 바뀌었으면(구글 계정을 지운 경우 등) 넣어 둔 것도 거기에 없다
  if (calendarId !== before.calendarId) store.set((now) => ({ ...now, calendarId, made: {} }));
  const { add, change, remove } = diffEvents(store.get().made, plan(google), dayOf(nowMs));
  const keep = (event: PhoneEvent, id: string): void => store.set((now) => ({ ...now, made: { ...now.made, [event.key]: { id, print: printOf(event) } } }));
  const forget = (key: string): void => store.set((now) => ({ ...now, made: Object.fromEntries(Object.entries(now.made).filter(([item]) => item !== key)) }));
  for (const key of remove) {
    await port.remove(store.get().made[key]?.id ?? "");
    forget(key);
  }
  for (const event of change) {
    const id = store.get().made[event.key]?.id ?? "";
    keep(event, await port.update(id, event).then(() => id, () => port.create(calendarId, event)));
  }
  for (const event of add) keep(event, await port.create(calendarId, event));
}

/** 넣어 둔 것을 모두 지운다. 학생이 직접 적은 일정은 번호를 모르니 건드리지 않는다 */
export async function clearCalendar(port: CalendarPort, store: { readonly get: () => PhoneCalendar; readonly set: (change: (now: PhoneCalendar) => PhoneCalendar) => void }): Promise<void> {
  for (const [key, { id }] of Object.entries(store.get().made)) {
    await port.remove(id);
    store.set((now) => ({ ...now, made: Object.fromEntries(Object.entries(now.made).filter(([item]) => item !== key)) }));
  }
}
