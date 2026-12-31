import { z } from "zod";

/** 마감 알림: 학생 화면이 언제 무엇을 알릴지 적고(ReminderItem), 서버가 그날 것을 모아 한 번에 보낸다(reminderMessage). */

export const REMINDER_MAX = 200;
const TITLE_MAX = 60;

export const reminderItemSchema = z.object({
  /** 알릴 날(한국 시간) */
  day: z.iso.date(),
  /** 마감일이나 일정이 있는 날 */
  end: z.iso.date(),
  title: z.string().min(1).max(TITLE_MAX),
  /** 학생이 직접 넣은 일정이면 참. 시험이나 약속일 수 있어 "마감"이라고 하지 않는다 */
  event: z.boolean(),
});
export type ReminderItem = z.infer<typeof reminderItemSchema>;

/** 알림 하나에 담는 것. 서비스 워커(public/sw.js)가 그대로 보여 준다 */
export type ReminderMessage = { readonly title: string; readonly body: string; readonly url: string };

/** DB 함수 push_due가 돌려주는 줄: 오늘 알릴 것이 있고 아직 안 보낸 기기 */
export const pushDueRowsSchema = z.array(
  z.object({
    device_id: z.uuid(),
    endpoint: z.string(),
    p256dh: z.string(),
    auth: z.string(),
    // 학생 화면이 적은 것이라 한 줄씩 다시 본다. 한 사람 것이 틀렸다고 모두의 알림이 멈추면 안 된다
    items: z.array(z.unknown()).transform((items) => items.flatMap((item) => reminderItemSchema.safeParse(item).data ?? [])),
  }),
);

export function reminderTitle(title: string): string {
  const clean = title.replace(/\s+/g, " ").trim();
  return clean.length > TITLE_MAX ? `${clean.slice(0, TITLE_MAX - 1)}…` : clean;
}

function leftText(today: string, { end, event }: ReminderItem): string {
  const days = Math.round((Date.parse(end) - Date.parse(today)) / 86_400_000);
  if (days > 1) return event ? `${days}일 뒤` : `${days}일 남음`;
  const when = days === 1 ? "내일" : "오늘";
  return event ? when : `${when} 마감`;
}

/** 같은 날 알릴 것이 여럿이면 하나로 묶는다. 마감이 가까운 것부터 */
export function reminderMessage(items: readonly ReminderItem[], today: string): ReminderMessage {
  const sorted = [...items].sort((a, b) => a.end.localeCompare(b.end));
  const [first] = sorted;
  if (first && sorted.length === 1) return { title: `${leftText(today, first)}: ${first.title}`, body: "눌러서 준비한 것을 확인해 보세요", url: "/my" };
  return {
    title: `챙길 일이 ${sorted.length}개 있어요`,
    body: sorted.slice(0, 4).map((item) => `${leftText(today, item)} · ${item.title}`).join("\n"),
    url: "/my",
  };
}
