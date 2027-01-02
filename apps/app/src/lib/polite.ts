/**
 * 위키 글의 끝말만 "~해요"로 바꾼다. "재수강은 C+ 이하인 과목만 된다." → "… 과목만 돼요."
 * 검수한 글을 챗봇의 답으로 보여 줄 때 쓴다. 끝말 말고는 한 글자도 건드리지 않고, 모르는 끝말은 그대로 둔다.
 */

const FIRST = 0xac00;
const VOWEL = { a: 0, eo: 4, yeo: 6, o: 8, wa: 9, wae: 10, oe: 11, u: 13, wo: 14, wi: 16, eu: 18, i: 20 } as const;
const TAIL = { none: 0, n: 4, l: 8, ss: 20 } as const;

type Syllable = { readonly lead: number; readonly vowel: number; readonly tail: number };
function open(letter: string | undefined): Syllable | null {
  const code = (letter ?? "").charCodeAt(0) - FIRST;
  return code >= 0 && code < 11_172 ? { lead: Math.floor(code / 588), vowel: Math.floor((code % 588) / 28), tail: code % 28 } : null;
}
const close = ({ lead, vowel, tail }: Syllable): string => String.fromCharCode(FIRST + lead * 588 + vowel * 28 + tail);
/** 앞 글자가 ㅏ나 ㅗ면 "아", 아니면 "어"를 쓴다 */
const bright = (one: Syllable | null): boolean => one !== null && (one.vowel === VOWEL.a || one.vowel === VOWEL.o);

/** 규칙에서 벗어난 말. 끝이 같으면 맞는다(만든 → 만들어요) */
const SPECIAL: Readonly<Record<string, string>> = {
  한: "해요", 하: "해요", 아니: "아니에요", 그렇: "그래요",
  // ㄹ이 빠진 말: 열다, 걸다, 풀다, 들다, 알다, 팔다
  연: "열어요", 건: "걸어요", 푼: "풀어요", 든: "들어요", 안: "알아요", 판: "팔아요",
  묻는: "물어요", 듣는: "들어요", 걷는: "걸어요", 싣는: "실어요", 돕는: "도와요",
  따른: "따라요", 들른: "들러요", 치른: "치러요", 센: "세어요",
  다르: "달라요", 빠르: "빨라요", 크: "커요", 쉽: "쉬워요", 어렵: "어려워요", 가깝: "가까워요", 고맙: "고마워요",
};
/** "이다"가 아닌 꾸미는 말. 받침이 있어서 이름씨와 모양이 같다 */
const DESCRIBING = /(?:없|많|같|좋|짧|적|않|괜찮|낮|높|넓|늦|길|멀|힘들|싶)$/;

/** "다"를 뗀 말을 받아 끝말을 바꾼다. 모르면 null */
function ending(word: string): string | null {
  // "학과마다"는 끝말이 아니다
  if (word.endsWith("마")) return null;
  for (const size of [2, 1]) {
    const last = word.slice(-size);
    const special = last.length === size ? SPECIAL[last] : undefined;
    if (special) return word.slice(0, -size) + special;
  }
  const [stem, last, before] = [word.slice(0, -1), open(word.at(-1)), open(word.at(-2))];
  // "(24시까지)다", "A다"
  if (!last) return `${word}${(open(word.match(/[가-힣](?=[^가-힣]*$)/)?.[0])?.tail ?? 0) > 0 ? "이에요" : "예요"}`;
  if (last.tail === TAIL.ss) return `${word}어요`;
  if (DESCRIBING.test(word)) return `${word}${bright(last) ? "아요" : "어요"}`;
  if (word.endsWith("는") && (before?.tail ?? 0) > 0) return `${stem}${bright(before) ? "아요" : "어요"}`;
  if (last.tail === TAIL.n) {
    const as = (vowel: number): string => `${stem}${close({ ...last, vowel, tail: TAIL.none })}요`;
    switch (last.vowel) {
      case VOWEL.o:
        return as(VOWEL.wa);
      case VOWEL.u:
        return as(VOWEL.wo);
      case VOWEL.oe:
        return as(VOWEL.wae);
      case VOWEL.i:
        return as(VOWEL.yeo);
      case VOWEL.wi:
        return `${stem}${close({ ...last, tail: TAIL.none })}어요`;
      case VOWEL.eu:
        // 고른다 → 골라요, 누른다 → 눌러요, 쓴다 → 써요, 모은다 → 모아요
        if (word.endsWith("른") && before) return `${word.slice(0, -2)}${close({ ...before, tail: TAIL.l })}${bright(before) ? "라요" : "러요"}`;
        return as(bright(before) ? VOWEL.a : VOWEL.eo);
      default:
        return as(last.vowel);
    }
  }
  // 이름씨 뒤의 "이다"와 "다". "**과목**이다", "70점)이다"처럼 앞에 표시가 붙기도 한다. "차이다"의 이는 이름씨다
  if (word.endsWith("이") && before?.tail !== TAIL.none) return `${word}에요`;
  return last.tail === TAIL.none ? `${word}예요` : null;
}

/** 문장이 끝난 뒤에 따로 붙인 "[수강 대기 규칙](waitlist-and-closed.md)". 대화창에는 갈 화면이 없어 이름만 덩그러니 남는다 */
const SEE_ALSO = /([.!?][*`)]*) \[[^\]]+\]\((?!https?:)[^)]*\)(?=\s|$)/g;

/** 문장 끝의 "다.", "다(2019년).", 목록과 표에서 마침표 없이 끝난 "다"를 바꾼다. "~한다고", "~다는"처럼 이어지는 말은 그대로다 */
export function polite(text: string): string {
  return text.replace(SEE_ALSO, "$1").replace(/([^\s|]+)다(?=[*`]*(?:[.)]|\([^)]*\)\.|\s*(?:\||$)))/gm, (whole, word: string) => ending(word) ?? whole);
}
