/** 학교 쪽의 HTML에서 글자, 링크, 그림, 파일, 수정일을 꺼내는 순수 함수 */
export type PageLink = { readonly text: string; readonly url: string };

const ENTITIES: Readonly<Record<string, string>> = {
  nbsp: " ", ensp: " ", emsp: " ", thinsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", middot: "·", bull: "•", hellip: "…",
  lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"', ndash: "–", mdash: "—", times: "×", deg: "°", rarr: "→", larr: "←", sim: "~", uarr: "↑", darr: "↓",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d?);/gi, (whole, name: string) => {
    if (name.startsWith("#")) {
      const code = name[1]?.toLowerCase() === "x" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

const withoutCode = (html: string): string =>
  html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1\s*>/gi, " ");

const stripTags = (html: string): string =>
  decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/[\s\u200b\ufeff]+/g, " ").trim();

/** 꼬리표를 모두 떼고 한 줄로 만든다 */
export const plain = (html: string): string => stripTags(withoutCode(html));

const attribute = (tag: string, name: string): string => {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag);
  return decodeEntities(match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim();
};

const BLOCK = "p|div|section|article|header|footer|nav|aside|main|ul|ol|li|dl|dt|dd|h[1-6]|table|thead|tbody|tfoot|tr|caption|form|fieldset|legend|blockquote|pre|hr|figure|figcaption|address|option|select";
const BLOCK_TAG = new RegExp(`</?(?:${BLOCK})\\b[^>]*>`, "gi");
/** 표의 칸 하나가 이보다 길면 글을 담으려고 쓴 표로 보고 줄을 나눈다 */
const CELL_MAX = 300;

/**
 * 줄을 지킨 글자. 표는 한 줄을 한 줄로 두고 칸 사이에 |를 넣는다.
 * 그림에 적힌 설명(alt)도 글로 남긴다. 공지를 그림으로 올리고 설명에 내용을 적는 학교가 있다.
 */
export function linesOf(html: string): string[] {
  const text = withoutCode(html)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/<img\b[^>]*>/gi, (tag) => {
      const alt = attribute(tag, "alt");
      return alt.length >= 20 ? `\n[그림] ${alt.replace(/[<>]/g, " ")}\n` : " ";
    })
    .replace(/<t([dh])\b[^>]*>((?:(?!<t[dh]\b)[\s\S])*?)<\/t\1\s*>/gi, (_whole, _kind, inner: string) =>
      stripTags(inner).length <= CELL_MAX ? `${inner.replace(BLOCK_TAG, " ").replace(/<br\b[^>]*>/gi, " ")} | ` : `${inner}\n`,
    )
    .replace(/<br\b[^>]*>/gi, "\n")
    .replace(BLOCK_TAG, "\n");
  return text
    .split("\n")
    .map((line) => stripTags(line).replace(/(?:\s*\|)+\s*$/, "").trim())
    .filter((line) => line !== "" && !/^[|\s]*$/.test(line));
}

export function titleOf(html: string): string {
  return plain(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").slice(0, 120);
}

/** 상대 주소를 푼다. 웹 주소가 아니면 null */
export function absolute(href: string, base: string): string | null {
  const value = decodeEntities(href).trim();
  if (value === "" || /^(?:#|javascript:|mailto:|tel:|data:|about:)/i.test(value)) return null;
  try {
    const url = new URL(value, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

const baseOf = (html: string, url: string): string => absolute(attribute(/<base\b[^>]*>/i.exec(html)?.[0] ?? "", "href"), url) ?? url;
const LINK_TEXT_MAX = 120;

/** 눌러서 갈 수 있는 곳. 글자가 없으면 title이나 그림의 alt를 쓴다 */
export function linksOf(html: string, url: string): PageLink[] {
  const body = withoutCode(html);
  const base = baseOf(html, url);
  const found = new Map<string, PageLink>();
  const add = (text: string, href: string | null): void => {
    const name = text.replace(/\s+/g, " ").trim();
    if (href === null || name === "" || name.length > LINK_TEXT_MAX) return;
    found.set(`${name}\n${href}`, { text: name, url: href });
  };
  for (const match of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const tag = match[1] ?? "";
    const inner = match[2] ?? "";
    const text = stripTags(inner) || attribute(tag, "title") || attribute(/<img\b[^>]*>/i.exec(inner)?.[0] ?? "", "alt");
    const moved = /location(?:\.href)?\s*=\s*['"]([^'"]+)['"]/.exec(decodeEntities(`${attribute(tag, "onclick")} ${attribute(tag, "href")}`))?.[1];
    add(text, absolute(attribute(tag, "href"), base) ?? (moved ? absolute(moved, base) : null));
  }
  // 주소 없이 메뉴 번호만 적어 두고 자바스크립트로 여는 메뉴(남서울대)
  if (/[?&]m1=/.test(url)) {
    for (const match of body.matchAll(/<[a-z]+\b([^>]*\bmenu-id\s*=[^>]*)>\s*(?:<(?:span|div|p|b|strong)\b[^>]*>\s*)*([^<]{2,60})/gi)) {
      const number = attribute(match[1] ?? "", "menu-id");
      if (/^\d+$/.test(number)) add(decodeEntities(match[2] ?? ""), absolute(`?m1=page%25&menu_id=${number}%25`, url));
    }
  }
  for (const match of body.matchAll(/<area\b[^>]*>/gi)) add(attribute(match[0], "alt"), absolute(attribute(match[0], "href"), base));
  return [...found.values()];
}

const FILE_URL = /\.(?:pdf|hwpx?|docx?|xlsx?|pptx?|zip)(?:[?#]|$)|(?:file|atch|attach|board)_?down|down_?load|fileDown|getFile/i;
export const isFileUrl = (url: string): boolean => FILE_URL.test(url);

/** 붙임 파일. 지금은 이름과 주소만 적고 열지 않는다 */
export function filesOf(links: readonly PageLink[]): PageLink[] {
  return links.filter((link) => isFileUrl(link.url) || /\.(?:pdf|hwpx?|docx?|xlsx?|zip)\b/i.test(link.text)).slice(0, 30);
}

/** 본문에 실린 그림. 단추와 로고는 뺀다 */
export function imagesOf(html: string, url: string): string[] {
  const base = baseOf(html, url);
  const found = new Set<string>();
  for (const [tag] of withoutCode(html).matchAll(/<img\b[^>]*>/gi)) {
    const src = absolute(attribute(tag, "src") || attribute(tag, "data-src"), base);
    if (src === null || /icon|ico_|btn|button|logo|blank|bullet|spacer|sns|banner|\/(?:common|skin|layout)\/|\.svg|\.gif/i.test(src)) continue;
    const size = Math.max(Number.parseInt(attribute(tag, "width"), 10) || 0, Number.parseInt(attribute(tag, "height"), 10) || 0);
    if (size > 0 && size < 120) continue;
    found.add(src);
  }
  return [...found].slice(0, 30);
}

const two = (value: string | undefined): string => String(Number(value)).padStart(2, "0");

/** 있는 날짜만 돌려준다. 2월 30일 같은 것은 null */
export function isoDate(year: string | number, month: string, day: string): string | null {
  const text = `${year}-${two(month)}-${two(day)}`;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) ? text : null;
}

/** 쪽에 적힌 최종수정일. 공지에 적힌 다른 날짜와 섞이지 않게 이름표가 있을 때만 읽는다 */
export function modifiedOn(lines: readonly string[]): string | null {
  for (const line of lines) {
    const match = /(?:최종|마지막|최근)\s*(?:수정|업데이트|갱신|변경)(?:\s*일자?|\s*일시)?\s*[:：|]?\s*(20\d\d)\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/.exec(line);
    if (match) return isoDate(match[1] ?? "", match[2] ?? "", match[3] ?? "");
  }
  return null;
}

/** 글은 거의 없고 다른 주소로 넘기기만 하는 쪽이면 그 주소 */
export function scriptRedirect(html: string, url: string): string | null {
  if (html.length > 6000 || plain(html).length > 200 || linksOf(html, url).length > 5) return null;
  const meta = [...html.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => tag).find((tag) => /http-equiv\s*=\s*["']?refresh/i.test(tag));
  const target =
    /url\s*=\s*['"]?([^'";]+)/i.exec(attribute(meta ?? "", "content"))?.[1] ??
    /(?:window\.|document\.|top\.|parent\.|self\.)?location(?:\.href)?\s*=\s*['"]([^'"]+)['"]/.exec(html)?.[1] ??
    /location\.(?:replace|assign)\(\s*['"]([^'"]+)['"]/.exec(html)?.[1];
  const next = target === undefined ? null : absolute(target, url);
  return next === url ? null : next;
}

/** 탭마다 번호를 붙여 따로 불러오는 쪽(FrCon 프로그램)의 탭 주소 */
export function tabsOf(html: string, url: string): PageLink[] {
  if (!/fr_?con\//i.test(url) || /[?&]CONTENTS_NO=/i.test(url)) return [];
  const found = new Map<string, PageLink>();
  for (const match of withoutCode(html).matchAll(/<a\b([^>]*\bdata-contno\b[^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const number = attribute(match[1] ?? "", "data-contno");
    const text = stripTags(match[2] ?? "");
    if (!/^\d+$/.test(number) || text === "") continue;
    const next = new URL(url);
    next.searchParams.set("CONTENTS_NO", number);
    found.set(number, { text, url: next.href });
  }
  return [...found.values()].slice(0, 12);
}

/** 주소의 뿌리. 같은 학교의 사이트인지 볼 때 쓴다. 예: lib.kw.ac.kr → kw.ac.kr */
export const rootDomain = (url: string): string => new URL(url).hostname.split(".").slice(-3).join(".");
