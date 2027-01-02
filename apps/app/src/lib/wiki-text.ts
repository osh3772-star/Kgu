/**
 * 위키 조각의 글(Markdown)을 화면에 그릴 모양으로 나눈다. 위키에서 쓰는 것만 읽는다: 문단, 목록, 표, 굵은 글씨, 링크, 코드.
 * HTML은 만들지 않는다. 화면이 글자를 그대로 그리므로 글 안에 태그가 있어도 실행되지 않는다.
 */

export type WikiSpan =
  | { readonly kind: "text" | "bold" | "code"; readonly text: string }
  | { readonly kind: "link"; readonly text: string; readonly href: string };

export type WikiNode =
  | { readonly kind: "text"; readonly spans: readonly WikiSpan[] }
  | { readonly kind: "list"; readonly ordered: boolean; readonly items: readonly (readonly WikiSpan[])[] }
  | { readonly kind: "table"; readonly head: readonly (readonly WikiSpan[])[]; readonly rows: readonly (readonly (readonly WikiSpan[])[])[] };

/** 위키 안의 다른 글로 가는 링크(dorm-apply.md)는 아직 갈 화면이 없어 글자만 남긴다 */
export function readSpans(text: string): WikiSpan[] {
  const spans: WikiSpan[] = [];
  let at = 0;
  for (const match of text.matchAll(/\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    if (match.index > at) spans.push({ kind: "text", text: text.slice(at, match.index) });
    const [whole, bold, code, label = "", href = ""] = match;
    if (bold !== undefined) spans.push({ kind: "bold", text: bold.replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1") });
    else if (code !== undefined) spans.push({ kind: "code", text: code });
    else if (/^https?:\/\//.test(href)) spans.push({ kind: "link", text: label, href });
    else spans.push({ kind: "text", text: label });
    at = match.index + whole.length;
  }
  if (at < text.length) spans.push({ kind: "text", text: text.slice(at) });
  return spans;
}

const cells = (line: string): WikiSpan[][] => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => readSpans(cell.trim()));

export function readWikiText(markdown: string): WikiNode[] {
  const nodes: WikiNode[] = [];
  for (const block of markdown.replaceAll("\r\n", "\n").split(/\n{2,}/)) {
    const lines = block.split("\n").filter((line) => line.trim());
    if (lines.length === 0) continue;
    if (lines.length > 1 && lines[0]?.trim().startsWith("|") && /^[\s|:-]+$/.test(lines[1] ?? "")) {
      nodes.push({ kind: "table", head: cells(lines[0]), rows: lines.slice(2).map(cells) });
      continue;
    }
    // 문단 바로 아래에 빈 줄 없이 목록이 붙기도 한다
    for (const line of lines) {
      const item = /^\s*(-|\d+\.)\s+(.*)$/.exec(line);
      const last = nodes.at(-1);
      if (!item) nodes.push({ kind: "text", spans: readSpans(line.trim()) });
      else if (last?.kind === "list" && last.ordered === (item[1] !== "-") && line !== lines[0]) {
        nodes[nodes.length - 1] = { ...last, items: [...last.items, readSpans(item[2] ?? "")] };
      } else nodes.push({ kind: "list", ordered: item[1] !== "-", items: [readSpans(item[2] ?? "")] });
    }
  }
  return nodes;
}
