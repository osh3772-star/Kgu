/**
 * 장학금의 칸(글)을 앱이 판정에 쓰는 조건으로 바꾼다. 설계용 초안이고, 구현 5번 작업에서 packages/shared로 옮긴다.
 *
 * AI에게 맡기지 않는다. 2027-01-02에 Mini로 시험했더니 재학생 장학금 14개 가운데 5개에서 학기 수나 학년을 잘못 만들었다.
 * 예: "7학기에 조기 복학한 학생은 안 된다"를 "7학기 학생만"으로 바꿨다.
 *
 * 지키는 것
 *   1. "3.0 이상"처럼 기준이라고 분명히 적힌 숫자만 쓴다. 정해진 칸에서만 찾는다.
 *   2. 기준이 여럿이면 가장 낮은 것만 쓴다. 받을 수 있는 학생을 막지 않는 것이 먼저다.
 *   3. "본인은 성적 제한 없음"처럼 빼 주는 사람이 함께 적힌 칸은 숫자를 쓰지 않는다.
 *   4. 조건으로 다 옮기지 못한 글은 asks에 그대로 둔다. asks가 있으면 "잘 맞아요"가 되지 않는다.
 */
export type FieldText = { readonly state: string; readonly value: string | null };
export type ScholarshipFields = Readonly<Record<string, FieldText | undefined>>;

export type SchoolConditions = {
  status?: string[];
  askStatus?: string[];
  regularTermsOnly?: true;
  minSemesters?: number;
  years?: number[];
  minGpa?: number;
  minPercentile?: { base: number; lowIncome: number };
  minCredits?: number;
  minCreditsByGrade?: Record<number, number>;
  maxBracket?: number;
  minVolunteer?: number;
  needAny?: string[];
  needCertOrLang?: true;
};

const numbers = (text: string, pattern: RegExp): number[] => [...text.matchAll(pattern)].map((match) => Number(match[1]));
const lowest = (found: readonly number[]): number | undefined => (found.length > 0 ? Math.min(...found) : undefined);
/** 문장마다 나눈다. "3.0"의 점에서는 나누지 않는다 */
const sentences = (text: string): string[] => text.split(/(?<!\d)\.\s*|(?<=\d)\.\s+|\n/).map((part) => part.trim()).filter(Boolean);
/** 누구는 빼 준다는 말. 이 말이 있으면 숫자로 막지 않고 글을 보여 준다 */
const EXEMPT = /제한\s*없|기준\s*없|무관|면제|예외|적용하지 않|적용 제외/;
const NO = /안 된다|안 되|받을 수 없|제외|불가|못 받/;

/** 그 말이 든 문장이 "안 된다"는 문장인가 */
const excluded = (text: string, who: RegExp): boolean => sentences(text).some((line) => who.test(line) && NO.test(line));

const FLAG_WORDS: Readonly<Record<string, RegExp>> = {
  disabled: /장애/,
  veteran: /보훈|국가유공/,
  basic: /기초생활|기초수급/,
  nearPoor: /차상위/,
  singleParent: /한부모/,
  sibling: /형제|자매|가족이? ?\d명/,
};

/**
 * @param needAny 이 가운데 하나여야만 받는다고 Jev가 답한 것. 대상 칸에 그 낱말이 있을 때만 쓴다
 */
export function conditionsFrom(fields: ScholarshipFields, needAny: readonly string[] = []): { conditions: SchoolConditions; asks: string[] } {
  const text = (key: string): string => {
    const field = fields[key];
    return field && (field.state === "seen" || field.state === "original") ? (field.value ?? "") : "";
  };
  /** 숫자를 읽을 칸. 빼 주는 사람이 함께 적혀 있으면 읽지 않는다 */
  const limit = (key: string): string => (EXEMPT.test(text(key)) ? "" : text(key));
  const conditions: SchoolConditions = {};
  const asks: string[] = [];
  const target = text("target");
  const who = [target, text("special")].filter(Boolean).join(". ");

  const out = [["휴학", /휴학/], ["졸업예정", /졸업\s*예정/]] as const;
  conditions.status = ["재학"];
  const ask = out.filter(([, word]) => !excluded(target, word)).map(([name]) => name);
  if (ask.length > 0) conditions.askStatus = ask;
  if (/정규학기/.test(target) || excluded(target, /초과\s*학기|추가\s*학기/)) conditions.regularTermsOnly = true;

  const from = lowest(numbers(target, /(\d{1,2})\s*학기\s*이상/g));
  if (from !== undefined) conditions.minSemesters = from;
  const years = [...target.matchAll(/(?<!\d)([1-6])\s*학년(?:만|\s*학생만|\s*재학생만)/g)].map((match) => Number(match[1]));
  if (years.length > 0) conditions.years = years;

  const gpaText = limit("gpa");
  const percentile = lowest(numbers(gpaText, /(\d{2,3})\s*점\s*이상/g));
  const gpas = numbers(gpaText, /(?<![\d.])([1-4](?:\.\d{1,2})?)\s*(?:점\s*)?이상/g);
  if (percentile !== undefined) {
    const low = numbers(gpaText, /(?:기초|차상위)[^)]*?(\d{2})\s*점/g);
    conditions.minPercentile = { base: percentile, lowIncome: lowest([...low, percentile])! };
  } else if (gpas.length > 0) conditions.minGpa = lowest(gpas)!;
  if (gpas.length > 1) asks.push(gpaText);

  const creditText = limit("credits");
  const seniors = lowest(numbers(creditText, /4학년[은는]?\s*(\d{1,2})\s*학점/g));
  const credits = lowest(numbers(creditText.replace(/\([^)]*\)/g, ""), /(\d{1,2})\s*학점\s*이상/g));
  if (credits !== undefined && seniors !== undefined) conditions.minCreditsByGrade = { 1: credits, 2: credits, 3: credits, 4: seniors, 5: seniors, 6: seniors };
  else if (credits !== undefined) conditions.minCredits = credits;

  const incomeText = limit("income");
  const bracket = numbers(incomeText, /(\d{1,2})\s*(?:구간|분위)/g);
  if (bracket.length > 0) conditions.maxBracket = Math.max(...bracket);

  const volunteer = lowest(/봉사/.test(`${who} ${text("docs")}`) ? numbers(text("special"), /(\d{2,3})\s*시간\s*이상/g) : []);
  if (volunteer !== undefined) conditions.minVolunteer = volunteer;
  if (/어학 성적이나 자격증|자격증이나 어학|어학\s*(?:성적)?[·,]\s*자격증/.test(who)) conditions.needCertOrLang = true;
  const flags = needAny.filter((flag) => FLAG_WORDS[flag]?.test(target));
  if (flags.length > 0) conditions.needAny = flags;

  // 조건으로 다 옮겼다고 볼 수 있는 문장만 빼고, 나머지는 글 그대로 보여 준다
  const moved = /^(?:그 학기 |정규학기 )?재학생(?: 개인)?$|^(?:정규학기 )?\d학기 이상 재학생$/;
  const onlyStatus = (line: string): boolean => NO.test(line) && line.replace(/휴학생|초과학기생|추가 학기 재학생|수료생|졸업유예생|졸업예정자/g, "").replace(/[과와,은는이가\s]|안 된다|그 학기/g, "") === "";
  for (const line of sentences(who)) if (!moved.test(line) && !onlyStatus(line)) asks.push(line);
  for (const [key, found] of [["gpa", gpas.length > 0 || percentile !== undefined], ["credits", credits !== undefined], ["income", bracket.length > 0]] as const) {
    if (!found && text(key)) asks.push(text(key));
    const state = fields[key]?.state;
    if (state && ["search", "conflict", "not_found", "unknown"].includes(state) && fields[key]?.value) asks.push(fields[key]!.value!);
  }
  return { conditions, asks: [...new Set(asks)] };
}
