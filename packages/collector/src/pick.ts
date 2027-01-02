import { menuScore } from "./clues.ts";
import { isFileUrl, type PageLink } from "./html.ts";
import { hasWord, type InfoItem } from "./items.ts";
import type { AskAi } from "./decision.ts";
import type { MenuLink } from "./map.ts";
import { looksLikeNameListTitle, type SavedPage } from "./page.ts";

/** 볼 만한 쪽과 그 확률 */
export type Candidate = { readonly text: string; readonly url: string; readonly p: number };
/** 한 번에 물어볼 수 있는 가짓수 */
const AT_ONCE = 240;

/** 이름 여럿 가운데 답이 있을 것을 고른다. 240개씩 나눠 묻고 확률을 모은다 */
async function choose<T extends { readonly text: string; readonly url: string }>(
  ask: AskAi,
  state: string,
  instructions: string,
  list: readonly T[],
  label: (link: T) => string,
  least: number,
  most: number,
): Promise<Candidate[]> {
  const found: Candidate[] = [];
  for (let start = 0; start < list.length; start += AT_ONCE) {
    const part = list.slice(start, start + AT_ONCE);
    const criteria: Record<string, string> = Object.fromEntries(part.map((link, at) => [`m${at}`, label(link)]));
    criteria["none"] = "맞는 것이 없다";
    const answer = await ask(state, { q: { type: "choice", instructions, criteria } });
    for (const [key, p] of Object.entries(answer?.["q"]?.probabilities ?? {})) {
      const link = key === "none" ? undefined : part[Number(key.slice(1))];
      if (link && p >= least) found.push({ text: link.text, url: link.url, p });
    }
  }
  return found.sort((a, b) => b.p - a.p).slice(0, most);
}

/** 이름이 이만큼 맞으면 AI에게 묻지 않는다. "휴학"이라고 적힌 메뉴가 그렇다 */
export const SURE_NAME = 0.75;

/** 코드가 이름만 보고 고른다. 대학 12곳에서 답이 나온 메뉴 이름을 쓴다 */
export function pickByName<T extends MenuLink>(item: InfoItem, links: readonly T[], most = 3): Candidate[] {
  return links
    .map((link) => ({ text: link.text, url: link.url, p: Math.min(0.95, menuScore(item, link) / 3.4) }))
    .filter(({ p }) => p > 0)
    .sort((a, b) => b.p - a.p)
    .slice(0, most);
}

/** 코드가 고른 것을 앞에 두고, 이름이 뚜렷하지 않을 때만 AI가 고른 것을 더한다 */
export async function pickTogether(byName: readonly Candidate[], askMore: () => Promise<Candidate[]>): Promise<Candidate[]> {
  if ((byName[0]?.p ?? 0) >= SURE_NAME) return [...byName];
  const more = await askMore();
  return [...new Map([...more, ...byName].map((one) => [one.url, one])).values()].sort((a, b) => b.p - a.p);
}

/** 공지 제목에 그 칸의 낱말이 있고 안내하는 글인 것. 새 글부터 */
export const pickNoticesByName = (item: InfoItem, notices: readonly PageLink[]): Candidate[] =>
  notices.filter((notice) => hasWord(item, notice.text)).slice(0, 2).map((notice) => ({ ...notice, p: 0.5 }));

/** 첫 번째: 지도의 메뉴에서 고른다 */
export const pickFromMenu = (ask: AskAi, item: InfoItem, menu: readonly MenuLink[]): Promise<Candidate[]> =>
  choose(
    ask,
    `대학 홈페이지의 메뉴에서 학부 재학생에게 필요한 안내를 찾는다. 찾는 것: ${item.name}. ${item.counts}.`,
    `${item.name}에 대한 안내가 적혀 있을 가능성이 가장 큰 메뉴는?`,
    menu,
    (link) => (link.site ? `${link.text} (${link.site} 사이트)` : link.text),
    0.02,
    4,
  );

const INSIDE_NOISE =
  /대학원|평생교육|외국인 ?유학생|로그인|개인정보|이메일무단|저작권|보도|입찰|더보기|^more$|^홈$|^home$|English|facebook|instagram|youtube|블로그|총장|이사회|발전기금|^\d+$|이전|다음|처음|마지막|목록|공유|인쇄|TOP|메뉴 ?(?:열기|닫기)/i;

export type InsideLink = MenuLink & { readonly from: string; readonly fresh: boolean };

/** 읽은 쪽 안에서 새로 나온 메뉴. 지도에 없던 것이 앞에 온다 */
export function insideLinks(pages: readonly SavedPage[], menu: readonly MenuLink[], isOwn: (url: string) => boolean): InsideLink[] {
  const read = new Set(pages.map((page) => page.url));
  const names = new Map(menu.map((link) => [link.url, link.text]));
  const found = new Map<string, InsideLink>();
  for (const page of pages) {
    for (const link of page.links) {
      if (read.has(link.url) || found.has(link.url) || link.text.length < 2 || link.text.length > 44) continue;
      if (INSIDE_NOISE.test(link.text) || isFileUrl(link.url) || !isOwn(link.url)) continue;
      found.set(link.url, { ...link, site: "", from: names.get(page.url) ?? "", fresh: !names.has(link.url) });
    }
  }
  for (const link of menu) if (!read.has(link.url) && !found.has(link.url)) found.set(link.url, { ...link, from: link.site ? `${link.site} 사이트` : "", fresh: false });
  return [...found.values()].sort((a, b) => Number(b.fresh) - Number(a.fresh)).slice(0, AT_ONCE * 4);
}

/** 두 번째: 아직 빈 칸만, 읽은 쪽 안의 메뉴까지 넣고 다시 고른다 */
export const pickFromInside = (ask: AskAi, item: InfoItem, links: readonly InsideLink[]): Promise<Candidate[]> =>
  choose(
    ask,
    `대학 홈페이지에서 학부 재학생에게 필요한 안내를 찾는다. 찾는 것: ${item.name}. ${item.counts}.`,
    `${item.name}에 대한 안내가 적혀 있을 가능성이 가장 큰 것은?`,
    links,
    (link) => (link.from ? `${link.text} (${link.from} 안)` : link.text).slice(0, 70),
    0.03,
    4,
  );

const NOTICE_WORDS = /안내|신청|모집|공고|일정|선발|시행|운영|기준|방법|변경/;
const NOTICE_NOISE = /대학원|외국인|교원|직원|채용|입찰|교수|시간강사|조교|연기|취소/;

/** 공지 제목으로 볼 것. 학생 이름이 있을 글은 뺀다 */
export function noticeTitles(links: readonly PageLink[], read: ReadonlySet<string>, isOwn: (url: string) => boolean): PageLink[] {
  const found = new Map<string, PageLink>();
  for (const link of links) {
    if (read.has(link.url) || found.has(link.url) || link.text.length < 7 || !isOwn(link.url) || isFileUrl(link.url)) continue;
    if (!NOTICE_WORDS.test(link.text) || NOTICE_NOISE.test(link.text) || looksLikeNameListTitle(link.text)) continue;
    found.set(link.url, link);
  }
  return [...found.values()].slice(0, AT_ONCE * 2);
}

/** 세 번째: 그래도 빈 칸은 공지 제목에서 찾는다 */
export const pickFromNotices = (ask: AskAi, item: InfoItem, notices: readonly PageLink[]): Promise<Candidate[]> =>
  choose(ask, `대학 공지 제목이다. 학부생이 "${item.questions.join(" / ")}"라고 물었다.`, "답이 적혀 있을 가능성이 가장 큰 글은?", notices, (link) => link.text.slice(0, 60), 0.1, 2);

/** 고른 것 가운데 실제로 열 주소. 첫째는 늘 열고, 나머지는 확률이 어느 정도일 때만 연다 */
export function worthReading(picks: Iterable<readonly Candidate[]>, most: number, least: number): string[] {
  const urls = new Set<string>();
  for (const candidates of picks) candidates.slice(0, most).forEach((candidate, at) => (at === 0 || candidate.p >= least) && urls.add(candidate.url));
  return [...urls];
}
