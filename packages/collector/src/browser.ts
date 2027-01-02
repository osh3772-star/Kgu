import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { limiter, USER_AGENT, type Got, type Net } from "./net.ts";

/**
 * 글을 자바스크립트로 그리는 학교만 크롬으로 연다. 도구를 따로 설치하지 않으려고 필요한 만큼만 만들었다.
 *
 * - 막은 주소인지와 차례는 net이 본다. 그냥 읽을 때와 규칙이 같다.
 * - 로봇인 것을 숨기지 않는다. 그래서 거절하는 학교는 읽지 않는다.
 * - 사이트가 묻는 권한(위치, 알림, 이 PC의 네트워크)은 미리 모두 거절하고, 파일을 내려받지 않는다.
 */
const CHROME = [
  process.env["CHROME_PATH"],
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => path !== undefined && existsSync(path));

const DENY = ["geolocation", "notifications", "camera", "microphone", "midi", "clipboard-read", "local-network-access", "local-network", "loopback-network"];
const SKIP = ["*.mp4*", "*.webm*", "*.woff*", "*.ttf*", "*google-analytics.com*", "*googletagmanager.com*", "*doubleclick.net*", "*facebook.net*"];
const AT_ONCE = 8;
/** 글이 더 안 늘어날 때까지 기다리는 시간 */
const SETTLE_MS = 350;
/** 이만큼 잇달아 그대로면 다 그린 것으로 본다 */
const STILL = 2;

export type Browser = {
  readonly get: (url: string, options?: { readonly ms?: number }) => Promise<Got>;
  /** 게시판을 열고 쪽 번호를 눌러 가며 읽는다. 한 쪽마다 seen을 부르고, false를 돌려주면 멈춘다 */
  readonly walk: (url: string, most: number, seen: (got: Got) => boolean) => Promise<void>;
  /** 주소가 없는 글: 게시판을 열고 그 제목을 눌러 읽는다 */
  readonly follow: (url: string, title: string) => Promise<Got>;
  readonly close: () => Promise<void>;
};

type Message = {
  readonly id?: number;
  readonly result?: unknown;
  readonly error?: { readonly message: string };
  readonly method?: string;
  readonly params?: { readonly requestId?: string; readonly type?: string };
  readonly sessionId?: string;
};

const BODY = "document.readyState === 'loading' || !document.body ? '' : document.body.innerText";
/** 쪽 번호를 누른다. 번호가 안 보이면 다음 묶음으로 가는 단추를 누른다 */
const press = (page: number): string => `(() => {
  const seen = (tags) => [...document.querySelectorAll(tags)].filter((e) => e.offsetParent !== null);
  const all = seen('a,button');
  const name = (e) => (e.innerText || e.title || e.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim();
  // 단추가 아니라 글자에 누름을 걸어 둔 곳은, 숫자가 나란히 있는 줄에서만 고른다
  const inRow = (e) => /(?:^|\\D)${page - 1}\\D+${page}(?:\\D|$)/.test((e.parentElement?.innerText ?? '') + ' ') || /(?:^|\\D)${page - 1}\\D+${page}(?:\\D|$)/.test((e.parentElement?.parentElement?.innerText ?? '') + ' ');
  const number = all.filter((e) => name(e) === '${page}' || e.title === '${page}페이지').pop() || seen('li,span,em,strong,td,div').filter((e) => name(e) === '${page}' && inRow(e)).pop();
  const next = all.filter((e) => /^(다음|다음 ?페이지|next|>)$/i.test(name(e)) || /(^|[ _-])next($|[ _-])/i.test(e.className)).pop();
  const target = number || next;
  if (!target) return false;
  target.click();
  return true;
})()`;
const pressTitle = (title: string): string => `(() => {
  const wanted = ${JSON.stringify(title)};
  const name = (e) => e.innerText.replace(/\\s+/g, ' ').trim();
  const target = [...document.querySelectorAll('a,button,td,li,div,span')].filter((e) => e.offsetParent !== null && name(e).startsWith(wanted)).sort((a, b) => name(a).length - name(b).length || b.querySelectorAll('*').length - a.querySelectorAll('*').length)[0];
  if (!target) return false;
  target.click();
  return true;
})()`;
/** 안쪽 창(iframe)의 글까지 한데 붙인 HTML. 링크는 그려진 뒤의 주소로 바꿔 둔다 */
const READ = `(() => {
  const whole = (doc) => {
    for (const a of doc.querySelectorAll('a')) { if (a.href && /^https?:/.test(a.href)) a.setAttribute('href', a.href); }
    return doc.documentElement.outerHTML;
  };
  const inner = [...document.querySelectorAll('iframe,frame')].map((frame) => { try { return frame.contentDocument ? whole(frame.contentDocument) : ''; } catch { return ''; } });
  return { url: location.href, html: whole(document) + inner.join('\\n') };
})()`;

export async function launchBrowser(net: Net): Promise<Browser> {
  if (!CHROME) throw new Error("크롬을 찾지 못했습니다. CHROME_PATH에 실행 파일 위치를 적어 주세요.");
  const profile = mkdtempSync(join(tmpdir(), "school-collector-"));
  const args = ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--mute-audio", "--blink-settings=imagesEnabled=false", "about:blank"];
  const chrome = spawn(CHROME, args, { stdio: "ignore", windowsHide: true });
  // 수집기가 중간에 꺼져도 크롬이 남지 않게 한다
  const stop = (): void => void chrome.kill();
  process.once("exit", stop);
  const portFile = join(profile, "DevToolsActivePort");
  for (let tries = 0; tries < 150 && !existsSync(portFile); tries += 1) await sleep(100);
  const [port, path] = readFileSync(portFile, "utf8").trim().split("\n");
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((done, fail) => {
    socket.addEventListener("open", done, { once: true });
    socket.addEventListener("error", fail, { once: true });
  });

  let lastId = 0;
  const waiting = new Map<number, (message: Message) => void>();
  /** 창마다 아직 답을 기다리는 요청. 다 끝나야 글이 다 그려진 것이다 */
  const loading = new Map<string, Set<string>>();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(String(data)) as Message;
    if (message.id !== undefined) waiting.get(message.id)?.(message);
    const requests = loading.get(message.sessionId ?? "");
    const request = message.params?.requestId;
    if (!requests || request === undefined) return;
    if (message.method === "Network.requestWillBeSent" && /^(?:Document|XHR|Fetch|Script)$/.test(message.params?.type ?? "")) requests.add(request);
    else if (message.method === "Network.loadingFinished" || message.method === "Network.loadingFailed") requests.delete(request);
  });
  const send = <T>(method: string, params: object = {}, sessionId?: string): Promise<T> =>
    new Promise((done, fail) => {
      const id = (lastId += 1);
      const late = setTimeout(() => {
        waiting.delete(id);
        fail(new Error(`${method}: 답이 없음`));
      }, 20_000);
      waiting.set(id, ({ result, error }) => {
        clearTimeout(late);
        waiting.delete(id);
        if (error) fail(new Error(`${method}: ${error.message}`));
        else done(result as T);
      });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });

  await send("Browser.setDownloadBehavior", { behavior: "deny" });
  // 크롬 판마다 이름이 조금씩 달라서, 모르는 권한은 넘어간다
  for (const name of DENY) await send("Browser.setPermission", { permission: { name }, setting: "denied" }).catch(() => undefined);
  const { userAgent } = await send<{ userAgent: string }>("Browser.getVersion");
  const together = limiter(AT_ONCE);

  type Tab = { readonly read: () => Promise<Got>; readonly settle: (ms: number, before?: string) => Promise<void>; readonly evaluate: <T>(expression: string) => Promise<T | null> };
  const withTab = async (url: string, run: (tab: Tab) => Promise<Got>): Promise<Got> => {
    const { browserContextId } = await send<{ browserContextId: string }>("Target.createBrowserContext");
    let tab = "";
    try {
      const { targetId } = await send<{ targetId: string }>("Target.createTarget", { url: "about:blank", browserContextId });
      const { sessionId } = await send<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true });
      const requests = new Set<string>();
      tab = sessionId;
      loading.set(sessionId, requests);
      await send("Page.enable", {}, sessionId);
      await send("Network.enable", {}, sessionId);
      await send("Network.setBlockedURLs", { urls: SKIP }, sessionId).catch(() => undefined);
      await send("Emulation.setUserAgentOverride", { userAgent: `${userAgent} ${USER_AGENT}`, acceptLanguage: "ko" }, sessionId);
      // 알림창이 뜨면 화면이 멈춘다. 뜨자마자 닫는다
      await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.alert = () => undefined; window.confirm = () => false; window.prompt = () => null; window.open = () => null;" }, sessionId);
      const moved = await send<{ errorText?: string }>("Page.navigate", { url }, sessionId);
      if (moved.errorText !== undefined) return { status: 0, url, html: "", why: moved.errorText };
      const evaluate = async <T>(expression: string): Promise<T | null> => {
        const answer = await send<{ result: { value?: T } }>("Runtime.evaluate", { expression, returnByValue: true }, sessionId).catch(() => null);
        return answer?.result.value ?? null;
      };
      const settle = async (ms: number, old?: string): Promise<void> => {
        const until = Date.now() + ms;
        let before = "";
        let still = 0;
        while (Date.now() < until && still < STILL) {
          await sleep(SETTLE_MS);
          const text = await evaluate<string>(BODY);
          still = text !== null && text.length > 200 && text !== old && text === before && requests.size === 0 ? still + 1 : 0;
          before = text ?? "";
        }
      };
      const read = async (): Promise<Got> => {
        const got = await evaluate<{ url: string; html: string }>(READ);
        return got === null || !/^https?:/.test(got.url) ? { status: 0, url, html: "", why: "그리지 못함" } : { status: 200, url: got.url, html: got.html, why: null };
      };
      return await run({ read, settle, evaluate });
    } finally {
      if (tab !== "") loading.delete(tab);
      await send("Target.disposeBrowserContext", { browserContextId }).catch(() => undefined);
    }
  };

  const open = async (url: string, run: (tab: Tab) => Promise<Got>): Promise<Got> => {
      const may = await net.allowed(url);
      if (may !== true) return { status: 0, url, html: "", why: may };
      return together(async () => {
        await net.turn(url);
        const got = await withTab(url, run).catch((error: unknown): Got => ({ status: 0, url, html: "", why: String((error as Error).message) }));
        // 다른 주소로 넘어갔으면 그 주소를 막았는지 다시 본다. 막은 곳이면 읽은 것을 버린다
        const still = got.url !== url && /^https?:/.test(got.url) ? await net.allowed(got.url) : true;
        return still === true ? got : { status: 0, url: got.url, html: "", why: still };
      });
  };

  return {
    get: (url, { ms = 9000 } = {}) => open(url, async ({ settle, read }) => {
      await settle(ms);
      return read();
    }),
    walk: async (url, most, seen) => {
      const first = await open(url, async ({ settle, read, evaluate }) => {
        await settle(9000);
        let got = await read();
        for (let page = 1; seen(got) && page < most; page += 1) {
          const before = (await evaluate<string>(BODY)) ?? "";
          await net.turn(url);
          if (!(await evaluate<boolean>(press(page + 1)))) break;
          await settle(6000, before);
          got = await read();
        }
        return got;
      });
      if (first.status === 0) seen(first);
    },
    follow: (url, title) =>
      open(url, async ({ settle, read, evaluate }) => {
        await settle(9000);
        const before = (await evaluate<string>(BODY)) ?? "";
        await net.turn(url);
        if (!(await evaluate<boolean>(pressTitle(title)))) return { status: 0, url, html: "", why: "그 제목이 없음" };
        await settle(7000, before);
        return read();
      }),
    close: async () => {
      const gone = new Promise((done) => chrome.once("exit", done));
      await send("Browser.close").catch(() => undefined);
      socket.close();
      await Promise.race([gone, sleep(3000)]);
      stop();
      process.removeListener("exit", stop);
      // 크롬이 늦게 놓아 주는 파일이 있으면 못 지운다. 임시 폴더라 남아도 괜찮다
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      } catch {
        // 다음에 윈도우가 지운다
      }
    },
  };
}
