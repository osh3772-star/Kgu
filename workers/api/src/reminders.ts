import { pushDueRowsSchema, reminderMessage } from "@kgu/shared";

import { kstDateStr } from "./ai-budget.ts";
import { readSupabaseRestConfig, type StoreEnv } from "./store.ts";
import { pushSender, type PushResult } from "./web-push.ts";

/**
 * 마감 알림을 켠 기기에 오늘 알릴 마감을 보낸다.
 * 무엇을 언제 알릴지는 학생 화면이 정해 push_reminders에 적어 둔다. 화면의 "마감 임박"과 같은 계산을 쓰므로 말이 갈리지 않는다.
 * 여기서는 오늘 것을 골라 보내기만 한다. 보내기 전에 오늘 날짜를 먼저 적는다. 보낸 뒤에 적으면, 적기가 실패할 때 5분마다 같은 알림이 간다.
 */

export type ReminderEnv = StoreEnv & {
  /** 웹 알림 서명 열쇠. 공개 열쇠는 비밀이 아니라 wrangler.jsonc에 적고, 개인 열쇠는 wrangler secret으로만 넣는다 */
  readonly VAPID_PUBLIC_KEY?: string;
  readonly VAPID_PRIVATE_KEY?: string;
};

export type ReminderResult = { readonly sent: number; readonly gone: number; readonly failed: number };

/** 무료 요금제는 한 번에 바깥 요청 50개까지다. 암호화에 드는 시간도 짧게 둔다 */
const DEVICES_PER_RUN = 20;
const TIMEOUT_MS = 8_000;
/** 알림 서버가 문제를 알릴 때 볼 연락처. 운영자 메일을 알림마다 내보내지 않으려고 문의 화면을 적는다 */
const CONTACT = "https://kgu-calendar.pages.dev/contact";

export async function sendDueReminders(env: ReminderEnv, fetchFn: typeof fetch, nowMs: number): Promise<ReminderResult | null> {
  const rest = readSupabaseRestConfig(env);
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!rest || !publicKey || !privateKey) return null;

  const today = kstDateStr(nowMs);
  const db = async (method: "POST" | "PATCH" | "DELETE", path: string, body?: object): Promise<Response> => {
    const response = await fetchFn(`${rest.baseUrl}/rest/v1/${path}`, {
      method,
      headers: { apikey: rest.serviceKey, authorization: `Bearer ${rest.serviceKey}`, "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`${path.split("?")[0]} ${response.status}`);
    return response;
  };

  const due = pushDueRowsSchema.parse(await (await db("POST", "rpc/push_due", { p_day: today, p_limit: DEVICES_PER_RUN })).json());
  if (due.length === 0) return { sent: 0, gone: 0, failed: 0 };
  const mark = (ids: readonly string[], day: string | null): Promise<Response> => db("PATCH", `push_devices?id=in.(${ids.join(",")})`, { last_sent_on: day });
  await mark(due.map((row) => row.device_id), today);
  const send = pushSender({ publicKey, privateKey }, CONTACT, fetchFn, nowMs);
  const results = await Promise.all(
    due.map(async (row) => ({
      id: row.device_id,
      // 알릴 것을 읽을 수 없으면 보낸 것으로 친다. 그대로 두면 5분마다 다시 골라져 다른 사람 차례를 막는다
      result: row.items.length > 0 ? await send(row, JSON.stringify(reminderMessage(row.items, today))) : "sent",
    })),
  );
  const idsOf = (wanted: PushResult): string[] => results.filter(({ result }) => result === wanted).map(({ id }) => id);

  const sent = idsOf("sent");
  const gone = idsOf("gone");
  const failed = idsOf("failed");
  // 잠깐 끊겨 실패한 기기만 적은 것을 지워 다음 번(5분 뒤)에 다시 보낸다
  if (failed.length > 0) await mark(failed, null);
  if (gone.length > 0) await db("DELETE", `push_devices?id=in.(${gone.join(",")})`);
  return { sent: sent.length, gone: gone.length, failed: failed.length + idsOf("refused").length };
}
