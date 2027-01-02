import { execFile } from "node:child_process";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { decodeBytes } from "./charset.ts";
import { scriptRedirect } from "./html.ts";
import { ALLOW_ALL, UNREAD, parseRobots, robotsAllow, type RobotsRules } from "./robots.ts";

/**
 * 학교 사이트를 읽는 단 하나의 길. 여기를 거치지 않고는 아무것도 열지 않는다.
 *
 * - 막은 주소(robots.txt)는 열지 않는다. 다른 주소로 넘어갈 때마다 다시 본다.
 * - 한 사이트는 1.5초에 한 번만 연다. 학교가 더 긴 간격을 적어 두었으면 그것을 따른다.
 *   한 사이트에 동시에 여는 것은 두 쪽까지다. 느린 서버에 요청을 쌓지 않는다.
 * - 안 열리면 쉬었다가 한 번 더 연다. 다섯 번 잇달아 안 열리는 사이트는 더 두드리지 않는다.
 */
export const USER_AGENT = "school-notice-reader/1.0";
const GAP_MS = 1500;
const ROBOTS_GAP_MS = 300;
const MAX_BYTES = 6_000_000;
const MAX_HOPS = 8;
const GIVE_UP_AFTER = 5;
const AT_ONCE = 24;
const AT_ONCE_PER_HOST = 2;
/** 안 열렸을 때 쉬는 시간은 보통 간격의 몇 배인가. 잇달아 안 열리면 더 길게 쉰다 */
const REST = 5;

export type Reply = { readonly status: number; readonly headers: Headers; readonly body: Uint8Array };
export type Ask = { readonly url: string; readonly headers: Readonly<Record<string, string>>; readonly ms: number; readonly form?: string };
export type Transport = (ask: Ask) => Promise<Reply>;

/** blocked 학교가 막음 · robots-unread 막았는지 확인하지 못함 · file 글이 아니라 파일 · gave-up 이 사이트를 그만 두드림 · 그 밖에는 오류 이름 */
export type Got = {
  /** 200처럼 받은 값. 안 열렸으면 0 */
  readonly status: number;
  /** 넘어간 끝의 주소 */
  readonly url: string;
  readonly html: string;
  readonly why: string | null;
};

export type NetStats = { asked: number; blocked: number; failed: number };
export type Net = {
  /** exact를 주면 쪽 안의 자바스크립트가 넘기는 주소는 따라가지 않는다 */
  readonly get: (url: string, options?: { readonly ms?: number; readonly form?: string; readonly exact?: boolean }) => Promise<Got>;
  /** 그림처럼 글이 아닌 것. 막았거나 안 열리면 null */
  readonly bytes: (url: string, maxBytes: number) => Promise<{ readonly type: string; readonly body: Uint8Array } | null>;
  readonly allowed: (url: string) => Promise<true | "blocked" | "robots-unread">;
  /** 브라우저로 열 때도 같은 간격을 지킨다 */
  readonly turn: (url: string) => Promise<void>;
  readonly stats: NetStats;
};

const headersOf = (raw: string): Headers => {
  const headers = new Headers();
  for (const line of raw.split(/\r?\n/).slice(1)) {
    const at = line.indexOf(":");
    if (at > 0) headers.append(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  return headers;
};

async function readCapped(response: Response): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (response.body) {
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MAX_BYTES) break;
      chunks.push(chunk);
    }
  }
  return Buffer.concat(chunks);
}

/** 윈도우의 curl은 윈도우 인증서를 쓴다. 중간 인증서를 빠뜨린 학교 사이트가 이 길로는 열린다. 인증서 확인을 끄지는 않는다 */
const CURL = process.platform === "win32" ? join(process.env["SystemRoot"] ?? "C:/Windows", "System32", "curl.exe") : "curl";

const viaCurl: Transport = ({ url, headers, ms, form }) =>
  new Promise((done, fail) => {
    const args = ["-sS", "-i", "-m", String(Math.ceil(ms / 1000)), "--max-filesize", String(MAX_BYTES), "--proto", "=http,https"];
    for (const [name, value] of Object.entries(headers)) args.push("-H", `${name}: ${value}`);
    if (form !== undefined) args.push("--data-raw", form);
    execFile(CURL, [...args, "--", url], { encoding: "buffer", maxBuffer: MAX_BYTES + 1_000_000, windowsHide: true }, (error, output) => {
      let rest: Buffer = output;
      for (;;) {
        const end = rest.indexOf("\r\n\r\n");
        const head = end < 0 ? "" : rest.subarray(0, end).toString("latin1");
        const status = Number(/^HTTP\/[\d.]+ (\d{3})/.exec(head)?.[1] ?? 0);
        if (status === 0) return fail(error ?? new Error("curl: 답을 읽지 못함"));
        rest = rest.subarray(end + 4);
        if (status >= 200) return done({ status, headers: headersOf(head), body: rest });
      }
    });
  });

const reasonOf = (error: unknown): string => {
  const { cause, name, code } = error as { cause?: { code?: string }; name?: string; code?: string };
  return String(cause?.code ?? code ?? name ?? "오류");
};
const NO_SUCH_HOST = /ENOTFOUND|EAI_AGAIN|ECONNREFUSED/;

export const webTransport: Transport = async (ask) => {
  const started = Date.now();
  try {
    const response = await fetch(ask.url, {
      headers: ask.headers,
      redirect: "manual",
      signal: AbortSignal.timeout(ask.ms),
      ...(ask.form === undefined ? {} : { method: "POST", body: ask.form }),
    });
    return { status: response.status, headers: response.headers, body: await readCapped(response) };
  } catch (error) {
    const left = ask.ms - (Date.now() - started);
    if (NO_SUCH_HOST.test(reasonOf(error)) || left < 2000) throw error;
    return viaCurl({ ...ask, ms: left });
  }
};

/** 쿠키를 기억한다. 첫 방문에 쿠키를 주고 다시 오라는 학교가 있다 */
function cookieJar(): { read: (url: URL) => string; write: (url: URL, headers: Headers) => void } {
  const jar = new Map<string, Map<string, string>>();
  return {
    read: ({ hostname }) =>
      [...jar]
        .filter(([domain]) => hostname === domain || hostname.endsWith(`.${domain}`))
        .flatMap(([, values]) => [...values].map(([name, value]) => `${name}=${value}`))
        .join("; "),
    write: ({ hostname }, headers) => {
      for (const line of headers.getSetCookie()) {
        const [pair = "", ...rest] = line.split(";");
        const at = pair.indexOf("=");
        if (at < 1) continue;
        const asked = rest.map((part) => /^\s*domain\s*=\s*\.?(.+)$/i.exec(part)?.[1]?.trim().toLowerCase()).find((value) => value !== undefined);
        const domain = asked !== undefined && (hostname === asked || hostname.endsWith(`.${asked}`)) ? asked : hostname;
        const values = jar.get(domain) ?? new Map<string, string>();
        const gone = rest.some((part) => /^\s*max-age\s*=\s*0\s*$/i.test(part));
        if (gone) values.delete(pair.slice(0, at).trim());
        else values.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
        jar.set(domain, values);
      }
    },
  };
}

/** 한꺼번에 도는 수를 묶는다 */
export function limiter(atOnce: number): <T>(run: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (run) => {
    if (running >= atOnce) await new Promise<void>((go) => waiting.push(go));
    running += 1;
    try {
      return await run();
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  };
}

const TURNING = "계속 되돌려 보냄";
const IS_FILE = /pdf|octet-stream|zip|hwp|msword|officedocument|ms-excel|image\/|video\/|audio\//i;

export function createNet(transport: Transport = webTransport, gapMs: number = GAP_MS): Net {
  const stats: NetStats = { asked: 0, blocked: 0, failed: 0 };
  const robots = new Map<string, Promise<RobotsRules>>();
  const line = new Map<string, Promise<void>>();
  const opened = new Map<string, number>();
  const failures = new Map<string, number>();
  const cookies = cookieJar();
  const together = limiter(AT_ONCE);
  const perHost = new Map<string, ReturnType<typeof limiter>>();
  const onHost = (host: string): ReturnType<typeof limiter> => {
    const known = perHost.get(host) ?? limiter(AT_ONCE_PER_HOST);
    perHost.set(host, known);
    return known;
  };

  const waitTurn = (host: string, gap: number): Promise<void> => {
    const mine = (line.get(host) ?? Promise.resolve()).then(async () => {
      const left = (opened.get(host) ?? 0) + gap - Date.now();
      if (left > 0) await sleep(left);
      opened.set(host, Date.now());
    });
    line.set(host, mine);
    return mine;
  };

  const ask = async (url: URL, ms: number, form?: string): Promise<Reply> => {
    const cookie = cookies.read(url);
    const headers = {
      "user-agent": USER_AGENT,
      accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5",
      "accept-language": "ko",
      ...(cookie ? { cookie } : {}),
      ...(form === undefined ? {} : { "content-type": "application/x-www-form-urlencoded; charset=UTF-8", "x-requested-with": "XMLHttpRequest" }),
    };
    const reply = await together(() => transport({ url: url.href, headers, ms, ...(form === undefined ? {} : { form }) }));
    cookies.write(url, reply.headers);
    return reply;
  };

  const readRobots = async (origin: string): Promise<RobotsRules> => {
    let target = new URL("/robots.txt", origin);
    for (let tries = 0; tries < 2; tries += 1) {
      try {
        for (let hop = 0; hop < MAX_HOPS; hop += 1) {
          await waitTurn(target.host, ROBOTS_GAP_MS);
          const reply = await ask(target, 9000);
          const next = reply.status >= 300 && reply.status < 400 ? reply.headers.get("location") : null;
          if (next !== null) {
            target = new URL(next, target);
            continue;
          }
          if (reply.status >= 500) break;
          const text = decodeBytes(reply.body, reply.headers.get("content-type") ?? "");
          // 없는 주소에 안내 화면을 주는 학교가 많다. 규칙이 아니므로 막지 않은 것으로 본다
          return reply.status >= 400 || /<(?:html|!doctype|script|head|body)\b/i.test(text.slice(0, 800)) ? ALLOW_ALL : parseRobots(text);
        }
      } catch {
        // 한 번 더 본다
      }
    }
    return UNREAD;
  };

  const rulesFor = (url: URL): Promise<RobotsRules> => {
    const known = robots.get(url.origin) ?? readRobots(url.origin);
    robots.set(url.origin, known);
    return known;
  };
  const allowed = async (href: string): Promise<true | "blocked" | "robots-unread"> => {
    const url = new URL(href);
    const rules = await rulesFor(url);
    return robotsAllow(rules, url.pathname + url.search) || (rules.unread ? "robots-unread" : "blocked");
  };
  const turn = async (href: string): Promise<void> => {
    const url = new URL(href);
    await waitTurn(url.host, Math.max(gapMs, (await rulesFor(url)).delayMs));
  };

  /** 차례를 기다려 연다. 안 열리면 쉬었다가 한 번 더 연다. 끝내 안 열리면 까닭을 돌려준다 */
  const knock = (url: URL, ms: number, form?: string): Promise<Reply | string> =>
    onHost(url.host)(async () => {
      let why = "";
      for (let tries = 0; tries < 2; tries += 1) {
        const failed = failures.get(url.host) ?? 0;
        if (failed >= GIVE_UP_AFTER) return "gave-up";
        if (failed > 0) await sleep(gapMs * REST * Math.min(failed, 3));
        await turn(url.href);
        stats.asked += 1;
        try {
          const reply = await ask(url, ms, form);
          failures.set(url.host, 0);
          return reply;
        } catch (error) {
          why = reasonOf(error);
          stats.failed += 1;
          failures.set(url.host, NO_SUCH_HOST.test(why) ? GIVE_UP_AFTER : (failures.get(url.host) ?? 0) + 1);
          if (NO_SUCH_HOST.test(why)) return why;
        }
      }
      return why;
    });

  /**
   * 쪽마다 로그인했는지 보려고 다른 주소를 거쳐 되돌려 보내는 사이트(우송대). 그때마다 접속 번호가 바뀌어서,
   * 두 쪽을 함께 열면 서로의 번호를 덮어써 끝없이 돈다. 이런 사이트는 한 쪽이 다 열린 뒤에 다음 쪽을 연다.
   */
  const bouncing = new Map<string, ReturnType<typeof limiter>>();
  const open = async (first: string, ms: number, form?: string): Promise<{ url: URL; reply: Reply } | { url: URL; why: string }> => {
    const { host } = new URL(first);
    const lane = bouncing.get(host);
    const got = lane ? await lane(() => follow(first, ms, form)) : await follow(first, ms, form);
    if (lane || !("why" in got) || got.why !== TURNING) return got;
    const now = bouncing.get(host) ?? limiter(1);
    bouncing.set(host, now);
    return now(() => follow(first, ms, form));
  };

  /** 막았는지 보고, 넘기는 주소를 따라간다 */
  const follow = async (first: string, ms: number, form?: string): Promise<{ url: URL; reply: Reply } | { url: URL; why: string }> => {
    let url = new URL(first);
    const { host: home } = url;
    let left = false;
    for (let hop = 0; hop < MAX_HOPS; hop += 1) {
      if (url.host !== home) left = true;
      else if (left && !bouncing.has(home)) bouncing.set(home, limiter(1));
      const may = await allowed(url.href);
      if (may !== true) {
        stats.blocked += 1;
        return { url, why: may };
      }
      const got = await knock(url, ms, hop === 0 ? form : undefined);
      if (typeof got === "string") return { url, why: got };
      const reply = got;
      const location = reply.status >= 300 && reply.status < 400 ? reply.headers.get("location") : null;
      if (location === null) return { url, reply };
      // 머리글의 한글 주소는 UTF-8이 latin1로 읽혀 온다
      const next = /[\u0080-\u00ff]/.test(location) ? Buffer.from(location, "latin1").toString("utf8") : location;
      url = new URL(next, url);
      url.hash = "";
      if (url.protocol !== "http:" && url.protocol !== "https:") return { url, why: "이상한 주소" };
    }
    return { url, why: TURNING };
  };

  return {
    stats,
    allowed,
    turn,
    get: async (first, { ms = 15_000, form, exact = false } = {}) => {
      let target = first;
      for (let moves = 0; ; moves += 1) {
        const got = await open(target, ms, moves === 0 ? form : undefined);
        if ("why" in got) return { status: 0, url: got.url.href, html: "", why: got.why };
        const type = got.reply.headers.get("content-type") ?? "";
        if (IS_FILE.test(type)) return { status: got.reply.status, url: got.url.href, html: "", why: "file" };
        const html = decodeBytes(got.reply.body, type);
        const next = !exact && moves < 2 && got.reply.status === 200 ? scriptRedirect(html, got.url.href) : null;
        if (next === null) return { status: got.reply.status, url: got.url.href, html, why: got.reply.status === 200 ? null : `답 ${got.reply.status}` };
        target = next;
      }
    },
    bytes: async (url, maxBytes) => {
      const got = await open(url, 20_000);
      if ("why" in got || got.reply.status !== 200 || got.reply.body.length > maxBytes) return null;
      return { type: got.reply.headers.get("content-type") ?? "", body: got.reply.body };
    },
  };
}
