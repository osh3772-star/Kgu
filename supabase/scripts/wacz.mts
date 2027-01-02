import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

import { readDocs, type WikiDoc, type WikiSource } from "./wiki.mts";

/**
 * 로봇을 막는 사이트는 필요한 쪽만 브라우저로 하나씩 열어 화면을 저장한다. 그 파일을 읽어 위키 조각과 맞춰 본다.
 * 두 가지를 읽는다: 크롬이 화면을 통째로 담은 .mhtml, ArchiveWeb.page로 저장한 .wacz
 *
 *   node supabase/scripts/wacz.mts <파일이나 폴더> <나올 폴더>
 *
 * 나올 폴더에 report.md(저장된 원문과 빠진 원문, 원문에서 못 찾은 숫자)와 쪽마다 글자 파일, 본문 그림이 생긴다.
 * 학교 화면이 통째로 들어 있으니 저장한 파일과 나온 것은 저장소에 커밋하지 않는다.
 *
 * 형식: https://specs.webrecorder.net/wacz/latest/ (zip 안에 archive/*.warc.gz와 pages/*.jsonl)
 *       https://www.rfc-editor.org/rfc/rfc2557 (메일처럼 여러 조각을 이어 붙인 것)
 */
export type SavedPage = {
  readonly url: string;
  readonly title: string;
  /** 저장한 때(ISO) */
  readonly savedAt: string;
  readonly text: string;
  /** 본문이 그림인 공지가 있어 큰 그림을 따로 꺼낸다 */
  readonly images: readonly { readonly url: string; readonly type: string; readonly body: Buffer }[];
};

type Saved = { readonly url: string; readonly at: string; readonly type: string; readonly body: Buffer };

const big = (data: Buffer, at: number): number => Number(data.readBigUInt64LE(at));

/** zip의 목차만 읽는다. 내용은 부를 때 푼다 */
export function readZip(zip: Buffer): Map<string, () => Buffer> {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("zip이 아니거나 받다가 잘린 파일이다");
  let count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  if (count === 0xffff || at === 0xffffffff) {
    const end64 = big(zip, end - 20 + 8);
    count = big(zip, end64 + 32);
    at = big(zip, end64 + 48);
  }
  const files = new Map<string, () => Buffer>();
  for (let index = 0; index < count; index += 1) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error("zip 목차가 깨졌다");
    const method = zip.readUInt16LE(at + 10);
    let size = zip.readUInt32LE(at + 20);
    const fullSize = zip.readUInt32LE(at + 24);
    let local = zip.readUInt32LE(at + 42);
    const nameEnd = at + 46 + zip.readUInt16LE(at + 28);
    const extraEnd = nameEnd + zip.readUInt16LE(at + 30);
    // 4GB가 넘는 자리는 뒤의 덧붙임 칸에 적혀 있다
    for (let extra = nameEnd; extra + 4 <= extraEnd; extra += 4 + zip.readUInt16LE(extra + 2)) {
      if (zip.readUInt16LE(extra) !== 1) continue;
      let field = extra + 4 + (fullSize === 0xffffffff ? 8 : 0);
      if (size === 0xffffffff) {
        size = big(zip, field);
        field += 8;
      }
      if (local === 0xffffffff) local = big(zip, field);
    }
    const [start, length] = [local, size];
    files.set(zip.toString("utf8", at + 46, nameEnd), () => {
      const from = start + 30 + zip.readUInt16LE(start + 26) + zip.readUInt16LE(start + 28);
      const data = zip.subarray(from, from + length);
      if (method === 0) return data;
      if (method === 8) return zlib.inflateRawSync(data);
      throw new Error(`풀 수 없는 압축 방식 ${method}`);
    });
    at = extraEnd + zip.readUInt16LE(at + 32);
  }
  return files;
}

function headers(text: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const cut = line.indexOf(":");
    if (cut > 0) found.set(line.slice(0, cut).trim().toLowerCase(), line.slice(cut + 1).trim());
  }
  return found;
}

function unchunk(body: Buffer): Buffer {
  const parts: Buffer[] = [];
  for (let at = 0; at < body.length; ) {
    const lineEnd = body.indexOf("\r\n", at);
    const size = lineEnd < 0 ? Number.NaN : Number.parseInt(body.toString("latin1", at, lineEnd), 16);
    if (Number.isNaN(size)) return body; // 이미 풀어서 저장한 것
    if (size === 0) break;
    parts.push(body.subarray(lineEnd + 2, lineEnd + 2 + size));
    at = lineEnd + 2 + size + 2;
  }
  return Buffer.concat(parts);
}

function unpack(body: Buffer, encoding: string | undefined): Buffer {
  try {
    if (encoding === "gzip") return zlib.gunzipSync(body);
    if (encoding === "br") return zlib.brotliDecompressSync(body);
    if (encoding === "deflate") return zlib.inflateSync(body);
  } catch {
    // 이름만 남고 이미 풀어서 저장한 것
  }
  return body;
}

/** 저장된 응답 가운데 제대로 열린 것(200)만 돌려준다 */
export function* readWarc(data: Buffer): Generator<Saved> {
  const warc = data[0] === 0x1f && data[1] === 0x8b ? zlib.gunzipSync(data) : data;
  for (let at = 0; at < warc.length; ) {
    const headEnd = warc.indexOf("\r\n\r\n", at);
    if (headEnd < 0) break;
    const head = headers(warc.toString("utf8", at, headEnd));
    const length = Number(head.get("content-length"));
    if (!head.has("warc-type") || !Number.isInteger(length)) throw new Error("warc 기록이 깨졌다");
    const record = warc.subarray(headEnd + 4, headEnd + 4 + length);
    at = headEnd + 4 + length;
    while (warc[at] === 13 || warc[at] === 10) at += 1;
    if (head.get("warc-type") !== "response") continue;

    const httpEnd = record.indexOf("\r\n\r\n");
    if (httpEnd < 0) continue;
    const top = record.toString("latin1", 0, httpEnd);
    if (!/^HTTP\/\S+ 200\b/.test(top)) continue;
    const http = headers(top);
    let body = record.subarray(httpEnd + 4);
    if (http.get("transfer-encoding")?.includes("chunked")) body = unchunk(body);
    yield {
      url: (head.get("warc-target-uri") ?? "").replace(/^<|>$/g, ""),
      at: head.get("warc-date") ?? "",
      type: http.get("content-type") ?? "",
      body: unpack(body, http.get("content-encoding")),
    };
  }
}

function decode({ body, type }: Saved): string {
  const charset =
    /charset=["']?([\w-]+)/i.exec(type)?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(body.toString("latin1", 0, 4096))?.[1] ??
    "utf-8";
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return body.toString("utf8");
  }
}

const NAMED: Readonly<Record<string, string>> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", middot: "·", rarr: "→" };

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi, "")
    .replace(/<\/t[dh]>/gi, " | ")
    .replace(/<br\s*\/?>|<\/(?:p|div|li|tr|h\d|dd|dt|caption)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (whole: string, dec?: string, hex?: string, name?: string) => {
      const code = dec ? Number(dec) : hex ? Number.parseInt(hex, 16) : null;
      if (code !== null) return code <= 0x10ffff ? String.fromCodePoint(code) : "";
      return NAMED[(name ?? "").toLowerCase()] ?? whole;
    })
    .replace(/[ \t\u00a0\u200b\r]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

type PageLine = { readonly url: string; readonly title: string; readonly at: string; readonly text: string };

function pageLines(jsonl: string): PageLine[] {
  const asText = (value: unknown): string => (typeof value === "string" ? value : "");
  return jsonl.split("\n").flatMap((line) => {
    if (!line.trim()) return [];
    const row = JSON.parse(line) as Record<string, unknown>;
    const at = typeof row["ts"] === "number" ? new Date(row["ts"]).toISOString() : asText(row["ts"]);
    return asText(row["url"]) ? [{ url: asText(row["url"]), title: asText(row["title"]), at, text: asText(row["text"]) }] : [];
  });
}

const bare = (url: string): string => url.replace(/#.*$/, "");
const IMAGE_MIN_BYTES = 30_000;

export function readWacz(file: Buffer): SavedPage[] {
  const zip = readZip(file);
  const responses = new Map<string, Saved>();
  for (const [name, open] of zip) {
    if (!/^archive\/.+\.warc(\.gz)?$/.test(name)) continue;
    for (const saved of readWarc(open())) responses.set(bare(saved.url), saved);
  }
  const lines = [...zip].filter(([name]) => /^pages\/.+\.jsonl$/.test(name)).flatMap(([, open]) => pageLines(open().toString("utf8")));
  return lines.map((line) => {
    const saved = responses.get(bare(line.url));
    const html = saved && /html/i.test(saved.type) ? decode(saved) : "";
    const images = [...new Set([...html.matchAll(/<img\b[^>]*?\bsrc=["']([^"']+)["']/gi)].map((match) => match[1] ?? ""))].flatMap((src) => {
      const url = URL.canParse(src, line.url) ? new URL(src, line.url).href : "";
      const image = responses.get(bare(url));
      return image && /^image\//.test(image.type) && image.body.length >= IMAGE_MIN_BYTES ? [{ url, type: image.type, body: image.body }] : [];
    });
    const body = htmlToText(html);
    // 나중에 불러온 글은 화면 글자에만 있다. 표 모양은 html에만 있어서 둘 다 둔다
    const text = line.text && !body.includes(line.text.slice(0, 200)) ? `${body}\n\n[화면에 보인 글자]\n${line.text}` : body;
    return { url: line.url, title: line.title, savedAt: line.at, text: text.trim(), images };
  });
}

function unquote(body: Buffer): Buffer {
  const text = body.toString("latin1").replace(/=\r?\n/g, "");
  return Buffer.from(text.replace(/=([\dA-F]{2})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16))), "latin1");
}

/** 나중에 그려진 글과 접혀 있던 답까지 들어 있다. 그래서 화면 글자를 따로 둘 필요가 없다 */
export function readMhtml(file: Buffer): SavedPage {
  const headEnd = file.indexOf("\r\n\r\n");
  const top = file.toString("utf8", 0, headEnd).replace(/\r\n[ \t]+/g, " ");
  const head = headers(top);
  const boundary = /boundary="([^"]+)"/.exec(top)?.[1];
  if (!boundary) throw new Error("mhtml이 아니다");
  const parts: Saved[] = [];
  for (let at = file.indexOf(`--${boundary}`, headEnd); at >= 0; ) {
    const start = at + boundary.length + 2;
    const next = file.indexOf(`--${boundary}`, start);
    const bodyAt = file.indexOf("\r\n\r\n", start) + 4;
    if (next < 0 || bodyAt < 4) break;
    const part = headers(file.toString("utf8", start, bodyAt));
    const body = file.subarray(bodyAt, next);
    const encoding = part.get("content-transfer-encoding")?.toLowerCase();
    parts.push({
      url: part.get("content-location") ?? "",
      at: "",
      type: part.get("content-type") ?? "",
      body: encoding === "quoted-printable" ? unquote(body) : encoding === "base64" ? Buffer.from(body.toString("latin1"), "base64") : body,
    });
    at = next;
  }
  const main = parts.find((part) => /html/i.test(part.type));
  const html = main ? main.body.toString("utf8") : "";
  const images = parts.filter((part) => /^image\//.test(part.type) && part.body.length >= IMAGE_MIN_BYTES);
  return {
    url: head.get("snapshot-content-location") ?? main?.url ?? "",
    title: htmlToText(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? ""),
    savedAt: new Date(head.get("date") ?? Number.NaN).toISOString(),
    text: htmlToText(html),
    images: images.map(({ url, type, body }) => ({ url, type, body })),
  };
}

const IDS = ["key", "nttNo", "menuCode", "SEQ", "viewform", "no", "seqNo", "cntntsId", "pg"];
const folder = (url: URL): string => url.hostname.replace(/^www\./, "") + url.pathname.replace(/[^/]*$/, "");

/** 저장한 쪽이 이 원문인가. 첫 화면 주소면 그 아래에서 연 공지도 같은 원문으로 본다 */
export function isSource(source: string, saved: string): boolean {
  if (!URL.canParse(source) || !URL.canParse(saved)) return false;
  const [a, b] = [new URL(source), new URL(saved)];
  if (folder(a) !== folder(b)) return false;
  const ids = IDS.filter((id) => a.searchParams.has(id));
  if (ids.length > 0) return ids.every((id) => a.searchParams.get(id) === b.searchParams.get(id));
  if (/\/(index\.do)?$/.test(a.pathname)) return a.pathname === b.pathname || /Bbs|notice|view/i.test(b.pathname);
  return a.pathname === b.pathname;
}

/** "오전 8시 30분"과 "08:30", "031) 249-9016"과 "031-249-9016"을 같은 숫자로 본다 */
function numbersOf(text: string): string {
  const clock = (half: string, hour: string, minute: string | undefined): string =>
    `${String(Number(hour) + (/오후|PM/.test(half) && Number(hour) < 12 ? 12 : 0)).padStart(2, "0")}:${(minute ?? "0").padStart(2, "0")}`;
  const plain = text.replace(/(\d),(?=\d{3}(?!\d))/g, "$1").replace(/(?<!\d)(0\d{1,2})\) ?(?=\d{3,4}-)/g, "$1-");
  const clocks = [...plain.matchAll(/(오전|오후|AM|PM) ?(\d{1,2})(?:시(?: ?(\d{1,2})분)?|:(\d\d))/g)].map((m) => clock(m[1] ?? "", m[2] ?? "0", m[3] ?? m[4]));
  return `${plain} ${clocks.join(" ")}`;
}

/** 조각에 적힌 숫자 가운데 원문에 없는 것. 한 자리 숫자와 연도는 너무 흔해서 보지 않는다 */
export function missingNumbers(block: string, original: string): string[] {
  const pool = numbersOf(original);
  const body = numbersOf(block.replace(/\]\([^)]*\)/g, "]"));
  const found = new Set(body.match(/\d+(?:\.\d+)?(?::\d\d)?(?:-\d{3,4}(?:-\d{4})?)?/g) ?? []);
  return [...found].filter((value) => {
    if (value.length < 2 || /^(10|20[12]\d)$/.test(value)) return false;
    const pattern = value.replace(/^0+(?=\d)/, "").replace(/[.]/g, "\\.");
    // 날짜는 "3.15."처럼 점으로 잇기도 한다
    return !new RegExp(`(?<![\\d.])0?${pattern}(?!\\d)|(?<!\\d)0?${pattern}(?=\\.(?!\\d))`).test(pool);
  });
}

export function report(docs: readonly WikiDoc[], pages: readonly SavedPage[], fileOf: (page: SavedPage) => string): string {
  const waiting = new Map<string, WikiSource>();
  for (const source of docs.flatMap((doc) => doc.blocks.flatMap((block) => (block.role === "unknown" ? [] : block.sources)))) {
    if (source.seen === "search" && source.url) waiting.set(source.url, source);
  }
  const pagesOf = (url: string): readonly SavedPage[] => pages.filter((page) => isSource(url, page.url));
  const open = [...waiting.values()].filter((source) => pagesOf(source.url ?? "").length > 0);
  const closed = [...waiting.values()].filter((source) => !open.includes(source));
  const rows = docs.flatMap((doc) =>
    doc.blocks.flatMap((block) => {
      const urls = block.sources.flatMap((source) => (source.url ? [source.url] : []));
      const saved = urls.flatMap(pagesOf);
      if (block.role === "unknown" || saved.length === 0) return [];
      const missing = missingNumbers(block.body_md, saved.map((page) => page.text).join("\n"));
      const rest = urls.filter((url) => pagesOf(url).length === 0).length;
      return [`| ${doc.slug} | ${block.heading ?? "짧은 답"} | ${missing.join(", ") || "없음"} | ${rest || "없음"} | ${[...new Set(saved.map(fileOf))].join(", ")} |`];
    }),
  );
  const unused = pages.filter((page) => !docs.some((doc) => doc.blocks.some((block) => block.sources.some((source) => source.url && isSource(source.url, page.url)))));
  return [
    "# 저장한 원문과 맞춰 본 결과",
    "",
    `저장한 쪽 ${pages.length}개. 사람이 열어야 했던 원문 ${waiting.size}개 가운데 ${open.length}개가 들어 있다.`,
    "숫자가 모두 있다고 내용이 맞는 것은 아니다. 글을 읽고 확인한다.",
    "",
    "## 조각마다",
    "",
    "| 주제 | 조각 | 원문에 없는 숫자 | 아직 안 본 다른 출처 | 글자 파일 |",
    "| --- | --- | --- | --- | --- |",
    ...rows,
    "",
    "## 아직 없는 원문",
    "",
    ...(closed.length > 0 ? closed.map((source) => `- ${source.title} ${source.url}`) : ["없음"]),
    "",
    "## 위키에 아직 안 쓴 쪽",
    "",
    ...(unused.length > 0 ? unused.map((page) => `- ${page.title} ${page.url} (${fileOf(page)})`) : ["없음"]),
    "",
  ].join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) {
    console.error("쓰는 법: wacz.mts <.wacz나 .mhtml 파일, 또는 그 폴더> <나올 폴더>");
    process.exit(1);
  }
  const files = fs.statSync(input).isDirectory()
    ? fs.readdirSync(input).filter((name) => /\.(wacz|mhtml)$/i.test(name)).map((name) => path.join(input, name))
    : [input];
  // 여러 컴퓨터에서 같은 쪽을 저장했으면 나중 것을 쓴다
  const byUrl = new Map<string, SavedPage>();
  for (const file of files) {
    const pages = /\.mhtml$/i.test(file) ? [readMhtml(fs.readFileSync(file))] : readWacz(fs.readFileSync(file));
    if (pages.length !== 1) console.log(`${path.basename(file)}: ${pages.length}쪽`);
    for (const page of pages) {
      const known = byUrl.get(bare(page.url));
      if (!known || known.savedAt <= page.savedAt) byUrl.set(bare(page.url), page);
    }
  }
  const pages = [...byUrl.values()];
  fs.mkdirSync(path.join(output, "pages"), { recursive: true });
  const names = new Map(pages.map((page, index) => [page, `pages/${String(index + 1).padStart(2, "0")}.txt`]));
  const fileOf = (page: SavedPage): string => names.get(page) ?? "";
  for (const page of pages) {
    fs.writeFileSync(path.join(output, fileOf(page)), `${page.title}\n${page.url}\n저장한 때 ${page.savedAt}\n\n${page.text}\n`, "utf8");
    page.images.forEach((image, index) => {
      const kind = /^image\/(png|gif|webp)/.exec(image.type)?.[1] ?? "jpg";
      fs.writeFileSync(path.join(output, fileOf(page).replace(".txt", `-${index + 1}.${kind}`)), image.body);
    });
  }
  const docs = readDocs(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs/wiki"));
  fs.writeFileSync(path.join(output, "report.md"), report(docs, pages, fileOf), "utf8");
  console.log(`모두 ${pages.length}쪽 → ${path.join(output, "report.md")}`);
}
