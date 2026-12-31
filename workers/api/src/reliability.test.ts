import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { alertOperator } from "./alert.ts";
import { backupFile, BACKUP_TABLES, listBackups, NOT_BACKED_UP, restoreStudents, runBackup } from "./backup.ts";
import { CRONS } from "./crons.ts";
import { groundDate, groundTarget } from "./extract.ts";
import { readClientIp } from "./guard.ts";
import worker, { type Env } from "./index.ts";
import { sendDueReminders } from "./reminders.ts";

/** 백업·되살리기, 오류 메일, 마감 알림: 아무도 보고 있지 않을 때 도는 것들 */

const HERE = join(fileURLToPath(import.meta.url), "..");
const BASE = "https://db.example.test";
const NOW = Date.parse("2026-12-30T19:00:00Z");
const DAY = "2026-12-31";
const [ANN, BEN, GONE] = ["1", "2", "3"].map((n) => `${n.repeat(8)}-1111-4111-8111-111111111111`) as [string, string, string];

/** KV 흉내: 넣고 꺼내고 이름으로 찾는 것만 */
function fakeKv() {
  const items = new Map<string, { value: string; metadata: unknown; ttl: number | undefined }>();
  const kv = {
    get: async (key: string) => items.get(key)?.value ?? null,
    put: async (key: string, value: string | ArrayBuffer, options?: { expirationTtl?: number; metadata?: unknown }) => {
      items.set(key, { value: typeof value === "string" ? value : new TextDecoder().decode(value), metadata: options?.metadata, ttl: options?.expirationTtl });
    },
    list: async ({ prefix }: { prefix: string }) => ({ keys: [...items].filter(([name]) => name.startsWith(prefix)).sort().map(([name, { metadata }]) => ({ name, metadata })) }),
  } as unknown as KVNamespace;
  return { kv, items };
}

type Student = { user_id: string; profile: { gpa: string }; later_column?: string };

/** DB 흉내: 로그인 계정과 학생 정보만 진짜처럼 답하고 다른 표는 비어 있다 */
function fakeDb(accounts: string[], students: Student[], broken = "") {
  const calls: { method: string; url: URL; prefer: string; body: string }[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    calls.push({ method: init?.method ?? "GET", url, prefer: headers.get("prefer") ?? "", body: String(init?.body ?? "") });
    const table = url.pathname.split("/").at(-1) ?? "";
    if (table === broken) return new Response(null, { status: 500 });
    if (table === "users") return Response.json({ users: accounts.map((id) => ({ id, email: "x@example.com" })) }, { headers: { "x-total-count": String(accounts.length) } });
    if (table !== "manager_states") return Response.json([], { headers: { "content-range": "*/0" } });
    if (init?.method === "POST") {
      const overwrite = headers.get("prefer")?.includes("merge");
      const written = (JSON.parse(String(init.body)) as Student[]).filter((row) => {
        const at = students.findIndex((student) => student.user_id === row.user_id);
        if (at >= 0 && !overwrite) return false;
        if (at >= 0) students.splice(at, 1);
        students.push(row);
        return true;
      });
      return Response.json(written.map(({ user_id }) => ({ user_id })), { status: 201 });
    }
    const [limit, offset] = ["limit", "offset"].map((name) => Number(url.searchParams.get(name))) as [number, number];
    return Response.json(students.slice(offset, offset + limit), { headers: { "content-range": `${offset}-${offset}/${students.length}` } });
  }) as typeof fetch;
  return { fetchFn, calls, students };
}

const env = (kv: KVNamespace): Env => ({ SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "service-key", KV: kv });
const student = (user_id: string, gpa: string): Student => ({ user_id, profile: { gpa }, later_column: "나중에 생긴 열" });

test("DB의 모든 표가 백업하는 것과 하지 않는 것 중 하나에 적혀 있다", () => {
  const dir = join(HERE, "../../../supabase/migrations");
  const sql = readdirSync(dir).filter((name) => name.endsWith(".sql")).map((name) => readFileSync(join(dir, name), "utf8")).join("\n");
  const tables = [...sql.matchAll(/create table (?:if not exists )?public\.([a-z_]+)/g)].map((match) => match[1]);
  assert.deepEqual([...tables].sort(), [...Object.keys(BACKUP_TABLES), ...NOT_BACKED_UP].sort());
});

test("하루치를 통째로 복사하고 14일 뒤 저절로 지워지게 한다", async () => {
  const { kv, items } = fakeKv();
  const many = Array.from({ length: 230 }, (_, at) => student(`${String(at).padStart(8, "0")}-1111-4111-8111-111111111111`, "4.0"));
  const { fetchFn } = fakeDb([ANN], many);
  const done = await runBackup(env(kv), fetchFn, NOW);
  assert.equal(done?.day, DAY);
  assert.equal(done?.rows["manager_states"], 230);
  assert.deepEqual([...items.keys()].filter((key) => key.includes("manager_states")), [1, 2, 3].map((page) => `row/${done?.run}/manager_states/${page}`));
  assert.ok([...items.values()].every(({ ttl }) => ttl === 14 * 86_400));

  const file = JSON.parse(await new Response(await backupFile(kv, DAY)).text()) as { tables: Record<string, unknown[][]> };
  assert.equal(file.tables["manager_states"]?.flat().length, 230);
  assert.deepEqual(Object.keys(file.tables).sort(), ["auth_users", ...Object.keys(BACKUP_TABLES)].sort());
  assert.equal(await backupFile(kv, "2026-12-30"), null);
});

test("표 하나라도 읽지 못하면 그날은 백업으로 치지 않는다", async () => {
  const { kv } = fakeKv();
  await assert.rejects(runBackup(env(kv), fakeDb([ANN], [], "schedules").fetchFn, NOW), /schedules 500/);
  assert.deepEqual(await listBackups(kv), []);
  await assert.rejects(runBackup({ SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "k" }, fakeDb([], []).fetchFn, NOW), /KV/);
});

test("되살리기는 사라진 학생만 넣고, 지금 있는 정보와 탈퇴한 사람은 그대로 둔다", async () => {
  const { kv } = fakeKv();
  await runBackup(env(kv), fakeDb([ANN, BEN, GONE], [student(ANN, "3.1"), student(BEN, "3.2"), student(GONE, "3.3")]).fetchFn, NOW);
  // 그 뒤 ANN은 정보를 고쳤고, BEN의 줄은 사고로 사라졌고, GONE은 탈퇴했다
  const now = fakeDb([ANN, BEN], [student(ANN, "4.4")]);
  assert.deepEqual(await restoreStudents(env(kv), DAY, null, now.fetchFn), { restored: 1, left: 2 });
  assert.deepEqual(now.students, [student(ANN, "4.4"), student(BEN, "3.2")]);
});

test("한 학생만 골라 그날 것으로 되돌릴 수 있고, 다른 학생은 바뀌지 않는다", async () => {
  const { kv } = fakeKv();
  await runBackup(env(kv), fakeDb([ANN, BEN], [student(ANN, "3.1"), student(BEN, "3.2")]).fetchFn, NOW);
  const now = fakeDb([ANN, BEN], [student(ANN, ""), student(BEN, "4.0")]);
  assert.deepEqual(await restoreStudents(env(kv), DAY, ANN, now.fetchFn), { restored: 1, left: 0 });
  assert.deepEqual(now.students, [student(BEN, "4.0"), student(ANN, "3.1")]);
  assert.equal(await restoreStudents(env(kv), "2026-01-01", ANN, now.fetchFn), null);
});

test("오류 메일은 종류마다 한 시간에 한 번만 보내고, 메일 주소와 숫자는 가린다", async () => {
  const { kv, items } = fakeKv();
  const mails: { subject: string; text: string }[] = [];
  const fetchFn = (async (_url: unknown, init?: RequestInit) => {
    mails.push(JSON.parse(String(init?.body)) as { subject: string; text: string });
    return Response.json({ id: "mail" });
  }) as typeof fetch;
  const mailEnv = { KV: kv, RESEND_API_KEY: "key", CONTACT_TO: "dev@example.com" };
  const tell = (kind: "server" | "cron" | "data", detail: Record<string, string>) => alertOperator(mailEnv, kind, detail, fetchFn, NOW);
  assert.equal(await tell("server", { 주소: "/api/x", 까닭: "duplicate 202112345 kim@kgu.ac.kr" }), true);
  assert.equal(await tell("server", { 주소: "/api/y", 까닭: "again" }), false);
  assert.equal(await tell("cron", { 이름: "backup", 까닭: "x" }), true);
  assert.equal(await tell("cron", { 이름: "reminders", 까닭: "x" }), true);
  assert.equal(mails.length, 3);
  assert.match(mails[0]?.text ?? "", /12월 31일/);
  assert.doesNotMatch(mails[0]?.text ?? "", /202112345|kim@/);
  assert.ok([...items.values()].every(({ ttl }) => ttl === 3600));
  // 오래된 자료는 고칠 때까지 이어지므로 하루에 한 번만
  assert.equal(await tell("data", { 이름: "한국장학재단 장학금 목록", 기준일: "2026.11.10" }), true);
  assert.match(mails[3]?.text ?? "", /기준일: 2026\.11\.10[\s\S]*하루에 한 번만/);
  assert.equal(items.get("alert/data/한국장학재단 장학금 목록")?.ttl, 86_400);
  // 메일이 안 갔으면 하루를 기다리지 않는다
  const broken = (async () => new Response("no", { status: 500 })) as typeof fetch;
  assert.equal(await alertOperator(mailEnv, "data", { 이름: "다른 자료" }, broken, NOW), false);
  assert.equal(items.get("alert/data/다른 자료")?.ttl, 600);
  // 막아 둘 곳이 없으면 메일이 쏟아질 수 있어 보내지 않는다
  assert.equal(await alertOperator({ RESEND_API_KEY: "key", CONTACT_TO: "dev@example.com" }, "server", {}, fetchFn, NOW), false);
});

const PUSH = { VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" };

test("마감 알림을 보낸 기기는 적어 두고, 꺼진 기기는 지우고, 실패한 기기는 다음 번에 다시 보낸다", async () => {
  const device = (id: string, path: string, items: unknown[] = [{ day: DAY, end: "2027-01-07", title: "국가장학금 2차", event: false }]) => ({
    device_id: id, endpoint: `https://fcm.googleapis.com/${path}`, items, auth: "BTBZMqHH6r4Tts7J_aSIgg",
    p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  });
  const calls: string[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.host === "fcm.googleapis.com") return new Response(null, { status: { "/ok": 201, "/off": 410 }[url.pathname] ?? 500 });
    calls.push(`${init?.method} ${decodeURIComponent(url.pathname + url.search).replace("/rest/v1/", "")} ${String(init?.body ?? "")}`);
    return url.pathname.endsWith("push_due") ? Response.json([device(ANN, "ok"), device(BEN, "off"), device(GONE, "busy"), device("44444444-1111-4111-8111-111111111111", "ok", [{ day: "엉뚱한 값" }])]) : new Response(null, { status: 204 });
  }) as typeof fetch;
  const result = await sendDueReminders({ SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "k", ...PUSH }, fetchFn, NOW);
  assert.deepEqual(result, { sent: 2, gone: 1, failed: 1 });
  assert.deepEqual(calls, [
    `POST rpc/push_due {"p_day":"${DAY}","p_limit":20}`,
    // 보내기 전에 모두 적고, 잠깐 끊긴 기기만 지운다
    `PATCH push_devices?id=in.(${ANN},${BEN},${GONE},44444444-1111-4111-8111-111111111111) {"last_sent_on":"${DAY}"}`,
    `PATCH push_devices?id=in.(${GONE}) {"last_sent_on":null}`,
    `DELETE push_devices?id=in.(${BEN}) `,
  ]);
  assert.equal(await sendDueReminders({ SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "k" }, fetchFn, NOW), null);
});

test("자동 실행 시각은 wrangler.jsonc에 적힌 것과 같고, 시각마다 맡은 일만 한다", async () => {
  const config = readFileSync(join(HERE, "../wrangler.jsonc"), "utf8");
  const written = [...(/"crons":\s*\[([^\]]*)\]/.exec(config)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(written.sort(), Object.values(CRONS).sort());

  const { kv, items } = fakeKv();
  const real = { fetch: globalThis.fetch, log: console.log, error: console.error };
  const logs: string[] = [];
  console.log = console.error = (...parts: unknown[]) => void logs.push(parts.join(" "));
  try {
    globalThis.fetch = fakeDb([ANN], [student(ANN, "3.1")], "schedules").fetchFn;
    await worker.scheduled({ cron: CRONS.backup } as ScheduledController, env(kv));
    assert.deepEqual(logs.length, 1);
    assert.match(logs[0] ?? "", /cron_failed .*backup.*schedules/);
    assert.ok(items.has("alert/cron/backup"), "실패하면 운영자에게 알린다");
    await worker.scheduled({ cron: CRONS.reminders } as ScheduledController, env(kv));
    assert.match(logs[1] ?? "", /cron .*reminders/);
  } finally {
    Object.assign(globalThis, { fetch: real.fetch });
    console.log = real.log;
    console.error = real.error;
  }
});

test("같은 날 다시 백업하다 멈추거나 정보가 지워진 뒤에 눌러도 아침 백업으로 되살릴 수 있다", async () => {
  const { kv } = fakeKv();
  const morning = [student(ANN, "3.1"), student(BEN, "3.2")];
  await runBackup(env(kv), fakeDb([ANN, BEN], morning).fetchFn, NOW);
  await assert.rejects(runBackup(env(kv), fakeDb([ANN, BEN], [student(ANN, "9")], "schedules").fetchFn, NOW + 60_000), /schedules 500/);
  await assert.rejects(runBackup(env(kv), fakeDb([ANN, BEN], []).fetchFn, NOW + 120_000), /kept the earlier backup/);
  const now = fakeDb([ANN, BEN], []);
  assert.deepEqual(await restoreStudents(env(kv), DAY, null, now.fetchFn), { restored: 2, left: 0 });
  assert.deepEqual(now.students, morning);
});

test("보낼 수 없는 기기가 앞을 막지 않고, 적는 일이 실패하면 보내지 않는다", async () => {
  const good = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
  const devices = Array.from({ length: 41 }, (_, at) => ({ id: `${String(at).padStart(8, "0")}-1111-4111-8111-111111111111`, path: at < 20 ? "refuse" : "ok", key: at >= 20 && at < 40 ? "B".repeat(87) : good, sent: null as string | null }));
  let [pushes, broken] = [0, false];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.host === "fcm.googleapis.com") {
      if (url.pathname === "/refuse") return new Response(null, { status: 403 });
      pushes += 1;
      return new Response(null, { status: 201 });
    }
    if (url.pathname.endsWith("push_due")) {
      return Response.json(devices.filter((item) => item.sent !== DAY).slice(0, 20).map((item) => ({ device_id: item.id, endpoint: `https://fcm.googleapis.com/${item.path}`, p256dh: item.key, auth: "BTBZMqHH6r4Tts7J_aSIgg", items: [{ day: DAY, end: "2027-01-07", title: "국가장학금 2차", event: false }] })));
    }
    if (broken) return new Response(null, { status: 503 });
    const ids = decodeURIComponent(url.search);
    for (const item of [...devices]) {
      if (!ids.includes(item.id)) continue;
      if (init?.method === "DELETE") devices.splice(devices.indexOf(item), 1);
      else item.sent = (JSON.parse(String(init?.body)) as { last_sent_on: string | null }).last_sent_on;
    }
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  const run = () => sendDueReminders({ SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "k", ...PUSH }, fetchFn, NOW);
  broken = true;
  await assert.rejects(run());
  assert.equal(pushes, 0);
  broken = false;
  for (let time = 0; time < 5; time += 1) await run();
  assert.equal(pushes, 1, "마흔한 번째 기기가 한 번만 받는다");
  assert.equal(devices.length, 21, "거절당한 기기는 지우지 않고, 열쇠가 망가진 기기만 지운다");
});

test("IPv6는 한 집을 한 사람으로 세고, IPv4는 그대로 센다", () => {
  const ip = (value: string) => readClientIp(new Request("https://a.test", { headers: { "cf-connecting-ip": value } }));
  assert.equal(ip("2001:0db8:0001:0002:aaaa::1"), ip("2001:db8:1:2:ffff:1:2:3"));
  assert.notEqual(ip("2001:db8:1:2::1"), ip("2001:db8:1:3::1"));
  assert.equal(ip("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(ip("203.0.113.7"), "203.0.113.7");
});

test("공지에 흔한 줄여 쓴 날짜와 평점이 근거로 인정된다", () => {
  const source = "신청 기간: 2027. 1. 4.(월) ~ 15.(금) 17:00 / 평점 3.50/4.5 이상";
  assert.equal(groundDate("2027-01-15T17:00:00+09:00", source), "2027-01-15T17:00:00+09:00");
  assert.equal(groundDate("2027-01-16T17:00:00+09:00", source), null);
  assert.equal(groundDate("2027-02-15T17:00:00+09:00", source), null);
  assert.deepEqual(groundTarget({ minGpa: 3.5, gpaScale: "4.5" }, source), { minGpa: 3.5, gpaScale: "4.5" });
  assert.deepEqual(groundTarget({ minGpa: 3 }, source), {});
});
