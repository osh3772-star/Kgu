import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

import { createClient } from "@supabase/supabase-js";

import { launchBrowser, type Browser } from "../../app/e2e/browser.mts";
import { BASE, startFakeServer, type FakeServer } from "../../app/e2e/fake-server.mts";
import { launch, type Phone } from "./phone.mts";

/**
 * 진짜 웹사이트(apps/app/dist-e2e)와 앱의 PC 미리보기(dist-preview)를 같은 가짜 계정에 붙여,
 * 한쪽에서 한 일이 다른 쪽에 나오는지 눌러 본다. 규칙 자체는 tests/account.test.mts가 본다.
 * 앱은 EXPO_PUBLIC_SUPABASE_URL과 EXPO_PUBLIC_API_URL을 아래 APP으로 넣어 만든 것이어야 한다.
 */
const PORT = 8124;
const APP = `http://127.0.0.1:${PORT}`;
const NOW = "2026-12-31T10:00:00+09:00";
const GRADES = "/info?tab=grades";
const SHOTS = process.env["SHOTS"];
const TYPES: Readonly<Record<string, string>> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".svg": "image/svg+xml", ".otf": "font/otf", ".ttf": "font/ttf", ".woff2": "font/woff2" };

const tokenOf = (user: string): string => `e30.${Buffer.from(JSON.stringify({ sub: user })).toString("base64url")}.x`;
const userOf = (request: IncomingMessage): string => {
  try {
    return (JSON.parse(Buffer.from(request.headers.authorization?.split(".")[1] ?? "", "base64url").toString()) as { sub?: string }).sub ?? "";
  } catch {
    return "";
  }
};

type Row = Record<string, unknown> & { readonly id: string };
/** 앱 화면을 내주고, 계정 요청은 웹이 쓰는 가짜 서버로 넘긴다. 그 서버에 없는 서류함과 탈퇴만 여기서 흉내 낸다 */
class AppServer {
  /** 휴대폰만 인터넷이 끊긴 것처럼 한다 */
  offline = false;
  readonly left: string[] = [];
  readonly rows = new Map<string, Row[]>();
  readonly bodies = new Map<string, { readonly bytes: Buffer; readonly type: string }>();
  private readonly dist = join(import.meta.dirname, "../dist-preview");
  private readonly server = createServer((request, response) => void this.answer(request, response).catch(() => response.destroy()));

  start = (): Promise<void> => new Promise((done) => this.server.listen(PORT, "127.0.0.1", done));
  stop = (): void => void this.server.close();

  private async answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", APP);
    const pieces: Buffer[] = [];
    for await (const piece of request) pieces.push(piece as Buffer);
    const body = Buffer.concat(pieces);
    const json = (status: number, value: unknown): void => void response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    if (!/^\/(rest|auth|storage|api)\//.test(url.pathname)) {
      const file = join(this.dist, decodeURIComponent(url.pathname));
      const found = existsSync(file) && statSync(file).isFile() ? file : join(this.dist, "index.html");
      return void response.writeHead(200, { "content-type": TYPES[extname(found)] ?? "application/octet-stream" }).end(readFileSync(found));
    }
    if (this.offline) return void request.socket.destroy();
    const user = userOf(request);
    const mine = this.rows.get(user) ?? [];
    const { method = "GET" } = request;
    if (url.pathname === "/api/me" && method === "DELETE") return this.left.push(user), json(200, { status: "ok" });
    if (url.pathname === "/rest/v1/vault_files") {
      if (method === "GET") return json(200, mine);
      const id = url.searchParams.get("id")?.slice("eq.".length);
      const row = method === "POST" ? (JSON.parse(body.toString()) as Row) : null;
      this.rows.set(user, row ? [row, ...mine.filter((item) => item.id !== row.id)] : mine.filter((item) => item.id !== id));
      return json(row ? 201 : 200, null);
    }
    if (url.pathname.startsWith("/storage/v1/object/vault")) {
      const path = decodeURIComponent(url.pathname.slice("/storage/v1/object/vault/".length));
      if (method === "GET") {
        const kept = this.bodies.get(path);
        return kept ? void response.writeHead(200, { "content-type": kept.type }).end(kept.bytes) : json(404, { message: "not found" });
      }
      if (method === "DELETE") return (JSON.parse(body.toString()) as { prefixes: string[] }).prefixes.forEach((item) => this.bodies.delete(item)), json(200, []);
      if (!path.startsWith(`${user}/`)) return json(403, { message: "남의 폴더" });
      this.bodies.set(path, { bytes: body, type: request.headers["content-type"] ?? "" });
      return json(200, { Key: `vault/${path}`, Id: path });
    }
    const { host: _host, connection: _connection, "content-length": _length, ...headers } = request.headers as Record<string, string>;
    const passed = await fetch(BASE + url.pathname + url.search, { method, headers, ...(body.length > 0 ? { body } : {}) });
    response.writeHead(passed.status, { "content-type": passed.headers.get("content-type") ?? "application/json" }).end(Buffer.from(await passed.arrayBuffer()));
  }
}

const appServer = new AppServer();
let account: FakeServer;
let browser: Browser;
let phones: Awaited<ReturnType<typeof launch>>;
let count = 0;
let me = "";

before(async () => {
  [account, browser, phones] = await Promise.all([startFakeServer(join(import.meta.dirname, "../../app/dist-e2e")), launchBrowser(), launch(), appServer.start()]);
});
after(async () => {
  await Promise.all([browser?.close(), phones?.close()]);
  account?.close();
  appServer.stop();
});
beforeEach(() => {
  appServer.offline = false;
  me = `student-${(count += 1)}`;
});

type Saved = { readonly profile: Readonly<Record<string, unknown>>; readonly prepared: readonly { readonly sid: string; readonly status: string }[] };
async function inAccount(user = me): Promise<Saved | null> {
  const rows = (await (await fetch(`${BASE}/rest/v1/manager_states`, { headers: { authorization: `Bearer ${tokenOf(user)}` } })).json()) as Saved[];
  return rows[0] ?? null;
}
async function untilTrue(what: string, check: () => Promise<boolean>): Promise<void> {
  for (let tries = 0; tries < 90; tries += 1) {
    if (await check()) return;
    await sleep(100);
  }
  assert.fail(`기다렸지만 그대로예요: ${what}`);
}
const onPhone = (phone: Phone): Promise<Saved> => phone.run("return JSON.parse(localStorage.getItem('manager-state-v1'))");
const SAVED = "text().includes('내 계정에 다 저장했어요')";

/** 이 사람으로 로그인한 휴대폰. 로그인 라이브러리가 넣는 것과 같은 모양으로 열쇠를 넣어 둔다 */
async function signInOn(phone: Phone, user: string): Promise<void> {
  const session = { access_token: tokenOf(user), refresh_token: "x", token_type: "bearer", expires_in: 3600, expires_at: 4_102_444_800, user: { id: user, aud: "authenticated", app_metadata: { provider: "kakao" }, user_metadata: { name: "김경기" } } };
  await phone.run(`localStorage.setItem('kgu-auth', '1:1'); localStorage.setItem('kgu-auth.1.0', ${JSON.stringify(JSON.stringify(session))});`);
  await phone.go("/account");
}
async function openPhone(user = me): Promise<Phone> {
  const phone = await phones.phone(APP, { now: NOW, ...(SHOTS ? { shots: SHOTS } : {}) });
  await phone.go("/login");
  await signInOn(phone, user);
  await phone.until(SAVED);
  return phone;
}
/** 새로고침 없이 앱 안에서 화면을 옮긴다 */
const move = (phone: Phone, path: string): Promise<void> => phone.run(`history.pushState({}, '', ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate', { state: {} })); await new Promise((r) => setTimeout(r, 500));`);

test("웹에서 고친 평점이 앱에 나오고, 앱을 켜 둔 채 또 고쳐도 온다", async () => {
  const web = await (await browser.device()).open(GRADES, me);
  await web.run("await put('직전학기 평점', '3.9')");
  await untilTrue("웹의 3.9가 계정에 저장", async () => (await inAccount())?.profile["gpa"] === "3.9");
  const phone = await openPhone();
  assert.equal((await onPhone(phone)).profile["gpa"], "3.9");
  await phone.shot("account");

  await web.run("await put('직전학기 평점', '4.1')");
  await untilTrue("웹의 4.1이 계정에 저장", async () => (await inAccount())?.profile["gpa"] === "4.1");
  await phone.tap("지금 맞추기");
  await phone.until("text().includes('웹과 똑같이 맞췄어요')");
  assert.equal((await onPhone(phone)).profile["gpa"], "4.1");
  assert.deepEqual(phone.problems(), []);
});

test("앱에서 담은 장학금과 '신청했어요'가 웹의 신청 준비함에 나온다", async () => {
  const phone = await openPhone();
  await phone.go("/scholarship/nat1");
  await phone.tap("담기");
  await phone.tap("신청했어요");
  await phone.go("/account");
  await phone.until(SAVED);
  assert.deepEqual((await inAccount())?.prepared.map(({ sid, status }) => [sid, status]), [["nat1", "제출 완료"]]);

  const web = await (await browser.device()).open("/prepare", me);
  await web.until("document.body.innerText.includes('국가장학금')");
  await web.until("document.body.innerText.includes('제출 완료')");
});

test("웹과 앱에서 동시에 다른 것을 고쳐도 둘 다 양쪽에 남는다", async () => {
  const web = await (await browser.device()).open(GRADES, me);
  await web.run("await put('직전학기 이수학점', '18')");
  await untilTrue("처음 저장", async () => (await inAccount())?.profile["credits"] === "18");
  const phone = await openPhone();
  await phone.go("/scholarship/nat1");
  await Promise.all([web.run("await put('직전학기 평점', '3.7')"), phone.tap("담기").then(() => phone.go("/account"))]);
  await phone.until(SAVED);
  await untilTrue("둘 다 계정에 있음", async () => {
    const row = await inAccount();
    return row?.profile["gpa"] === "3.7" && row.profile["credits"] === "18" && row.prepared.length === 1;
  });
  await phone.tap("지금 맞추기");
  await phone.until("text().includes('웹과 똑같이 맞췄어요')");
  const seen = await onPhone(phone);
  assert.deepEqual([seen.profile["gpa"], seen.profile["credits"], seen.prepared.map(({ sid }) => sid)], ["3.7", "18", ["nat1"]]);
  await web.go("/prepare");
  await web.until("document.body.innerText.includes('국가장학금')");
  await web.go(GRADES);
  // 화면의 틀이 먼저 뜨고 내 정보는 조금 뒤에 채워진다
  await web.until("shown('직전학기 평점') === '3.7'");
});

test("휴대폰이 끊긴 채 고치고 앱을 껐다 켜도, 로그인이 풀리지 않고 이어지면 저장된다", async () => {
  const phone = await openPhone();
  appServer.offline = true;
  await phone.go("/scholarship/nat1");
  await phone.tap("담기");
  await phone.go("/account");
  await phone.until("text().includes('아직 계정에 저장하지 못했어요')");
  await phone.shot("account-offline");
  await phone.tap("로그아웃");
  await phone.until("text().includes('저장하지 못한 것이 있어요')");
  await phone.shot("account-ask");
  await phone.tap("로그아웃하지 않기");
  assert.equal((await onPhone(phone)).prepared.length, 1, "묻는 동안에는 아무것도 지우지 않는다");

  appServer.offline = false;
  await phone.tap("지금 맞추기");
  await phone.until(SAVED);
  assert.deepEqual((await inAccount())?.prepared.map(({ sid }) => sid), ["nat1"]);
});

test("로그아웃하면 휴대폰이 비고, 다음 사람에게 앞사람의 것이 보이지 않는다", async () => {
  const phone = await openPhone();
  await phone.go("/scholarship/nat1");
  await phone.tap("담기");
  await phone.go("/account");
  await phone.until(SAVED);
  await phone.tap("로그아웃");
  await phone.until("localStorage.getItem('kgu-auth') === null");
  assert.deepEqual((await onPhone(phone)).prepared, []);
  assert.equal((await inAccount())?.prepared.length, 1, "계정에는 그대로 있다");

  const friend = `${me}-friend`;
  await phone.go("/login");
  await phone.shot("login");
  await signInOn(phone, friend);
  await phone.until(SAVED);
  assert.deepEqual((await onPhone(phone)).prepared, []);
  assert.deepEqual((await inAccount(friend))?.prepared ?? [], []);
});

test("휴대폰에 넣은 서류가 계정에 올라가 웹에서 쓰는 코드로 그대로 읽히고, 지우면 계정에서도 지워진다", async () => {
  const phone = await openPhone();
  await phone.go("/files");
  await phone.tap("파일");
  await phone.until("text().includes('주민등록등본')");
  await move(phone, "/account");
  await phone.until(`${SAVED} && text().includes('서류 1개')`);

  const { remoteFileStore } = await import("../../app/src/lib/vault-remote.ts");
  const web = remoteFileStore(createClient(APP, "sb_publishable_e2e", { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { authorization: `Bearer ${tokenOf(me)}` } } }), me);
  const [file] = await web.list();
  assert.deepEqual([file?.docType, file?.type], ["주민등록등본", "application/pdf"]);
  assert.match((await (await web.get(file?.id ?? ""))?.text()) ?? "", /^%PDF/);

  await move(phone, "/files");
  await phone.swipe("주민등록등본", -170);
  await phone.tap("지우기");
  await phone.until("text().includes('지우면 되돌릴 수 없어요') && text().includes('모은 서류 1개')");
  await phone.tap("네, 지우기");
  await phone.until("!text().includes('모은 서류')");
  await move(phone, "/account");
  await untilTrue("계정에서도 지움", async () => (await web.list()).length === 0);
  assert.equal(appServer.bodies.size, 0);
});

test("탈퇴는 '탈퇴'라고 적어야 되고, 서버와 휴대폰에서 모두 지운다", async () => {
  const phone = await openPhone();
  await phone.go("/scholarship/nat1");
  await phone.tap("담기");
  await phone.go("/account");
  await phone.until(SAVED);
  await phone.tap("회원 탈퇴");
  await phone.shot("account-leave");
  await phone.tap("영구 탈퇴하기");
  assert.deepEqual(appServer.left, [], "적기 전에는 눌러도 지워지지 않는다");
  await phone.tap("확인을 위해 탈퇴라고 적어 주세요");
  await phone.type("탈퇴");
  await phone.tap("영구 탈퇴하기");
  await phone.until("localStorage.getItem('kgu-auth') === null");
  assert.deepEqual(appServer.left, [me]);
  assert.deepEqual((await onPhone(phone)).prepared, []);
});
