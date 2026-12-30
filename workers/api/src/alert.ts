import { mask } from "./log.ts";
import { mailOperator, type MailEnv } from "./mail.ts";

/**
 * 문제가 생기면 운영자에게 메일로 알린다. 로그만 쌓이면 아무도 모른다.
 * 같은 종류는 한 시간에 한 번만 보낸다. 오류가 몰리거나 누가 일부러 일으켜도 메일이 쏟아지지 않는다.
 */

export type AlertEnv = MailEnv & { readonly KV?: KVNamespace };

const QUIET_SEC = 3600;
const TITLES = {
  server: "서버에서 오류가 났어요",
  screen: "학생 화면에서 오류가 났어요",
  cron: "자동 실행이 실패했어요",
} as const;

/** 보냈으면 true. 알리다가 실패해도 하던 일을 막지 않는다 */
export async function alertOperator(
  env: AlertEnv,
  kind: keyof typeof TITLES,
  /** 메일에 한 줄씩 적을 것. "이름"이 다르면 따로 센다 */
  detail: Readonly<Record<string, string>>,
  fetchFn: typeof fetch,
  nowMs: number,
): Promise<boolean> {
  if (!env.KV) return false;
  try {
    const key = `alert/${kind}/${detail["이름"] ?? ""}`;
    if (await env.KV.get(key)) return false;
    await env.KV.put(key, "1", { expirationTtl: QUIET_SEC });
    const when = new Date(nowMs).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "long", timeStyle: "short" });
    return await mailOperator(
      env,
      {
        subject: `[대학생zip 경고] ${TITLES[kind]}`,
        text: [
          `${TITLES[kind]}.`,
          "",
          `때: ${when}`,
          ...Object.entries(detail).map(([name, value]) => `${name}: ${mask(value)}`),
          "",
          "──",
          "같은 종류의 오류는 한 시간에 한 번만 알려요. 자세한 기록은 Cloudflare의 kgu-api 로그에 있어요.",
        ].join("\n"),
      },
      fetchFn,
    );
  } catch {
    return false;
  }
}
