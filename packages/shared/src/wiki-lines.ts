/**
 * 위키 조각을 한 줄(문장, 목록 한 칸, 표 한 줄)씩 나누고, 고른 줄만 다시 글로 잇는다.
 *
 * 챗봇의 AI는 답을 쓰지 않고 줄 번호만 고른다. 학생에게 보이는 글자는 검수한 글 그대로라서 지어낸 말이 들어갈 자리가 없다.
 * 서버는 번호만 보내고, 브라우저가 같은 함수로 글을 잇는다.
 */

export type WikiLine = {
  /** step은 순서가 있는 목록 */
  readonly kind: "sentence" | "item" | "step" | "row";
  /** 글자 그대로. 굵은 글씨와 링크 표시도 남아 있다 */
  readonly text: string;
  /** 같은 문단, 목록, 표면 같은 번호 */
  readonly block: number;
  /** 표의 머리글 두 줄. 표가 아니면 null */
  readonly head: string | null;
};

const TABLE_RULE = /^\|[\s|:-]+$/;
const LIST_MARK = /^\s*(-|\d+\.)\s+/;
/** 마침표 뒤에 굵은 글씨 표시나 괄호가 붙기도 한다 */
const SENTENCE = /.+?[.?!][*`)”"]*(?=\s|$)|.+$/g;

export function wikiLines(body: string): readonly WikiLine[] {
  const lines: WikiLine[] = [];
  let block = 0;
  for (const part of body.replaceAll("\r\n", "\n").split(/\n{2,}/)) {
    const rows = part.split("\n").map((row) => row.trim()).filter(Boolean);
    if (rows[0]?.startsWith("|") && TABLE_RULE.test(rows[1] ?? "")) {
      block += 1;
      const head = rows.slice(0, 2).join("\n");
      for (const text of rows.slice(2)) lines.push({ kind: "row", text, block, head });
      continue;
    }
    let before: WikiLine["kind"] | null = null;
    for (const row of rows) {
      const mark = LIST_MARK.exec(row)?.[1];
      const kind = mark === undefined ? "sentence" : mark === "-" ? "item" : "step";
      // 문단 바로 아래에 빈 줄 없이 목록이 붙기도 한다
      if (kind !== before || kind === "sentence") block += 1;
      before = kind;
      const texts = kind === "sentence" ? (row.match(SENTENCE) ?? []).map((text) => text.trim()) : [row];
      for (const text of texts) lines.push({ kind, text, block, head: null });
    }
  }
  return lines;
}

/** 앞 문장에 붙은 예외. 앞 문장을 보여 주면 이것도 보여 준다 */
const EXCEPTION = /^(?:\*\*)?(?:다만|단,|하지만|그러나|대신)/;
/** 앞 문장이 있어야 알아듣는 말. 이것을 고르면 앞 문장도 보여 준다 */
const LEANS = /^(?:\*\*)?(?:다만|단,|하지만|그러나|대신|그래도|그래서|그러니|그러면|그때|이때|그중|그것|이것|그렇게|[그이] |여기|거기|둘 |셋 |모두 )|여기에/;
/** 언제 것인지 밝히거나 바뀔 수 있다고 알리는 말. 답만 떼어 보여 줄 때 빠지면 지난 자료를 지금 것으로 안다 */
const DATED = /\d{4}(?:년|학년도)[^.]*기준이|바뀔 수 있|바뀌었을 수|안내라서/;

/**
 * 고른 줄(1부터 센 번호)을 글로 잇는다. 빠지면 뜻이 달라지는 줄은 같이 넣는다.
 * 쓸 번호가 하나도 없으면 null이고, 그때는 글을 통째로 보여 준다.
 */
export function wikiExcerpt(body: string, picked: readonly number[]): string | null {
  const lines = wikiLines(body);
  const chosen = new Set(picked.map((number) => lines[number - 1]).filter((line) => line !== undefined));
  if (chosen.size === 0) return null;
  // 순서가 있는 일을 둘 넘게 골랐으면 나머지 순서도 넣는다. 하나만 물었으면 그것만 답한다
  const steps = [...chosen].filter(({ kind }) => kind === "step");
  const whole = steps.length > 1 ? steps[0]?.block : undefined;
  const before = (at: number): WikiLine | undefined => (lines[at - 1]?.block === lines[at]?.block ? lines[at - 1] : undefined);
  lines.forEach((line, at) => {
    const said = before(at);
    if (line.block === whole || DATED.test(line.text) || (said && chosen.has(said) && EXCEPTION.test(line.text))) chosen.add(line);
  });
  for (let at = lines.length - 1; at > 0; at -= 1) {
    const [line, said] = [lines[at], before(at)];
    if (line && said && chosen.has(line) && LEANS.test(line.text)) chosen.add(said);
  }
  const blocks = new Map<number, WikiLine[]>();
  for (const line of lines) if (chosen.has(line)) blocks.set(line.block, [...(blocks.get(line.block) ?? []), line]);
  return [...blocks.values()]
    .map((group) => {
      const texts = group.map(({ text }) => text);
      const [first] = group;
      if (first?.kind === "sentence") return texts.join(" ");
      // 목록에서 하나만 골랐으면 점이나 번호 없이 문장으로 보여 준다
      if (first?.kind !== "row" && group.length === 1) return texts[0]?.replace(LIST_MARK, "") ?? "";
      return [...(first?.head ? [first.head] : []), ...texts].join("\n");
    })
    .join("\n\n");
}

/** AI가 읽을 글자만 남긴다. 링크 주소, 굵은 글씨, 목록 표시를 뺀다 */
export const bareWikiText = (text: string): string =>
  text
    .replace(/\]\([^)]*\)/g, "]")
    .replace(/[*`[\]]/g, "")
    .replace(/^\||\|$/g, "")
    .replace(LIST_MARK, "")
    .replace(/\s+/g, " ")
    .trim();
