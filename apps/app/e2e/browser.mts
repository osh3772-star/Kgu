import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { BASE } from "./fake-server.mts";

/** 크롬을 화면 없이 띄워 DevTools 프로토콜로 누른다. 시험 도구를 따로 설치하지 않으려고 필요한 만큼만 만들었다. */

const CHROME = [
  process.env["CHROME_PATH"],
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => path !== undefined && existsSync(path));

/** 화면 안에서 쓰는 도우미: 이름표로 칸을 찾아 읽고(shown), 적고(put), 고른다(pick) */
const HELPERS = `
  const T = (e) => (e?.innerText ?? '').replace(/\\s+/g, ' ').trim();
  const wait = () => new Promise((done) => setTimeout(done, 90));
  const field = (label) => [...document.querySelectorAll('.field, label.chk')].find((e) => T(e).startsWith(label));
  const button = (text) => [...document.querySelectorAll('button')].find((e) => T(e) === text);
  const shown = (label) => { const i = field(label).querySelector('input'); return !i ? T(field(label).querySelector('button')) : i.type === 'checkbox' ? i.checked : i.value; };
  // 주소에 적힌 탭은 화면이 뜬 뒤에 열린다. 칸이 나올 때까지 기다린다
  const come = async (label) => { for (let tries = 0; tries < 60 && !field(label); tries += 1) await wait(); return field(label); };
  const tick = async (label) => { (await come(label)).querySelector('input').click(); await wait(); };
  const put = async (label, value) => { const i = (await come(label)).querySelector('input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, value); i.dispatchEvent(new Event('input', { bubbles: true })); await wait(); };
  const pick = async (label, option) => { (await come(label)).querySelector('button').click(); await wait(); [...document.querySelectorAll('.dd-panel > *')].find((e) => T(e).startsWith(option)).click(); await wait(); };
`;

export type Page = {
  /** 화면 안에서 글을 돌리고 값을 받는다. HELPERS를 쓸 수 있다 */
  readonly run: <T>(code: string) => Promise<T>;
  readonly until: (condition: string) => Promise<void>;
  readonly go: (path: string) => Promise<void>;
  readonly pressEscape: () => Promise<void>;
  /** 화면 크기를 바꾼다. 휴대폰과 PC에서 자리가 다른 것을 볼 때 쓴다 */
  readonly size: (width: number, height: number) => Promise<void>;
  /** 지금 화면을 PNG로 찍는다 */
  readonly shot: () => Promise<Buffer>;
  readonly close: () => Promise<void>;
};
/**
 * 시험용 창에서는 크롬이 웹 알림 주소를 내주지 않아 그 부분만 흉내 낸다. 허용 창은 늘 허용한 것으로 친다.
 * 주소는 새로고침해도 남게 이 기기의 저장소에 둔다.
 */
const FAKE_PUSH = `{
  const KEY = 'e2e-push';
  const wrap = ({ endpoint, key }) => ({
    endpoint,
    options: { applicationServerKey: Uint8Array.from(key).buffer },
    toJSON: () => ({ endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }),
    unsubscribe: async () => { localStorage.removeItem(KEY); return true; },
  });
  PushManager.prototype.getSubscription = async () => { const saved = localStorage.getItem(KEY); return saved ? wrap(JSON.parse(saved)) : null; };
  PushManager.prototype.subscribe = async ({ applicationServerKey }) => {
    const made = { endpoint: 'https://fcm.googleapis.com/fcm/send/' + crypto.randomUUID(), key: [...applicationServerKey] };
    localStorage.setItem(KEY, JSON.stringify(made));
    return wrap(made);
  };
  Notification.requestPermission = async () => 'granted';
  Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
}`;

/** 저장소를 따로 쓰는 기기 한 대. signedInAs를 주면 그 사람으로 로그인된 채 연다 */
export type Device = { readonly open: (path: string, signedInAs?: string) => Promise<Page> };
/** userAgent를 주면 그 브라우저인 척한다(카카오톡 안에서 연 화면 등) */
export type Browser = { readonly device: (userAgent?: string) => Promise<Device>; readonly close: () => Promise<void> };

function sessionScript(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ sub: userId })).toString("base64url");
  const user = { id: userId, aud: "authenticated", app_metadata: { provider: "google" }, user_metadata: { name: "시험" } };
  const session = { access_token: `e30.${payload}.x`, refresh_token: "x", token_type: "bearer", expires_in: 3600, expires_at: 4_102_444_800, user };
  // 로그아웃한 뒤 화면을 옮겨도 다시 로그인되지 않게 한 번만 넣는다
  return `if (!sessionStorage.getItem('e2e')) { sessionStorage.setItem('e2e', '1'); localStorage.setItem('sb-127-auth-token', ${JSON.stringify(JSON.stringify(session))}); }`;
}

export async function launchBrowser(): Promise<Browser> {
  if (!CHROME) throw new Error("크롬을 찾지 못했어요. CHROME_PATH에 실행 파일 위치를 적어 주세요.");
  const dir = mkdtempSync(join(tmpdir(), "kgu-e2e-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run", "--no-sandbox", "about:blank"], { stdio: "ignore" });
  const portFile = join(dir, "DevToolsActivePort");
  for (let tries = 0; tries < 150 && !existsSync(portFile); tries += 1) await sleep(100);
  const [port, path] = readFileSync(portFile, "utf8").trim().split("\n");
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((done) => socket.addEventListener("open", done, { once: true }));

  let lastId = 0;
  const waiting = new Map<number, (message: { result?: unknown; error?: { message: string } }) => void>();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(String(data)) as { id?: number; result?: unknown; error?: { message: string } };
    if (message.id !== undefined) waiting.get(message.id)?.(message);
  });
  const send = <T,>(method: string, params: object = {}, sessionId?: string): Promise<T> =>
    new Promise((done, fail) => {
      const id = (lastId += 1);
      waiting.set(id, ({ result, error }) => {
        waiting.delete(id);
        if (error) fail(new Error(`${method}: ${error.message}`));
        else done(result as T);
      });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });

  const open = async (browserContextId: string, path: string, signedInAs?: string, userAgent?: string): Promise<Page> => {
    const { targetId } = await send<{ targetId: string }>("Target.createTarget", { url: "about:blank", browserContextId, newWindow: true });
    const { sessionId } = await send<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true });
    await send("Page.enable", {}, sessionId);
    if (userAgent) await send("Emulation.setUserAgentOverride", { userAgent }, sessionId);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: FAKE_PUSH }, sessionId);
    if (signedInAs) await send("Page.addScriptToEvaluateOnNewDocument", { source: sessionScript(signedInAs) }, sessionId);
    const page: Page = {
      run: async <T,>(code: string) => {
        const { result, exceptionDetails } = await send<{ result: { value: T }; exceptionDetails?: { exception?: { description?: string } } }>(
          "Runtime.evaluate",
          { expression: `(async () => { ${HELPERS} ${code} })()`, awaitPromise: true, returnByValue: true },
          sessionId,
        );
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? "화면 오류");
        return result.value;
      },
      until: async (condition) => {
        for (let tries = 0; tries < 130; tries += 1) {
          if (await page.run<boolean>(`return Boolean(${condition})`).catch(() => false)) return;
          await sleep(60);
        }
        throw new Error(`기다렸지만 그대로예요: ${condition}`);
      },
      go: async (to) => {
        await send("Page.navigate", { url: BASE + to }, sessionId);
        // 정적 HTML에 이미 단추가 있다. React가 붙은 뒤에 눌러야 한다
        await page.until("[...document.querySelectorAll('button')].some((e) => Object.keys(e).some((key) => key.startsWith('__reactProps')))");
      },
      pressEscape: async () => {
        await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, sessionId);
      },
      size: async (width, height) => {
        await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 }, sessionId);
      },
      shot: async () => Buffer.from((await send<{ data: string }>("Page.captureScreenshot", { format: "png" }, sessionId)).data, "base64"),
      close: async () => {
        await send("Target.closeTarget", { targetId });
      },
    };
    await page.go(path);
    return page;
  };

  return {
    device: async (userAgent) => {
      const { browserContextId } = await send<{ browserContextId: string }>("Target.createBrowserContext");
      return { open: (path, signedInAs) => open(browserContextId, path, signedInAs, userAgent) };
    },
    close: async () => {
      await send("Browser.close").catch(() => undefined);
      socket.close();
      chrome.kill();
    },
  };
}
