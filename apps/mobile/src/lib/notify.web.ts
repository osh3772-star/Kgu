import type { Alarm } from "~/lib/alarms";

/** PC 미리보기용. 예약한 것을 적어 두고, 시험이 알림의 단추를 누른 것처럼 부를 수 있게 한다 */
export type AlarmChoice = "applied" | "later" | "open";
export type Answer = { readonly choice: AlarmChoice; readonly alarm: Alarm };
type Box = { alarms: Alarm[]; badge: number; allowed: boolean; choose?: (answer: Answer) => void };
const box: Box = ((globalThis as { alarmBox?: Box }).alarmBox ??= { alarms: [], badge: 0, allowed: true });
const LATER = "later:";

export const allowAlarms = async (): Promise<boolean> => box.allowed;
export const alarmsAllowed = allowAlarms;
export async function syncAlarms(alarms: readonly Alarm[], badge: number, waiting: readonly string[] = []): Promise<void> {
  box.alarms = [...alarms, ...box.alarms.filter(({ id }) => id.startsWith(LATER) && waiting.includes(id.slice(LATER.length)))];
  box.badge = badge;
}
export async function remindLater(alarm: Alarm, at: number): Promise<void> {
  box.alarms.push({ ...alarm, id: `${LATER}${alarm.sid ?? alarm.id}`, at });
}
export async function previewAlarm(alarm: Alarm): Promise<void> {
  box.alarms.push({ ...alarm, id: "preview" });
}
export function onAnswer(handle: (answer: Answer) => void): () => void {
  box.choose = handle;
  return () => delete box.choose;
}
