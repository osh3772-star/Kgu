import { resendEmailResponseSchema } from "@kgu/shared";

/** 운영자에게 메일을 보낸다(Resend). 키나 받을 주소가 없으면 보내지 않는다. 학생에게는 보내지 않는다. */

export type MailEnv = {
  readonly RESEND_API_KEY?: string;
  /** 알림 받을 운영자 메일 */
  readonly CONTACT_TO?: string;
  /** 보내는 사람(Resend에서 인증한 주소). 비우면 Resend 기본 주소 */
  readonly CONTACT_FROM?: string;
};

const TIMEOUT_MS = 8_000;
const RESEND_URL = "https://api.resend.com/emails";
const DEFAULT_FROM = "대학생zip 문의 <onboarding@resend.dev>";

export async function mailOperator(
  env: MailEnv,
  mail: { readonly subject: string; readonly text: string; readonly replyTo?: string | null },
  fetchFn: typeof fetch,
): Promise<boolean> {
  const apiKey = env.RESEND_API_KEY?.trim();
  const to = env.CONTACT_TO?.trim();
  if (!apiKey || !to) return false;
  try {
    const res = await fetchFn(RESEND_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: env.CONTACT_FROM?.trim() || DEFAULT_FROM,
        to: [to],
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
        subject: mail.subject,
        text: mail.text,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return false;
    return resendEmailResponseSchema.safeParse(await res.json().catch(() => null)).success;
  } catch {
    return false;
  }
}
