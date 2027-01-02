import { absolute, decodeEntities } from "./html.ts";

/**
 * 누르면 자바스크립트 함수가 주소를 만드는 링크를 푼다.
 *
 *   <a onclick="goView('221687')">        function goView(no) { $('#Form').attr('action', '/Board/' + no + '/view.do'); ... }
 *   → /Board/221687/view.do
 *
 * 코드를 실행하지 않는다. 함수 글에서 주소를 만드는 줄만 찾아 글자를 이어 붙인다.
 */
type Call = { readonly name: string; readonly args: readonly string[] };

const COMMON_JS = /^(?:return|if|for|while|switch|void|alert|confirm|function|event|eval|setTimeout)$/;

/** 따옴표 안을 건너뛰며 stop에 든 글자를 만날 때까지 읽는다 */
function readUntil(code: string, start: number, stop: string): number {
  let depth = 0;
  let quote = "";
  for (let at = start; at < code.length; at += 1) {
    const char = code[at] ?? "";
    if (quote) {
      if (char === "\\") at += 1;
      else if (char === quote) quote = "";
    } else if (char === "'" || char === '"' || char === "`") quote = char;
    else if (depth === 0 && stop.includes(char)) return at;
    else if ("([{".includes(char)) depth += 1;
    else if (")]}".includes(char)) depth -= 1;
  }
  return code.length;
}

function splitTop(code: string, by: string): string[] {
  const parts: string[] = [];
  for (let at = 0; at <= code.length; ) {
    const end = readUntil(code, at, by);
    parts.push(code.slice(at, end).trim());
    at = end + 1;
  }
  return parts;
}

const literal = (code: string): string | null => /^(['"`])([\s\S]*)\1$/.exec(code)?.[2] ?? (/^-?\d+$/.test(code) ? code : null);

/** "javascript: goView('12'); return false;" → goView, ["12"] */
export function callIn(code: string): Call | null {
  const text = decodeEntities(code).replace(/^\s*javascript\s*:/i, "");
  for (const match of text.matchAll(/([A-Za-z_$][\w$]*)\s*\(/g)) {
    const name = match[1] ?? "";
    if (COMMON_JS.test(name)) continue;
    const start = match.index + match[0].length;
    const inside = text.slice(start, readUntil(text, start, ")"));
    return { name, args: inside.trim() === "" ? [] : splitTop(inside, ",").map((arg) => literal(arg) ?? "") };
  }
  return null;
}

function functionIn(html: string, name: string): { readonly params: readonly string[]; readonly body: string } | null {
  const safe = name.replace(/\$/g, "\\$");
  const match = new RegExp(`(?:function\\s+${safe}|(?:var\\s+|let\\s+|const\\s+|window\\.)?${safe}\\s*=\\s*function)\\s*\\(([^)]*)\\)\\s*\\{`).exec(html);
  if (!match) return null;
  const start = match.index + match[0].length;
  return { params: (match[1] ?? "").split(",").map((param) => param.trim()).filter(Boolean), body: html.slice(start, readUntil(html, start, "}")).slice(0, 6000) };
}

/** "'/Board/' + no + '/view.do' + other()"을 글로 만든다. 모르는 조각은 뺀다 */
function valueOf(code: string, known: ReadonlyMap<string, string>, url: string): string {
  return splitTop(code, "+")
    .map((part) => {
      const text = literal(part);
      if (text !== null) return text;
      if (/^(?:window\.|document\.)?location\.pathname$/.test(part)) return new URL(url).pathname;
      return known.get(part) ?? "";
    })
    .join("");
}

const FIELD = [
  /(?:document\.)?(?:forms\[[^\]]+\]|[\w$]+)\.([\w$]+)\.value\s*=(?!=)\s*/g,
  /\$\(\s*(?:"[^"]*\[name=['"]?|'[^']*\[name=['"]?|['"]#)([\w$-]+)['"]?\]?['"]?\s*\)\s*\.val\(\s*/g,
  /getElementById\(\s*['"]([\w-]+)['"]\s*\)\.value\s*=(?!=)\s*/g,
];
const ACTION = [/\.attr\(\s*['"]action['"]\s*,\s*/g, /\.action\s*=(?!=)\s*/g, /location(?:\.href)?\s*=(?!=)\s*/g, /location\.(?:replace|assign)\(\s*/g];
const SECRET = /csrf|token|password|pswd/i;

export type Form = {
  readonly names: readonly string[];
  readonly action: string;
  readonly hidden: ReadonlyMap<string, string>;
  /** 글자를 적는 칸의 이름 */
  readonly texts: readonly string[];
  /** 고르는 칸: 이름과 [값, 보이는 글] */
  readonly selects: ReadonlyMap<string, readonly (readonly [string, string])[]>;
};
const attribute = (tag: string, name: string): string => decodeEntities(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag)?.slice(1).find((value) => value !== undefined) ?? "");

export function formsIn(html: string): Form[] {
  return [...html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form\s*>/gi)].map((match) => {
    const inner = match[2] ?? "";
    const hidden = new Map<string, string>();
    const texts: string[] = [];
    for (const [tag] of inner.matchAll(/<input\b[^>]*>/gi)) {
      const name = attribute(tag, "name") || attribute(tag, "id");
      if (name === "" || SECRET.test(name)) continue;
      const type = attribute(tag, "type").toLowerCase();
      if (type === "hidden") hidden.set(name, attribute(tag, "value"));
      else if (type === "text" || type === "search" || type === "") texts.push(name);
    }
    const selects = new Map<string, (readonly [string, string])[]>();
    for (const part of inner.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select\s*>/gi)) {
      const options = [...(part[2] ?? "").matchAll(/<option\b([^>]*)>([^<]*)/gi)].map((option) => [attribute(option[1] ?? "", "value"), (option[2] ?? "").trim()] as const);
      if (attribute(part[1] ?? "", "name") !== "") selects.set(attribute(part[1] ?? "", "name"), options);
    }
    const tag = match[1] ?? "";
    return { names: [attribute(tag, "id"), attribute(tag, "name")].filter(Boolean), action: attribute(tag, "action"), hidden, texts, selects };
  });
}

function withParams(address: string, params: ReadonlyMap<string, string>, base: string): string | null {
  const target = absolute(address, base);
  if (target === null) return null;
  const url = new URL(target);
  for (const [name, value] of params) if (value !== "") url.searchParams.set(name, value);
  return url.href;
}

/** 그 링크를 누르면 갈 주소. 풀지 못하면 null */
export function scriptTarget(html: string, code: string, url: string): string | null {
  const call = callIn(code);
  const found = call && functionIn(html, call.name);
  if (!call || !found) return null;
  const known = new Map(found.params.map((param, at) => [param, call.args[at] ?? ""]));

  const fields = new Map<string, string>();
  for (const pattern of FIELD) {
    for (const match of found.body.matchAll(pattern)) {
      const start = match.index + match[0].length;
      const value = valueOf(found.body.slice(start, readUntil(found.body, start, ";)\n")), known, url);
      if (value !== "") fields.set(match[1] ?? "", value);
    }
  }
  let action = "";
  for (const pattern of ACTION) {
    for (const match of found.body.matchAll(pattern)) {
      const start = match.index + match[0].length;
      const value = valueOf(found.body.slice(start, readUntil(found.body, start, ";)")), known, url);
      // 글 번호가 들어간 주소가 먼저다. 없으면 마지막에 적힌 것
      if (value !== "" && (action === "" || call.args.some((arg) => arg !== "" && value.includes(arg)) || !call.args.some((arg) => arg !== "" && action.includes(arg)))) action = value;
    }
  }
  const form = formsIn(html).find(({ names }) => names.some((name) => new RegExp(`(?:#|document\\.|forms\\[['"]|\\b)${name.replace(/[^\w-]/g, "")}\\b`).test(found.body)));
  const address = action || (fields.size > 0 ? form?.action || url : "");
  if (address === "" || /^(?:#|javascript:)/i.test(address)) return null;
  // 번호가 주소에 있으면 폼의 숨은 값은 필요 없다
  const inAddress = call.args.some((arg) => arg !== "" && action.includes(arg));
  const params = new Map(inAddress ? [] : [...(form?.hidden ?? []), ...fields]);
  const target = withParams(address, params, url);
  return target === url ? null : target;
}
