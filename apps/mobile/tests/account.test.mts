import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

import { createClient } from "@supabase/supabase-js";

import { saved } from "./setup.mts";

const { DEFAULT_PROFILE, DEFAULT_STATE, parseFileMeta, parseManagerState } = await import("../../app/src/lib/manager-engine.ts");
const { createAccountSync } = await import("../../app/src/lib/account-sync.ts");
const { createEngine } = await import("../src/lib/account-engine.ts");
const { dropFile } = await import("../src/lib/cloud-files.ts");
const { accountRemote } = await import("../src/lib/account-remote.ts");
const { inPieces } = await import("../src/lib/chunks.ts");
const { guessDocument } = await import("../src/lib/document-name.ts");
const { createReturn, isReturn, signInWith } = await import("../src/lib/sign-in.ts");
const { createStore } = await import("../src/lib/store.ts");

type State = typeof DEFAULT_STATE;
type Meta = NonNullable<ReturnType<typeof parseFileMeta>>;
type Profile = State["profile"];

// 저장을 미루는 시계는 멈춰 두고, 시험이 flush·refresh로 직접 움직인다
mock.timers.enable({ apis: ["setTimeout"] });

const meta = (id: string, size = 1000): Meta => ({ id, name: `${id}.pdf`, size, type: "application/pdf", cat: "income", docType: "주민등록등본", issued: "", added: Number(id.replace(/\D/g, "")) || 1, certName: "", sample: false });
const box = (sid: string): State["prepared"][number] => ({ id: `p-${sid}`, sid, status: "준비중", memo: "", deadline: "2027-01-07", docs: [] });

/** 계정 서버. 진짜와 같은 약속만 지킨다: 본 것과 버전이 다르면 저장하지 않고, 끊기면 오류를 낸다 */
function fakeAccount() {
  const rows = new Map<string, { state: State; version: string }>();
  const files = new Map<string, Meta[]>();
  let count = 0;
  const server = {
    down: false,
    /** 저장은 됐는데 답이 오다가 끊긴다 */
    loseReply: false,
    /** 이 사람의 답을 이 약속이 풀릴 때까지 붙잡아 둔다 */
    hold: null as { readonly user: string; readonly until: Promise<void> } | null,
    uploads: 0,
    rows,
    filesOf: (user: string): Meta[] => files.get(user) ?? [],
    putFiles: (user: string, list: Meta[]) => void files.set(user, list),
    profile: (user: string): Profile => rows.get(user)?.state.profile ?? DEFAULT_PROFILE,
    seed: (user: string, patch: Partial<Profile>, rest: Partial<State> = {}) => void rows.set(user, { state: { ...DEFAULT_STATE, ...rest, profile: { ...DEFAULT_PROFILE, ...patch } }, version: `v${(count += 1)}` }),
    remoteOf: (user: string) => {
      const online = (): void => {
        if (server.down) throw new Error("끊김");
      };
      const reply = <T,>(value: T): T => {
        if (server.loseReply) throw new Error("답이 오지 않음");
        return value;
      };
      return {
        load: async () => {
          online();
          const row = rows.get(user);
          if (server.hold?.user === user) await server.hold.until;
          return row ? { ...row } : null;
        },
        save: async (state: State, version: string | null) => {
          online();
          if ((rows.get(user)?.version ?? null) !== version) return null;
          rows.set(user, { state: parseManagerState(JSON.parse(JSON.stringify(state))), version: `v${(count += 1)}` });
          return reply(rows.get(user)?.version ?? null);
        },
        files: {
          list: async () => (online(), [...server.filesOf(user)]),
          put: async (file: Meta) => {
            online();
            server.uploads += 1;
            files.set(user, [file, ...server.filesOf(user)]);
            reply(null);
          },
          remove: async (id: string) => {
            online();
            files.set(user, server.filesOf(user).filter((file) => file.id !== id));
          },
        },
      };
    },
  };
  return server;
}

let opened = 0;
/** 휴대폰에서 앱을 켠다. 저장소(saved)는 그대로라, 다시 부르면 앱을 껐다 켠 것이다 */
async function startApp(server: ReturnType<typeof fakeAccount>, disk: Set<string>) {
  // 모듈을 새로 읽어 진짜로 저장된 글에서 되살린다
  const { jobs, link, parked } = (await import(`../src/lib/account-saved.ts?app=${(opened += 1)}`)) as typeof import("../src/lib/account-saved.ts");
  const manager = createStore<State>("manager-state-v1", (raw) => (raw ? parseManagerState(raw) : DEFAULT_STATE));
  const documents = createStore<readonly Meta[]>("documents-v1", (raw) => (Array.isArray(raw) ? raw.flatMap((item) => parseFileMeta(item) ?? []) : []));
  const said: string[] = [];
  const engine = createEngine({
    manager, documents, jobs, link, parked,
    phone: { read: async ({ id }) => (disk.has(id) ? new ArrayBuffer(8) : null), erase: ({ id }) => void disk.delete(id) },
    remoteOf: server.remoteOf,
    onSaving: (saving) => void said.push(saving),
  });
  return {
    ...engine, manager, documents, jobs, link, parked, said,
    edit: (patch: Partial<Profile>) => manager.set((now) => ({ ...now, profile: { ...now.profile, ...patch } })),
    profile: () => manager.get().profile,
    scan: (file: Meta) => {
      disk.add(file.id);
      documents.set((now) => [file, ...now]);
      if (link.get()) jobs.set((now) => ({ ...now, up: [...now.up, file.id] }));
    },
    drop: (id: string) => {
      disk.delete(id);
      documents.set((now) => now.filter((file) => file.id !== id));
      jobs.set((now) => dropFile(now, id));
    },
  };
}

let server: ReturnType<typeof fakeAccount>;
let disk: Set<string>;
beforeEach(() => {
  saved.clear();
  server = fakeAccount();
  disk = new Set();
});

test("처음 로그인하면 웹에 넣은 것이 그대로 나오고, 휴대폰에만 있던 것으로 빈칸을 채운다", async () => {
  server.seed("a", { major: "컴퓨터공학부", gpa: "3.8" }, { prepared: [box("nat1")] });
  const app = await startApp(server, disk);
  app.edit({ gpa: "3.0", region: "경기" });
  app.manager.set((now) => ({ ...now, prepared: [box("mj1")] }));
  assert.equal(await app.open("a"), true);
  assert.deepEqual([app.profile().major, app.profile().gpa, app.profile().region], ["컴퓨터공학부", "3.8", "경기"], "서로 다르면 계정 것이 이긴다");
  assert.deepEqual(app.manager.get().prepared.map((item) => item.sid).sort(), ["mj1", "nat1"]);
  assert.equal(server.profile("a").region, "경기", "합친 것이 계정에도 올라간다");
  assert.equal(app.said.at(-1), "saved");
});

test("계정이 비어 있으면 휴대폰의 정보와 서류를 계정에 넣는다", async () => {
  const app = await startApp(server, disk);
  app.edit({ gpa: "3.5" });
  app.scan(meta("f1"));
  await app.open("a");
  assert.equal(server.profile("a").gpa, "3.5");
  assert.deepEqual(server.filesOf("a").map((file) => file.id), ["f1"], "올려도 이름표(id)는 그대로라 준비함에 붙은 채다");
  assert.equal(app.unsaved(), false);
});

test("끊긴 채 고치고 앱을 껐다 켜도, 그사이 웹에서 고친 것과 둘 다 남는다", async () => {
  server.seed("a", { gpa: "3.8", region: "서울" });
  const before = await startApp(server, disk);
  await before.open("a");
  server.down = true;
  before.edit({ region: "경기" });
  assert.equal(await before.flush(), false);
  assert.equal(before.said.at(-1), "offline");

  server.seed("a", { gpa: "4.1", region: "서울" });
  server.down = false;
  const after = await startApp(server, disk);
  assert.equal(after.unsaved(), true, "켜자마자 저장할 것이 있는지 안다");
  await after.open("a");
  assert.deepEqual([after.profile().gpa, after.profile().region], ["4.1", "경기"]);
  assert.deepEqual([server.profile("a").gpa, server.profile("a").region], ["4.1", "경기"]);
});

test("계정을 열기 전에 고친 것(알림 단추로 뒤에서 깨어난 때)도 다음에 저장된다", async () => {
  server.seed("a", { gpa: "3.8" });
  await (await startApp(server, disk)).open("a");
  (await startApp(server, disk)).edit({ region: "부산" });
  await (await startApp(server, disk)).open("a");
  assert.deepEqual([server.profile("a").gpa, server.profile("a").region], ["3.8", "부산"]);
});

test("웹과 휴대폰이 번갈아 저장해도 서로 다른 칸은 모두 남는다", async () => {
  server.seed("a", { gpa: "3.0" });
  const app = await startApp(server, disk);
  await app.open("a");
  let web = server.rows.get("a")!.state;
  const { load, save } = server.remoteOf("a");
  const sync = createAccountSync(server.rows.get("a")!, { load, save, read: () => web, replace: (next) => void (web = next), keep: () => undefined });

  web = { ...web, profile: { ...web.profile, gpa: "3.9" } };
  app.edit({ region: "인천" });
  await Promise.all([sync.push(), app.flush()]);
  await Promise.all([sync.pull(), app.refresh()]);
  for (const side of [web.profile, app.profile(), server.profile("a")]) assert.deepEqual([side.gpa, side.region], ["3.9", "인천"]);
});

test("저장은 됐는데 답을 못 받아도, 다시 할 때 다른 기기의 수정을 되돌리지 않는다", async () => {
  server.seed("a", { gpa: "3.0" });
  const app = await startApp(server, disk);
  await app.open("a");
  app.edit({ region: "대전" });
  server.loseReply = true;
  assert.equal(await app.flush(), false);
  server.loseReply = false;
  const row = server.rows.get("a")!;
  server.seed("a", { ...row.state.profile, gpa: "4.0" });
  assert.equal(await app.refresh(), true);
  assert.deepEqual([server.profile("a").gpa, server.profile("a").region], ["4.0", "대전"]);
});

test("로그인이 풀려도 정보는 휴대폰에 남고, 다시 로그인하면 그사이 고친 것까지 저장한다", async () => {
  server.seed("a", { gpa: "3.8" });
  const app = await startApp(server, disk);
  await app.open("a");
  app.close();
  app.edit({ region: "광주" });
  assert.equal(app.profile().gpa, "3.8", "정보는 휴대폰에 그대로 보인다");
  await app.open("a");
  assert.deepEqual([server.profile("a").gpa, server.profile("a").region], ["3.8", "광주"]);
});

test("로그아웃하면 정보와 서류가 휴대폰에서 지워지고, 다음 사람에게 섞이지 않는다", async () => {
  server.seed("a", { gpa: "3.8" });
  server.seed("b", { gpa: "2.9" });
  const app = await startApp(server, disk);
  await app.open("a");
  app.scan(meta("f1"));
  assert.equal(app.unsaved(), true);
  await app.refresh();
  assert.equal(app.unsaved(), false);
  app.erase();
  assert.deepEqual([app.profile().gpa, app.documents.get().length, disk.size, app.link.get()], ["", 0, 0, null]);

  await app.open("b");
  assert.equal(app.profile().gpa, "2.9");
  assert.deepEqual(server.filesOf("b"), []);
  assert.deepEqual(server.filesOf("a").map((file) => file.id), ["f1"], "계정에는 남아 있다");
});

test("저장하지 못한 채 다른 사람이 로그인하면 따로 치워 두고, 돌아오면 이어서 저장한다", async () => {
  server.seed("a", { gpa: "3.8" });
  server.seed("b", { gpa: "2.9" });
  const app = await startApp(server, disk);
  await app.open("a");
  server.down = true;
  app.edit({ region: "울산" });
  app.scan(meta("f7"));
  await app.flush();
  app.close();
  server.down = false;

  await app.open("b");
  assert.deepEqual([app.profile().gpa, app.profile().region, app.documents.get().length], ["2.9", "", 0]);
  assert.equal(server.profile("b").region, "", "b의 계정에 a의 것이 들어가지 않는다");
  assert.equal(disk.has("f7"), true, "올리지 못한 서류 파일은 지우지 않는다");
  app.erase();

  await app.open("a");
  assert.deepEqual([server.profile("a").gpa, server.profile("a").region], ["3.8", "울산"]);
  assert.deepEqual(server.filesOf("a").map((file) => file.id), ["f7"]);
  assert.deepEqual(app.parked.get(), {});
});

test("앞사람의 것을 치우다가 앱이 꺼져도, 켜질 때 마저 치워서 다음 사람과 섞지 않는다", async () => {
  server.seed("a", { gpa: "3.8" });
  server.seed("b", { gpa: "2.9" });
  await (await startApp(server, disk)).open("a");
  const kept = JSON.parse(saved.get("account-link-v1")!) as object;
  saved.set("account-link-v1", JSON.stringify({ ...kept, leaving: true }));
  const app = await startApp(server, disk);
  assert.deepEqual([app.profile().gpa, app.link.get()], ["", null]);
  await app.open("b");
  assert.equal(server.profile("b").gpa, "2.9");
});

test("앞사람의 늦은 답은 다음 사람의 화면에 오지 않는다", async () => {
  server.seed("a", { gpa: "3.8" });
  server.seed("b", { gpa: "2.9" });
  const app = await startApp(server, disk);
  let release = (): void => undefined;
  server.hold = { user: "a", until: new Promise((done) => (release = done)) };
  const slow = app.open("a");
  await new Promise((done) => setImmediate(done));
  const next = app.open("b");
  release();
  assert.deepEqual([await slow, await next], [false, true]);
  assert.deepEqual([app.profile().gpa, app.link.get()?.userId], ["2.9", "b"]);
  assert.deepEqual([server.profile("a").gpa, server.profile("b").gpa], ["3.8", "2.9"]);
});

test("서류는 끊겨 있으면 기다렸다 올리고, 지운 것도 나중에 지운다", async () => {
  const app = await startApp(server, disk);
  await app.open("a");
  app.scan(meta("f1"));
  await app.flush();
  server.down = true;
  app.scan(meta("f2"));
  app.drop("f1");
  assert.equal(await app.flush(), false);
  assert.deepEqual(server.filesOf("a").map((file) => file.id), ["f1"]);
  server.down = false;
  const again = await startApp(server, disk);
  await again.open("a");
  assert.deepEqual(server.filesOf("a").map((file) => file.id), ["f2"]);
  assert.deepEqual(again.documents.get().map((file) => file.id), ["f2"]);
});

test("PC에서 올린 서류는 목록에 나오고, PC에서 지운 서류는 휴대폰의 사본도 지운다", async () => {
  const app = await startApp(server, disk);
  await app.open("a");
  app.scan(meta("f1"));
  await app.flush();
  server.putFiles("a", [meta("f9"), ...server.filesOf("a")]);
  await app.refresh();
  assert.deepEqual(app.documents.get().map((file) => file.id), ["f9", "f1"]);
  server.putFiles("a", [meta("f9")]);
  await app.refresh();
  assert.deepEqual(app.documents.get().map((file) => file.id), ["f9"]);
  assert.equal(disk.has("f1"), false);
});

test("올리고 답을 못 받은 서류를 두 번 올리지 않는다", async () => {
  const app = await startApp(server, disk);
  await app.open("a");
  app.scan(meta("f1"));
  server.loseReply = true;
  await app.flush();
  server.loseReply = false;
  await app.refresh();
  assert.equal(server.uploads, 1);
  assert.equal(app.unsaved(), false);
});

test("계정 서류함이 가득 차면 휴대폰에 두고, 자리가 나면 올린다", async () => {
  server.putFiles("a", Array.from({ length: 100 }, (_, at) => meta(`w${at + 100}`)));
  const app = await startApp(server, disk);
  await app.open("a");
  app.scan(meta("f1"));
  assert.equal(await app.flush(), true, "정보 저장까지 막히지는 않는다");
  assert.deepEqual([app.jobs.get().up, disk.has("f1"), app.documents.get().length], [["f1"], true, 101]);
  assert.equal(app.unsaved(), true, "로그아웃하기 전에 물어야 한다");
  app.drop("w100");
  await app.flush();
  assert.equal(server.filesOf("a").some((file) => file.id === "f1"), true);
  assert.equal(app.unsaved(), false);
});

test("긴 로그인 열쇠를 나눠 담고, 담다가 꺼져도 앞의 것이 읽힌다", async () => {
  const cells = new Map<string, string>();
  let left = Infinity;
  const storage = inPieces({
    getItem: async (key) => cells.get(key) ?? null,
    setItem: async (key, value) => {
      if ((left -= 1) < 0) throw new Error("앱이 꺼짐");
      cells.set(key, value);
    },
    removeItem: async (key) => void cells.delete(key),
  });
  const first = JSON.stringify({ token: "x".repeat(5000), name: "김경기 🎓" });
  await storage.setItem("kgu-auth", first);
  assert.ok([...cells.values()].every((text) => Buffer.byteLength(text) <= 1800));
  assert.deepEqual(JSON.parse((await storage.getItem("kgu-auth"))!), JSON.parse(first));
  left = 2;
  await assert.rejects(storage.setItem("kgu-auth", JSON.stringify({ token: "y".repeat(6000) })));
  left = Infinity;
  assert.deepEqual(JSON.parse((await storage.getItem("kgu-auth"))!), JSON.parse(first));
  await storage.setItem("kgu-auth", "\"짧은 것\"");
  assert.equal(JSON.parse((await storage.getItem("kgu-auth"))!), "짧은 것");
  await storage.removeItem("kgu-auth");
  assert.equal(await storage.getItem("kgu-auth"), null);
});

/** 진짜 로그인 라이브러리를 쓰고, 서버의 답만 흉내 낸다 */
function signInClient() {
  const asked: { url: string; body: Record<string, string> }[] = [];
  const cells = new Map<string, string>();
  const client = createClient("https://example.supabase.co", "sb_publishable_test", {
    auth: { flowType: "pkce", storageKey: "kgu-auth", detectSessionInUrl: false, autoRefreshToken: false, storage: { getItem: async (key) => cells.get(key) ?? null, setItem: async (key, value) => void cells.set(key, value), removeItem: async (key) => void cells.delete(key) } },
    global: {
      fetch: async (input, init) => {
        asked.push({ url: String(input), body: JSON.parse(String(init?.body ?? "{}")) as Record<string, string> });
        const user = { id: "u1", aud: "authenticated", app_metadata: { provider: "kakao" }, user_metadata: { name: "김경기" }, created_at: "2026-12-31" };
        return new Response(JSON.stringify({ access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, user }), { status: 200, headers: { "content-type": "application/json" } });
      },
    },
  });
  return { client, asked };
}

test("카카오 로그인: 해시한 확인 값으로 앱 주소에 돌아오고, 같은 코드가 두 번 와도 한 번만 쓴다", async () => {
  const { client, asked } = signInClient();
  const finish = createReturn(client);
  let opened: URL | null = null;
  const result = await signInWith(client, "kakao", "daehaksaengzip://auth", async (url, back) => {
    opened = new URL(url);
    return { type: "success", url: `${back}?code=c1` };
  }, finish);
  assert.equal(result, "done");
  const query = opened!.searchParams;
  assert.deepEqual([query.get("provider"), query.get("redirect_to"), query.get("code_challenge_method")], ["kakao", "daehaksaengzip://auth", "s256"]);
  assert.equal(await finish("daehaksaengzip://auth?code=c1"), "done");
  assert.equal(asked.length, 1);
  assert.equal(asked[0]?.body["auth_code"], "c1");
  assert.ok((asked[0]?.body["code_verifier"] ?? "").length >= 43);
  assert.equal((await client.auth.getSession()).data.session?.user.id, "u1");
});

test("로그인하다 닫거나 거절하면 취소로, 코드가 없거나 내가 시작하지 않은 코드면 실패로 안다", async () => {
  const back = (type: string, url?: string) => async () => ({ type, ...(url ? { url } : {}) });
  const run = async (open: ReturnType<typeof back>) => {
    const { client } = signInClient();
    return signInWith(client, "google", "daehaksaengzip://auth", open, createReturn(client));
  };
  assert.equal(await run(back("cancel")), "canceled");
  assert.equal(await run(back("success", "daehaksaengzip://auth?error=access_denied")), "canceled");
  assert.equal(await run(back("success", "daehaksaengzip://auth#error=server_error")), "failed");
  assert.equal(await createReturn(signInClient().client)("daehaksaengzip://auth?code=남이-준-코드"), "failed");
});

test("로그인이 풀렸거나 다른 사람이면 계정에 묻지 않는다. 물으면 '저장된 것이 없다'는 답을 믿고 덮게 된다", async () => {
  const { client, asked } = signInClient();
  await assert.rejects(accountRemote(client)("u1").load());
  await assert.rejects(accountRemote(client)("u1").save(DEFAULT_STATE, null));
  assert.equal(asked.length, 0);
  await signInWith(client, "kakao", "daehaksaengzip://auth", async (_, back) => ({ type: "success", url: `${back}?code=c1` }), createReturn(client));
  await assert.rejects(accountRemote(client)("다른 사람").files.list());
  assert.equal(asked.length, 1, "로그인할 때 한 번뿐이다");
});

test("돌아온 주소만 로그인으로 보고, 다른 주소는 화면으로 연다", () => {
  for (const url of ["daehaksaengzip://auth?code=1", "exp://192.168.0.5:8081/--/auth?code=1", "auth?code=1", "/auth#error=x"]) assert.equal(isReturn(url), true, url);
  for (const url of ["daehaksaengzip://calendar", "/scholarship/nat1", "daehaksaengzip://author", "/files?next=auth"]) assert.equal(isReturn(url), false, url);
});

test("넣은 파일이 무슨 서류인지 이름으로 안다. 자모로 풀린 아이폰 파일 이름도 알아본다", () => {
  assert.deepEqual(guessDocument("주민등록등본_2026.pdf"), { docType: "주민등록등본", cat: "income" });
  assert.deepEqual(guessDocument("김경기 재학 증명서.pdf".normalize("NFD")), { docType: "재학증명서", cat: "enrollment" });
  assert.deepEqual(guessDocument("토익 성적.jpg"), { docType: "", cat: "lang" });
  assert.deepEqual(guessDocument("IMG_1234.jpg"), { docType: "", cat: "etc" });
});

test("올리다 답을 못 받은 서류를 지우면 계정에서도 지워진다", async () => {
  server.seed("a", {});
  const app = await startApp(server, disk);
  await app.open("a");
  server.loseReply = true;
  app.scan(meta("f1"));
  await app.flush();
  assert.equal(server.filesOf("a").length, 1, "계정에는 올라갔지만 휴대폰은 모른다");
  app.drop("f1");
  server.loseReply = false;
  await app.refresh();
  assert.deepEqual([server.filesOf("a"), app.documents.get(), app.unsaved()], [[], [], false]);
});

/** 휴대폰과 웹에서 아무 때나 넣고 지우고, 끊기고, 앱이 꺼진다. 다 이어진 뒤 양쪽에 같은 것이 남아야 한다 */
async function wander(seed: number, loseReplies: boolean): Promise<string[]> {
  const random = (): number => (seed = (seed * 1_664_525 + 1_013_904_223) >>> 0) / 2 ** 32;
  const pick = <T,>(list: readonly T[]): T | undefined => list[Math.floor(random() * list.length)];
  const entry = (id: string): State["entries"][number] => ({ id, date: "2027-03-02", end: null, title: id, memo: "", url: null, ref: null });
  server.seed("a", {});
  let app = await startApp(server, disk);
  await app.open("a");
  const [alive, dead, files] = [new Set<string>(), new Set<string>(), new Set<string>()];
  const waits: Promise<unknown>[] = [];
  const row = (): State => server.rows.get("a")?.state ?? DEFAULT_STATE;
  const onWeb = (id: string, entries: State["entries"]): void => void server.rows.set("a", { state: { ...row(), entries }, version: `web-${id}` });
  const without = (list: State["entries"], id: string): State["entries"] => list.filter((item) => item.id !== id);
  const gone = (id: string): void => {
    alive.delete(id);
    dead.add(id);
  };
  for (let step = 1; step <= 40; step += 1) {
    const [dice, id] = [random(), `e${step}`];
    if (dice < 0.16) {
      app.manager.set((now) => ({ ...now, entries: [...now.entries, entry(id)] }));
      alive.add(id);
    } else if (dice < 0.3) {
      onWeb(id, [...row().entries, entry(id)]);
      alive.add(id);
    } else if (dice < 0.38) {
      const found = pick(app.manager.get().entries);
      if (found) app.manager.set((now) => ({ ...now, entries: without(now.entries, found.id) }));
      if (found) gone(found.id);
    } else if (dice < 0.45) {
      const found = pick(row().entries);
      if (found) onWeb(id, without(row().entries, found.id));
      if (found) gone(found.id);
    } else if (dice < 0.53) {
      app.scan(meta(`f${step}`));
      files.add(`f${step}`);
    } else if (dice < 0.57) {
      const found = pick(app.documents.get());
      if (found) app.drop(found.id);
      if (found) files.delete(found.id);
    } else if (dice < 0.61) {
      server.putFiles("a", [meta(`f${step}`), ...server.filesOf("a")]);
      files.add(`f${step}`);
    } else if (dice < 0.67) server.down = !server.down;
    else if (dice < 0.71) server.loseReply = loseReplies && !server.loseReply;
    else if (dice < 0.77) {
      app.close();
      app = await startApp(server, disk);
      waits.push(app.open("a"));
    } else waits.push(dice < 0.88 ? app.flush() : app.refresh());
    // 절반은 앞의 일이 끝나기 전에 다음 일을 한다
    if (random() < 0.6) await Promise.all(waits.splice(0));
  }
  server.down = false;
  server.loseReply = false;
  await Promise.all(waits);
  for (let round = 0; round < 3; round += 1) await app.refresh();
  const [phone, web] = [app.manager.get().entries.map((item) => item.id), row().entries.map((item) => item.id)];
  const [onPhone, onServer] = [app.documents.get().map((file) => file.id), server.filesOf("a").map((file) => file.id)];
  app.close();
  return [
    ...[...alive].filter((id) => !phone.includes(id) || !web.includes(id)).map((id) => `일정이 사라짐 ${id}`),
    // 저장은 됐는데 답을 못 받고, 그사이 웹에서 지운 것은 되살아날 수 있다. 잃는 것보다는 낫다
    ...(loseReplies ? [] : [...dead].filter((id) => phone.includes(id) || web.includes(id)).map((id) => `지운 일정이 되살아남 ${id}`)),
    ...(JSON.stringify([...files].sort()) === JSON.stringify([...onPhone].sort()) && JSON.stringify([...files].sort()) === JSON.stringify([...onServer].sort()) ? [] : [`서류가 다름 ${[...files]} / ${onPhone} / ${onServer}`]),
    ...(app.unsaved() ? ["저장하지 못한 것이 남음"] : []),
  ];
}

test("휴대폰과 웹에서 아무렇게나 고치고 끊기고 꺼져도 잃는 것이 없다", async () => {
  for (let run = 1; run <= 120; run += 1) {
    saved.clear();
    server = fakeAccount();
    disk = new Set();
    assert.deepEqual(await wander(run * 7_919, run % 2 === 0), [], `${run}번째`);
  }
});
