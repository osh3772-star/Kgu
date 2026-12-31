import type { Overview } from "~/lib/build-overview.ts";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;
const KST_MS = 9 * 3_600_000;
const DAY_MS = 86_400_000;

export const dayOf = (ms: number): string => new Date(ms + KST_MS).toISOString().slice(0, 10);
export const weekdayOf = (day: string): string => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? "";
export const nextDays = (nowMs: number, count: number): string[] => Array.from({ length: count }, (_, at) => dayOf(nowMs + at * DAY_MS));

export function dayTitle(day: string): string {
  const [, month, date] = day.split("-").map(Number);
  return `${month}월 ${date}일 (${weekdayOf(day)})`;
}

/** 알림이 울리는 때를 말로: 오늘 아침 9시, 내일 낮 4시, 1월 4일 아침 9시 */
export function whenText(at: number, nowMs: number): string {
  const day = dayOf(at);
  const [, month, date] = day.split("-").map(Number);
  const hour = new Date(at + KST_MS).getUTCHours();
  const part = hour < 11 ? `아침 ${hour}시` : hour < 18 ? `낮 ${hour > 12 ? hour - 12 : hour}시` : `저녁 ${hour - 12}시`;
  const near = day === dayOf(nowMs) ? "오늘" : day === dayOf(nowMs + DAY_MS) ? "내일" : `${month}월 ${date}일`;
  return `${near} ${part}`;
}

/** 앱 아이콘과 탭에 띄울 숫자: 7일 안에 끝나는 할 일. 아직 시작하지 않은 학생에게는 띄우지 않는다 */
export const hotCount = ({ started, todos }: Pick<Overview, "started" | "todos">): number => (started ? todos.now.filter((todo) => todo.hot).length : 0);
