import { isLiveBoard, maybeInnerScholarship, rowsOf, searchUrls, walkBoard, type BoardRow, type Walk } from "./board.ts";
import type { Browser } from "./browser.ts";
import { linksOf } from "./html.ts";
import type { AskAi } from "./decision.ts";
import type { MenuLink } from "./map.ts";
import type { Net } from "./net.ts";
import { looksLikeNameListTitle } from "./page.ts";

/** 찾은 게시판. 장학 글만 골라 보는 길이 있으면 listUrl이 그 주소다 */
export type FoundBoard = {
  readonly role: "scholarship" | "notice";
  readonly name: string;
  readonly url: string;
  readonly listUrl: string;
  /** whole 게시판 전체가 장학 · tab 장학 갈래 · search 낱말로 찾기 · mixed 섞여 있음 */
  readonly by: "whole" | "tab" | "search" | "mixed";
  readonly drawn: boolean;
};
export type BoardDeps = { readonly net: Net; readonly browser: Browser | null; readonly today: string; readonly drawnHosts: ReadonlySet<string> };

const share = (rows: readonly BoardRow[]): number => (rows.length === 0 ? 0 : rows.filter((row) => /장학|학자금|등록금/.test(row.title)).length / rows.length);

/** 이름으로 게시판일 만한 메뉴를 고른다. 장학 공지가 먼저, 그다음이 학사와 일반 공지다 */
export function boardCandidates(menu: readonly MenuLink[]): MenuLink[] {
  const score = ({ text, site }: MenuLink): number => {
    const name = text.replace(/\s/g, "");
    if (/장학/.test(name) && /공지|게시판|소식|알림/.test(name)) return 5;
    if (/장학/.test(site) && /공지|게시판|소식/.test(name)) return 5;
    if (site !== "") return 0;
    if (/학사/.test(name) && /공지|게시판|알림/.test(name)) return 4;
    if (/^(?:공지|공지사항|(?:대학|통합|일반|전체|중요|교내)공지(?:사항)?|알림(?:광장|마당|사항|판)?|(?:[A-Z]+)?NOTICE)$/i.test(name)) return 3;
    return /공지/.test(name) && !/입찰|채용|초빙|교직원|입학|대학원|회의/.test(name) ? 2 : 0;
  };
  return menu
    .map((link) => ({ link, points: score(link) }))
    .filter(({ points }) => points > 0)
    .sort((x, y) => y.points - x.points)
    .map(({ link }) => link)
    .slice(0, 6);
}

type Opened = { readonly link: MenuLink; readonly url: string; readonly html: string; readonly rows: readonly BoardRow[]; readonly drawn: boolean };
/** 글 목록을 나중에 불러오는 게시판처럼 보이나. 아무 쪽이나 브라우저로 열지 않으려고 본다 */
const EMPTY_BOARD = /작성일|등록일|조회수?|글쓴이|작성자|boardList|BOARD_SEQ|bbsList/i;

async function openBoard({ net, browser, today, drawnHosts }: BoardDeps, link: MenuLink): Promise<Opened | null> {
  if (!drawnHosts.has(new URL(link.url).host)) {
    const got = await net.get(link.url);
    const rows = got.status === 200 ? rowsOf(got.html, got.url) : [];
    if (isLiveBoard(rows, today)) return { link, url: got.url, html: got.html, rows, drawn: false };
    if (got.status !== 200 || !EMPTY_BOARD.test(got.html)) return null;
  }
  if (browser === null) return null;
  const got = await browser.get(link.url);
  const rows = got.status === 200 ? rowsOf(got.html, got.url) : [];
  return isLiveBoard(rows, today) ? { link, url: got.url, html: got.html, rows, drawn: true } : null;
}

/** 게시판 안에서 장학만 모아 보는 갈래(탭)의 주소 */
function scholarshipTab({ html, url }: Opened): string | null {
  const here = new URL(url);
  const tab = linksOf(html, url).find(({ text, url: next }) => {
    const target = new URL(next);
    return /^[^가-힣]*(?:등록 ?\/ ?장학|장학 ?\/ ?등록|장학(?:금|공지|\/대출)?|학자금)[^가-힣]*$/.test(text) && target.host === here.host && target.pathname === here.pathname && target.search !== here.search;
  });
  return tab?.url ?? null;
}

/** 장학 게시판 하나와 공지 게시판 하나를 찾는다. 둘 다 찾으면 더 열지 않는다 */
export async function findBoards(deps: BoardDeps, menu: readonly MenuLink[], hints: readonly MenuLink[] = []): Promise<FoundBoard[]> {
  const candidates = [...new Map([...boardCandidates(menu), ...hints].map((link) => [link.url, link])).values()].slice(0, 10);
  const opened: Opened[] = [];
  const isWhole = ({ rows }: Opened): boolean => share(rows) >= 0.6;
  for (const link of candidates) {
    const board = await openBoard(deps, link);
    if (board) opened.push(board);
    if (opened.some(isWhole) && opened.some((one) => !isWhole(one))) break;
  }
  if (opened.length === 0) return [];
  const found: FoundBoard[] = [];
  const as = (role: FoundBoard["role"], board: Opened, listUrl: string, by: FoundBoard["by"], drawn = board.drawn): FoundBoard => ({ role, name: board.link.text, url: board.url, listUrl, by, drawn });

  const general = opened.filter((board) => !isWhole(board)).sort((x, y) => Number(/학사/.test(y.link.text)) - Number(/학사/.test(x.link.text)))[0];
  if (general) found.push(as("notice", general, general.url, "mixed"));
  const whole = opened.filter(isWhole).sort((x, y) => share(y.rows) - share(x.rows) || y.rows.length - x.rows.length)[0];
  if (whole) return [...found, as("scholarship", whole, whole.url, "whole")];

  // 섞인 게시판에서 장학 갈래를 찾고, 없으면 "장학"으로 찾아 본다. 나온 글이 정말 장학인지 확인한다
  for (const board of opened) {
    const tab = scholarshipTab(board);
    for (const [url, by] of [...(tab ? [[tab, "tab"] as const] : []), ...searchUrls(board.html, board.url, "장학").map((next) => [next, "search"] as const)]) {
      const got = await deps.net.get(url);
      const rows = got.status === 200 ? rowsOf(got.html, got.url) : [];
      if (rows.length >= 5 && share(rows) >= 0.6) return [...found, as("scholarship", board, url, by, false)];
    }
  }
  const most = [...opened].sort((x, y) => share(y.rows) - share(x.rows))[0];
  return most ? [...found, as("scholarship", most, most.url, "mixed")] : found;
}

export const walkFound = (deps: BoardDeps, board: FoundBoard, since: string, most: number): Promise<Walk> =>
  walkBoard(deps.net, deps.browser, board.listUrl, { since, most, today: deps.today, drawn: board.drawn });

const OUTSIDE_GIVER = /재단법인|\(재\)|(?<!한국)장학재단|장학회|시청|도청|군청|구청|협회|은행장|그룹|주식회사|\(주\)/;
/**
 * AI를 못 부를 때: 글 앞쪽에 학교 밖에서 주는 사람이 둘 넘게 나오면 교내장학금이 아니다.
 * 국가장학금과 한국장학재단은 세지 않는다. 교내장학금 글에도 "국가장학금을 먼저 신청하라"는 말이 흔하다.
 */
export function ownByCode(title: string, lines: readonly string[]): boolean {
  if (/교내/.test(title)) return true;
  return lines.slice(0, 40).filter((line) => OUTSIDE_GIVER.test(line)).length < 2;
}

/** 본문까지 보고 다시 정한다. 제목만으로는 재단 장학금을 학교가 대신 알리는 글이 섞인다 */
export async function isOwnScholarship(ask: AskAi, title: string, lines: readonly string[]): Promise<boolean> {
  const answer = await ask(`대학 공지\n제목: ${title}\n본문:\n${lines.join("\n").slice(0, 2500)}`, {
    q: {
      type: "noul",
      instructions: "이 글의 장학금은 이 대학이 학부 재학생에게 직접 주는 교내장학금이고, 학생이 신청하는 것인가? 국가·한국장학재단·지자체·기업·외부 재단의 장학금을 학교가 대신 알리거나 추천하는 글이거나, 대학원생·외국인만 대상이면 아니다.",
    },
  });
  return answer === null ? ownByCode(title, lines) : (answer["q"]?.noul ?? 0) >= 0.5;
}

/** 교내장학금에 흔한 이름. AI를 못 부를 때 제목으로 고른다 */
const INNER_NAME = /교내|성적|학업|향상|우수|봉사|공로|근로|가족|형제|남매|보훈|복지|면학|희망|어학|자격증|감면|가계|곤란|긴급|마일리지|비교과|총장|동문|튜터|멘토|조교/;
const OUTSIDE_NAME = /[가-힣]{2,}(?:시|군|구|도)(?:민|\s)?\s*(?:인재|장학|대학생)|문화재단|로타리|라이온스|그룹|㈜|\(주\)|육영|청소년|미래에셋|삼성|현대|롯데|농협|새마을/;
/** "2027학년도 1학기 화도장학금 신청"처럼 학기마다 신청을 받는 것은 이름을 몰라도 그 학교 장학금일 때가 많다 */
const EVERY_TERM = /학기.*장학금.*신청|장학금.*학기.*신청/;
const innerByName = (title: string): boolean => (INNER_NAME.test(title) || EVERY_TERM.test(title)) && !OUTSIDE_NAME.test(title);

/** 이 학교가 직접 주는 장학금을 재학생이 신청하라는 글인가. 제목으로 먼저 거르고 AI가 정한다 */
export async function innerScholarships(ask: AskAi, rows: readonly BoardRow[]): Promise<BoardRow[]> {
  const maybe = rows.filter((row) => maybeInnerScholarship(row.title) && !looksLikeNameListTitle(row.title));
  const answers = await Promise.all(
    maybe.map((row) =>
      ask(`대학 공지 제목: ${row.title}`, {
        q: {
          type: "noul",
          instructions: "이 대학이 직접 주는 교내장학금을 학부 재학생이 신청하라고 안내하는 글인가? 외부 재단, 지자체, 기업, 정부의 장학금이거나 대학원생·외국인 대상이면 아니다.",
        },
      }),
    ),
  );
  return maybe.filter((row, at) => (answers[at] === null ? innerByName(row.title) : (answers[at]?.["q"]?.noul ?? 0) >= 0.6)).sort((a, b) => b.date.localeCompare(a.date));
}
