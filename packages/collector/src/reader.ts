import type { Archive } from "./archive.ts";
import type { Browser } from "./browser.ts";
import type { Net } from "./net.ts";
import { bodyOf, commonLines, hasNameList, isLoginPage, looksLikeNameListTitle, pageFrom, type SavedPage } from "./page.ts";

/** 읽지 않은 까닭마다 몇 쪽인지 센다 */
export type ReadStats = { read: number; reused: number; blocked: number; file: number; failed: number; names: number; login: number; drawn: number };

export type Reader = {
  /** 읽어서 보관함에 남긴다. 막았거나 안 열리거나 이름이 늘어선 쪽이면 null */
  readonly read: (url: string) => Promise<SavedPage | null>;
  readonly readAll: (urls: Iterable<string>) => Promise<void>;
  /** 주소가 없는 글을 눌러서 읽는다 */
  readonly follow: (board: string, title: string) => Promise<SavedPage | null>;
  /** 이번에 읽은 쪽 모두 */
  readonly pages: () => SavedPage[];
  /** 글이 거의 없는 쪽을 브라우저로 다시 그려 읽는다. 학사일정처럼 글을 나중에 불러오는 쪽이다 */
  readonly redrawThin: (most: number) => Promise<number>;
  readonly stats: ReadStats;
};

/** 메뉴를 뺀 글이 이보다 적으면 비어 보이는 쪽이다 */
const THIN = 150;

type Options = {
  readonly net: Net;
  readonly browser: Browser | null;
  readonly archive: Archive;
  readonly now: () => string;
  /** 이 시각 뒤에 저장한 것은 다시 열지 않는다 */
  readonly reuseSince: string;
  /** 그냥 읽으면 빈 화면인 사이트 */
  readonly drawnHosts: ReadonlySet<string>;
};

export function createReader({ net, browser, archive, now, reuseSince, drawnHosts }: Options): Reader {
  const stats: ReadStats = { read: 0, reused: 0, blocked: 0, file: 0, failed: 0, names: 0, login: 0, drawn: 0 };
  const done = new Map<string, Promise<SavedPage | null>>();
  const pages = new Map<string, SavedPage>();

  const keep = (page: SavedPage): SavedPage | null => {
    if (isLoginPage(page)) {
      stats.login += 1;
      return null;
    }
    if (hasNameList(page.lines)) {
      stats.names += 1;
      return null;
    }
    archive.save(page);
    pages.set(page.url, page);
    return page;
  };
  const open = async (url: string): Promise<SavedPage | null> => {
    const old = archive.page(url);
    if (old && old.savedAt >= reuseSince) {
      stats.reused += 1;
      pages.set(url, old);
      return old;
    }
    const drawn = browser !== null && drawnHosts.has(new URL(url).host);
    const got = drawn ? await browser.get(url) : await net.get(url);
    if (got.status !== 200 || got.html === "") {
      if (got.why === "blocked" || got.why === "robots-unread") stats.blocked += 1;
      else if (got.why === "file") stats.file += 1;
      else stats.failed += 1;
      return null;
    }
    stats.read += 1;
    if (drawn) stats.drawn += 1;
    return keep(pageFrom(got.html, url, got.url, drawn ? "browser" : "fetch", now()));
  };
  const read = (url: string): Promise<SavedPage | null> => {
    const known = done.get(url) ?? open(url);
    done.set(url, known);
    return known;
  };

  return {
    stats,
    read,
    readAll: async (urls) => {
      await Promise.all([...urls].map(read));
    },
    follow: async (board, title) => {
      if (browser === null || looksLikeNameListTitle(title)) return null;
      const got = await browser.follow(board, title);
      if (got.status !== 200 || got.url === board) {
        stats.failed += 1;
        return null;
      }
      stats.read += 1;
      stats.drawn += 1;
      return keep(pageFrom(got.html, got.url, got.url, "browser", now()));
    },
    pages: () => [...pages.values()],
    redrawThin: async (most) => {
      if (browser === null) return 0;
      const all = [...pages.values()];
      const common = commonLines(all.map((page) => page.lines));
      const size = (page: SavedPage): number => bodyOf(page.lines, common).join("").length;
      const thin = all.filter((page) => page.via === "fetch" && size(page) < THIN).slice(0, most);
      const better = await Promise.all(
        thin.map(async (page) => {
          const got = await browser.get(page.url);
          if (got.status !== 200) return false;
          const drawn = pageFrom(got.html, page.url, got.url, "browser", now());
          if (size(drawn) < size(page) + THIN) return false;
          stats.drawn += 1;
          return keep(drawn) !== null;
        }),
      );
      return better.filter(Boolean).length;
    },
  };
}
