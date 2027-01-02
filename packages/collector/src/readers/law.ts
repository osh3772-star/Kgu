import { linesOf, plain } from "../html.ts";
import type { Net } from "../net.ts";
import type { SavedPage } from "../page.ts";
import { revisedOn } from "./lmx.ts";

/** 국가법령정보센터의 대학 학칙. 국공립 대학 42곳의 학칙이 있다. 홈페이지를 막은 학교도 여기서는 읽힌다 */
const LIST = "https://www.law.go.kr/LSW/schlPubRulScListR.do";
const TEXT = "https://www.law.go.kr/LSW/schlPubRulInfoR.do?schlPubRulSeq=";

export type LawRule = { readonly id: string; readonly name: string; readonly startsOn: string | null };

const shortName = (school: string): string => school.replace(/^국립/, "").replace(/\s/g, "");

/** 목록에서 그 학교의 학칙만 고른다. "충북대학교"로 찾으면 "충북보건과학대학교"도 나오기 때문이다 */
export function lawRulesOf(html: string, school: string): LawRule[] {
  const found: LawRule[] = [];
  for (const match of html.matchAll(/<(li|tr)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)) {
    const inner = match[2] ?? "";
    const id = /(?:schlPubRulSeq=|lsViewSchlPubRul\w*\(\s*['"]?)(\d{5,})/.exec(inner)?.[1] ?? /['"(](\d{10,})['",)]/.exec(inner)?.[1];
    const name = plain(inner).replace(/새창으로 열기/g, "").trim();
    const flat = name.replace(/\s/g, "");
    if (id === undefined || !/학칙/.test(flat) || !new RegExp(`(?:^|국립|\\d\\.?)${shortName(school)}(?:\\([^)]*\\))?학칙`).test(flat)) continue;
    const date = /시행\s*(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/.exec(name);
    found.push({ id, name: name.slice(0, 80), startsOn: date ? `${date[1]}-${(date[2] ?? "").padStart(2, "0")}-${(date[3] ?? "").padStart(2, "0")}` : null });
  }
  return found;
}

export async function findLawRule(net: Net, school: string): Promise<LawRule | null> {
  const form = new URLSearchParams({ q: `${shortName(school)} 학칙`, outmax: "50", section: "schlPubRulNm", pg: "1", fsort: "21,10,30", lsType: "" }).toString();
  const got = await net.get(LIST, { form, ms: 20_000, exact: true });
  return lawRulesOf(got.html, school)[0] ?? null;
}

export async function readLawRule(net: Net, rule: LawRule, savedAt: string): Promise<SavedPage | null> {
  const url = TEXT + rule.id;
  const got = await net.get(url, { ms: 20_000, exact: true });
  const lines = linesOf(got.html);
  if (got.status !== 200 || !/제1조/.test(lines.join(""))) return null;
  return { url, finalUrl: got.url, title: rule.name, savedAt, via: "law", modifiedOn: rule.startsOn ?? revisedOn(lines), lines, links: [], images: [], files: [] };
}
