/**
 * 긴 글을 좁은 화면에서 읽기 쉽게 나눈다. 줄을 어디서 바꿀지만 정하고, 뜻은 바꾸지 않는다.
 * 문단은 components/site/readable-text.tsx가 그린다.
 */

/** 보이지 않는 글자. 앞 글자와 묶어 여기서는 줄을 바꾸지 않는다(WORD JOINER) */
const JOINER = "\u2060";
/** 보이지 않는 글자. 자리가 모자랄 때만 여기서 줄을 바꾼다(ZERO WIDTH SPACE) */
const SOFT_BREAK = "\u200B";
const ROMAN = "ⅠⅡⅢⅣⅤ";

/** "50만 원"의 빈칸. 앱(apps/mobile)도 쓴다 */
export const MONEY_GAP = /(\d[천만억]) (?=원)/g;
/** 한 덩어리로 읽어야 뜻이 통하는 말. 사이 빈칸에서 줄이 바뀌지 않게 한다: "1월 5일 (화)", "소득 5구간", "적합도 상", "7일 남음", "12학점 이상", "50만 원" */
const KEEP_TOGETHER: readonly RegExp[] = [
  MONEY_GAP,
  /(\d월) (?=\d)/g,
  /(\d일) (?=\([월화수목금토일]\))/g,
  /(소득) (?=\d)/g,
  /(적합도) (?=[상중하\d])/g,
  /(\d(?:일|개|건|구간|학점|점|학년|학기|세|회|시간)?) (?=남음|남았|이상|이하|이내|미만)/g,
];

/** Ⅰ·Ⅱ를 숫자로 적는다. 보이지 않는 글자는 넣지 않으므로 저장할 글에도 쓸 수 있다 */
export function plainNumerals(text: string): string {
  return text.replace(/([가-힣]?)([Ⅰ-Ⅴ])/g, (_, before: string, mark: string) => `${before}${before ? " " : ""}${ROMAN.indexOf(mark) + 1}`);
}

/**
 * 이름·제목을 화면에 그릴 때만 쓴다. 찾기, 저장, 캘린더 내보내기에는 원래 글자를 그대로 쓴다.
 * - 가운뎃점을 앞 글자와 묶어 줄이 "·"로 시작하지 않게 한다(띄어 쓴 " · "도 앞은 줄바꿈 없는 빈칸으로).
 * - Ⅰ·Ⅱ는 제목 글꼴에 없어 막대(ㅣ)처럼 보인다. 숫자로 적는다: "Ⅰ유형" → "1유형", "유형Ⅱ" → "유형 2"
 * - 날짜와 요일, "소득 5구간"처럼 한 덩어리인 말은 두 줄로 갈리지 않게 묶는다.
 */
export function screenText(text: string): string {
  return KEEP_TOGETHER.reduce((out, rule) => out.replace(rule, "$1\u00a0"), plainNumerals(text))
    .replace(/ · /g, "\u00a0· ")
    .replace(/([^\s])·/g, `$1${JOINER}·`);
}

/**
 * 시간표처럼 좁은 칸에 넣는 이름. 휴대폰 한 칸에는 네 글자쯤 들어가서, 다섯~여덟 글자 한글 이름은
 * 가운데에서 나눌 자리를 넣는다("데이터베/이스" 대신 "데이터/베이스"). 더 긴 이름은 칸이 알아서 자른다.
 */
export function cellText(text: string): string {
  return splitMiddle(text, 5, 8).replace(/([가-힣])(\d)/g, `$1${SOFT_BREAK}$2`);
}

/** 목록에 넣는 과목 이름. 띄어쓰기 없는 아홉~열두 글자 이름이 "지역문제의창의적해/결"처럼 한 글자만 남기고 끊기지 않게 한다 */
export function courseText(text: string): string {
  return splitMiddle(text, 9, 12);
}

/** 붙여 쓴 한글이 min~max 글자면 가운데에 줄을 바꿔도 되는 자리를 넣는다 */
function splitMiddle(text: string, min: number, max: number): string {
  return text.replace(/[가-힣]+/g, (run) => {
    if (run.length < min || run.length > max) return run;
    const half = Math.floor(run.length / 2);
    return `${run.slice(0, half)}${SOFT_BREAK}${run.slice(half)}`;
  });
}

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

/** 공고의 기간을 읽기 쉽게: "2026-11-30 00:00 ~ 2026-12-04 23:59" → "11월 30일 ~ 12월 4일". 하루의 처음과 끝은 시각을 뺀다 */
export function periodText(period: string): string {
  return period.replace(/\d{4}-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?/g, (_, month: string, day: string, hour?: string, minute?: string) => {
    const time = !hour || `${hour}:${minute}` === "00:00" || `${hour}:${minute}` === "23:59" ? "" : ` ${Number(hour)}시${minute === "00" ? "" : ` ${Number(minute)}분`}`;
    return `${Number(month)}월 ${Number(day)}일${time}`;
  });
}
