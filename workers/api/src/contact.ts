import { inquiryInsertedRowsSchema, resendEmailResponseSchema, type CreateInquiryRequestInput } from "@kgu/shared";

/**
 * 사이트 문의: Supabase(inquiries)에 저장하고, 운영자 메일로 알린다.
 * - 저장은 service_role로만 한다(로그인 없이도 보낼 수 있어서 학생 화면이 직접 쓰지 못한다).
 * - 메일은 Resend로 보낸다. RESEND_API_KEY나 CONTACT_TO가 없으면 저장만 하고 알림은 건너뛴다.
 * - 문의 내용과 답장 메일은 로그에 남기지 않는다(AGENTS.md 5). 실패는 응답의 error 값과 notified 칸으로만 알린다.
 */

export type ContactEnv = {
  readonly SUPABASE_URL?: string;
  readonly SUPABASE_SERVICE_ROLE_KEY?: string;
  readonly RESEND_API_KEY?: string;
  /** 알림 받을 운영자 메일 */
  readonly CONTACT_TO?: string;
  /** 보내는 사람(Resend에서 인증한 주소). 비우면 Resend 기본 주소 */
  readonly CONTACT_FROM?: string;
};

export type ContactResult =
  | { readonly ok: true; readonly id: string; readonly notified: boolean }
  | { readonly ok: false; readonly status: 502 | 503; readonly error: string; readonly message: string };

const TIMEOUT_MS = 8_000;
const RESEND_URL = "https://api.resend.com/emails";
const DEFAULT_FROM = "대학생zip 문의 <onboarding@resend.dev>";


function supabaseBase(env: ContactEnv): { readonly url: string; readonly key: string } | null {
  const raw = env.SUPABASE_URL?.trim();
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!raw || !key) return null;
  try {
    const url = new URL(raw);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return null;
    return { url: url.origin, key };
  } catch {
    return null;
  }
}

/** 메일 제목: 첫 줄 앞부분만(제어문자·줄 구분자 제거) */
export function inquirySubject(message: string): string {
  const firstRaw = message.trim().split(/\r?\n|\u2028|\u2029/)[0] ?? "";
  const first = firstRaw
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `[대학생zip 문의] ${first.length > 40 ? `${first.slice(0, 40)}…` : first}`;
}

export function inquiryText(input: {
  readonly message: string;
  readonly replyEmail: string | null;
  readonly page: string | null;
  readonly signedIn: boolean;
  readonly createdAt: string;
}): string {
  return [
    input.message.trim(),
    "",
    "──",
    `답장 받을 메일: ${input.replyEmail ?? "(안 적음)"}`,
    `보낸 화면: ${input.page ?? "(모름)"}`,
    `로그인: ${input.signedIn ? "함" : "안 함"}`,
    `받은 시각: ${input.createdAt}`,
  ].join("\n");
}

async function notify(
  env: ContactEnv,
  input: { readonly message: string; readonly replyEmail: string | null; readonly page: string | null; readonly signedIn: boolean },
  createdAt: string,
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
        ...(input.replyEmail ? { reply_to: input.replyEmail } : {}),
        subject: inquirySubject(input.message),
        text: inquiryText({ ...input, createdAt }),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return false;
    return resendEmailResponseSchema.safeParse(await res.json().catch(() => null)).success;
  } catch {
    return false;
  }
}

/** 문의를 저장하고 메일로 알린다. 알림이 실패해도 저장이 됐으면 성공으로 본다(나중에 표에서 볼 수 있다). */
export async function createInquiry(
  env: ContactEnv,
  userId: string | null,
  input: CreateInquiryRequestInput,
  fetchFn: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<ContactResult> {
  const base = supabaseBase(env);
  if (!base) {
    return { ok: false, status: 503, error: "not_configured", message: "지금은 문의를 받을 수 없어요. 잠시 뒤 다시 시도해 주세요." };
  }
  const replyEmail = input.replyEmail?.trim() ? input.replyEmail.trim() : null;
  const page = input.page?.trim() ? input.page.trim().slice(0, 200) : null;
  const createdAt = new Date(nowMs).toISOString();
  let id: string;
  try {
    const res = await fetchFn(`${base.url}/rest/v1/inquiries?select=id`, {
      method: "POST",
      headers: {
        apikey: base.key,
        authorization: `Bearer ${base.key}`,
        "content-type": "application/json",
        prefer: "return=representation",
      },
      body: JSON.stringify({ user_id: userId, message: input.message.trim(), reply_email: replyEmail, page }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      return { ok: false, status: 502, error: "store_unavailable", message: "문의를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요." };
    }
    const rows = inquiryInsertedRowsSchema.safeParse(await res.json().catch(() => null));
    if (!rows.success) {
      return { ok: false, status: 502, error: "store_unavailable", message: "문의를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요." };
    }
    id = rows.data[0]?.id ?? "";
  } catch {
    return { ok: false, status: 502, error: "store_unavailable", message: "문의를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요." };
  }

  const notified = await notify(env, { message: input.message, replyEmail, page, signedIn: userId !== null }, createdAt, fetchFn);
  if (notified) {
    // 알림이 간 것을 표에 남긴다(실패해도 문의는 이미 저장됐다)
    await fetchFn(`${base.url}/rest/v1/inquiries?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { apikey: base.key, authorization: `Bearer ${base.key}`, "content-type": "application/json" },
      body: JSON.stringify({ notified: true }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);
  }
  return { ok: true, id, notified };
}
