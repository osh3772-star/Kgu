import * as Calendar from "expo-calendar/legacy";
import { Platform } from "react-native";

import type { CalendarPort, PhoneEvent } from "~/lib/calendar-plan";
import { c } from "~/theme";

const NAME = "대학생zip";
const DAY_MS = 86_400_000;

export const askCalendar = async (): Promise<boolean> => (await Calendar.requestCalendarPermissionsAsync()).granted;
export const calendarAllowed = async (): Promise<boolean> => (await Calendar.getCalendarPermissionsAsync()).granted;

/** 안드로이드의 종일 일정은 세계 표준시의 자정부터 다음 자정까지다. 아이폰은 휴대폰 시각의 그날이다 */
function timesOf(day: string): { readonly startDate: Date; readonly endDate: Date; readonly timeZone?: string } {
  if (Platform.OS !== "android") return { startDate: new Date(`${day}T00:00:00`), endDate: new Date(`${day}T00:00:00`) };
  const start = new Date(`${day}T00:00:00Z`);
  return { startDate: start, endDate: new Date(start.getTime() + DAY_MS), timeZone: "UTC" };
}
const contentOf = ({ title, day, notes }: PhoneEvent) => ({ title, notes, allDay: true, ...timesOf(day) });

/** 아이폰: 따로 모이게 우리 달력을 만든다. 기본 계정이 새 달력을 받지 않으면(지메일) iCloud, 그다음 휴대폰 안에 만든다 */
async function ownOnPhone(): Promise<string> {
  const details = { title: NAME, color: c.accent, entityType: Calendar.EntityTypes.EVENT };
  const sources = await Calendar.getSourcesAsync();
  const order = [undefined, sources.find(({ name }) => name === "iCloud"), sources.find(({ type }) => type === Calendar.SourceType.LOCAL)];
  for (const source of order) {
    const id = await Calendar.createCalendarAsync(source?.id ? { ...details, sourceId: source.id } : details).catch(() => null);
    if (id) return id;
  }
  return (await Calendar.getDefaultCalendarAsync()).id;
}

const ownOnAndroid = (): Promise<string> =>
  Calendar.createCalendarAsync({
    title: NAME,
    name: NAME,
    color: c.accent,
    entityType: Calendar.EntityTypes.EVENT,
    source: { isLocalAccount: true, name: NAME, type: "LOCAL" },
    ownerAccount: NAME,
    accessLevel: Calendar.CalendarAccessLevel.OWNER,
    isVisible: true,
  });

export const calendarPort: CalendarPort = {
  place: async (before) => {
    const all = (await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT)).filter(({ allowsModifications }) => allowsModifications);
    const isGoogle = ({ source }: Calendar.Calendar): boolean => source?.type === "com.google";
    const used = all.find(({ id }) => id === before);
    // 구글 계정의 달력은 삼성 캘린더와 구글 캘린더에 같이 보이고 PC에서도 보인다
    const google = Platform.OS === "android" ? (all.find((item) => isGoogle(item) && item.isPrimary) ?? all.find((item) => isGoogle(item) && item.ownerAccount === item.source?.name)) : undefined;
    const found = used ?? google ?? all.find(({ title }) => title === NAME);
    if (found) return { id: found.id, google: Platform.OS === "android" && isGoogle(found) };
    return { id: await (Platform.OS === "android" ? ownOnAndroid() : ownOnPhone()), google: false };
  },
  create: (calendarId, event) => Calendar.createEventAsync(calendarId, contentOf(event)),
  update: async (eventId, event) => void (await Calendar.updateEventAsync(eventId, contentOf(event))),
  remove: (eventId) => Calendar.deleteEventAsync(eventId).catch(() => undefined),
};
