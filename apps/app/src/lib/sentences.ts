/**
 * 긴 글을 좁은 화면에서 읽기 쉽게 나눈다. 줄을 어디서 바꿀지만 정하고 글자는 바꾸지 않는다.
 * 화면은 components/site/readable-text.tsx가 그린다.
 */

/** 점으로 끝나도 문장이 끝난 것이 아닌 영어 줄임말 */
const ABBREVIATION = /(?:^|[\s(,])(?:Inc|Ltd|Co|Corp|No|vs|e\.g|i\.e)$/i;
/** 이보다 짧은 조각("네." 등)은 혼자 두지 않고 다음 문장에 붙인다 */
const MIN_SENTENCE = 6;

/**
 * 글을 문장마다 나눈다. "2026. 12. 31."처럼 숫자 뒤의 점, 괄호나 따옴표 안의 문장은 나누지 않는다.
 * 줄바꿈이 있으면 거기서도 나눈다.
 */
export function splitSentences(text: string): string[] {
  return text.split(/\n+/).flatMap((line) => {
    const out: string[] = [];
    const ends = /[.!?]+\)*\s+/g;
    let start = 0;
    for (let end = ends.exec(line); end; end = ends.exec(line)) {
      const before = line.slice(start, end.index);
      const next = end.index + end[0].length;
      const sentence = line.slice(start, next).trim();
      if (/\d$/.test(before) || ABBREVIATION.test(before) || sentence.length < MIN_SENTENCE) continue;
      const open = sentence.split("(").length > sentence.split(")").length;
      if (open && line.includes(")", next)) continue;
      out.push(sentence);
      start = next;
    }
    const rest = line.slice(start).trim();
    return rest ? [...out, rest] : out;
  });
}

/** 줄을 바꿔도 되는 자리: 띄어 쓴 구분 기호 뒤, 괄호 앞, 날짜(2027-01-07) 앞 */
const UNIT_BREAK = /\s+(?:([·/~+])\s+|(?=\(|\d{4}-\d{2}-\d{2}))/g;

/**
 * " · ", " / ", " ~ "로 이어 붙인 짧은 항목들을 나눈다. 기호는 앞 항목 끝에 붙여 줄이 기호로 시작하지 않게 한다.
 * "교내·교외"처럼 붙여 쓴 가운뎃점은 한 낱말로 본다.
 */
export function splitUnits(text: string): string[] {
  return text
    .replace(UNIT_BREAK, (_, mark?: string) => (mark ? ` ${mark}\n` : "\n"))
    .split("\n")
    .map((unit) => unit.trim())
    .filter(Boolean);
}
