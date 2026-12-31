import assert from "node:assert/strict";
import { test } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  DEFAULT_CATEGORIES,
  DEFAULT_STATE,
  parseManagerState,
  type ManagerState,
  type VaultFileMeta,
} from "../src/lib/manager-engine.ts";
import {
  isRemoteFileId,
  loadRemoteState,
  metaToRow,
  RemoteStoreError,
  remoteFileStore,
  rowToMeta,
  rowToState,
  saveRemoteState,
  stateToRow,
  storagePath,
  VAULT_BUCKET,
} from "../src/lib/vault-remote.ts";

import { bucketType, isUnsafeFile } from "../src/lib/vault-store.ts";

const USER = "11111111-2222-3333-4444-555555555555";

const meta: VaultFileMeta = {
  id: "fmabc123def456ghi",
  name: "성적증명서.pdf",
  size: 2048,
  type: "application/pdf",
  cat: "transcript",
  docType: "성적증명서",
  issued: "2026-12-01",
  added: Date.parse("2026-12-19T03:00:00.000Z"),
  certName: "",
  sample: false,
};

// ── 가짜 Supabase 클라이언트: 부른 순서와 인자를 기록하고 정해 둔 답을 돌려준다 ──────────

type Call = { readonly op: string; readonly args: readonly unknown[] };
type Answer = { data: unknown; error: { message: string; code?: string } | null };

function fakeClient(answers: Partial<Record<string, Answer>> = {}) {
  const calls: Call[] = [];
  const answer = (key: string): Answer => answers[key] ?? { data: null, error: null };

  const query = (table: string) => {
    let last = "";
    const builder = {
      select: (...args: unknown[]) => {
        calls.push({ op: `${table}.select`, args });
        last = `${table}.select`;
        return builder;
      },
      order: (...args: unknown[]) => {
        calls.push({ op: `${table}.order`, args });
        return builder;
      },
      insert: (...args: unknown[]) => {
        calls.push({ op: `${table}.insert`, args });
        last = `${table}.insert`;
        return builder;
      },
      upsert: (...args: unknown[]) => {
        calls.push({ op: `${table}.upsert`, args });
        last = `${table}.upsert`;
        return builder;
      },
      update: (...args: unknown[]) => {
        calls.push({ op: `${table}.update`, args });
        last = `${table}.update`;
        return builder;
      },
      delete: (...args: unknown[]) => {
        calls.push({ op: `${table}.delete`, args });
        last = `${table}.delete`;
        return builder;
      },
      eq: (...args: unknown[]) => {
        calls.push({ op: `${table}.eq`, args });
        return builder;
      },
      maybeSingle: () => Promise.resolve(answer(`${table}.maybeSingle`)),
      then: (resolve: (value: Answer) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(answer(last)).then(resolve, reject),
    };
    return builder;
  };

  const bucket = (name: string) => ({
    upload: (...args: unknown[]) => {
      calls.push({ op: `${name}.upload`, args });
      return Promise.resolve(answer(`${name}.upload`));
    },
    download: (...args: unknown[]) => {
      calls.push({ op: `${name}.download`, args });
      return Promise.resolve(answer(`${name}.download`));
    },
    remove: (...args: unknown[]) => {
      calls.push({ op: `${name}.remove`, args });
      return Promise.resolve(answer(`${name}.remove`));
    },
  });

  const client = { from: query, storage: { from: bucket } } as unknown as SupabaseClient;
  return { client, calls };
}

// ── 변환 ─────────────────────────────────────────────────────────────────────

test("파일 정보는 DB 줄로 바꿨다가 그대로 되돌아온다", () => {
  const row = metaToRow(meta, USER);
  assert.equal(row.user_id, USER);
  assert.equal(row.storage_path, `${USER}/${meta.id}`);
  assert.equal(row.mime_type, "application/pdf");
  assert.equal(row.category, "transcript");
  assert.equal(row.issued_on, "2026-12-01");
  assert.equal(row.added_at, "2026-12-19T03:00:00.000Z");
  assert.deepEqual(rowToMeta(row), meta);
});

test("발급일이 없으면 null로 저장하고, 읽을 때 빈 값이 된다", () => {
  const row = metaToRow({ ...meta, issued: "" }, USER);
  assert.equal(row.issued_on, null);
  assert.equal(rowToMeta(row)?.issued, "");
});

test("형식이 틀린 DB 줄은 버린다", () => {
  assert.equal(rowToMeta(null), null);
  assert.equal(rowToMeta({ id: "", name: "a" }), null);
  assert.equal(rowToMeta({ id: "f1", name: "   " }), null);
  // bigint가 문자열로 와도 숫자로 읽는다
  assert.equal(rowToMeta({ id: "f1", name: "a.pdf", size: "512" })?.size, 512);
});

test("파일 이름표는 Storage 경로에 쓸 수 있는 글자만 허용한다", () => {
  assert.equal(isRemoteFileId(meta.id), true);
  assert.equal(isRemoteFileId("f_1-A"), true);
  assert.equal(isRemoteFileId("../other-user/f1"), false);
  assert.equal(isRemoteFileId("f/1"), false);
  assert.equal(isRemoteFileId(""), false);
  assert.equal(isRemoteFileId("x".repeat(65)), false);
  assert.equal(storagePath(USER, "f1"), `${USER}/f1`);
});

test("상태는 직접 만든 카테고리만 저장하고, 읽으면 기본 카테고리를 다시 붙인다", () => {
  const state: ManagerState = parseManagerState({
    profile: { major: "컴퓨터공학부", year: "3", gpa: "3.8" },
    cats: [...DEFAULT_CATEGORIES, { id: "u_award", name: "수상" }],
    custom: [],
    prepared: [],
  });
  const row = stateToRow(state, USER);
  assert.deepEqual(row.categories, [{ id: "u_award", name: "수상" }]);
  const back = rowToState(JSON.parse(JSON.stringify(row)));
  assert.deepEqual(back, state);
});

test("받은 장학금 목록도 저장하고 다시 읽는다", () => {
  const state: ManagerState = parseManagerState({ received: ["nat1", "mj1"] });
  const row = stateToRow(state, USER);
  assert.deepEqual(row.received, ["nat1", "mj1"]);
  assert.deepEqual(rowToState(JSON.parse(JSON.stringify(row))).received, ["nat1", "mj1"]);
  // 예전 줄(received 칸이 없음)은 빈 목록으로 읽는다.
  assert.deepEqual(rowToState({ profile: {}, categories: [], custom_scholarships: [], prepared: [] }).received, []);
});

test("상태 줄이 깨져 있어도 기본값으로 읽는다", () => {
  assert.deepEqual(rowToState(null), DEFAULT_STATE);
  assert.deepEqual(rowToState({ profile: "x", categories: 3 }), DEFAULT_STATE);
});

// ── Supabase 호출 ────────────────────────────────────────────────────────────

test("저장된 상태가 없으면 null, 있으면 검사해서 언제 것인지와 함께 읽는다", async () => {
  const empty = fakeClient();
  assert.equal(await loadRemoteState(empty.client, USER), null);
  // 로그인이 다른 사람으로 바뀐 순간에도 남의 줄을 읽지 않게 내 것이라고 적어 묻는다
  assert.deepEqual(empty.calls.find((call) => call.op === "manager_states.eq")?.args, ["user_id", USER]);

  const row = { profile: { major: "경영학부" }, categories: [], custom_scholarships: [], prepared: [] };
  const saved = fakeClient({ "manager_states.maybeSingle": { data: { ...row, updated_at: "v1" }, error: null } });
  const loaded = await loadRemoteState(saved.client, USER);
  assert.equal(loaded?.state.profile.major, "경영학부");
  assert.equal(loaded?.version, "v1");

  const broken = fakeClient({ "manager_states.maybeSingle": { data: null, error: { message: "jwt expired" } } });
  await assert.rejects(loadRemoteState(broken.client, USER), RemoteStoreError);
});

test("상태 저장은 내가 마지막으로 본 것 위에만 한다", async () => {
  const stored = { "manager_states.maybeSingle": { data: { updated_at: "v2" }, error: null } };
  const first = fakeClient(stored);
  assert.equal(await saveRemoteState(first.client, USER, DEFAULT_STATE, null), "v2");
  const insert = first.calls.find((call) => call.op === "manager_states.insert");
  assert.equal((insert?.args[0] as { user_id: string }).user_id, USER);

  const next = fakeClient(stored);
  assert.equal(await saveRemoteState(next.client, USER, DEFAULT_STATE, "v1"), "v2");
  assert.deepEqual(
    next.calls.filter((call) => call.op === "manager_states.eq").map((call) => call.args),
    [
      ["user_id", USER],
      ["updated_at", "v1"],
    ],
  );
});

test("그사이 다른 기기가 저장했으면 덮어쓰지 않고 null을 준다", async () => {
  const moved = fakeClient();
  assert.equal(await saveRemoteState(moved.client, USER, DEFAULT_STATE, "v1"), null);
  const taken = fakeClient({ "manager_states.maybeSingle": { data: null, error: { message: "duplicate key", code: "23505" } } });
  assert.equal(await saveRemoteState(taken.client, USER, DEFAULT_STATE, null), null);
  const failing = fakeClient({ "manager_states.maybeSingle": { data: null, error: { message: "denied" } } });
  await assert.rejects(saveRemoteState(failing.client, USER, DEFAULT_STATE, "v1"), RemoteStoreError);
});

test("이 버전이 모르는 새 칸은 지우지 않고 그대로 돌려보낸다", async () => {
  const saved = { ...stateToRow(DEFAULT_STATE, USER), updated_at: "v1" };
  const row = { ...saved, profile: { ...saved.profile, year: "3", newField: "새 칸", plan: { ...saved.profile.plan, newPlan: [1] } } };
  const { client, calls } = fakeClient({ "manager_states.maybeSingle": { data: row, error: null } });
  const loaded = await loadRemoteState(client, USER);
  assert.ok(loaded);
  assert.ok(!("newField" in loaded.state.profile), "화면에는 모르는 칸이 들어오지 않는다");
  await saveRemoteState(client, USER, { ...loaded.state, profile: { ...loaded.state.profile, year: "4" } }, loaded.version);
  const sent = calls.find((call) => call.op === "manager_states.update")?.args[0] as { profile: Record<string, unknown> & { plan: Record<string, unknown> } };
  assert.deepEqual([sent.profile["year"], sent.profile["newField"], sent.profile.plan["newPlan"]], ["4", "새 칸", [1]]);

  // 다른 사람으로 바뀌면 앞사람의 칸을 넘기지 않는다
  await saveRemoteState(client, "다른 사람", DEFAULT_STATE, "v1");
  const other = calls.filter((call) => call.op === "manager_states.update").at(-1)?.args[0] as { profile: Record<string, unknown> };
  assert.ok(!("newField" in other.profile));
});

test("파일을 올리면 내 폴더에 본문을, 테이블에 정보를 넣는다", async () => {
  const { client, calls } = fakeClient();
  const store = remoteFileStore(client, USER);
  assert.equal(store.kind, "account");
  await store.put(meta, new Blob(["pdf"], { type: "application/pdf" }));
  const upload = calls.find((call) => call.op === `${VAULT_BUCKET}.upload`);
  assert.ok(upload);
  assert.equal(upload.args[0], `${USER}/${meta.id}`);
  assert.deepEqual(upload.args[2], { contentType: "application/pdf", upsert: true });
  const row = calls.find((call) => call.op === "vault_files.upsert");
  assert.equal((row?.args[0] as { storage_path: string }).storage_path, `${USER}/${meta.id}`);
});

test("파일 정보 저장에 실패하면 올린 본문도 지운다", async () => {
  const { client, calls } = fakeClient({ "vault_files.upsert": { data: null, error: { message: "denied" } } });
  const store = remoteFileStore(client, USER);
  await assert.rejects(store.put(meta, new Blob(["pdf"])), RemoteStoreError);
  const removed = calls.find((call) => call.op === `${VAULT_BUCKET}.remove`);
  assert.deepEqual(removed?.args[0], [`${USER}/${meta.id}`]);
});

test("계정이 받는 목록에 없는 문서는 일반 파일로 올리고, 실행될 수 있는 파일은 막는다", async () => {
  const { client, calls } = fakeClient();
  const heic = { ...meta, name: "통장.heic", type: "image/heic" };
  await remoteFileStore(client, USER).put(heic, new Blob(["x"]));
  assert.deepEqual(calls.find((call) => call.op === `${VAULT_BUCKET}.upload`)?.args[2], { contentType: "application/octet-stream", upsert: true });
  assert.equal(bucketType("text/plain;charset=utf-8"), "text/plain");

  assert.equal(isUnsafeFile({ name: "신청서.hwpx", type: "" }), false);
  assert.equal(isUnsafeFile({ name: "사진.svg", type: "" }), true);
  assert.equal(isUnsafeFile({ name: "증명서.pdf.exe", type: "" }), true);
  assert.equal(isUnsafeFile({ name: "a", type: "text/html" }), true);
});

test("이름표가 이상한 파일은 올리지 않는다", async () => {
  const { client, calls } = fakeClient();
  const store = remoteFileStore(client, USER);
  await assert.rejects(store.put({ ...meta, id: "../x" }, new Blob(["a"])), RemoteStoreError);
  assert.equal(calls.length, 0);
  assert.equal(await store.get("../x"), null);
});

test("목록은 형식이 맞는 줄만 돌려준다", async () => {
  const { client } = fakeClient({
    "vault_files.select": { data: [metaToRow(meta, USER), { id: "", name: "" }], error: null },
  });
  const list = await remoteFileStore(client, USER).list();
  assert.deepEqual(list, [meta]);
});

test("지우면 정보 줄과 본문을 함께 지운다", async () => {
  const { client, calls } = fakeClient();
  await remoteFileStore(client, USER).remove(meta.id);
  assert.ok(calls.some((call) => call.op === "vault_files.delete"));
  assert.deepEqual(
    calls.filter((call) => call.op === "vault_files.eq").map((call) => call.args),
    [
      ["user_id", USER],
      ["id", meta.id],
    ],
  );
  assert.deepEqual(calls.find((call) => call.op === `${VAULT_BUCKET}.remove`)?.args[0], [`${USER}/${meta.id}`]);
});
