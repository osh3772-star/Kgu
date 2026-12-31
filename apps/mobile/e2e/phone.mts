import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

/** 앱의 PC 미리보기(dist-preview)를 휴대폰 크기의 크롬에서 손가락으로 누르듯 다뤄 본다. 진짜 휴대폰을 대신하지는 못한다 */

const CHROME = [process.env["CHROME_PATH"], "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((path) => path !== undefined && existsSync(path));
const MIME: Readonly<Record<string, string>> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".otf": "font/otf", ".ttf": "font/ttf", ".json": "application/json" };

/** 화면 안에서 쓰는 도우미. 보이는 글자나 이름표로 찾는다 */
const HELPERS = `
  const T = (e) => (e?.innerText ?? '').replace(/\\s+/g, ' ').trim();
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[aria-hidden="true"]') && e.closest('[inert]') === null; };
  const name = (e) => e.getAttribute('aria-label') ?? T(e);
  const all = (q) => [...document.querySelectorAll('button, [role=button], [role=tab], [role=switch], a, input')].filter((e) => seen(e) && name(e).includes(q));
  const tabs = (q) => [...document.querySelectorAll('[role=tab], [role=tablist] a')].filter((e) => seen(e) && T(e).replace(/^\\d+ ?/, '').endsWith(q));
  const text = () => [...document.querySelectorAll('body *')].filter((e) => e.childElementCount === 0 && !/^(SCRIPT|STYLE)$/.test(e.tagName) && seen(e)).map(T).filter(Boolean).join(' ');
`;

export type Phone = {
  readonly run: <T>(code: string) => Promise<T>;
  readonly until: (condition: string) => Promise<void>;
  /** 보이는 글자나 이름표로 찾아 손가락으로 누른다. nth는 여럿일 때 몇 번째인지 */
  readonly tap: (label: string, nth?: number) => Promise<void>;
  /** 아래 탭을 누른다 */
  readonly tab: (label: string) => Promise<void>;
  /** 이름표로 찾은 것에서 시작해 dx, dy만큼 밀어 준다 */
  readonly swipe: (label: string, dx: number, dy?: number) => Promise<void>;
  readonly drag: (from: readonly [number, number], to: readonly [number, number]) => Promise<void>;
  readonly type: (text: string) => Promise<void>;
  readonly go: (path: string) => Promise<void>;
  readonly shot: (name: string) => Promise<void>;
  /** 기기를 돌리거나 창의 크기를 바꾼다 */
  readonly resize: (size: { readonly width: number; readonly height: number }) => Promise<void>;
  readonly problems: () => readonly string[];
  readonly close: () => Promise<void>;
};
export type Options = {
  /** 이 시각인 것처럼 연다 */
  readonly now: string;
  /** 서버 답. 주소에 이 글이 들어 있으면 그 답을 준다. null이면 끊긴 것처럼 한다 */
  readonly answers?: Readonly<Record<string, unknown>>;
  /** 켜기 전에 휴대폰에 저장돼 있던 것 */
  readonly saved?: Readonly<Record<string, unknown>>;
  readonly size?: { readonly width: number; readonly height: number };
  readonly shots?: string;
};

export async function serve(folder: string): Promise<{ readonly url: string; readonly close: () => void }> {
  const root = resolve(folder);
  const server = createServer((request, response) => {
    const path = join(root, decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname));
    const file = existsSync(path) && statSync(path).isFile() ? path : join(root, "index.html");
    response.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("주소를 얻지 못했어요");
  return { url: `http://127.0.0.1:${address.port}`, close: () => server.close() };
}

export async function launch(): Promise<{ readonly phone: (base: string, options: Options) => Promise<Phone>; readonly close: () => Promise<void> }> {
  if (!CHROME) throw new Error("크롬을 찾지 못했어요. CHROME_PATH에 실행 파일 위치를 적어 주세요.");
  const dir = mkdtempSync(join(tmpdir(), "kgu-phone-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run", "--no-sandbox", "--hide-scrollbars", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "about:blank"], { stdio: "ignore" });
  const portFile = join(dir, "DevToolsActivePort");
  for (let tries = 0; tries < 150 && !existsSync(portFile); tries += 1) await sleep(100);
  const [port, path] = readFileSync(portFile, "utf8").trim().split("\n");
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((done) => socket.addEventListener("open", done, { once: true }));

  type Message = { readonly id?: number; readonly method?: string; readonly sessionId?: string; readonly params?: Record<string, never>; readonly result?: unknown; readonly error?: { readonly message: string } };
  let lastId = 0;
  const waiting = new Map<number, (message: Message) => void>();
  const events = new Map<string, (method: string, params: Record<string, never>) => void>();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(String(data)) as Message;
    if (message.id !== undefined) waiting.get(message.id)?.(message);
    else if (message.sessionId && message.method) events.get(message.sessionId)?.(message.method, message.params ?? {});
  });
  const call = <T,>(method: string, params: object = {}, sessionId?: string): Promise<T> =>
    new Promise((done, fail) => {
      const id = (lastId += 1);
      waiting.set(id, ({ result, error }) => {
        waiting.delete(id);
        if (error) fail(new Error(`${method}: ${error.message}`));
        else done(result as T);
      });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });

  const phone = async (base: string, { now, answers = {}, saved = {}, size = { width: 390, height: 844 }, shots }: Options): Promise<Phone> => {
    const { browserContextId } = await call<{ browserContextId: string }>("Target.createBrowserContext");
    const { targetId } = await call<{ targetId: string }>("Target.createTarget", { url: "about:blank", browserContextId, newWindow: true });
    const { sessionId } = await call<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true });
    const send = <T,>(method: string, params: object = {}): Promise<T> => call<T>(method, params, sessionId);
    const problems: string[] = [];
    events.set(sessionId, (method, params: Record<string, unknown>) => {
      if (method === "Runtime.exceptionThrown") {
        const { exceptionDetails } = params as { exceptionDetails: { text: string; exception?: { description?: string } } };
        problems.push(`예외: ${(exceptionDetails.exception?.description ?? exceptionDetails.text).slice(0, 300)}`);
      }
      if (method === "Runtime.consoleAPICalled" && params["type"] === "error") {
        problems.push(`오류: ${(params["args"] as { value?: unknown; description?: string }[]).map((arg) => String(arg.value ?? arg.description)).join(" ").slice(0, 300)}`);
      }
      if (method === "Fetch.requestPaused") {
        const { requestId, request } = params as { requestId: string; request: { url: string; method: string } };
        const found = Object.entries(answers).find(([part]) => request.url.includes(part));
        const headers = [{ name: "access-control-allow-origin", value: "*" }, { name: "access-control-allow-headers", value: "*" }, { name: "access-control-allow-methods", value: "*" }, { name: "content-type", value: "application/json" }];
        const answer = request.method === "OPTIONS" ? send("Fetch.fulfillRequest", { requestId, responseCode: 204, responseHeaders: headers })
          : request.url.startsWith(base) || /^(data|blob):/.test(request.url) ? send("Fetch.continueRequest", { requestId })
          : found && found[1] !== null ? send("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: headers, body: Buffer.from(JSON.stringify(found[1])).toString("base64") })
          : send("Fetch.failRequest", { requestId, errorReason: "InternetDisconnected" });
        void answer.catch(() => undefined);
      }
    });
    await Promise.all([send("Page.enable"), send("Runtime.enable"), send("Fetch.enable")]);
    const resize: Phone["resize"] = async (to) => {
      await send("Emulation.setDeviceMetricsOverride", { ...to, deviceScaleFactor: 2, mobile: true });
      await sleep(300);
    };
    await resize(size);
    await send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await send("Emulation.setLocaleOverride", { locale: "ko-KR" });
    await send("Emulation.setTimezoneOverride", { timezoneId: "Asia/Seoul" });
    // 휴대폰처럼 한글을 낱말 단위로 줄바꿈하고, 정해 둔 시각부터 시계가 간다
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `{
      const shift = Date.parse(${JSON.stringify(now)}) - Date.now(); const Real = Date;
      globalThis.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); } static now() { return Real.now() + shift; } };
      if (!sessionStorage.getItem('e2e')) { sessionStorage.setItem('e2e', '1'); for (const [k, v] of Object.entries(${JSON.stringify(saved)})) localStorage.setItem(k, JSON.stringify(v)); }
      addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '*{word-break:keep-all;overflow-wrap:anywhere}'; document.head.append(s); });
    }` });

    const touch = (type: string, points: readonly { x: number; y: number }[]): Promise<unknown> => send("Input.dispatchTouchEvent", { type, touchPoints: points });
    const drag: Phone["drag"] = async ([x0, y0], [x1, y1]) => {
      await touch("touchStart", [{ x: x0, y: y0 }]);
      for (let step = 1; step <= 14; step += 1) {
        await touch("touchMove", [{ x: x0 + ((x1 - x0) * step) / 14, y: y0 + ((y1 - y0) * step) / 14 }]);
        await sleep(12);
      }
      await touch("touchEnd", []);
      await sleep(420);
    };
    const run: Phone["run"] = async <T,>(code: string): Promise<T> => {
      const { result, exceptionDetails } = await send<{ result: { value: T }; exceptionDetails?: { exception?: { description?: string } } }>("Runtime.evaluate", { expression: `(async () => { ${HELPERS} ${code} })()`, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? "화면 오류");
      return result.value;
    };
    const until: Phone["until"] = async (condition) => {
      for (let tries = 0; tries < 130; tries += 1) {
        if (await run<boolean>(`return Boolean(${condition})`).catch(() => false)) return;
        await sleep(60);
      }
      throw new Error(`기다렸지만 그대로예요: ${condition}\n지금 화면: ${await run<string>("return text().slice(0, 600)").catch(() => "?")}`);
    };
    /** 화면 밖이면 끌어 올리고, 밀려 들어오는 화면이면 멈출 때까지 기다린 다음, 한가운데의 자리 */
    const spot = async (label: string, nth = 0): Promise<readonly [number, number]> => {
      const code = JSON.stringify(label);
      await until(`all(${code}).length > ${nth}`);
      return run(`const e = all(${code})[${nth}]; const r0 = e.getBoundingClientRect(); if (r0.top < 60 || r0.bottom > innerHeight - 90) { e.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 120)); } let r = e.getBoundingClientRect(); for (let still = 0, tries = 0; still < 4 && tries < 60; tries += 1) { await new Promise((next) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(next)), 40)); const now = e.getBoundingClientRect(); const top = document.elementFromPoint(now.left + now.width / 2, now.top + now.height / 2); still = now.top === r.top && now.left === r.left && top && e.contains(top) ? still + 1 : 0; r = now; } return [r.left + r.width / 2, r.top + r.height / 2];`);
    };
    const press = async ([x, y]: readonly [number, number]): Promise<void> => {
      await touch("touchStart", [{ x, y }]);
      await sleep(30);
      await touch("touchEnd", []);
      await sleep(380);
    };
    const page: Phone = {
      run,
      until,
      drag,
      resize,
      tap: async (label, nth) => press(await spot(label, nth)),
      tab: async (label) => {
        await until(`tabs(${JSON.stringify(label)}).length > 0`);
        await press(await run(`const r = tabs(${JSON.stringify(label)})[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2];`));
      },
      swipe: async (label, dx, dy = 0) => {
        const [x, y] = await spot(label);
        await drag([x, y], [x + dx, y + dy]);
      },
      type: async (value) => {
        await send("Input.insertText", { text: value });
        await sleep(200);
      },
      go: async (to) => {
        await send("Page.navigate", { url: base + to });
        await until("all('').length > 0");
        await sleep(500);
      },
      shot: async (name) => {
        if (!shots) return;
        const { data } = await send<{ data: string }>("Page.captureScreenshot", { format: "png" });
        writeFileSync(join(shots, `${name}.png`), Buffer.from(data, "base64"));
      },
      problems: () => [...new Set(problems)],
      close: async () => {
        await call("Target.disposeBrowserContext", { browserContextId }).catch(() => undefined);
      },
    };
    return page;
  };
  return {
    phone,
    close: async () => {
      await call("Browser.close").catch(() => undefined);
      socket.close();
      chrome.kill();
    },
  };
}
