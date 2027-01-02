/** robots.txt를 읽는 순수 함수. 우리를 따로 적은 학교는 없어서 모두에게 적은 규칙(*)만 본다 */
export type RobotsRules = {
  readonly rules: readonly { readonly allow: boolean; readonly path: string }[];
  /** 학교가 적어 둔 읽는 간격. 없으면 0 */
  readonly delayMs: number;
  /** robots.txt를 읽지 못했다. 막은 것과 헷갈리지 않게 따로 적는다 */
  readonly unread?: true;
};

export const ALLOW_ALL: RobotsRules = { rules: [], delayMs: 0 };
/** robots.txt를 읽지 못했을 때. 표준(RFC 9309)대로 열지 않는다 */
export const UNREAD: RobotsRules = { rules: [{ allow: false, path: "/" }], delayMs: 0, unread: true };

const MAX_DELAY_MS = 30_000;

export function parseRobots(text: string): RobotsRules {
  const rules: { allow: boolean; path: string }[] = [];
  let delayMs = 0;
  let forUs = false;
  let previous = "";
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const match = /^\s*([\w-]+)\s*:\s*([^#]*?)\s*(?:#.*)?$/.exec(line);
    if (!match) continue;
    const key = (match[1] ?? "").toLowerCase();
    const value = match[2] ?? "";
    if (key === "user-agent") forUs = (previous === "user-agent" && forUs) || value === "*";
    else if (forUs && (key === "allow" || key === "disallow") && value !== "") rules.push({ allow: key === "allow", path: value });
    else if (forUs && key === "crawl-delay" && Number(value) > 0) delayMs = Math.min(MAX_DELAY_MS, Math.max(delayMs, Number(value) * 1000));
    previous = key;
  }
  return { rules, delayMs };
}

function decoded(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function matches(rule: string, path: string): boolean {
  const ends = rule.endsWith("$");
  const source = decoded(ends ? rule.slice(0, -1) : rule)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${source}${ends ? "$" : ""}`).test(path);
}

/** 가장 길게 맞는 규칙을 따른다. 길이가 같으면 허용이 이긴다 */
export function robotsAllow({ rules }: RobotsRules, pathAndQuery: string): boolean {
  const path = decoded(pathAndQuery);
  let best: { allow: boolean; length: number } = { allow: true, length: -1 };
  for (const rule of rules) {
    if (!matches(rule.path, path)) continue;
    if (rule.path.length > best.length || (rule.path.length === best.length && rule.allow)) best = { allow: rule.allow, length: rule.path.length };
  }
  return best.allow;
}
