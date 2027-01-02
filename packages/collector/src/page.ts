import { createHash } from "node:crypto";

import { filesOf, imagesOf, linesOf, linksOf, modifiedOn, tabsOf, titleOf, type PageLink } from "./html.ts";

/** 읽은 쪽 하나. 보관함에 이 모양으로 남긴다 */
export type SavedPage = {
  readonly url: string;
  /** 넘어간 끝의 주소 */
  readonly finalUrl: string;
  readonly title: string;
  readonly savedAt: string;
  /** fetch 그냥 읽음 · browser 브라우저로 그려서 읽음 · lmx 규정관리시스템 · law 국가법령정보센터 */
  readonly via: "fetch" | "browser" | "lmx" | "law";
  /** 쪽에 적힌 최종수정일이나 규정의 개정일 */
  readonly modifiedOn: string | null;
  readonly lines: readonly string[];
  readonly links: readonly PageLink[];
  readonly images: readonly string[];
  /** 붙임 파일. 이름과 주소만 적는다 */
  readonly files: readonly PageLink[];
};

export function pageFrom(html: string, url: string, finalUrl: string, via: SavedPage["via"], savedAt: string): SavedPage {
  const lines = linesOf(html);
  const links = [...linksOf(html, finalUrl), ...tabsOf(html, finalUrl)];
  return {
    url,
    finalUrl,
    title: titleOf(html),
    savedAt,
    via,
    modifiedOn: modifiedOn(lines),
    lines,
    links,
    images: imagesOf(html, finalUrl),
    files: filesOf(links),
  };
}

/** 여러 쪽에 똑같이 나오는 줄. 메뉴와 꼬리말이다. 쪽의 30%(적어도 4쪽)에 나오면 그렇게 본다 */
export function commonLines(pages: readonly (readonly string[])[]): ReadonlySet<string> {
  const count = new Map<string, number>();
  for (const lines of pages) for (const line of new Set(lines)) count.set(line, (count.get(line) ?? 0) + 1);
  const enough = Math.max(4, pages.length * 0.3);
  return new Set([...count].filter(([, seen]) => seen >= enough).map(([line]) => line));
}

export const bodyOf = (lines: readonly string[], common: ReadonlySet<string>): string[] => lines.filter((line) => !common.has(line));

const MENU_RUN = 5;
/**
 * 링크 글자만 다섯 줄 넘게 이어진 곳은 메뉴로 보고 뺀다. 몇 쪽만 읽은 사이트는 "여러 쪽에 나오는 줄"로는 메뉴를 가릴 수 없다.
 * 학과나 동아리 목록처럼 링크가 곧 내용인 칸에는 쓰지 않는다.
 */
export function withoutMenus(lines: readonly string[], links: readonly PageLink[]): string[] {
  const names = new Set(links.filter((link) => link.text.length <= 30).map((link) => link.text));
  const kept: string[] = [];
  let run: string[] = [];
  const close = (): void => {
    if (run.length < MENU_RUN) kept.push(...run);
    run = [];
  };
  for (const line of lines) {
    if (names.has(line)) run.push(line);
    else {
      close();
      kept.push(line);
    }
  }
  close();
  return kept;
}

const ALWAYS_MOVING = /조회\s*수?|방문자|접속자|오늘\s*[:：]?\s*\d|^\d[\d,]*$|\d{1,2}:\d{2}:\d{2}|csrf|token/i;

/** 내용이 바뀌었는지 볼 지문. 메뉴와 조회수처럼 늘 바뀌는 줄은 뺀다 */
export function fingerprint(lines: readonly string[], common: ReadonlySet<string>): string {
  const kept = bodyOf(lines, common).filter((line) => !ALWAYS_MOVING.test(line));
  return createHash("sha256").update(kept.join("\n")).digest("hex");
}

/** 로그인하라는 화면인가. 글이 아니므로 남기지 않는다 */
export function isLoginPage({ title, finalUrl, lines }: Pick<SavedPage, "title" | "finalUrl" | "lines">): boolean {
  const { hostname, pathname } = new URL(finalUrl);
  return lines.length < 120 && (/로그인|login|sign ?in/i.test(title) || /^(?:sso|login|auth)\./i.test(hostname) || /\/(?:login|sso|auth)[^/]*$/i.test(pathname));
}

const NAME_LIST_TITLE = /명단|합격자|당첨자|수혜자|선발자\s*(?:발표|공고|안내)|(?:선발|심사|추첨|합격)\s*결과|결과\s*(?:발표|공고|안내)/;
/** 제목만 보고 학생 이름이 있을 글인지. 이런 글은 열지 않는다 */
export const looksLikeNameListTitle = (title: string): boolean => NAME_LIST_TITLE.test(title);

/**
 * 학생 이름이나 학번이 늘어선 쪽인가. 그런 쪽은 저장하지 않는다.
 * 가린 이름(김*민)과 학번 모양의 숫자를 센다. 날짜(20270119)는 학번으로 세지 않는다.
 */
export function hasNameList(lines: readonly string[]): boolean {
  const found = new Set<string>();
  for (const line of lines) {
    for (const [name] of line.matchAll(/(?<![가-힣])[가-힣][*○◯〇●][*○◯〇●가-힣]{1,2}(?![가-힣])/g)) found.add(name);
    for (const [id] of line.matchAll(/(?<![\d-])(?:19|20)\d{2}[\d*xX]{4,6}(?![\d-])/g)) {
      const date = /^(\d{4})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(id);
      if (!date) found.add(id);
    }
  }
  return found.size >= 8;
}
