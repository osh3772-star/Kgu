import type { Browser } from "./browser.ts";
import { absolute, isFileUrl, isoDate, plain } from "./html.ts";
import type { Net } from "./net.ts";
import { formsIn, scriptTarget } from "./script-links.ts";

/** 게시판의 글 하나. 주소를 풀지 못하면 url이 null이다 */
export type BoardRow = { readonly title: string; readonly date: string; readonly url: string | null };

const FULL_DATE = /(20\d\d)\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/;
const SHORT_DATE = /(?<![\d.])(2\d)[.\-/](0?[1-9]|1[0-2])[.\-/](0?[1-9]|[12]\d|3[01])(?![\d.])/;
function dateIn(text: string): string | null {
  const full = FULL_DATE.exec(text);
  if (full) return isoDate(full[1] ?? "", full[2] ?? "", full[3] ?? "");
  const short = SHORT_DATE.exec(text);
  return short ? isoDate(`20${short[1]}`, short[2] ?? "", short[3] ?? "") : null;
}

/** 따옴표 안의 >에서 끊기지 않게 읽는다. 제목을 title에 그대로 넣는 학교가 있다 */
const ANCHOR = /<(a|button)\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/\1\s*>/gi;
const attribute = (tag: string, name: string): string => new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag)?.slice(1).find((value) => value !== undefined) ?? "";
type Anchor = { readonly tag: string; readonly text: string };
const anchorsIn = (html: string): Anchor[] => [...html.matchAll(ANCHOR)].map((match) => ({ tag: match[2] ?? "", text: plain(match[3] ?? "") }));

const isScript = (href: string): boolean => href === "" || /^(?:#|javascript:)/i.test(href.trim());

/** 누르면 갈 주소. 주소가 없으면 자바스크립트 함수에서 찾는다 */
function addressOf({ tag }: Anchor, html: string, url: string): string | null {
  const href = attribute(tag, "href");
  if (!isScript(href)) return absolute(href, url);
  for (const code of [attribute(tag, "onclick"), href]) {
    const target = code === "" ? null : scriptTarget(html, code, url);
    if (target !== null) return target;
  }
  return null;
}

const ROW_MAX = 6000;
const TITLE_TAIL = /\s*(?:Attachments?|신규 ?게시글|새 ?글|new|첨부 ?파일(?: ?있음)?|N)\s*$/i;
/** 제목 뒤에 붙는 "첨부파일", "새글" 같은 표시를 뗀다 */
function cleanTitle(text: string): string {
  let title = text;
  while (TITLE_TAIL.test(title) && title.replace(TITLE_TAIL, "").length >= 4) title = title.replace(TITLE_TAIL, "");
  return title.slice(0, 160);
}
const TITLE_NOISE = /^(?:첨부|파일|다운로드|바로가기|미리보기|새 ?글|공지|new)$|\.(?:hwpx?|pdf|docx?|xlsx?|pptx?|zip|jpe?g|png)\b/i;

/** 링크 없이 줄을 눌러 여는 게시판. 머리줄에 제목과 날짜가 있는 표만 본다 */
function rowsWithoutLinks(markup: string): BoardRow[] {
  const rows: BoardRow[] = [];
  for (const [table] of markup.matchAll(/<table\b[^>]*>(?:(?!<table\b)[\s\S])*?<\/table\s*>/gi)) {
    const lines = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)].map((line) => [...(line[1] ?? "").matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)].map((cell) => plain(cell[1] ?? "")));
    const head = lines[0] ?? [];
    const titleAt = head.findIndex((cell) => cell === "제목");
    const dateAt = head.findIndex((cell) => /^(?:작성|등록|게시)일|^날짜|^일자/.test(cell));
    if (titleAt < 0 || dateAt < 0) continue;
    for (const cells of lines.slice(1)) {
      const date = dateIn(cells[dateAt] ?? "");
      if (date !== null && (cells[titleAt] ?? "").length >= 4) rows.push({ title: cleanTitle(cells[titleAt] ?? ""), date, url: null });
    }
  }
  return rows;
}

/** 제목과 날짜가 짝지어 늘어선 묶음을 찾는다. 표, 목록, 칸 가운데 가장 많이 나온 모양을 쓴다 */
export function rowsOf(html: string, url: string): BoardRow[] {
  const body = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<style\b[\s\S]*?<\/style\s*>/gi, " ");
  const markup = body.replace(/<script\b[\s\S]*?<\/script\s*>/gi, " ");
  let best: BoardRow[] = [];
  for (const name of ["tr", "li", "dl", "ul", "article", "div"]) {
    const rows: BoardRow[] = [];
    for (const match of markup.matchAll(new RegExp(`<${name}\\b[^>]*>((?:(?!<${name}\\b)[\\s\\S])*?)</${name}\\s*>`, "gi"))) {
      const inner = match[1] ?? "";
      if (inner.length > ROW_MAX) continue;
      const anchors = anchorsIn(inner).filter(({ tag, text }) => text.length >= 6 && !TITLE_NOISE.test(text) && !isFileUrl(attribute(tag, "href")));
      const title = anchors.sort((a, b) => b.text.length - a.text.length)[0];
      if (!title) continue;
      const text = plain(inner);
      // 제목 안에만 날짜가 있으면, 날짜를 빼고도 제목이라고 할 글이 남아야 한다("2011. 12. 30 개정내용" 같은 메뉴를 뺀다)
      const date = dateIn(text.replace(title.text, " ")) ?? (title.text.replace(/[\d.\-/년월일()\s]/g, "").length >= 8 ? dateIn(text) : null);
      if (date !== null) rows.push({ title: cleanTitle(title.text), date, url: addressOf(title, body, url) });
    }
    if (rows.length > best.length) best = rows;
  }
  // 링크가 있는 줄이 거의 없을 때만 링크 없는 표를 본다. 학사일정 표를 게시판으로 읽지 않으려는 것이다
  return best.length >= 5 ? best : [rowsWithoutLinks(markup), best].sort((a, b) => b.length - a.length)[0] ?? best;
}

const PAGE_FIELD = ["pageIndex", "page", "pageNo", "currentPage", "curPage", "nowPage", "cPage", "cpage", "pn", "cp", "offset"];

/** 다음 쪽 주소. 주소로 넘길 수 없는 게시판이면 null */
export function pageUrl(html: string, url: string, page: number): string | null {
  const anchor = anchorsIn(html).find(({ tag, text }) => text === String(page) || new RegExp(`^(?:${page} ?페이지|페이지 ?${page})$`).test(attribute(tag, "title")));
  if (anchor) {
    const href = attribute(anchor.tag, "href");
    const direct = isScript(href) ? null : absolute(href, url);
    if (direct !== null && direct !== url) return direct;
  }
  const pathOnly = url.split(/[?#]/)[0] ?? url;
  const withPage = (address: string, name: string, others: ReadonlyMap<string, string> = new Map()): string | null => {
    const target = absolute(address || url, url);
    if (target === null) return null;
    const next = new URL(target);
    for (const [key, value] of others) if (value !== "" && !next.searchParams.has(key)) next.searchParams.set(key, value);
    next.searchParams.set(name, String(page));
    return next.href;
  };
  // 쪽 번호를 담는 숨은 칸이 있는 폼
  for (const { action, hidden } of formsIn(html).sort((a, b) => Number(b.action !== "") - Number(a.action !== ""))) {
    const name = PAGE_FIELD.find((field) => hidden.has(field));
    if (name !== undefined && anchor) return withPage(action, name, hidden);
  }
  // 함수 안에 '?pageIndex=' + num 처럼 적혀 있는 것
  const inScript = new RegExp(`['"][?&](${PAGE_FIELD.join("|")})=['"]\\s*\\+`).exec(html)?.[1];
  if (inScript !== undefined && anchor) return withPage(pathOnly + new URL(url).search, inScript);
  return bumped(url, page);
}

/** 번호가 열 개씩만 보이는 게시판: 지금 주소에 쪽 번호가 있으면 하나 올린다 */
function bumped(url: string, page: number): string | null {
  const next = new URL(url);
  const entries = [...next.searchParams];
  const number = entries.find(([name, value]) => PAGE_FIELD.includes(name) && name !== "offset" && value === String(page - 1)) ?? entries.find(([name, value]) => /page/i.test(name) && value === String(page - 1));
  if (number) {
    next.searchParams.set(number[0], String(page));
    return next.href;
  }
  // 몇 번째 글부터인지로 넘기는 게시판. 앞 쪽까지 두 쪽 넘게 왔을 때만 한 쪽의 크기를 안다
  const offset = entries.find(([name, value]) => /offset|start/i.test(name) && Number(value) > 0);
  if (offset && page > 2 && Number(offset[1]) % (page - 2) === 0) {
    next.searchParams.set(offset[0], String((Number(offset[1]) / (page - 2)) * (page - 1)));
    return next.href;
  }
  const inPath = new RegExp(`/page/${page - 1}(?=/|$)`);
  if (inPath.test(next.pathname)) {
    next.pathname = next.pathname.replace(inPath, `/page/${page}`);
    return next.href;
  }
  return null;
}

/** 그 게시판에서 낱말로 찾은 목록의 주소로 볼 만한 것들. 사이트 전체 검색은 뺀다 */
export function searchUrls(html: string, url: string, word: string): string[] {
  const here = new URL(url);
  const found: string[] = [];
  for (const { action, hidden, texts, selects } of formsIn(html)) {
    const target = absolute(action || url, url);
    if (target === null || texts.length === 0) continue;
    const next = new URL(target);
    if (next.host !== here.host || /\/search(?:\/|\.|$)|totalsearch|unified/i.test(next.pathname) || /total|unified/i.test(texts.join(" "))) continue;
    const field = texts.find((name) => /val|word|wrd|text|keyword|term|str|query|search/i.test(name)) ?? texts[0] ?? "";
    for (const [name, value] of hidden) if (value !== "" && !PAGE_FIELD.includes(name)) next.searchParams.set(name, value);
    for (const [name, options] of selects) {
      const byTitle = options.find(([, text]) => text === "제목") ?? options.find(([, text]) => /제목/.test(text)) ?? options.find(([, text]) => /전체/.test(text));
      if (byTitle && byTitle[0] !== "") next.searchParams.set(name, byTitle[0]);
    }
    next.searchParams.set(field, word);
    found.push(next.href);
  }
  return [...new Set(found)].slice(0, 2);
}

/** 공지 글의 주소에서 그 게시판의 주소를 거꾸로 알아낸다. 글 번호와 "보기"를 떼어 낸다 */
export function listUrlOf(view: string): string | null {
  const url = new URL(view);
  const path = url.pathname;
  const k2 = /^(.*\/bbs\/[^/]+\/\d+)\/\d+\/artclView\.do$/.exec(path)?.[1];
  if (k2) return `${url.origin}${k2}/artclList.do`;
  url.pathname = path.replace(/NttView\.do$/, "NttList.do").replace(/\/view\.do$/, "/list.do").replace(/\/BoardView\.do$/i, "/index.do").replace(/\/FrBoardCon\//, "/FrCon/").replace(/\/read\.jsp$/, "/list.jsp");
  for (const [name, value] of [...url.searchParams]) {
    if (/^(?:mode|boardmode)$/i.test(name) || /article|ntt_?(?:no|id)|bbs_?seq|duid|content_id|^(?:id|no|idx|seq|num|uid|offset)$/i.test(name) || (value.length >= 4 && /^\d+$/.test(value) && !/menu|key|code|cate/i.test(name))) url.searchParams.delete(name);
    else if (/_detail/.test(value)) url.searchParams.set(name, value.replace(/_board_detail/, ""));
  }
  return url.href === view ? null : url.href;
}

/** 살아 있는 게시판인가. 글이 다섯 넘게 있고, 가장 새 글이 반년 안의 것이다 */
export function isLiveBoard(rows: readonly BoardRow[], today: string): boolean {
  const newest = rows.map((row) => row.date).filter((date) => date <= today).sort().at(-1);
  return rows.length >= 5 && newest !== undefined && Date.parse(today) - Date.parse(newest) < 183 * 86_400_000;
}

export type Walk = {
  readonly rows: readonly BoardRow[];
  readonly pages: number;
  /** 멈춘 까닭 */
  readonly stopped: "충분히 옛 글" | "정한 쪽 수" | "새 글이 없음" | "다음 쪽을 못 찾음" | "안 열림";
  readonly reader: "fetch" | "browser";
};

const keyOf = (row: BoardRow): string => `${row.title}\n${row.date}`;
const oldest = (rows: readonly BoardRow[]): string => rows.reduce((least, row) => (row.date < least ? row.date : least), "9999");

/**
 * 게시판을 뒤로 넘기며 since보다 옛 글이 나올 때까지 읽는다.
 * 맨 위에 붙여 둔 옛 공지 때문에 일찍 멈추지 않게, 그 쪽의 가운데 글 날짜로 본다.
 */
export async function walkBoard(
  net: Net,
  browser: Browser | null,
  start: string,
  { since, most, today, drawn = false }: { readonly since: string; readonly most: number; readonly today: string; /** 그냥 읽으면 빈 화면인 사이트 */ readonly drawn?: boolean },
): Promise<Walk> {
  const seen = new Map<string, BoardRow>();
  const add = (rows: readonly BoardRow[]): number => {
    const before = seen.size;
    for (const row of rows) if (!seen.has(keyOf(row))) seen.set(keyOf(row), row);
    return seen.size - before;
  };
  const middle = (rows: readonly BoardRow[]): string => [...rows].map((row) => row.date).sort()[Math.floor(rows.length / 2)] ?? "9999";
  const done = (pages: number, stopped: Walk["stopped"], reader: Walk["reader"]): Walk => ({ rows: [...seen.values()], pages, stopped, reader });

  let url = start;
  let pages = 0;
  if (drawn && browser !== null) return walkInBrowser();
  while (pages < most) {
    const got = await net.get(url);
    if (got.status !== 200) return pages > 0 || browser === null ? done(pages, "안 열림", "fetch") : walkInBrowser();
    const rows = rowsOf(got.html, got.url);
    if (pages === 0 && browser !== null && !isLiveBoard(rows, today)) return walkInBrowser();
    pages += 1;
    if (add(rows) === 0) return pages === 2 && browser !== null ? walkInBrowser() : done(pages, "새 글이 없음", "fetch");
    if (middle(rows) < since) return done(pages, "충분히 옛 글", "fetch");
    // 넘어간 뒤의 주소에는 쪽 번호가 가려지는 학교가 있다. 그때는 부른 주소에서 이어 간다
    const next = pageUrl(got.html, got.url, pages + 1) ?? bumped(url, pages + 1);
    if (next === null) return pages === 1 && browser !== null && oldest(rows) > since ? walkInBrowser() : done(pages, "다음 쪽을 못 찾음", "fetch");
    url = next;
  }
  return done(pages, "정한 쪽 수", "fetch");

  async function walkInBrowser(): Promise<Walk> {
    if (browser === null) return done(pages, "다음 쪽을 못 찾음", "fetch");
    seen.clear();
    let stopped: Walk["stopped"] = "정한 쪽 수";
    let read = 0;
    await browser.walk(start, most, (got) => {
      if (got.status !== 200) {
        stopped = read === 0 ? "안 열림" : "다음 쪽을 못 찾음";
        return false;
      }
      const rows = rowsOf(got.html, got.url);
      read += 1;
      if (add(rows) === 0 && read > 1) {
        stopped = "새 글이 없음";
        return false;
      }
      if (rows.length > 0 && middle(rows) < since) {
        stopped = "충분히 옛 글";
        return false;
      }
      return rows.length > 0;
    });
    return done(read, stopped, "browser");
  }
}

const SCHOLARSHIP = /장학/;
const TO_APPLY = /신청|모집|선발|추천|접수|안내/;
const OUTSIDE = /재단|장학회|국가|한국장학|교외|외부|결과|대출|협회|[가-힣]{2,}[시군구도]장학|군\s*장학생|은행|공사|문화원|기념사업|명단|희망사다리|선원가족|후학습자|푸른등대|인문\s*100|주거안정|예술체육비전|대통령과학|농어촌희망/;
/** 신청하라는 글이 아니라 뒷일을 알리는 글 */
const AFTERWARDS = /적용\s*기준|지급\s*(?:안내|기준|일|예정)|종료|유의|자료|설문|만족도|캠페인|부정\s*수급|개편|폐지|변경\s*안내|교육\s*(?:이수|안내)|확인\s*(?:방법|서)/;
/** 제목만 보고 교내장학금 신청 글일 것을 추린다. 마지막 판단은 AI가 한다 */
export function maybeInnerScholarship(title: string): boolean {
  // "[장학] 교육봉사자 모집"처럼 갈래 이름에만 장학이 있는 글은 장학금 글이 아니다
  const bare = title.replace(/^\s*(?:\[(?![^\]]*교내\s*장학)[^\]]*\]\s*)+/, "");
  if (/외국인|유학생|국제\s*학생|채용/.test(title) || (/대학원/.test(title) && !/학부/.test(title))) return false;
  return SCHOLARSHIP.test(bare) && TO_APPLY.test(title) && !OUTSIDE.test(title) && (!AFTERWARDS.test(title) || /신청|모집/.test(title));
}

const PERIOD_LABEL = /(?:신\s*청|접\s*수|제\s*출|모\s*집)\s*(?:기\s*간|기\s*한|일\s*정|일\s*시|마\s*감)|(?:기\s*간|기\s*한|일\s*시)\s*[:：|]/;
const DAY_IN = /\d{1,2}\s*[.월/-]\s*\d{1,2}/;
const RANGE = /\d{1,2}\s*[.월/-]\s*\d{1,2}[^~～–—-]{0,24}[~～–—-][^~]{0,24}\d{1,2}/;
/**
 * 신청 기간이 글자로 적혀 있나. 없으면 그림 공지일 수 있다.
 * "1차 신청기간에 복학한 학생"처럼 말만 나온 줄에서 멈추지 않게, 이름표와 날짜가 가장 가까운 줄을 고른다.
 */
export function periodText(lines: readonly string[], title = ""): string | null {
  let best: { text: string; score: number } | null = null;
  lines.forEach((line, at) => {
    const label = PERIOD_LABEL.exec(line);
    if (!label) return;
    const after = line.slice(label.index);
    const near = [after, ...lines.slice(at + 1, at + 4)].join(" ").slice(0, 300);
    if (!DAY_IN.test(near)) return;
    const score =
      (DAY_IN.test(after) ? 4 : 0) +
      (RANGE.test(after) ? 3 : RANGE.test(near) ? 1 : 0) +
      (/^.{0,20}[:：|]/.test(after) ? 2 : 0) +
      (/신\s*청|접\s*수/.test(label[0]) ? 1 : 0) -
      (/^\s*(?:※|\*|주의|참고)/.test(line) ? 3 : 0);
    if (best === null || score > best.score) best = { text: near, score };
  });
  if (best !== null) return (best as { text: string }).text;
  // 본문은 파일로 붙이고 제목에만 적는 학교가 있다. 예: "교내장학금 신청 안내(7.23. ~ 7.29. 18:00)"
  const inTitle = /\d{1,2}\s*[.월/]\s*\d{1,2}[^~～]{0,16}[~～]\s*(?:20\d\d\s*[.년]\s*)?\d{1,2}\s*[.월/]?\s*\d{0,2}[^)]{0,16}|[~～]\s*(?:['’]?\d{2,4}\s*[.년]\s*)?\d{1,2}\s*[.월/]\s*\d{1,2}/.exec(title)?.[0];
  return inTitle === undefined ? null : `제목: ${inTitle.trim()}`;
}
