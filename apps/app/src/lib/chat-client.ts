import { chatReplySchema, maskPersonal, type ChatChoice, type ChatFlagRequest, type ChatReply } from "@kgu/shared";

/**
 * 낱말로 못 알아들은 질문만 서버(POST /api/chat)에 묻는다. 학생이 동의한 뒤에만 부른다.
 * 질문 글과 공개된 이름 목록만 보내고, 내 정보는 보내지 않는다. 전화번호·메일·학번처럼 생긴 것은 여기서 먼저 지운다.
 */

/** 데이터에서 고르기만 하면 1초 안에, 위키 글로 답을 쓰면 보통 2초에 끝난다. 이보다 늦으면 고장으로 보고 질문 단추를 다시 보여 준다 */
const TIMEOUT_MS = 20_000;
const FLAG_TIMEOUT_MS = 10_000;

export type ChatResult =
  | { readonly ok: true; readonly reply: ChatReply }
  | { readonly ok: false; readonly limited: boolean; readonly message: string };

const FAILED: ChatResult = { ok: false, limited: false, message: "" };

export async function requestChat(
  input: { readonly question: string; readonly choices: readonly ChatChoice[]; readonly drafts: boolean },
  baseUrl: string | undefined,
  userJwt: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ChatResult> {
  const base = baseUrl?.trim().replace(/\/+$/, "");
  if (!base) return FAILED;
  try {
    const response = await fetchImpl(`${base}/api/chat`, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json", ...(userJwt ? { authorization: `Bearer ${userJwt}` } : {}) },
      body: JSON.stringify({ question: maskPersonal(input.question), choices: input.choices, google: true, ...(input.drafts ? { drafts: true } : {}) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const raw: unknown = await response.json().catch(() => null);
    if (response.ok) {
      const reply = chatReplySchema.safeParse(raw);
      return reply.success ? { ok: true, reply: reply.data } : FAILED;
    }
    const message = typeof raw === "object" && raw !== null && "message" in raw && typeof raw.message === "string" ? raw.message : "";
    return { ok: false, limited: response.status === 429, message };
  } catch {
    return FAILED;
  }
}

/** 답이 틀렸다고 알린다. 어떤 안내였는지와 고른 까닭만 보내고, 질문과 로그인 정보는 보내지 않는다. 보냈으면 true */
export async function sendChatFlag(flag: ChatFlagRequest, baseUrl: string | undefined, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const base = baseUrl?.trim().replace(/\/+$/, "");
  if (!base) return false;
  try {
    const response = await fetchImpl(`${base}/api/chat/flag`, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify(flag),
      signal: AbortSignal.timeout(FLAG_TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}

// ── 동의 ─────────────────────────────────────────────────────────────────────

/** v2부터 구글로도 보낸다(요청의 google 표시). 보내는 곳이 달라져 전에 받은 동의는 쓰지 않고 다시 묻는다 */
const OLD_CONSENT_KEY = "kgu-chat-ai-v1";
/** "AI에 보내도 된다"고 한 것. 이 브라우저에만 적고, 내 정보를 모두 지울 때 같이 지운다 */
const CONSENT_KEY = "kgu-chat-ai-v2";

export function readChatConsent(): boolean {
  try {
    return globalThis.localStorage?.getItem(CONSENT_KEY) === "yes";
  } catch {
    return false;
  }
}

export function writeChatConsent(agreed: boolean): void {
  try {
    if (agreed) globalThis.localStorage?.setItem(CONSENT_KEY, "yes");
    else globalThis.localStorage?.removeItem(CONSENT_KEY);
    globalThis.localStorage?.removeItem(OLD_CONSENT_KEY);
  } catch {
    // 저장할 수 없는 브라우저에서는 창을 닫을 때까지만 기억한다
  }
}
