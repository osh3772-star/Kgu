import {
  chatFlagRowsSchema,
  groupChatFlags,
  idRowsSchema,
  type ChatFlagAction,
  type ChatFlagItem,
  type ChatFlagRequest,
} from "@kgu/shared";

import { notConfigured, unavailable, UUID_PATTERN, type OpsResult } from "./admin-ops.ts";
import { readSupabaseRestConfig, type StoreEnv } from "./store.ts";

/**
 * 챗봇 답의 "틀렸어요"(chat_flags). 학생은 넣기만 하고, 읽고 처리하는 것은 총괄만 한다.
 * 질문과 누른 사람은 받지도 적지도 않는다. 접속 주소는 한꺼번에 많이 누르는 것을 막는 데만 쓰고 남기지 않는다.
 */

const TIMEOUT_MS = 8_000;
/** 글까지 같이 읽는다. 더 늘리면 서버가 요청 하나에 쓸 수 있는 계산 시간(10ms)을 넘긴다 */
const LIST_MAX = 200;
const COLUMNS =
  "block_id,answer_id,ask,reason,written,created_at,wiki_blocks(heading,body_md,status,wiki_docs(title),wiki_block_sources(ord,source_docs(title,url)))";

type Init = { readonly method?: "POST" | "PATCH"; readonly body?: unknown; readonly prefer?: string };

/** 연결하지 못했으면 null */
async function call(env: StoreEnv, path: string, fetchFn: typeof fetch, { method, body, prefer }: Init = {}): Promise<Response | null> {
  const rest = readSupabaseRestConfig(env);
  if (!rest) return null;
  return fetchFn(`${rest.baseUrl}/rest/v1/${path}`, {
    method: method ?? "GET",
    headers: {
      apikey: rest.serviceKey,
      authorization: `Bearer ${rest.serviceKey}`,
      accept: "application/json",
      ...(body ? { "content-type": "application/json" } : {}),
      ...(prefer ? { prefer } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null);
}

export async function createChatFlag(env: StoreEnv, input: ChatFlagRequest, fetchFn: typeof fetch = fetch): Promise<OpsResult<null>> {
  if (!readSupabaseRestConfig(env)) return notConfigured();
  const { blocks, answer, ask, reason, written = false } = input;
  const rows = blocks ? [...new Set(blocks)].map((block_id) => ({ block_id, reason, written })) : [{ answer_id: answer, ask: ask ?? null, reason, written }];
  const response = await call(env, "chat_flags", fetchFn, { method: "POST", body: rows, prefer: "return=minimal" });
  if (response?.ok) return { ok: true, value: null };
  // 그사이 지워진 글이다. 다시 눌러도 같다
  if (response?.status === 409) return { ok: false, status: 404, error: "not_found", message: "이미 바뀐 안내예요." };
  return unavailable();
}

/** 아직 처리하지 않은 것을 안내마다 묶어서 */
export async function listChatFlags(env: StoreEnv, fetchFn: typeof fetch = fetch): Promise<OpsResult<ChatFlagItem[]>> {
  if (!readSupabaseRestConfig(env)) return notConfigured();
  const response = await call(env, `chat_flags?select=${COLUMNS}&status=eq.new&order=created_at.desc&limit=${LIST_MAX}`, fetchFn);
  const rows = response?.ok ? chatFlagRowsSchema.safeParse(await response.json().catch(() => null)) : null;
  return rows?.success ? { ok: true, value: groupChatFlags(rows.data) } : unavailable();
}

/** 처리하지 않은 것이 몇 개인지. 읽지 못하면 null */
export async function countChatFlags(env: StoreEnv, fetchFn: typeof fetch = fetch): Promise<number | null> {
  const response = await call(env, "chat_flags?select=id&status=eq.new&limit=1", fetchFn, { prefer: "count=exact" });
  const total = Number(response?.ok ? response.headers.get("content-range")?.split("/")[1] : Number.NaN);
  return Number.isInteger(total) ? total : null;
}

/** 확인했다고 닫거나, 글을 학생에게 숨기거나 다시 보인다. 숨겨도 총괄이 닫을 때까지 목록에 남는다 */
export async function actOnChatFlag(env: StoreEnv, target: string, action: ChatFlagAction, fetchFn: typeof fetch = fetch, nowMs: number = Date.now()): Promise<OpsResult<null>> {
  if (!readSupabaseRestConfig(env)) return notConfigured();
  const notFound = { ok: false, status: 404, error: "not_found", message: "이미 처리했거나 바뀐 안내예요." } as const;
  const isBlock = UUID_PATTERN.test(target);
  if (action !== "close" && !isBlock) return { ok: false, status: 400, error: "invalid_request", message: "글이 있는 안내만 숨길 수 있어요." };
  const change =
    action === "close"
      ? { path: `chat_flags?${isBlock ? "block_id" : "answer_id"}=eq.${encodeURIComponent(target)}&status=eq.new&select=id`, body: { status: "closed" } }
      : action === "hide"
        ? { path: `wiki_blocks?id=eq.${target}&status=eq.verified&select=id`, body: { status: "hidden" } }
        : { path: `wiki_blocks?id=eq.${target}&status=eq.hidden&select=id`, body: { status: "verified", verified_at: new Date(nowMs).toISOString() } };
  const response = await call(env, change.path, fetchFn, { method: "PATCH", body: change.body, prefer: "return=representation" });
  const rows = response?.ok ? idRowsSchema.safeParse(await response.json().catch(() => null)) : null;
  if (!rows?.success) return unavailable();
  return rows.data.length > 0 ? { ok: true, value: null } : notFound;
}
