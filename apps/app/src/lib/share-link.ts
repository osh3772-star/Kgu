import { SITE_ORIGIN } from "../content/zip.ts";
import { untilText, withDate } from "./campus.ts";
import { daysUntil, type Scholarship } from "./manager-engine.ts";
import { screenText } from "./sentences.ts";

export type ShareLink = { readonly title: string; readonly text: string; readonly url: string };

/**
 * 친구에게 보낼 글과 주소. 주소를 열면 그 장학금 창이 바로 뜬다. 웹과 앱이 같이 쓴다.
 * 내 구간이나 맞는 조건은 넣지 않는다. 보내는 사람의 형편이 드러난다. 직접 추가한 장학금은 친구 화면에 없으니 null이다.
 */
export function shareLinkOf(item: Scholarship, nowMs: number): ShareLink | null {
  if (item.custom) return null;
  const left = daysUntil(item.deadline, nowMs, item.deadlineTime);
  const when = item.deadline && left !== null && left >= 0 ? withDate(item.deadline, untilText(`${item.deadline}T${item.deadlineTime ?? "23:59"}:00+09:00`)) : null;
  const title = screenText(item.name);
  return { title, text: [title, when].filter(Boolean).join("\n"), url: `${SITE_ORIGIN}/recommend?open=${encodeURIComponent(item.id)}` };
}
