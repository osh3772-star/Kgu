import { miraeJobkkiCertificates } from "@kgu/scholarship-data/certificates";

/**
 * 학생이 적은 자격증 이름을 미래잡끼 유형Ⅰ 자격증 목록표(등급 A·B·C)와 맞춘다.
 *
 * 목록표는 "전산세무 1급/2급"처럼 묶어 적고 학생은 "전산세무 2급"이라고 적는다. 그래서 목록표 이름을 급수별로 풀고
 * 흔한 줄임말(컴활, 한능검 등)을 더해 찾는다. AI 없이 표만 본다.
 * 급수를 안 적었거나 목록표에 없는 급수(네트워크관리사 1급 등)는 맞다고 하지 않고 고를 이름을 돌려준다(추측 금지).
 */

export type CertificateMatch = {
  /** 목록표 글자 그대로 */
  readonly name: string;
  /** 화면에 보여 줄 이름. 묶어 적힌 칸은 학생의 급수만 적는다(예: 전산세무 2급) */
  readonly label: string;
  readonly grade: "A" | "B" | "C";
  readonly category: string;
  readonly amount: number;
  /** 목록표 글자가 흐리거나 오타로 보여 원문 확인이 필요한 칸 */
  readonly needsCheck: boolean;
  /** 목록표 괄호에 적힌 조건(예: 관련학과에 한해 인정). 없으면 null */
  readonly condition: string | null;
};

/** 급수를 뗀 이름의 다른 부르는 말. 급수는 그대로 붙여 찾는다(컴활 1급 → 컴퓨터활용능력 1급) */
const STEM_ALIASES: Readonly<Record<string, readonly string[]>> = {
  컴퓨터활용능력: ["컴활", "컴퓨터활용"],
  한국사능력검정시험: ["한국사능력검정", "한국사능력시험", "한국사검정", "한국사시험", "한능검", "한국사"],
  "AT자격시험 TAT": ["TAT"],
  "AT자격시험 FAT": ["FAT"],
  ERP회계정보관리사: ["ERP회계", "ERP정보관리사 회계"],
  ERP인사정보관리사: ["ERP인사", "ERP정보관리사 인사"],
  ERP물류정보관리사: ["ERP물류", "ERP정보관리사 물류"],
  ERP생산정보관리사: ["ERP생산", "ERP정보관리사 생산"],
  GTQ: ["지티큐"],
  KBS한국어능력시험: ["KBS한국어", "KBS한국어능력"],
  매경TEST: ["매경테스트"],
  TESAT: ["테샛", "한경TESAT"],
  네트워크관리사: ["네관사"],
  사회조사분석사: ["사조사"],
  직업상담사: ["직상사"],
  지식재산능력시험: ["IPAT"],
  한국실용글쓰기: ["실용글쓰기"],
  "국가공인 외환전문역": ["외환전문역"],
};

/** 이름 전체의 다른 부르는 말. 괄호 안 약자와, 목록표 오타로 보이는 칸의 바른 이름을 적는다 */
const NAME_ALIASES: Readonly<Record<string, readonly string[]>> = {
  정보처리기사: ["정처기"],
  산업안전기사: ["산안기"],
  건설안전기사: ["건안기"],
  품질경영기사: ["품경기"],
  웹디자인기능사: ["웹디기"],
  투자자산운용사: ["투운사"],
  감정평가사: ["감평사"],
  공인노무사: ["노무사"],
  공인중개사: ["중개사"],
  워드프로세서: ["워드"],
  정보처리산업기사: ["정처산기"],
  빅데이터분석기사: ["빅분기"],
  공인회계사: ["CPA", "KICPA", "한국공인회계사", "회계사"],
  "AICPA(미국공인회계사)": ["AICPA", "미국공인회계사", "미국회계사"],
  "CFP(국제재무설계사)": ["CFP", "국제재무설계사"],
  "재무설계사(AFPK)": ["AFPK", "재무설계사"],
  "자산관리사(FP)": ["자산관리사", "은행FP"],
  "투자권유대행인(증권,펀드)": ["투자권유대행인", "증권투자권유대행인", "펀드투자권유대행인"],
  "ADsP(데이터분석준전문가)": ["ADsP", "데이터분석준전문가"],
  "DAsP(데이터아키텍처준전문가)": ["DAsP", "데이터아키텍처준전문가"],
  "COS(Coding specialist)": ["COS"],
  SQLD: ["SQL개발자"],
  "MOS MASTER": ["MOS마스터"],
  "OCSA(=SCSA)": ["OCSA", "SCSA"],
  "OCWCD(=SCWCD)": ["OCWCD", "SCWCD"],
  "OSCP(Offensive Security Certified Professional)": ["OSCP"],
  "SAS(Certified advanced programer)": ["SAS Advanced"],
  "SAS(Certified base programer)": ["SAS Base"],
  "CSTS(SW테스트 전문가)일반등급": ["CSTS 일반등급"],
  "서비스경영자격(SMAT)": ["SMAT", "서비스경영자격"],
  "어도비 포토샵 & 프리미어(ACA)": ["ACA", "ACA 포토샵", "ACA 프리미어"],
  "PC MASTER(정비사)": ["PC MASTER", "PC마스터"],
  "관광통역안내사(영어,중국어)": ["관광통역안내사 영어", "관광통역안내사 중국어"],
  "CS leaders관리사": ["CS리더스관리사", "CS리더스"],
  "JNCIA-JONOS": ["JNCIA-JUNOS"],
  승강기가사: ["승강기기사"],
  국내안내여행사: ["국내여행안내사"],
};

/**
 * 이것만으로는 어느 것인지 알 수 없는 이름. 찾아서 보여 주기만 하고, 내 정보에 적혀 있어도 금액으로 세지 않는다.
 * MOS는 마스터만, ITQ는 1급 세 과목만 목록표에 있다.
 */
const LOOSE_NAMES: Readonly<Record<string, readonly string[]>> = {
  "MOS MASTER": ["MOS", "모스"],
  "ITQ 1급 3과목": ["ITQ", "ITQ 1급", "아이티큐"],
  GTQ: ["포토샵"],
  "어도비 포토샵 & 프리미어(ACA)": ["포토샵", "프리미어"],
};

/** 목록표에 두 번 적힌 같은 자격증. 둘 다 고르면 금액이 두 번 더해진다 */
const SAME_AS: Readonly<Record<string, string>> = { "국가기술 빅데이터 분석기사": "빅데이터분석기사" };

const GRADE = "(?:\\d\\+?급|S급|최우수|우수|전문가)";
/** "전산세무 1급/2급", "생활스포츠지도사 1,2급", "유통관리사 2급"을 이름과 급수로 나눈다. "HRM 전문가"의 전문가는 급수가 아니다 */
const GRADED = new RegExp(`^(.+?)\\s*(${GRADE}(?:/${GRADE})+|\\d(?:,\\d)+급|\\d\\+?급)$`);
const CONDITION = /인정|이후|유효|아님/;

const normalize = (value: string): string =>
  value.normalize("NFKC").toLowerCase().replace(/[\s()（）·・,.\-_]/g, "");

function gradesOf(tail: string): string[] {
  return tail.includes(",") ? tail.replace("급", "").split(",").map((digit) => `${digit}급`) : tail.split("/");
}

const BY_KEY = new Map<string, CertificateMatch>();
/** 고를 수 있는 이름(급수까지 풀어 적은 것, 목록표 순서)과 찾을 때 쓰는 다른 이름 */
const CHOICES: { readonly label: string; readonly keys: readonly string[]; readonly loose: readonly string[] }[] = [];

for (const entry of miraeJobkkiCertificates.entries) {
  const same = BY_KEY.get(normalize(SAME_AS[entry.name] ?? ""));
  if (same) {
    BY_KEY.set(normalize(entry.name), same);
    continue;
  }
  const inner = /\(([^()]*)\)\s*$/.exec(entry.name)?.[1] ?? "";
  const condition = CONDITION.test(inner) ? inner : null;
  const plain = condition ? entry.name.replace(/\([^()]*\)\s*$/, "").trim() : entry.name;
  const graded = GRADED.exec(plain);
  const match = (label: string): CertificateMatch => ({
    name: entry.name,
    label,
    grade: entry.grade,
    category: entry.category,
    amount: miraeJobkkiCertificates.amount_krw[entry.grade],
    needsCheck: entry.needs_check,
    condition,
  });
  const put = (names: readonly string[], label: string, loose: readonly string[] = []): void => {
    const keys = names.map(normalize);
    for (const key of keys) if (!BY_KEY.has(key)) BY_KEY.set(key, match(label));
    CHOICES.push({ label, keys, loose: loose.map(normalize) });
  };
  // 전에 목록표 이름 그대로 저장한 값도 계속 읽는다
  BY_KEY.set(normalize(entry.name), match(plain));
  if (graded?.[1] && graded[2]) {
    const stem = graded[1];
    for (const grade of gradesOf(graded[2])) {
      put([stem, ...(STEM_ALIASES[stem] ?? [])].map((name) => `${name} ${grade}`), `${stem} ${grade}`, LOOSE_NAMES[stem]?.map((name) => `${name} ${grade}`));
    }
  } else {
    put([plain, ...(NAME_ALIASES[entry.name] ?? NAME_ALIASES[plain] ?? [])], plain, LOOSE_NAMES[plain]);
  }
}

/** 입력칸 추천 이름. 급수까지 풀어 적는다 */
export const CERTIFICATE_NAMES: readonly string[] = [...new Set(CHOICES.map((choice) => choice.label))];

export const CERTIFICATE_SOURCE_URL = miraeJobkkiCertificates.source.url;

export function findCertificate(name: string): CertificateMatch | null {
  const key = normalize(name);
  return key ? (BY_KEY.get(key) ?? null) : null;
}

/** 급수를 뗀 글자. "네트워크관리사1급" → "네트워크관리사", "테샛s급" → "테샛" */
const stemOf = (key: string): string => key.replace(/(?:s급|최우수|우수|\d*\+?급?)$/, "");

/**
 * 자격증 이름 칸의 추천 목록. 같은 이름 → 그 글자로 시작 → 그 글자가 든 순서이고, 줄임말로도 찾는다.
 * 하나도 없으면 급수를 잘못 적었을 수 있으니 급수를 뗀 이름으로 찾는다. 빈 칸이면 목록표 순서 그대로다.
 */
export function searchCertificates(query: string): readonly CertificateMatch[] {
  const key = normalize(query);
  const rankOf = ({ keys, loose }: (typeof CHOICES)[number]): number =>
    key === "" || keys.includes(key) ? 0 : [...keys, ...loose].some((item) => item.startsWith(key)) ? 1 : keys.some((item) => item.includes(key)) ? 2 : 3;
  const ranked = CHOICES.map((choice) => ({ choice, rank: rankOf(choice) }));
  const direct = ranked.filter((item) => item.rank < 3).sort((a, b) => a.rank - b.rank);
  const stem = stemOf(key);
  const near = direct.length > 0 || stem.length < 2 ? [] : ranked.filter(({ choice }) => choice.keys.some((item) => item.startsWith(stem)));
  const found = new Map<string, CertificateMatch>();
  for (const { choice } of [...direct, ...near]) {
    const cert = findCertificate(choice.label);
    if (cert && !found.has(cert.label)) found.set(cert.label, cert);
  }
  return [...found.values()];
}

// ── 문장 속에서 찾기 ─────────────────────────────────────────────────────────

/** 보통 말로도 쓰는 두 글자 이름. 뒤에 조사나 급수, 묻는 말이 올 때만 자격증이다("비서울", "워드로 작성"은 아니다) */
const EVERYDAY = /^(?:비서|워드|모스)$/;
const ASKING = "(?=(?:[은는이가도을를만랑]|이랑)?(?:$|[\\s?!.,~]|\\d|따|있|자격|장학|돈|얼마))";
/** "회계사무실", "한국사회복지사", "위생사업"은 그 자격증 이야기가 아니다 */
const NOT_THE_NAME = "(?![무회업례])";

/** 띄어 쓰거나 붙임표를 넣어 적어도 찾는다. 다른 영어 낱말이나 한글 낱말 속에 우연히 든 글자는 이름이 아니다 */
function written(word: string): RegExp {
  const body = [...word].map((letter) => letter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s()（）·・,.\\-_]*");
  const before = /^[a-z]/.test(word) ? "(?<![a-z])" : word.length === 2 ? "(?<![가-힣])" : "";
  const after = /[a-z]$/.test(word) ? "(?![a-z])" : EVERYDAY.test(word) ? ASKING : word.endsWith("사") ? NOT_THE_NAME : "";
  return new RegExp(before + body + after);
}

/** 급수를 뗀 이름. "한국사능력검정시험 1급" → "한국사능력검정시험" */
export const kindOf = (label: string): string => label.replace(/\s*(\d\+?급|S급|최우수|우수)$/, "");

export type CertificatesSaid = {
  readonly found: readonly CertificateMatch[];
  /** 물은 급수가 목록표에 없으면 그 이름(예: 네트워크관리사 1급) */
  readonly missing: string | null;
  /** 이름과 급수를 뺀 나머지 말 */
  readonly rest: string;
};

/**
 * 문장 속에 나온 자격증. "정처기 따면 얼마야?" → 정보처리기사, "전산세무 얼마야?" → 전산세무 1급과 2급.
 * 가장 길게 맞은 이름만 고른다. 그래야 "빅데이터분석기사"를 물었는데 "분석기사"가 같이 나오지 않는다.
 */
export function certificatesIn(sentence: string): CertificatesSaid | null {
  const text = normalize(sentence);
  const plain = sentence.normalize("NFC").toLowerCase();
  const names = CHOICES.flatMap(({ label, keys, loose }) => [...keys, ...loose].flatMap((key, at) => [key, stemOf(key)].map((word) => ({ label, word, loose: at >= keys.length }))));
  const hits = names.filter(({ word }) => word.length >= 2 && text.includes(word) && written(word).test(plain));
  const [first] = hits.sort((a, b) => b.word.length - a.word.length);
  if (!first) return null;
  const found = [...new Set(hits.filter(({ word }) => word === first.word).map(({ label }) => label))].flatMap((label) => findCertificate(label) ?? []);
  // 이름 뒤에 따로 적은 급수. 이름과 급수가 통째로 맞았으면 이미 이름 안에 들어 있다
  const said = new RegExp(`${written(first.word).source}(?:\\s*(\\d\\+?급|s급))?`).exec(plain);
  const grade = said?.[1]?.toUpperCase();
  return {
    found,
    missing: grade && !found.some(({ label }) => label.includes(grade)) ? `${first.loose ? first.word.toUpperCase() : kindOf(first.label)} ${grade}` : null,
    rest: said ? plain.replace(said[0], " ") : plain,
  };
}

/** 목록표에서 바로 못 찾은 이름과 비슷한 것. "전산세무" → 전산세무 1급, 전산세무 2급 */
export function suggestCertificates(text: string, limit = 5): string[] {
  const key = normalize(text);
  if (key.length < 2 || BY_KEY.has(key)) return [];
  return searchCertificates(text).slice(0, limit).map((cert) => cert.label);
}
