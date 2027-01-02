import { z } from "zod";

import type { Browser } from "./browser.ts";
import { listUrlOf } from "./board.ts";
import { absolute, linksOf, rootDomain, type PageLink } from "./html.ts";
import { limiter, type Net } from "./net.ts";
import { findLmxHost } from "./readers/lmx.ts";
import type { School } from "./schools.ts";

/**
 * 학교 지도: 어떤 사이트가 있고, 메뉴에 무엇이 있고, 규정집이 어떤 프로그램인지.
 * 주소를 골라 주지 않아도 첫 화면 하나에서 시작해 스스로 찾는다.
 */
export const SITE_ROLES = ["main", "scholarship", "rules", "admission", "dorm", "library", "career", "intern", "global", "counsel", "points", "other"] as const;
export type SiteRole = (typeof SITE_ROLES)[number];

/** 안쪽 사이트를 메뉴 이름으로 알아본다. 위에 있는 것이 먼저다 */
const ROLE_WORDS: readonly (readonly [SiteRole, string, RegExp])[] = [
  ["dorm", "기숙사", /기숙사|생활관|생활원|학사$|레지던스|dorm/i],
  ["library", "도서관", /도서관|정보원|library/i],
  ["rules", "규정집", /규정|학칙/],
  ["intern", "현장실습", /현장실습|IPP/i],
  ["career", "취업", /취업|경력|커리어|일자리|진로/],
  ["scholarship", "장학", /장학/],
  ["admission", "입학", /^입학|입학처|입학안내|입학홈/],
  ["global", "국제교류", /국제교류|국제처|국제교육|글로벌/],
  ["counsel", "상담", /상담/],
  ["points", "비교과", /비교과|역량|마일리지/],
  ["other", "교양", /교양/],
  ["other", "교무", /교무|학사지원|학사안내|종합정보/],
  ["other", "학생지원", /학생처|학생지원|장애학생|보건|예비군/],
];
const NOT_FOR_STUDENTS = /대학원|외국인|원격|사이버|평생|international student|foreign/i;
const SITES_PER_LABEL = 2;
/** 메뉴가 이보다 적으면 첫 화면이 문이거나 자바스크립트로 그리는 것이다 */
const THIN_HOME = 60;
const THIN_SITE = 8;

const menuLinkSchema = z.object({ text: z.string(), url: z.string(), site: z.string() });
export type MenuLink = z.infer<typeof menuLinkSchema>;
const siteSchema = z.object({
  role: z.enum(SITE_ROLES),
  label: z.string(),
  url: z.string(),
  /** open 읽힘 · blocked 학교가 막음 · unread 막았는지 확인하지 못해 열지 않음 · failed 안 열림 · empty 열렸지만 메뉴가 없음 */
  access: z.enum(["open", "blocked", "unread", "failed", "empty"]),
  reader: z.enum(["fetch", "browser"]),
  links: z.number(),
  why: z.string().nullable(),
});
export type Site = z.infer<typeof siteSchema>;
export const schoolMapSchema = z.object({
  school: z.string(),
  home: z.string(),
  madeAt: z.string(),
  sites: z.array(siteSchema),
  menu: z.array(menuLinkSchema),
  /** 메뉴에는 없지만 첫 화면의 "더보기"나 공지 글에서 알아낸 게시판 주소 */
  hints: z.array(menuLinkSchema),
  /** 학교 밖 회사가 운영하지만 이 학교만의 주소인 것(행복기숙사) */
  alsoHosts: z.array(z.string()),
  /** 규정관리시스템의 주소. 없으면 null */
  lmx: z.string().nullable(),
});
export type SchoolMap = z.infer<typeof schoolMapSchema>;

const MENU_NOISE =
  /대학원|평생교육|외국인 ?유학생|로그인|개인정보|이메일무단|저작권|새 ?소식|보도|채용|입찰|더보기|^more$|^홈$|^home$|English|영문|facebook|instagram|youtube|블로그|총장|이사|발전기금|동문|산학협력단|연구|VR|QUICK|바로가기$|공고\)|모집 ?공고/i;
const DATED = /20\d\d|\d{1,2}[./]\d{1,2}|안내\)|^\[/;

/** 메뉴로 볼 것만 남긴다. 같은 주소는 먼저 나온 이름을 쓴다 */
export function menuFrom(links: readonly MenuLink[], isOwn: (url: string) => boolean): MenuLink[] {
  const found = new Map<string, MenuLink>();
  for (const link of links) {
    const text = link.text.replace(/\(?새 ?창 ?(?:열림|으로 열기)?\)?|바로가기/g, "").replace(/^[\s·•‧∙>▶-]+/, "").trim();
    // 영어로만 적힌 메뉴는 외국인 학생용이다. 나가는 교환학생 안내가 있는 국제교류 사이트만 남긴다
    if (!/[가-힣]/.test(text) && link.site !== "국제교류") continue;
    if (text.length < 2 || text.length > 28 || MENU_NOISE.test(text) || DATED.test(text) || !isOwn(link.url)) continue;
    if (!found.has(link.url)) found.set(link.url, { ...link, text });
  }
  return [...found.values()];
}

const MORE = /^(?:더 ?보기|more|전체 ?보기|\+|바로 ?가기)$/i;
const LOOKS_LIKE_BOARD = /notice|board|bbs|artcl|community|menu_?id|ntt/i;

/** 첫 화면에 걸린 공지 글이 많은 게시판부터. 장학 글이 걸린 게시판은 앞으로 온다 */
export function boardHints(links: readonly PageLink[], host: string): MenuLink[] {
  const count = new Map<string, number>();
  const add = (url: string | null, points: number): void => {
    if (url !== null && new URL(url).host === host && LOOKS_LIKE_BOARD.test(url)) count.set(url, (count.get(url) ?? 0) + points);
  };
  for (const { text, url } of links) {
    if (MORE.test(text.trim())) add(url, 1);
    else if (text.length >= 10 && /안내|신청|모집|공지|선발|공고/.test(text)) add(listUrlOf(url), /장학|학사|수강|휴학|등록/.test(text) ? 3 : 1);
  }
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([url]) => ({ text: "첫 화면의 공지", url, site: "" }));
}

/** 학교마다 앞 이름이 다른 행복기숙사 주소. 예: kw.happydorm.or.kr */
const SHARED_DORM = /^[\w-]+\.happydorm\.or\.kr$/;

export const ownDomains = (school: School, alsoHosts: readonly string[] = []): ((url: string) => boolean) => {
  const roots = new Set([rootDomain(school.home), ...(school.alsoDomains ?? [])]);
  return (url) => {
    try {
      const { hostname } = new URL(url);
      return alsoHosts.includes(hostname) || [...roots].some((root) => hostname === root || hostname.endsWith(`.${root}`));
    } catch {
      return false;
    }
  };
};

type Opened = { readonly url: string; readonly links: PageLink[]; readonly access: Site["access"]; readonly reader: Site["reader"]; readonly why: string | null };

/** 먼저 그냥 읽고, 메뉴가 거의 없으면 브라우저로 그려 본다 */
async function openMenu(net: Net, browser: Browser | null, url: string, enough: number): Promise<Opened> {
  const got = await net.get(url);
  if (got.why === "blocked" || got.why === "robots-unread") {
    // 그 주소만 막고 첫 화면은 열어 둔 곳이 있다. http로 적혀 있지만 https로만 열리는 곳도 있다
    const { host, origin, protocol, pathname, search } = new URL(url);
    if (got.why === "blocked" && pathname + search !== "/") return openMenu(net, browser, `${origin}/`, enough);
    if (got.why === "robots-unread" && protocol === "http:") return openMenu(net, browser, `https://${host}${pathname}${search}`, enough);
    return { url: got.url, links: [], access: got.why === "blocked" ? "blocked" : "unread", reader: "fetch", why: null };
  }
  const links = linksOf(got.html, got.url);
  if (links.length >= enough || browser === null || (got.status === 0 && /ENOTFOUND|ECONNREFUSED/.test(got.why ?? ""))) {
    return { url: got.url, links, access: got.status !== 200 ? "failed" : links.length > 0 ? "open" : "empty", reader: "fetch", why: got.why };
  }
  const drawn = await browser.get(url);
  const more = linksOf(drawn.html, drawn.url);
  if (more.length <= links.length) return { url: got.url, links, access: links.length > 0 ? "open" : got.status === 200 ? "empty" : "failed", reader: "fetch", why: got.why ?? drawn.why };
  return { url: drawn.url, links: more, access: "open", reader: "browser", why: null };
}

const unique = (links: readonly PageLink[]): PageLink[] => [...new Map(links.map((link) => [`${link.text}\n${link.url}`, link])).values()];

/** 첫 화면의 메뉴가 적을 때: 사이트맵과, 첫 화면에서 이어지는 쪽 몇 개를 더 본다 */
async function widen(net: Net, home: string, links: readonly PageLink[]): Promise<PageLink[]> {
  const host = new URL(home).host;
  const named = links.filter((link) => /사이트 ?맵|site ?map/i.test(link.text)).map((link) => link.url);
  const inside = links.filter((link) => new URL(link.url).host === host && !/로그인|login|english|대학원/i.test(link.text)).map((link) => link.url);
  const guesses = ["/sitemap.do", "/main/sitemap.do", "/kor/sitemap.do"].map((path) => absolute(path, home) ?? home);
  const tries = [...new Set([...named, ...inside.slice(0, 6), ...guesses])].filter((url) => url !== home).slice(0, 8);
  const found: PageLink[] = [...links];
  for (const url of tries) {
    const got = await net.get(url);
    found.push(...linksOf(got.html, got.url));
    if (new Set(found.map((link) => link.url)).size >= THIN_HOME * 2) break;
  }
  return unique(found);
}

export async function makeMap(school: School, net: Net, browser: Browser | null, now: string): Promise<SchoolMap> {
  const home = await openMenu(net, null, school.home, THIN_HOME);
  const alsoHosts = [...new Set(home.links.map((link) => new URL(link.url).hostname).filter((host) => SHARED_DORM.test(host)))];
  const isOwn = ownDomains(school, alsoHosts);
  const own = (links: readonly PageLink[]): PageLink[] => links.filter((link) => isOwn(link.url));
  let homeLinks = own(home.links);
  let homeReader: Site["reader"] = "fetch";
  if (homeLinks.length < THIN_HOME && home.access !== "blocked") {
    homeLinks = own(await widen(net, home.url, homeLinks));
    if (homeLinks.length < THIN_HOME && browser !== null) {
      // 자바스크립트로 그리는 사이트. 첫 화면에도 메뉴가 다 없을 수 있어 안쪽 쪽 두 개까지 그려 본 뒤에 견준다
      const drawn = await browser.get(home.url);
      const shown = own(linksOf(drawn.html, drawn.url));
      const inside = [...shown, ...homeLinks].filter((link) => /안내|장학|학사|교육/.test(link.text) && link.url !== home.url).slice(0, 2);
      const more = await Promise.all(inside.map((link) => browser.get(link.url)));
      const all = unique([...shown, ...more.flatMap((got) => own(linksOf(got.html, got.url)))]);
      if (all.length > homeLinks.length) {
        homeLinks = all;
        homeReader = "browser";
      }
    }
  }
  const sites: Site[] = [
    { role: "main", label: "대표", url: home.url, access: homeLinks.length > 0 ? "open" : home.access, reader: homeReader, links: homeLinks.length, why: home.why },
  ];
  const menu: MenuLink[] = homeLinks.map((link) => ({ ...link, site: "" }));

  const mainHost = new URL(home.url).host;
  const picked = new Map<string, { role: SiteRole; label: string; url: string }>();
  for (const [role, label, words] of ROLE_WORDS) {
    let count = 0;
    for (const link of homeLinks) {
      const { host } = new URL(link.url);
      const named = words.test(link.text) || (role === "dorm" && alsoHosts.includes(host));
      if (host === mainHost || picked.has(host) || !named || NOT_FOR_STUDENTS.test(link.text)) continue;
      picked.set(host, { role, label, url: link.url });
      count += 1;
      if (count >= SITES_PER_LABEL) break;
    }
  }
  const together = limiter(12);
  const inner = await Promise.all(
    [...picked.values()].map(({ role, label, url }) =>
      together(async () => {
        const opened = await openMenu(net, browser, url, THIN_SITE);
        const links = own(opened.links);
        return { site: { role, label, url: opened.url, access: opened.access, reader: opened.reader, links: links.length, why: opened.why } satisfies Site, links };
      }),
    ),
  );
  for (const { site, links } of inner) {
    sites.push(site);
    menu.push(...links.map((link) => ({ ...link, site: site.label })));
  }

  const ruleHosts = homeLinks.filter((link) => /규정|학칙/.test(link.text)).map((link) => new URL(link.url).host).filter((host) => host !== mainHost);
  const roots = [rootDomain(home.url), ...(school.alsoDomains ?? [])];
  const guesses = roots.flatMap((root) => [`rule.${root}`, `rules.${root}`, `law.${root}`, `regulation.${root}`]);
  const lmx = await findLmxHost(net, [...new Set([...ruleHosts, ...guesses])].slice(0, 8));

  return { school: school.name, home: home.url, madeAt: now, sites, menu: menuFrom(menu, isOwn), hints: boardHints(homeLinks, mainHost), alsoHosts, lmx };
}
