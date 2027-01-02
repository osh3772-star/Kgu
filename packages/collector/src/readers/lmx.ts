import { linesOf } from "../html.ts";
import type { Net } from "../net.ts";
import type { SavedPage } from "../page.ts";

/**
 * 규정관리시스템(lmxsrv). 학교 100곳 가운데 23곳이 같은 프로그램을 쓴다.
 * 목록 한 번이면 모든 규정의 이름과 번호가 나오고, 번호로 글 전체를 읽는다.
 */
export type Regulation = { readonly id: string; readonly history: string; readonly name: string };

const TREE = "/lmxsrv/law/lawTree.do";

/** 글 속에 들어 있는 첫 JSON 배열을 꺼낸다. 화면 코드 안에 목록이 섞여 있다 */
function firstArray(text: string): unknown[] {
  const start = text.search(/\[\s*\{\s*"/);
  if (start < 0) return [];
  let depth = 0;
  let quoted = false;
  for (let at = start; at < text.length; at += 1) {
    const char = text[at];
    if (quoted) {
      if (char === "\\") at += 1;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "[" || char === "{") depth += 1;
    else if (char === "]" || char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          const value: unknown = JSON.parse(text.slice(start, at + 1));
          return Array.isArray(value) ? value : [];
        } catch {
          return [];
        }
      }
    }
  }
  return [];
}

/** 묶음(폴더)은 번호가 없어 빠진다 */
export function regulationsOf(tree: string): Regulation[] {
  const found: Regulation[] = [];
  for (const row of firstArray(tree)) {
    if (typeof row !== "object" || row === null) continue;
    const { id, hseq, name } = row as { id?: unknown; hseq?: unknown; name?: unknown };
    const history = String(hseq ?? "");
    if (!/^[1-9]\d*$/.test(history) || typeof name !== "string") continue;
    found.push({ id: String(id), history, name: name.replace(/\s+/g, " ").trim() });
  }
  return found;
}

/** 이 학교가 이 프로그램을 쓰나. 쓰면 앞 주소(https://rule.kw.ac.kr)를 돌려준다 */
export async function findLmxHost(net: Net, hosts: readonly string[]): Promise<string | null> {
  const tried = await Promise.all(
    hosts.map(async (host) => {
      for (const scheme of ["https", "http"]) {
        const origin = `${scheme}://${host}`;
        const got = await net.get(origin + TREE, { ms: 10_000, exact: true });
        if (got.status === 200 && regulationsOf(got.html).length > 0) return origin;
        if (got.status > 0 || /^blocked$|ENOTFOUND/.test(got.why ?? "")) return null;
      }
      return null;
    }),
  );
  return tried.find((origin) => origin !== null) ?? null;
}

/** 기준표에 쓰는 규정만 고른다. [찾을 이름, 많아야 몇 개] */
const WANTED: readonly (readonly [RegExp, number])[] = [
  [/학칙/, 3],
  [/장학/, 4],
  [/졸업|유예|인증/, 3],
  [/계절/, 1],
  [/수업|성적|학사 ?운영|학사 ?관리|이수|전공|재수강|출결|출석/, 5],
  [/생활관|기숙사|학사관|사생/, 2],
  [/현장실습/, 1],
  [/도서관|정보원|정보관/, 2],
  [/등록금|수업료|납입금/, 2],
  [/교환|국제교류|학점교류|파견/, 2],
  [/예비군|증명|학생증|주차|동아리|상담|보건|장애|체육시설|시설물|대관|비교과|마일리지/, 8],
];
const NOT_WANTED = /대학원|교직원|교원|외국인|평생교육|산업체|위원회|부속(?:초|중|고|유)|병원|연구|직원|조교/;

export function wantedRegulations(all: readonly Regulation[]): Regulation[] {
  const picked = new Map<string, Regulation>();
  for (const [words, most] of WANTED) {
    let count = 0;
    for (const rule of all) {
      if (count >= most) break;
      if (!words.test(rule.name) || NOT_WANTED.test(rule.name) || picked.has(rule.id)) continue;
      picked.set(rule.id, rule);
      count += 1;
    }
  }
  return [...picked.values()];
}

export const regulationUrl = (origin: string, rule: Regulation): string => `${origin}/lmxsrv/law/lawFullContent.do?SEQ=${rule.id}&SEQ_HISTORY=${rule.history}`;

/** 글에 적힌 가장 늦은 개정일이나 시행일 */
export function revisedOn(lines: readonly string[]): string | null {
  let latest: string | null = null;
  for (const line of lines) {
    for (const match of line.matchAll(/(?:개정|시행|제정)[^\d]{0,6}(20\d\d|19\d\d)\s*[.\-년]\s*(\d{1,2})\s*[.\-월]\s*(\d{1,2})|(20\d\d|19\d\d)\s*[.\-년]\s*(\d{1,2})\s*[.\-월]\s*(\d{1,2})\s*[.일]?\s*(?:\)|,)?\s*(?:개정|시행|제정)/g)) {
      const date = `${match[1] ?? match[4]}-${(match[2] ?? match[5] ?? "").padStart(2, "0")}-${(match[3] ?? match[6] ?? "").padStart(2, "0")}`;
      if (!Number.isNaN(Date.parse(date)) && (latest === null || date > latest)) latest = date;
    }
  }
  return latest;
}

export async function listRegulations(net: Net, origin: string): Promise<Regulation[]> {
  return regulationsOf((await net.get(origin + TREE, { ms: 20_000, exact: true })).html);
}

export async function readRegulation(net: Net, origin: string, rule: Regulation, savedAt: string): Promise<SavedPage | null> {
  const url = regulationUrl(origin, rule);
  const got = await net.get(url, { ms: 20_000, exact: true });
  const lines = linesOf(got.html);
  if (got.status !== 200 || lines.join("").length < 100) return null;
  return { url, finalUrl: got.url, title: rule.name, savedAt, via: "lmx", modifiedOn: revisedOn(lines), lines, links: [], images: [], files: [] };
}
