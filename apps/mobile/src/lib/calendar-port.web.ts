import type { CalendarPort } from "~/lib/calendar-plan";

/** PC 미리보기용. 진짜 캘린더 대신 여기에 적어 두어 시험이 볼 수 있게 한다 */
const box = ((globalThis as { calendarBox?: { allow: boolean; events: Record<string, { title: string; day: string }> } }).calendarBox ??= { allow: true, events: {} });
let count = 0;

export const askCalendar = async (): Promise<boolean> => box.allow;
export const calendarAllowed = async (): Promise<boolean> => box.allow;
export const calendarPort: CalendarPort = {
  place: async () => ({ id: "preview", google: false }),
  create: async (_calendarId, { title, day }) => {
    const id = `event-${(count += 1)}`;
    box.events[id] = { title, day };
    return id;
  },
  update: async (id, { title, day }) => {
    if (!box.events[id]) throw new Error("없는 일정");
    box.events[id] = { title, day };
  },
  remove: async (id) => {
    delete box.events[id];
  },
};
