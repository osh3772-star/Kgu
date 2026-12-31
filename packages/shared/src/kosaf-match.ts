import type { KosafItem } from "./kosaf.ts";

/**
 * 한국장학재단 공공데이터의 장학금을 내 정보와 맞춰 본다. 서버로 보내지 않고 화면에서만 돈다.
 * - no: 공식 칸(대학·학년·학과·소득 구간)으로 보아 대상이 아닌 것이 분명하다. 접어 둔다
 * - special: 지역·가족·종교·특정 학과처럼 글로 적힌 자격이 따로 있다. 앱이 판정하지 않고 읽어 보게 한다
 * - mine: 학년과 계열이 맞고 따로 적힌 자격이 눈에 띄지 않는다. 그래도 "신청 가능"이라고 하지 않는다
 */

/** 맞춰 볼 내 정보. 모르는 것은 null이나 빈 값 */
export type KosafStudent = {
  /** 재학 학기 수와 학년. 둘 다 모르면 학년은 맞춰 보지 않는다 */
  readonly semesters: number | null;
  readonly year: number | null;
  /** 아직 입학 전인 신입생 */
  readonly incoming: boolean;
  readonly fields: readonly string[];
  readonly majors: readonly string[];
  readonly region: string;
  readonly bracket: number | null;
  /** 내가 해당한다고 표시한 것 */
  readonly traits: readonly KosafTrait[];
};
export type KosafTrait = "lowIncome" | "disabled" | "veteran" | "multicultural";
export type KosafVerdict = { readonly group: "mine" | "special" | "no"; readonly why: string | null };

const OUR_SCHOOL = /경기대(?!학원)/;
/** 학교 이름이 아니라 "국내 대학교"처럼 넓게 말하는 앞말 */
const ANY_SCHOOL = /^(?:각|국내|국내외|일반|소속|전국|년제|정규|해당|이공계|교계|지방|소재|타|본|이상|이상의)$/;
const FIELD_WORDS: Readonly<Record<string, readonly string[]>> = {
  "이공·자연": ["공학계열", "자연계열"],
  "인문·사회": ["인문계열", "사회계열"],
  예체능: ["예체능계열"],
  교육: ["교육계열"],
};
const ALL_FIELDS = ["공학계열", "자연계열", "인문계열", "사회계열", "예체능계열", "교육계열", "의약계열"] as const;
const BANDS: Readonly<Record<string, number>> = { 가: 3, 나: 6, 다: 8, 라: 9 };

const SPECIAL: readonly { readonly words: RegExp; readonly why: string; readonly trait?: KosafTrait }[] = [
  { words: /고등학교 출신|고교 출신/, why: "출신 고등학교 조건이 있어요" },
  { words: /장애인|발달장애|장애 가정/, why: "장애 관련 조건이 있어요", trait: "disabled" },
  { words: /군인|보훈|유공자/, why: "군인·보훈 조건이 있어요", trait: "veteran" },
  { words: /(?<!다)(?<!저소득층 )자녀|유가족|직계손|후손/, why: "가족 조건이 있어요" },
  { words: /교회|교인|감리|목사|신부|본당|사찰/, why: "종교 조건이 있어요" },
  { words: /재일|수원국|탈북|북한|다문화/, why: "국적·배경 조건이 있어요", trait: "multicultural" },
  { words: /수급자|차상위|한부모|보육원|자립준비|위탁가정/, why: "형편 조건이 있어요", trait: "lowIncome" },
  { words: /입상|수상|표창|국가대표/, why: "수상 경력 조건이 있어요" },
  { words: /읍면|동장 추천/, why: "사는 곳의 추천이 필요해요" },
];

const no = (why: string): KosafVerdict => ({ group: "no", why });
const special = (why: string): KosafVerdict => ({ group: "special", why });

/** "대학2학기대학3학기…대학신입생"에서 받는 학기. 대학원만 받으면 빈 목록이다 */
function termsOf(years: string): readonly number[] {
  const terms = new Set<number>(years.includes("대학신입생") ? [1] : []);
  for (const [, digit, orMore] of years.matchAll(/대학(\d)학기(이상)?/g)) {
    const from = Number(digit);
    for (let term = from; term <= (orMore ? 12 : from); term += 1) terms.add(term);
  }
  return [...terms].sort((a, b) => a - b);
}

/** 이번에 신청하면 몇 학기 학생인지. 공고마다 지금 학기나 다음 학기로 세므로 둘 다 본다 */
function myTerms({ semesters, year, incoming }: KosafStudent): readonly number[] | null {
  if (incoming) return [1];
  if (semesters !== null) return [semesters, semesters + 1];
  return year === null ? null : [year * 2 - 1, year * 2, year * 2 + 1];
}

/** 학과 이름의 알맹이가 자격 글에 나오는지: "도시·교통공학전공" → 도시, 교통 */
function namesMyMajor(majors: readonly string[], text: string): boolean {
  return majors.some((major) =>
    major
      .split(/[·\s()]|학과|학부|전공|공학/)
      .map((part) => part.replace(/학$/, ""))
      .some((part) => part.length >= 2 && text.includes(part)),
  );
}

export function judgeKosaf(item: KosafItem, student: KosafStudent): KosafVerdict {
  const need = item.need ?? "";
  const text = [need, item.recommend, item.income].filter(Boolean).join(" ");
  // 경기대는 수원과 서울에 있다
  if (/비수도권/.test(need)) return no("비수도권 대학만 받아요");
  if (/석사|박사|대학원/.test(need) && !/학부|학사|대학생|신입생|\d\s*학년/.test(need)) return no("대학원생만 받아요");

  const schools = item.schools ?? "제한없음";
  if (!schools.includes("제한없음") && !OUR_SCHOOL.test(text)) {
    if (schools.includes("특정대학")) {
      const named = [...text.matchAll(/([가-힣]+)\s?대학교/g)].some(([, name = ""]) => !ANY_SCHOOL.test(name));
      return named ? no("다른 대학 학생만 받아요") : special("정해진 대학만 받아요");
    }
    if (!schools.includes("4년제")) return no(/대학원/.test(schools) ? "대학원생만 받아요" : "4년제 대학생은 받지 않아요");
  }

  const years = item.years ?? "제한없음";
  if (!years.includes("제한없음")) {
    const terms = termsOf(years);
    const mine = myTerms(student);
    if (terms.length === 0) {
      if (/석사|박사/.test(years)) return no("대학원생만 받아요");
    } else if (mine && !mine.some((term) => terms.includes(term))) {
      const [first = 1, last = 1] = [terms[0], terms.at(-1)];
      return no(last === 1 ? "신입생만 받아요" : `${first === last ? first : last >= 12 ? `${first}학기 이상` : `${first}~${last}`}${last >= 12 ? "" : "학기"} 학생만 받아요`);
    }
  }

  const majors = item.majors ?? "제한없음";
  if (!majors.includes("제한없음")) {
    const wanted = ALL_FIELDS.filter((field) => majors.includes(field));
    const mine = student.fields.flatMap((field) => FIELD_WORDS[field] ?? []);
    if (wanted.length > 0 && mine.length > 0 && !wanted.some((field) => mine.includes(field))) {
      return no(`${wanted.map((field) => field.replace("계열", "")).join("·")} 계열만 받아요`);
    }
    if (majors.includes("특정학과") && !namesMyMajor(student.majors, need)) return special("정해진 학과만 받아요");
  }

  const income = item.income ?? "";
  if (student.bracket !== null && !/우대|무관/.test(income)) {
    const [, digits] = /(\d{1,2})\s*(?:구간|분위)\s*(?:이하|이내)/.exec(income) ?? [];
    const [, band] = /([가나다라])\s*구간/.exec(income) ?? [];
    const most = digits ? Number(digits) : band ? BANDS[band] : undefined;
    if (most !== undefined && student.bracket > most) return no(`소득 ${most}구간까지만 받아요`);
  }

  if (item.region) return student.region && item.region.includes(student.region) ? { group: "mine", why: "사는 곳 조건을 확인해 주세요" } : special("사는 곳 조건이 있어요");
  const found = SPECIAL.find(({ words, trait }) => words.test(text) && !(trait && student.traits.includes(trait)));
  return found ? special(found.why) : { group: "mine", why: null };
}

const SIDO = /서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주/;
const LONG_SIDO: Readonly<Record<string, string>> = { 충청북도: "충북", 충청남도: "충남", 전라북도: "전북", 전라남도: "전남", 경상북도: "경북", 경상남도: "경남" };

/**
 * 사는 곳 조건이 말하는 곳: "영천시에 주소를 두고 있는 자(본인 또는 보호자)" → 영천. 못 읽으면 null.
 * 부모님 집이 그곳이어도 되는 장학금이 많아, 이름을 보여 줘야 해당하는 학생이 알아본다
 */
export function kosafPlace({ region, org }: Pick<KosafItem, "region" | "org">): string | null {
  if (!region) return null;
  for (const text of [region, org ?? ""]) {
    const short = Object.entries(LONG_SIDO).reduce((now, [long, name]) => now.replace(long, name), text);
    const town = /([가-힣]{2,4}?)(?:시|군)(?:청|에|의|\s|,|·|\(|농|$)/.exec(short.replace(/광역시|특별시|특별자치시/g, " "))?.[1];
    const place = town ?? SIDO.exec(short)?.[0];
    if (place) return place;
  }
  return null;
}

/** 학년과 계열을 알아야 맞춰 볼 수 있다. 모르면 나누지 않고 전체를 보여 준다 */
export const canJudgeKosaf = (student: KosafStudent): boolean => myTerms(student) !== null && student.fields.length > 0;

/** 화면에 쓸 이름. "장학생"처럼 짧은 이름만으로는 무엇인지 알 수 없어 재단 이름을 앞에 붙인다 */
export function kosafTitle({ name, org }: Pick<KosafItem, "name" | "org">): string {
  const giver = org?.replace(/^\(재\)|^재단법인\s*|^사회복지법인\s*/, "").trim();
  return giver && name.replace(/\s/g, "").length <= 7 && !name.includes(giver) ? `${giver} ${name}` : name;
}
