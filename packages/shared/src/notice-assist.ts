/**
 * 장학팀 공지 도우미의 규칙 부분. 공지 글에서 학생이 물어볼 내용이 빠졌는지 보고, 안내 글 초안을 만든다.
 *
 * - AI를 쓰지 않는다. 같은 글이면 늘 같은 결과가 나오고, 글을 고치면 바로 다시 계산한다.
 * - 공지에 없는 값은 채우지 않는다(null). 근거 문장(quote)은 원문에서 그대로 가져온다.
 * - 웹 번들이 zod를 끌어오지 않도록 의존성을 두지 않는다. AI 답의 형식 검사는 notice-copy.ts에 있다.
 */

export type NoticeGpaScale = "4.5" | "4.3" | "4.0";

export type NoticeFacts = {
  /** YYYY-MM-DD(한국 날짜) */
  readonly startDate: string | null;
  readonly startTime: string | null;
  readonly endDate: string | null;
  /** HH:MM. 공지에 마감 시각이 없으면 null */
  readonly endTime: string | null;
  readonly grades: readonly number[];
  readonly maxIncomeBand: number | null;
  readonly minGpa: number | null;
  readonly gpaScale: NoticeGpaScale | null;
  readonly minCredits: number | null;
  readonly amount: string | null;
  readonly docs: readonly string[];
  readonly howToApply: string | null;
  readonly overlap: string | null;
  readonly result: string | null;
  readonly contact: string | null;
};

export type NoticeItemKey =
  /** 날짜와 요일이 달력과 안 맞을 때만 나온다 */
  | "dates"
  | "period"
  | "closeTime"
  | "target"
  | "grade"
  | "amount"
  | "docs"
  | "apply"
  | "overlap"
  | "result"
  | "contact";

/** ok: 적혀 있다 · unclear: 적혀 있지만 학생이 다시 물어볼 만큼 모자라다 · missing: 없다 */
export type NoticeItemState = "ok" | "unclear" | "missing";

export type NoticeItem = {
  readonly key: NoticeItemKey;
  readonly label: string;
  readonly state: NoticeItemState;
  /** 근거가 된 원문 줄 */
  readonly quote: string | null;
  /** 이 내용이 없으면 학생이 물어볼 말 */
  readonly ask: string;
  /** 모자란 까닭과 채우는 법. ok면 null */
  readonly tip: string | null;
  /** 공지에 덧붙일 문장 틀. 빈칸(○)은 담당자가 채운다 */
  readonly template: string;
};

export type NoticeFaq = { readonly question: string; readonly answer: string };
export type NoticeCopy = { readonly message: string; readonly faqs: readonly NoticeFaq[] };

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

const DATE = String.raw`(?:(20\d{2})\s*[.\-/년]\s*)?(\d{1,2})\s*[.\-/월]\s*(\d{1,2})(?!\d)\s*[.일]?\s*(?:\(\s*[월화수목금토일]\s*\))?`;
const TIME = String.raw`(?:(오전|오후|낮|밤)\s*)?(\d{1,2})\s*(?::\s*(\d{2})|시(?:\s*(\d{1,2})\s*분)?)`;
const RANGE = new RegExp(String.raw`${DATE}\s*(?:${TIME})?\s*(?:부터|[~～∼–—-])\s*${DATE}\s*(?:${TIME})?`);
/** 끝나는 날에 달을 다시 적지 않은 것: "1월 4일 ~ 15일", "1. 4.(월) ~ 15.(금) 17:00" */
const RANGE_IN_MONTH = new RegExp(String.raw`${DATE}\s*(?:${TIME})?\s*(?:부터|[~～∼–—-])\s*(\d{1,2})\s*(?:일|\.(?!\s*\d)|(?=\())\s*(?:\(\s*[월화수목금토일]\s*\))?\s*(?:${TIME})?`);
/** 연도를 따로 적지 않은 기간의 해. "2027학년도 1학기" 신청은 앞 해 겨울에 시작하기도 한다 */
function yearFor(text: string, month: number): number {
  const [, year, first] = /(20\d{2})\s*(?:학년도|년)\s*[(（]?\s*제?\s*(1학기)?/.exec(text) ?? [];
  const before = month >= 10 && first !== undefined;
  return Number(year ?? NaN) - (before ? 1 : 0);
}
/** 마감일만 적은 공지: "~ 2027. 1. 15.(금)", "1월 15일(금) 17시까지" */
const UNTIL = new RegExp(String.raw`(?:^|[^\d\s)일])\s*[~～∼–—]\s*${DATE}\s*(?:${TIME})?`);
const BY = new RegExp(String.raw`${DATE}\s*(?:${TIME})?\s*까지`);
const TIME_ONLY = new RegExp(TIME);
const DATED_WEEKDAY = /(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})(?!\d)\s*[.일]?\s*\(\s*([월화수목금토일])\s*\)/g;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function toDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  // 2월 30일처럼 없는 날짜는 쓰지 않는다
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? `${year}-${pad2(month)}-${pad2(day)}` : null;
}

function toTime(half: string | undefined, hourText: string | undefined, minuteText: string | undefined): string | null {
  if (!hourText) return null;
  const minute = Number(minuteText ?? 0);
  let hour = Number(hourText);
  if ((half === "오후" || half === "밤" || (half === "낮" && hour < 11)) && hour < 12) hour += 12;
  if (half === "오전" && hour === 12) hour = 0;
  // 24시는 그날 끝이다. 다음 날 0시로 적으면 마감이 하루 밀려 보인다
  if (hour === 24 && minute === 0) return "23:59";
  return hour <= 23 && minute <= 59 ? `${pad2(hour)}:${pad2(minute)}` : null;
}

function weekdayOf(year: number, month: number, day: number): string | null {
  return toDate(year, month, day) ? (WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] ?? null) : null;
}

/** 공지에 적힌 날짜와 요일이 달력과 다르면 어떻게 다른지 알려 준다. 해가 바뀌는 때에 연도를 잘못 쓴 공지가 이렇게 드러난다. */
function wrongWeekday(text: string): { readonly line: string; readonly tip: string } | null {
  for (const line of linesOf(text)) {
    for (const [, yearText, monthText, dayText, written] of line.matchAll(DATED_WEEKDAY)) {
      const [year, month, day] = [Number(yearText), Number(monthText), Number(dayText)];
      const actual = weekdayOf(year, month, day);
      if (actual === written) continue;
      const other = [year + 1, year - 1].find((candidate) => weekdayOf(candidate, month, day) === written);
      return {
        line,
        tip: actual
          ? `${year}년 ${month}월 ${day}일은 ${actual}요일이에요.${other ? ` ${written}요일인 해는 ${other}년이에요.` : ""} 연도나 요일을 확인해 주세요.`
          : `${year}년 ${month}월 ${day}일은 없는 날짜예요.`,
      };
    }
  }
  return null;
}

function linesOf(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/** "3. 신청 방법: 학과 사무실에 제출"에서 앞 번호와 항목 이름을 뗀 값 */
function valueOf(line: string | undefined): string | null {
  if (!line) return null;
  const value = line
    .replace(/^[\s\-*·•▪○●□■※]*(?:(?:\d{1,2}|[가-하])[.)]\s*)?/, "")
    .replace(/^[^:：\d]{1,16}[:：]\s*/, "")
    .trim();
  return value === "" || /○{2,}/.test(value) ? null : value;
}

function readPeriod(text: string): Pick<NoticeFacts, "startDate" | "startTime" | "endDate" | "endTime"> & { readonly line: string | null } {
  const lines = linesOf(text);
  // 신청 기간이라고 적힌 줄을 먼저 본다. 발표 기간·사업 기간을 신청 기간으로 읽지 않기 위해서다
  const named = lines.filter((line) => /(신청|접수|모집|제출)\s*(기간|기한|일정|일시)|^[\s\d.)]*기간/.test(line));
  const others = lines.filter((line) => !named.includes(line) && !/발표|지급|근무|활동|교육|사업|이수|학기\s*중/.test(line));
  const separateTime = (line: string): string | null => {
    // 기간 줄에 없으면 "마감 시각: 17:00까지"처럼 따로 적은 줄을 본다
    const closing = lines.find((entry) => entry !== line && /마감|까지/.test(entry) && !/발표|지급/.test(entry) && !BY.test(entry) && TIME_ONLY.test(entry));
    const time = closing ? TIME_ONLY.exec(closing) : null;
    return time ? toTime(time[1], time[2], time[3] ?? time[4]) : null;
  };
  for (const line of [...named, ...others]) {
    const match = RANGE.exec(line);
    const short = match ? null : RANGE_IN_MONTH.exec(line);
    if (short) {
      const [, y1, m1, d1, half1, h1, min1, minKo1, d2, half2, h2, min2, minKo2] = short;
      const year = y1 ? Number(y1) : yearFor(text, Number(m1));
      const [startDate, endDate] = [toDate(year, Number(m1), Number(d1)), toDate(year, Number(m1), Number(d2))];
      if (startDate && endDate && endDate >= startDate) {
        return { startDate, startTime: toTime(half1, h1, min1 ?? minKo1), endDate, endTime: toTime(half2, h2, min2 ?? minKo2) ?? separateTime(line), line };
      }
    }
    if (!match) {
      const until = UNTIL.exec(line) ?? (named.includes(line) ? BY.exec(line) : null);
      if (!until) continue;
      const [, year, month, day, half, hour, minute, minuteKo] = until;
      const endDate = year ? toDate(Number(year), Number(month), Number(day)) : null;
      // 시작일이 없으면 견줄 날짜가 없으므로 연도가 적힌 것만 읽는다
      if (endDate) return { startDate: null, startTime: null, endDate, endTime: toTime(half, hour, minute ?? minuteKo) ?? separateTime(line), line };
      continue;
    }
    const [, y1, m1, d1, half1, h1, min1, minKo1, y2, m2, d2, half2, h2, min2, minKo2] = match;
    const startYear = y1 ? Number(y1) : yearFor(text, Number(m1));
    if (!Number.isFinite(startYear)) continue;
    const endYear = y2 ? Number(y2) : Number(m2) < Number(m1) ? startYear + 1 : startYear;
    const startDate = toDate(startYear, Number(m1), Number(d1));
    const endDate = toDate(endYear, Number(m2), Number(d2));
    if (!startDate || !endDate || endDate < startDate) continue;
    const endTime = toTime(half2, h2, min2 ?? minKo2) ?? separateTime(line);
    return { startDate, startTime: toTime(half1, h1, min1 ?? minKo1), endDate, endTime, line };
  }
  return { startDate: null, startTime: null, endDate: null, endTime: null, line: null };
}

/**
 * 공지 문장에서 대상 학년을 읽는다.
 * - 범위: "1~4학년", "1학년~4학년", "2-3학년" → [1,2,3,4] 등
 * - 나열: "1·2학년", "1, 2, 3학년" → [1,2] 등
 * - 이상·이하: "3학년 이상" → [3,4], "2학년 이하" → [1,2] (4년제 기준)
 * - 제외: "4학년 제외" → [1,2,3]
 * - "2024학년도"처럼 연도로 쓴 숫자는 학년으로 보지 않는다.
 */
export function parseTargetGrades(text: string): number[] | undefined {
  const grades = new Set<number>();
  const addRange = (from: number, to: number): void => {
    const low = Math.min(from, to);
    const high = Math.max(from, to);
    for (let grade = low; grade <= high; grade += 1) {
      grades.add(grade);
    }
  };

  for (const match of text.matchAll(
    /(?<!\d)([1-6])\s*(?:학년\s*)?[~～\-–]\s*([1-6])\s*학년(?!도)/g,
  )) {
    addRange(Number(match[1]), Number(match[2]));
  }
  for (const match of text.matchAll(
    /(?<!\d)([1-6](?:\s*(?:학년\s*)?[·ㆍ,，、/]\s*[1-6])+)\s*학년(?!도)/g,
  )) {
    for (const digit of match[1]?.match(/[1-6]/g) ?? []) {
      grades.add(Number(digit));
    }
  }
  for (const match of text.matchAll(/(?<!\d)([1-6])\s*학년\s*이상/g)) {
    const from = Number(match[1]);
    addRange(from, Math.max(4, from));
  }
  for (const match of text.matchAll(/(?<!\d)([1-6])\s*학년\s*이하/g)) addRange(1, Number(match[1]));
  const without = [...text.matchAll(/(?<!\d)([1-6])\s*학년(?:생|은|은\s*신청)?\s*제외/g)].map((match) => Number(match[1]));
  for (const match of text.matchAll(/(?<!\d)([1-6])\s*학년(?!도)/g)) {
    if (!without.includes(Number(match[1]))) grades.add(Number(match[1]));
  }
  if (without.length > 0 && grades.size === 0) addRange(1, 4);
  without.forEach((grade) => grades.delete(grade));

  return grades.size > 0 ? [...grades].sort((a, b) => a - b) : undefined;
}

const TARGET_WORDS = /학년(?!도)|재학|신입|편입|휴학|졸업|대학원|구간|분위/;
const CONTACT = /\d{2,4}\s*[-)]\s*\d{3,4}|내선\s*\d+|@/;

type Found = { readonly facts: NoticeFacts; readonly lines: Readonly<Partial<Record<NoticeItemKey, string>>> };

function readNotice(text: string): Found {
  const lines = linesOf(text);
  const find = (pattern: RegExp, not?: RegExp) => lines.find((line) => pattern.test(line) && !not?.test(line));
  /** 같은 항목이 여러 줄이면 필요한 내용이 든 줄을 고른다. 모자란 줄 뒤에 제대로 덧붙인 글을 "모자람"으로 보지 않기 위해서다 */
  const pick = (pattern: RegExp, full: RegExp) => lines.find((line) => pattern.test(line) && full.test(line)) ?? find(pattern);

  const period = readPeriod(text);
  const targetLine = pick(/(신청|지원|선발|모집)\s*(대상|자격)|^[\s\d.)·-]*(대상|자격)\s*[:：]/, TARGET_WORDS) ?? find(/재학생|\d\s*학년(?!도)/);
  const gradeLine =
    pick(/평점|평균\s*학점|성적\s*(기준|제한|무관)/, /\d\s*\/\s*4\.[053]|4\.[053]\s*(점\s*)?만점|무관|제한\s*없/) ?? find(/성적.*이상/);
  const gpa = gradeLine ? /(\d(?:\.\d{1,2})?)\s*점?\s*(?:\/\s*(4\.5|4\.3|4\.0))?\s*점?\s*이상/.exec(gradeLine) : null;
  const gpaValue = gpa ? Number(gpa[1]) : NaN;
  const scale = gpa?.[2] ?? (gradeLine ? /(4\.5|4\.3|4\.0)\s*(?:점\s*)?만점/.exec(gradeLine)?.[1] : undefined);
  const amountLine =
    find(/\d\s*(?:만\s*)?원/, /납부|납입|보증금|불가/) ?? find(/(등록금|수업료)\s*(의\s*\d+\s*%|\d+\s*%|전액|반액|일부)/) ?? find(/(지원|장학)\s*금액|지급액/);
  const amountValue = valueOf(amountLine);
  const amount = amountLine
    ? // "등록금 전액과 학업장려금 250만 원"에서 뒤의 숫자만 읽으면 금액이 줄어 보인다. 이때는 적힌 그대로 쓴다
      (amountValue && amountValue.length <= 60 && /등록금|수업료/.test(amountValue) && /\d\s*(?:만\s*)?원/.test(amountValue) ? amountValue : null) ??
      (/(?:1인당\s*|학기당\s*|월\s*)?(?:최대\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)\s*(?:만\s*)?원/.exec(amountLine)?.[0] ??
      /(?:등록금|수업료)\s*(?:의\s*\d+\s*%|\d+\s*%|전액|반액|일부)/.exec(amountLine)?.[0] ??
      null)
    : null;
  const docsLine = find(/(제출|구비|필요|신청)\s*서류/);
  const docsValue = valueOf(docsLine);
  const applyLine = find(/(신청|접수|제출)\s*(방법|처|장소)|접수처/);
  const overlapLine = find(/(중복|이중|동시)\s*(수혜|지원|지급|수령|신청)|(함께|같이)\s*받/);
  const resultLine = pick(/(결과|합격|선정|선발)[^\n]{0,8}(발표|통보|안내)|발표\s*(일|:|：)|지급\s*(일|시기|예정)|입금/, /\d/);
  const contactLine = pick(/문\s*의/, CONTACT);
  const band = /(\d{1,2})\s*(?:구간|분위)\s*이하/.exec(text);
  const credits = /(?<![\d.])(\d{1,2})\s*학점\s*이상/.exec(text);

  return {
    facts: {
      startDate: period.startDate,
      startTime: period.startTime,
      endDate: period.endDate,
      endTime: period.endTime,
      grades: parseTargetGrades(targetLine ?? "") ?? [],
      maxIncomeBand: band && Number(band[1]) <= 10 ? Number(band[1]) : null,
      minGpa: gpaValue > 0 && gpaValue <= 4.5 ? gpaValue : null,
      gpaScale: scale === "4.5" || scale === "4.3" || scale === "4.0" ? scale : null,
      minCredits: credits && Number(credits[1]) <= 30 ? Number(credits[1]) : null,
      amount: amount?.replace(/\s+/g, " ").trim() ?? null,
      docs: docsValue
        ? docsValue
            // "개인정보 수집·이용 동의서"처럼 이름 안에 가운뎃점이 있을 수 있어, 쉼표가 있으면 쉼표로만 나눈다
            .split(/[,，、]/.test(docsValue) ? /[,，、]/ : /·|\s및\s/)
            .map((name) => name.replace(/\s*(각\s*)?\d+\s*부\.?$/, "").trim())
            .filter((name) => name !== "" && !/^없음/.test(name))
            .slice(0, 12)
        : [],
      howToApply: valueOf(applyLine),
      overlap: valueOf(overlapLine),
      result: valueOf(resultLine),
      contact: valueOf(contactLine),
    },
    lines: {
      ...(period.line ? { period: period.line } : {}),
      ...(targetLine ? { target: targetLine } : {}),
      ...(gradeLine ? { grade: gradeLine } : {}),
      ...(amountLine ? { amount: amountLine } : {}),
      ...(docsLine ? { docs: docsLine } : {}),
      ...(applyLine ? { apply: applyLine } : {}),
      ...(overlapLine ? { overlap: overlapLine } : {}),
      ...(resultLine ? { result: resultLine } : {}),
      ...(contactLine ? { contact: contactLine } : {}),
    },
  };
}

export function readNoticeFacts(text: string): NoticeFacts {
  return readNotice(text).facts;
}

const LATER = /추후|별도\s*(공지|안내)|미정|예정\s*없음/;

/** 학생이 물어볼 열 가지가 공지에 적혀 있는지 본다. 순서는 공지에 흔히 적는 순서다. */
export function checkNotice(text: string): NoticeItem[] {
  const { facts, lines } = readNotice(text);
  const line = (key: NoticeItemKey) => lines[key] ?? null;
  const has = (key: NoticeItemKey, value: unknown): NoticeItemState => {
    const found = line(key);
    if (!found) return "missing";
    return value === null || LATER.test(found) ? "unclear" : "ok";
  };
  const contactOk = CONTACT.test(facts.contact ?? "");
  const targetOk = TARGET_WORDS.test(line("target") ?? "");
  const gradeFree = /(성적|평점)[^\n]*(무관|제한\s*없|없음)|백분(위|율)[^\n]{0,6}\d/.test(line("grade") ?? "");
  const midnight = !facts.endTime && /자정/.test(line("period") ?? "");
  const wrong = wrongWeekday(text);
  const resultOk = /\d/.test(facts.result ?? "");

  const item = (key: NoticeItemKey, label: string, state: NoticeItemState, ask: string, tip: string, template: string): NoticeItem => ({
    key,
    label,
    state,
    quote: line(key),
    ask,
    tip: state === "ok" ? null : tip,
    template,
  });

  return [
    ...(wrong
      ? [{ ...item("dates", "날짜와 요일", "unclear", "마감일이 정확히 언제인가요?", wrong.tip, ""), quote: wrong.line }]
      : []),
    item("period", "신청 기간", facts.endDate ? "ok" : "missing", "언제부터 언제까지 신청하나요?", "시작일과 마감일을 연도까지 적어 주세요.", "신청 기간: 20○○. ○. ○. ~ ○. ○."),
    {
      ...item(
        "closeTime",
        "마감 시각",
        facts.endTime ? "ok" : midnight ? "unclear" : "missing",
        "마지막 날 몇 시까지 내야 하나요?",
        midnight ? "'자정'은 그날 0시인지 밤 12시인지 헷갈려요. '23:59까지'처럼 적어 주세요." : "날짜만 있으면 마감 날 저녁에 내는 학생이 생겨요.",
        "마감 시각: ○○:○○까지",
      ),
      quote: facts.endTime || midnight ? line("period") : null,
    },
    item("target", "신청 대상", !line("target") ? "missing" : targetOk ? "ok" : "unclear", "저도 신청할 수 있나요?", "학년과 재학 여부를 적어 주세요.", "신청 대상: ○학년 재학생"),
    item(
      "grade",
      "성적 기준",
      !line("grade") ? "missing" : gradeFree || (facts.minGpa !== null && facts.gpaScale) ? "ok" : "unclear",
      "성적은 몇 점 이상이어야 하나요?",
      facts.minGpa !== null ? "4.5 만점인지 4.3 만점인지 없어요." : "기준이 없으면 '성적 제한 없음'이라고 적어 주세요.",
      "성적 기준: 직전 학기 평점 ○.○/4.5 이상",
    ),
    item("amount", "지원 금액", has("amount", facts.amount), "얼마를 받나요?", "금액이나 등록금의 몇 %인지 적어 주세요.", "지원 금액: 1인당 ○○만 원"),
    item("docs", "제출 서류", has("docs", facts.docs.length > 0 || /없음/.test(line("docs") ?? "") ? "" : null), "무슨 서류를 내야 하나요?", "서류 이름을 하나씩 적어 주세요. 없으면 '없음'이라고 적어 주세요.", "제출 서류: 신청서, ○○증명서"),
    item("apply", "신청 방법", has("apply", facts.howToApply), "어디에, 어떻게 신청하나요?", "내는 곳과 방법을 적어 주세요.", "신청 방법: ○○에서 신청서 제출"),
    item("overlap", "중복 수혜", has("overlap", facts.overlap), "다른 장학금과 같이 받을 수 있나요?", "국가장학금과 같이 받을 수 있는지 적어 주세요.", "중복 수혜: 국가장학금과 함께 받을 수 ○음"),
    item("result", "발표·지급", !line("result") ? "missing" : resultOk && !LATER.test(line("result") ?? "") ? "ok" : "unclear", "언제 발표하고 언제 받나요?", "발표일이나 지급 예정 달을 적어 주세요.", "결과 발표: ○월 ○일"),
    item("contact", "문의처", !line("contact") ? "missing" : contactOk ? "ok" : "unclear", "궁금하면 어디로 물어보나요?", "전화번호나 메일을 적어 주세요.", "문의: ○○팀 ○○○-○○○-○○○○"),
  ];
}

/** 2027-01-22 → 1월 22일(금) */
export function koreanDate(date: string): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return `${month}월 ${day}일(${WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]})`;
}

export function periodText(facts: NoticeFacts): string | null {
  const at = (date: string | null, time: string | null) => (date ? `${koreanDate(date)}${time ? ` ${time}` : ""}` : null);
  const start = at(facts.startDate, facts.startTime);
  const end = at(facts.endDate, facts.endTime);
  if (start && end) return `${start} ~ ${end}`;
  return end ? `${end}까지` : start ? `${start}부터` : null;
}

/** [2, 3, 4] → 2~4학년, [1, 3] → 1·3학년 */
function gradesText(grades: readonly number[]): string {
  const first = grades[0] ?? 0;
  const last = grades.at(-1) ?? 0;
  return grades.length > 2 && last - first === grades.length - 1 ? `${first}~${last}학년` : `${grades.join("·")}학년`;
}

export function targetText(facts: NoticeFacts): string | null {
  const parts = [
    facts.grades.length > 0 ? gradesText(facts.grades) : null,
    facts.maxIncomeBand !== null ? `소득 ${facts.maxIncomeBand}구간 이하` : null,
    facts.minGpa !== null ? `평점 ${facts.minGpa.toFixed(1)}${facts.gpaScale ? `/${facts.gpaScale}` : ""} 이상` : null,
    facts.minCredits !== null ? `${facts.minCredits}학점 이상 이수` : null,
  ].filter((part) => part !== null);
  return parts.length > 0 ? parts.join(", ") : null;
}

/** 규칙으로 쓴 안내 글과 질문 답. 공지에 적힌 것만 쓰고, 빠진 내용은 아예 넣지 않는다. */
export function writeNoticeCopy(input: { readonly title: string; readonly text: string; readonly sourceUrl?: string }): NoticeCopy {
  const facts = readNoticeFacts(input.text);
  const period = periodText(facts);
  const target = targetText(facts);
  const rows: readonly (readonly [string, string | null])[] = [
    ["신청", period],
    ["대상", target],
    ["금액", facts.amount],
    ["방법", facts.howToApply],
    ["서류", facts.docs.length > 0 ? facts.docs.join(", ") : null],
    ["발표", facts.result],
    ["문의", facts.contact],
  ];
  const message = [
    input.title.trim(),
    "",
    ...rows.filter(([, value]) => value !== null).map(([label, value]) => `${label}: ${value}`),
    ...(input.sourceUrl ? ["", `원문: ${input.sourceUrl}`] : []),
  ]
    .join("\n")
    .trim();

  const answers: Partial<Record<NoticeItemKey, string | null>> = {
    period: period ? (facts.startDate ? `${period}에 신청해요.` : `${period} 신청할 수 있어요.`) : null,
    closeTime: facts.endDate && facts.endTime ? `${koreanDate(facts.endDate)} ${facts.endTime}까지 내야 해요.` : null,
    target: target ? `${target}이면 신청할 수 있어요.` : null,
    grade: facts.minGpa !== null && facts.gpaScale ? `직전 학기 평점이 ${facts.gpaScale} 만점에 ${facts.minGpa.toFixed(1)} 이상이어야 해요.` : null,
    amount: facts.amount ? `${facts.amount}${facts.amount.endsWith("%") ? "예요" : "이에요"}.` : null,
    // 서류 이름 뒤에 "을/를"을 붙이면 이름에 따라 틀리므로 앞에 적는다
    docs: facts.docs.length > 0 ? `이 서류를 준비해 주세요: ${facts.docs.join(", ")}` : null,
    apply: facts.howToApply,
    overlap: facts.overlap,
    result: facts.result,
    contact: facts.contact,
  };
  const faqs = checkNotice(input.text)
    .filter((entry) => entry.state === "ok" && answers[entry.key])
    .map((entry) => ({ question: entry.ask, answer: answers[entry.key] ?? "" }));
  return { message, faqs };
}

/**
 * AI가 쓴 글에 공지에 없는 숫자나 틀린 요일이 있으면 그 부분을 돌려준다(없으면 빈 배열).
 * 날짜·금액·전화번호를 지어내면 학생이 신청을 놓치므로, 하나라도 걸리면 그 글을 쓰지 않는다.
 */
export function inventedParts(written: string, source: string): string[] {
  const numbers = (text: string): { readonly raw: string; readonly value: number; readonly pm: boolean; readonly man: boolean }[] =>
    [...text.replace(/(\d),(?=\d{3})/g, "$1").matchAll(/(오후\s*|밤\s*)?(\d+)(\s*만)?/g)].map((match) => ({
      raw: match[2] ?? "",
      value: Number(match[2]),
      pm: match[1] !== undefined,
      man: match[3] !== undefined,
    }));
  const known = new Set<number>([0]);
  for (const { value, pm, man } of numbers(source)) {
    known.add(value);
    if (pm && value < 12) known.add(value + 12);
    if (man) known.add(value * 10_000);
    if (value >= 10_000 && value % 10_000 === 0) known.add(value / 10_000);
  }
  const invented = numbers(written)
    .filter(({ value, pm }) => !known.has(value) && !(pm && known.has(value + 12)))
    .map(({ raw }) => raw);

  const years = [...new Set([...source.matchAll(/20\d{2}/g)].map((match) => Number(match[0])))];
  for (const match of written.matchAll(/(\d{1,2})월\s*(\d{1,2})일\s*\(([월화수목금토일])\)/g)) {
    const right = years.some((year) => WEEKDAYS[new Date(Date.UTC(year, Number(match[1]) - 1, Number(match[2]))).getUTCDay()] === match[3]);
    if (years.length > 0 && !right) invented.push(match[0]);
  }
  return [...new Set(invented)];
}

/** 글에 신청 조건(학년·소득·성적·학점)이 공지대로 다 들어 있는지 보고, 빠진 것을 돌려준다. */
function missingCriteria(written: string, facts: NoticeFacts): string[] {
  const squashed = written.replace(/\s+/g, "");
  const missing: string[] = [];
  if (facts.grades.length > 0 && (parseTargetGrades(written) ?? []).join() !== facts.grades.join()) missing.push(`대상 ${gradesText(facts.grades)}`);
  if (facts.maxIncomeBand !== null && !new RegExp(`(?<!\\d)${facts.maxIncomeBand}(구간|분위)`).test(squashed)) missing.push(`소득 ${facts.maxIncomeBand}구간 이하`);
  if (facts.minGpa !== null && !new RegExp(`(?<![\\d.])${facts.minGpa}(\\.0)?(?![\\d.]|학년|명)`).test(squashed)) missing.push(`평점 ${facts.minGpa.toFixed(1)} 이상`);
  if (facts.minCredits !== null && !squashed.includes(`${facts.minCredits}학점`)) missing.push(`${facts.minCredits}학점 이상`);
  return missing;
}

/**
 * AI가 쓴 글이 공지의 중요한 내용을 빠뜨렸으면 그 내용을 돌려준다(없으면 빈 배열).
 * 조건 하나를 빼고 "신청할 수 있어요"라고 쓰면 못 받는 학생이 신청하게 되므로, 지어낸 숫자만큼 해롭다.
 */
export function omittedFacts(copy: NoticeCopy, text: string): string[] {
  const facts = readNoticeFacts(text);
  const { message } = copy;
  const squashed = message.replace(/[\s,]+/g, "");
  const missing = missingCriteria(message, facts);
  if (facts.endDate) {
    const day = koreanDate(facts.endDate);
    if (!squashed.includes(day.replace(/\s+|\(.\)/g, ""))) missing.push(`마감일 ${day}`);
  }
  if (facts.endTime) {
    const [hour = 0, minute = 0] = facts.endTime.split(":").map(Number);
    const spoken = minute === 0 && (squashed.includes(`${hour}시`) || (hour > 12 && squashed.includes(`오후${hour - 12}시`)));
    if (!squashed.includes(facts.endTime) && !spoken) missing.push(`마감 시각 ${facts.endTime}`);
  }
  const amount = facts.amount?.match(/[\d,]+/)?.[0].replace(/,/g, "");
  if (amount && !squashed.includes(amount) && !(Number(amount) % 10_000 === 0 && squashed.includes(`${Number(amount) / 10_000}만`))) missing.push(`금액 ${facts.amount}`);
  const contact = facts.contact?.match(/[\w.+-]+@[\w.-]+|\d{2,4}[-)\s]*\d{3,4}(?:[-\s]*\d{4})?/)?.[0];
  if (contact && !squashed.includes(contact.replace(/\s+/g, ""))) missing.push(`문의처 ${contact}`);
  // "누가 신청할 수 있나요?" 같은 답도 조건을 다 적어야 한다
  for (const faq of copy.faqs) {
    if (/누가|누구|대상|자격|신청할 수 있/.test(faq.question)) {
      missing.push(...missingCriteria(faq.answer, facts).map((entry) => `'${faq.question}'의 답에 ${entry}`));
    }
  }
  return [...new Set(missing)];
}
