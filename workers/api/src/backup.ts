import { authUserPageSchema, backupInfoSchema, studentRowsSchema, type BackupDay, type RestoreResult } from "@kgu/shared";

import { kstDateStr } from "./ai-budget.ts";
import { readSupabaseRestConfig, type StoreEnv } from "./store.ts";

/**
 * 매일 새벽 DB의 표를 Cloudflare KV에 복사해 둔다. Supabase 무료 요금제에는 자동 백업이 없다.
 * - 읽은 글자를 그대로 넣는다. 다시 쓰지 않으니 나중에 생긴 열도 빠지지 않는다.
 * - 열쇠는 `row/<날짜와 시각>/<표>/<쪽>`이고, 모두 넣은 뒤에만 `day/<날짜>`를 적는다. 이것이 있는 날만 온전한 백업이다.
 * - 같은 날 다시 하면 새 자리에 담는다. 도중에 멈춰도 아침에 한 백업은 그대로다. 학생 정보가 반보다 줄었으면 바꾸지 않는다.
 * - 14일이 지나면 KV가 저절로 지운다. 탈퇴한 사람의 정보도 그때 사라진다(처리방침 8번).
 * - 서류함 파일은 넣지 않는다. 민감한 서류를 한 벌 더 두지 않으려는 것이고, 원본은 학생이 갖고 있다.
 */

export type BackupEnv = StoreEnv & { readonly KV?: KVNamespace };

const KEEP_SEC = 14 * 86_400;
const TIMEOUT_MS = 15_000;
/** 한 줄이 1MB까지 커질 수 있고 KV 값은 25MB까지다 */
const ROWS_PER_PAGE = 100;
const USERS_PER_PAGE = 1000;

/** 복사할 표와 줄을 세우는 열. 새 표를 만들면 여기나 NOT_BACKED_UP에 적는다(시험이 확인한다) */
export const BACKUP_TABLES: Readonly<Record<string, string>> = {
  manager_states: "user_id",
  vault_files: "user_id,id",
  profiles: "user_id",
  interests: "id",
  notifications: "id",
  graduation_checks: "id",
  graduation_requirements: "id",
  admins: "user_id",
  sources: "id",
  notices: "id",
  scholarship_rules: "id",
  schedules: "id",
  schedule_reports: "id",
  job_postings: "id",
  inquiries: "id",
  chat_flags: "id",
  source_docs: "id",
  wiki_docs: "id",
  wiki_blocks: "id",
  wiki_block_sources: "block_id,source_id",
  wiki_notes: "id",
};

/** 잃어도 저절로 다시 채워지는 표. 알림 목록과 기기는 학생이 다시 들어오면 적힌다 */
export const NOT_BACKED_UP: readonly string[] = ["youth_policies", "ai_daily_usage", "push_devices", "push_reminders"];

/** 로그인 계정. 학생 정보가 누구 것인지 이어 주므로 같이 둔다 */
const USERS = "auth_users";

type Rest = { readonly baseUrl: string; readonly serviceKey: string };
type Source = { readonly name: string; readonly size: number; readonly path: (page: number) => string; readonly countHeader: string };

const SOURCES: readonly Source[] = [
  { name: USERS, size: USERS_PER_PAGE, path: (page) => `/auth/v1/admin/users?page=${page}&per_page=${USERS_PER_PAGE}`, countHeader: "x-total-count" },
  ...Object.entries(BACKUP_TABLES).map(([name, order]) => ({
    name,
    size: ROWS_PER_PAGE,
    path: (page: number) => `/rest/v1/${name}?select=*&order=${order}&limit=${ROWS_PER_PAGE}&offset=${(page - 1) * ROWS_PER_PAGE}`,
    countHeader: "content-range",
  })),
];

function serviceHeaders(rest: Rest): Record<string, string> {
  return { apikey: rest.serviceKey, authorization: `Bearer ${rest.serviceKey}`, accept: "application/json" };
}

/** 한 표를 끝까지 쪽마다 읽는다. 전체 줄 수를 모르면 빠뜨린 것을 알 수 없으니 멈춘다 */
async function* readPages(rest: Rest, source: Source, fetchFn: typeof fetch): AsyncGenerator<{ readonly page: number; readonly total: number; readonly body: ArrayBuffer }> {
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    const response = await fetchFn(rest.baseUrl + source.path(page), {
      headers: { ...serviceHeaders(rest), prefer: "count=exact" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`${source.name} ${response.status}`);
    const count = response.headers.get(source.countHeader)?.split("/").at(-1) ?? "";
    if (!/^\d+$/.test(count)) throw new Error(`${source.name} row count missing`);
    const total = Number(count);
    pages = Math.ceil(total / source.size);
    yield { page, total, body: await response.arrayBuffer() };
  }
}

/** 오늘 백업을 만든다. 하나라도 읽지 못하면 던진다. 저장소가 없는 환경(로컬)에서는 null */
export async function runBackup(env: BackupEnv, fetchFn: typeof fetch, nowMs: number): Promise<BackupDay | null> {
  const rest = readSupabaseRestConfig(env);
  if (!rest) return null;
  if (!env.KV) throw new Error("KV is not connected");
  const day = kstDateStr(nowMs);
  const run = `${day}T${new Date(nowMs).toISOString().slice(11, 19).replaceAll(":", "")}`;
  const rows: Record<string, number> = {};
  for (const source of SOURCES) {
    for await (const { page, total, body } of readPages(rest, source, fetchFn)) {
      rows[source.name] = total;
      await env.KV.put(`row/${run}/${source.name}/${page}`, body, { expirationTtl: KEEP_SEC });
    }
  }
  // 정보가 지워진 뒤에 "지금 백업"을 누르면, 되살릴 수 있는 아침 백업을 빈 것으로 바꾸게 된다
  const before = (await findBackup(env.KV, day))?.rows["manager_states"] ?? 0;
  if ((rows["manager_states"] ?? 0) * 2 < before) throw new Error(`manager_states dropped from ${before} to ${rows["manager_states"] ?? 0}; kept the earlier backup`);
  const info = { at: new Date(nowMs).toISOString(), rows, run };
  await env.KV.put(`day/${day}`, JSON.stringify(info), { expirationTtl: KEEP_SEC, metadata: info });
  return { day, ...info };
}

/** 되살릴 수 있는 날. 가까운 날부터 */
export async function listBackups(kv: KVNamespace): Promise<BackupDay[]> {
  const { keys } = await kv.list({ prefix: "day/" });
  return keys
    .flatMap(({ name, metadata }) => {
      const info = backupInfoSchema.safeParse(metadata);
      return info.success ? [{ day: name.slice("day/".length), ...info.data }] : [];
    })
    .reverse();
}

async function* savedPages(kv: KVNamespace, { day, run = day, rows }: BackupDay, name: string): AsyncGenerator<string> {
  const size = name === USERS ? USERS_PER_PAGE : ROWS_PER_PAGE;
  for (let page = 1; page <= Math.max(1, Math.ceil((rows[name] ?? 0) / size)); page += 1) {
    const text = await kv.get(`row/${run}/${name}/${page}`);
    if (text === null) throw new Error(`backup ${day} ${name}/${page} is missing`);
    yield text;
  }
}

async function findBackup(kv: KVNamespace, day: string): Promise<BackupDay | null> {
  const info = backupInfoSchema.safeParse(JSON.parse((await kv.get(`day/${day}`)) ?? "null"));
  return info.success ? { day, ...info.data } : null;
}

/** 하루치를 파일 하나로 내보낸다. 표마다 쪽 배열이 들어 있다. 한꺼번에 메모리에 올리지 않고 흘려보낸다 */
export async function backupFile(kv: KVNamespace, day: string): Promise<ReadableStream<Uint8Array> | null> {
  const backup = await findBackup(kv, day);
  if (!backup) return null;
  async function* text(info: BackupDay): AsyncGenerator<string> {
    yield `{"day":${JSON.stringify(info.day)},"at":${JSON.stringify(info.at)},"tables":{`;
    let first = true;
    for (const name of Object.keys(info.rows)) {
      yield `${first ? "" : ","}${JSON.stringify(name)}:[`;
      first = false;
      let page = 0;
      for await (const body of savedPages(kv, info, name)) yield (page++ === 0 ? "" : ",") + body;
      yield "]";
    }
    yield "}}";
  }
  const parts = text(backup);
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    pull: async (controller) => {
      const { value, done } = await parts.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
  });
}

/**
 * 학생 정보(manager_states)를 그날 것으로 되살린다.
 * - 보통은 사라진 줄만 넣는다. 지금 있는 정보는 건드리지 않고, 탈퇴한 사람의 것은 되살리지 않는다.
 * - userId를 주면 그 학생 한 명만 그날 것으로 바꾼다. 지금 정보를 덮는다.
 */
export async function restoreStudents(env: BackupEnv, day: string, userId: string | null, fetchFn: typeof fetch): Promise<RestoreResult | null> {
  const rest = readSupabaseRestConfig(env);
  const backup = env.KV && rest ? await findBackup(env.KV, day) : null;
  if (!env.KV || !rest || !backup) return null;

  const accounts = new Set<string>();
  for await (const { body } of readPages(rest, SOURCES[0] as Source, fetchFn)) {
    authUserPageSchema.parse(JSON.parse(new TextDecoder().decode(body))).users.forEach((user) => accounts.add(user.id));
  }

  let restored = 0;
  let left = 0;
  for await (const text of savedPages(env.KV, backup, "manager_states")) {
    const saved = studentRowsSchema.parse(JSON.parse(text)).filter((row) => userId === null || row.user_id === userId);
    const rows = saved.filter((row) => accounts.has(row.user_id));
    left += saved.length - rows.length;
    if (rows.length === 0) continue;
    const response = await fetchFn(`${rest.baseUrl}/rest/v1/manager_states?on_conflict=user_id&select=user_id`, {
      method: "POST",
      headers: {
        ...serviceHeaders(rest),
        "content-type": "application/json",
        prefer: `resolution=${userId === null ? "ignore" : "merge"}-duplicates,return=representation`,
      },
      body: JSON.stringify(rows),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`restore ${response.status}`);
    const written = studentRowsSchema.parse(await response.json()).length;
    restored += written;
    left += rows.length - written;
  }
  return { restored, left };
}
