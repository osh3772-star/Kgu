import type { InfoItem } from "./items.ts";

/**
 * AI에게 묻기 전에 코드가 먼저 보는 단서.
 *
 * 학교마다 메뉴 이름이 비슷하다. 대학 12곳에서 답이 나온 메뉴 이름을 모아 만들었다(2027-01-02).
 * 코드가 정하지 못한 칸만 AI에게 묻는다. AI를 못 부를 때도 수집기는 이것만으로 돈다.
 */
type Clue = {
  /** 메뉴 이름. 앞에 있을수록 답이 있을 만하다 */
  readonly menu: readonly RegExp[];
  /** 답이 적혀 있다는 증거. 한 묶음의 낱말이 모두 가까운 줄에 있어야 한다. 묶음은 하나만 맞으면 된다 */
  readonly proof: readonly (readonly RegExp[])[];
  /** 이 낱말이 든 줄 둘레는 보지 않는다 */
  readonly not?: RegExp;
  /** 그 칸의 답이 주로 있는 안쪽 사이트 이름 */
  readonly site?: string;
  /** 몇 줄 안을 가깝다고 보나. 적지 않으면 여섯 줄 */
  readonly near?: number;
};

const DAY = /\d{1,2}\s*[.월/-]\s*\d{1,2}/;
const MONEY = /\d{1,3}(?:,\d{3})+|\d+\s*(?:만|천)\s*원|\d+\s*%|전액|수업료|등록금/;

const CLUES: Readonly<Record<string, Clue>> = {
  calendar: { menu: [/학사\s*일정|학사력|연간\s*일정/, /수강\s*신청.*(?:공고|일정)/], proof: [[/개강|수강\s*신청|종강/, DAY]], near: 2 },
  register: { menu: [/수강\s*신청/, /^수강|^수업|수업\s*안내|학기\s*안내/, /학사\s*(?:제도|안내|행정)/], proof: [[/수강|신청\s*학점/, /\d+\s*학점/, /이내|까지|초과|최대/], [/수강\s*신청/, /방법|절차/, /로그인|접속|시스템|클릭|포털/]] },
  hours: { menu: [/교시|강의\s*시간|수업\s*시간/, /^수업|수업\s*안내|^수강/, /학사\s*(?:안내|제도)/], proof: [[/(?:^|\D)1\s*교시/, /\d{1,2}\s*[:：]\s*\d{2}/]], not: /수능|수학능력/ },
  attend: { menu: [/출석|출결|결석|공결/, /^수업|시험|성적/, /학사\s*(?:안내|제도)|FAQ/], proof: [[/결석|출석/, /인정|공결/, /사유|경조|예비군|질병|입원|징병|사망/], [/결석|출석/, /[134]\s*\/\s*[34]|[34]\s*분의\s*[13]/]], not: /직장\s*예비군|결근|근무/ },
  grades: { menu: [/성적\s*(?:평가|처리|안내|제도)|^성적$/, /성적|시험/, /^수업|학사\s*(?:안내|제도)/], proof: [[/A\s*[+＋]/, /4\.[053]/], [/상대\s*평가/, /\d+\s*%|\d+\s*\/\s*100/], [/이의\s*신청|성적\s*정정|성적\s*열람/, /기간|방법|신청/]] },
  retake: { menu: [/재\s*수강/, /성적|^수강/, /^수업|학사\s*(?:안내|제도)/], proof: [[/재\s*수강/, /C\s*[+＋0O]|D\s*[+＋0O]|(?:^|[^A-Z])F(?:[^A-Z]|$)/, /이하|미만|취득|받은/], [/재\s*수강/, /상한|최고|이내|초과할\s*수\s*없|까지만/]] },
  warning: { menu: [/학사\s*경고/, /성적|제적|학적\s*변동/, /학적|학사\s*(?:안내|제도)/], proof: [[/학사\s*경고/, /[12]\.\d{1,2}/, /미만|미달|이하/]] },
  season: { menu: [/계절\s*(?:학기|수업|제)/, /학기\s*안내|^수업/, /학사\s*(?:안내|제도)/], proof: [[/계절\s*(?:학기|수업|제)/, /\d+\s*학점/, /이내|까지|초과|최대/], [/계절\s*(?:학기|수업|제)/, /수강료|수업료|학점당/, /원|\d/]], not: /학점\s*교류|교류\s*대학/ },
  leave: { menu: [/휴학|휴\s*[·/]?\s*복학/, /학적/, /학사\s*(?:안내|제도)|FAQ/], proof: [[/휴학/, /(?:\d+|한|두|세|네|여섯)\s*(?:개\s*)?(?:학기|년)/, /이내|초과|까지|통산|연속|기간/], [/휴학/, /신청|제출|접수/, /방법|절차|포털|시스템|서류/]] },
  return: { menu: [/복학/, /학적/], proof: [[/복학/, /신청|제출|접수|복학원/, /기간|방법|절차|까지|이내|개시|시스템/]] },
  withdraw: { menu: [/자퇴|재입학/, /제적|학적/], proof: [[/자퇴/, /자퇴원|신청|제출|절차|방법/], [/재입학/, /허가|신청|할\s*수\s*있|자격|대상/]] },
  transfer: { menu: [/전과|전공\s*(?:변경|배정)|전부\s*\(?과/, /학적/], proof: [[/전과|전공\s*변경|전부\s*\(?과|학과\s*변경/, /\d\s*학년|\d\s*학기/, /신청|허가|지원|자격|할\s*수\s*있/]], not: /전과목|전과정/ },
  double: { menu: [/복수\s*전공|부전공|다전공|이중\s*전공/, /전공\s*(?:선택|제도|이수)|융합\s*전공|연계\s*전공/, /교육\s*과정/], proof: [[/복수\s*전공|다전공|부전공/, /\d+\s*학점/], [/복수\s*전공|다전공|부전공/, /신청/, /기간|방법|자격|절차/]], near: 3 },
  early: { menu: [/조기\s*졸업/, /졸업|수료/], proof: [[/조기\s*졸업/, /[34]\.\d{1,2}/]] },
  graduate: { menu: [/졸업\s*(?:학점|요건|이수|안내|사정)|^졸업$/, /졸업|수료/, /교육\s*과정|학사\s*(?:안내|제도|행정)/], proof: [[/졸업/, /(?:^|\D)1[2-6]\d\s*학점/], [/졸업\s*(?:학점|이수)|졸업에\s*필요한/, /(?:^|\D)1[2-6]\d(?:\D|$)/]] },
  defer: { menu: [/유예/, /졸업|수료/], proof: [[/졸업\s*유예|(?:학위|학사)\s*취득\s*유예|취득의?\s*유예|유예/, /졸업|학위/, /신청|제출/]], not: /공개\s*유예|징집|입영/ },
  certify: { menu: [/졸업\s*(?:인증|논문|시험|자격|심사)/, /졸업/], proof: [[/졸업\s*(?:논문|시험|인증|자격|작품)/, /제출|심사|통과|합격|취득|기준|대체/]] },
  liberal: { menu: [/교양/, /졸업\s*(?:학점|요건|이수)|교육\s*과정|이수\s*(?:기준|학점)/, /졸업|학사\s*(?:안내|제도|행정)/], proof: [[/교양/, /\d+\s*학점|\|\s*\d{1,2}\s*(?:\||$)/, /이수|이상|필수|최소/]] },
  curriculum: { menu: [/교육\s*과정|교과\s*과정|교과목|필수\s*과목/], proof: [] },
  exchange: { menu: [/교환\s*학생|파견/, /outbound|나가는/i, /해외\s*(?:파견|연수|프로그램)|국제\s*교류/], proof: [[/교환\s*학생|파견/, /(?:평점|성적|GPA|학점)[^\d]{0,20}\d|TOEFL|토플|TOEIC|토익|IELTS|HSK|JLPT/i, /자격|이상|기준/i]], not: /incoming|초청|외국인/i, site: "국제교류" },
  tuition: { menu: [/등록금\s*(?:납부|안내|고지)|분할\s*납부|분납|^등록금?$/, /등록/], proof: [[/등록금|납입금/, /납부|수납/, /은행|가상\s*계좌|카드|고지서|분할|분납/]] },
  refund: { menu: [/반환|환불/, /등록금/, /자퇴|제적/], proof: [[/반환|환불/, /등록금|수업료|납입금/, /[1256]\s*\/\s*[236]|[236]\s*분의\s*[125]|전액|\d+\s*일/]] },
  reserve: { menu: [/예비군|예비역/, /병무|병사|군\s*복무/], proof: [[/예비군/, /신고|편성|훈련|전입/, /학생|대학|재학|직장|연대|대대/]] },
  certs: { menu: [/증명서?/], proof: [[/증명서/, /발급|신청/, /인터넷|무인|발급기|창구|우편|수수료|온라인/]] },
  idcard: { menu: [/학생증|신분증/, /IT\s*서비스|FAQ/], proof: [[/학생증/, /발급|신청/, /방법|은행|카드|사진|장소|대상|절차|앱|어플/]] },
  sch_list: { menu: [/교내\s*장학/, /재학생\s*장학|장학금?\s*(?:종류|한눈|현황|제도)/, /장학\s*(?:안내|정보)|^장학금?$/], proof: [[/장학/, /평점|평균|석차|성적|[23]\.\d/, MONEY]] },
  sch_apply: { menu: [/장학금?\s*신청/, /교내\s*장학|재학생\s*장학/, /장학\s*(?:안내|정보)/], proof: [[/교내\s*장학|장학금/, /(?:신청|접수)\s*(?:기간|방법|기한|서류|시기)|제출\s*서류/, /제출|포털|시스템|온라인|학과|로그인/]], not: /국가\s*장학금|한국장학재단/ },
  sch_rule: { menu: [/장학.*(?:규정|세칙|지침|내규)/], proof: [[/제\s*1\s*조/, /장학/]] },
  sch_fresh: { menu: [/신입생\s*장학|입학\s*장학|신입생.*장학/, /교내\s*장학|장학\s*안내/], proof: [[/신입생|입학\s*(?:성적|장학|우수|전형)|신입학/, /장학/, MONEY, /수능|등급|성적|최초\s*합격|수석|상위|차석|입학\s*당시/]] },
  sch_work: { menu: [/근로/, /교내\s*장학|장학\s*안내|국가\s*장학/], proof: [[/근로/, /시급|시간당|\d{1,2},\d{3}\s*원/], [/근로\s*장학/, /자격|대상|선발|선정/, /소득|구간|분위|평점|재학생|성적/]] },
  dorm_apply: { menu: [/입사\s*(?:안내|신청|모집|자격)|사생\s*모집|모집\s*(?:안내|요강)|관비|생활관비|이용\s*요금|입주|입관/, /기숙사|생활관|레지던스/], proof: [[/기숙사|생활관|입사|사생|관비|호실|인실/, /\d{3},\d{3}|\d+\s*만\s*원/], [/입사|사생|생활관|기숙사/, /선발|모집/, /신청|접수/, /기간|방법|자격|기준|순위/]], site: "기숙사" },
  dorm_life: { menu: [/생활\s*(?:수칙|안내|규칙)|관생\s*수칙|상벌|벌점|점호|준수\s*사항/, /기숙사|생활관/], proof: [[/통금|출입\s*(?:통제|시간|제한)|점호|외박|벌점|폐문/, /\d{1,2}\s*[:：]\s*\d{2}|\d+\s*점|\d+\s*시|금지|신청/]], site: "기숙사" },
  food: { menu: [/식당|학식|식단/, /편의\s*시설|복지/], proof: [[/식당|학식|카페테리아|식단/, /\d{1,2}\s*[:：]\s*\d{2}/], [/식당|식단|학식/, /\d{1,2},?\d{3}\s*원/, /중식|조식|석식|점심|메뉴|한식/]] },
  bus: { menu: [/통학\s*버스|셔틀|스쿨\s*버스|^통학/, /교통|오시는\s*길/], proof: [[/(?:통학|셔틀|스쿨|순환|학교)\s*버스/, /\d{1,2}\s*[:：]\s*\d{2}|\d+\s*분\s*간격/, /정류장|노선|출발|승차|탑승|운행|배차|역/]] },
  parking: { menu: [/주차/, /교통|오시는\s*길|차량/], proof: [[/주차|정기권/, /\d{1,3}(?:,\d{3})?\s*원|무료|정기권|정기\s*주차/, /요금|시간|분|등록|신청|월/]] },
  lib_hours: { menu: [/이용\s*시간|개관|운영\s*시간|열람실/, /도서관|학술정보/], proof: [[/열람실|도서관|자료실|개관|학습실|대출실/, /\d{1,2}\s*[:：]\s*\d{2}/, /평일|학기|방학|토요일|주말|월\s*[~-]/]], site: "도서관" },
  lib_loan: { menu: [/대출|반납/, /도서관|학술정보/], proof: [[/대출|책\s*수|권수/, /\d+\s*(?:권|책)/, /(?<!월\s{0,2})(?<!\d)\d{1,2}\s*일(?!\s*\()/, /학부|재학|학생|학사/]], site: "도서관" },
  rooms: { menu: [/대관|시설\s*(?:대여|사용|예약|이용)|장소\s*사용|스터디\s*룸|공간\s*(?:예약|대여)|체육\s*시설/, /시설/], proof: [[/스터디\s*룸|체육관|강당|시설물?|운동장|강의실|세미나실|장소/, /대관|사용\s*(?:신청|허가)|예약|대여/, /방법|제출|절차|일\s*전|신청서/]] },
  clubs: { menu: [/동아리/, /학생\s*활동/], proof: [] },
  health: { menu: [/보건|건강/, /복지|편의/], proof: [[/보건\s*(?:실|소|진료)|건강\s*(?:관리|증진|지원|생활)?\s*(?:지원)?\s*(?:실|센터|보건소)/, /\d{1,2}\s*[:：]\s*\d{2}|\d\s*층|호관|\d{3}호/]] },
  counsel: { menu: [/상담/, /인권/], proof: [[/심리|학생\s*상담|개인\s*상담|상담\s*(?:센터|실|신청)/, /신청|예약|방문|접수/, /센터|상담실|전화|\d{2,4}-\d{3,4}/]], not: /입학\s*상담|취업\s*상담/, site: "상담" },
  disabled: { menu: [/장애/], proof: [[/장애\s*(?:학생|대학생)/, /도우미|편의\s*(?:제공|지원)|대필|우선\s*(?:수강|배정|신청|입사)|보조\s*(?:기기|공학|인력)|지원\s*(?:내용|사항|서비스)/]] },
  computers: { menu: [/와이파이|wi-?fi|무선/i, /PC|컴퓨터\s*실|실습실|소프트웨어(?!\s*(?:학|융합|전공|대학|중심|공학))|전산|IT\s*서비스/i], proof: [[/무선\s*(?:인터넷|랜|LAN|네트워크|AP)|와이파이|wi-?fi/i, /접속|연결|SSID|설정|인증/i], [/PC\s*실|컴퓨터\s*실|전산\s*실습실|공용\s*PC|PC\s*존/i, /\d{1,2}\s*[:：]\s*\d{2}|\d\s*층|\d{3}호/], [/소프트웨어|Office|Adobe|한컴/i, /무료|라이선스|라이센스|설치|다운/]] },
  shops: { menu: [/편의\s*시설|복지\s*시설|부대\s*시설|후생/, /복지|매점|편의점/], proof: [] },
  contacts: { menu: [/전화\s*번호|연락처|교내\s*전화/, /조직도|부서|행정/], proof: [] },
  intern: { menu: [/현장\s*실습/], proof: [[/현장\s*실습/, /\d+\s*학점|학점\s*인정/, /신청|자격|이수|\d+\s*주/]], not: /교육\s*실습/, site: "현장실습" },
  career: { menu: [/취업\s*(?:상담|지원|프로그램)|진로\s*상담|일자리/, /취업|진로|경력/], proof: [[/취업|진로|커리어/, /상담|컨설팅|프로그램|특강|캠프/, /신청|예약|방문|문의|일정/]], site: "취업" },
  points: { menu: [/비교과|마일리지|포인트/, /역량/], proof: [[/비교과|마일리지|포인트/, /장학금|적립|\d+\s*점|지급|시상|인증/, /신청|이수|참여|기준|프로그램/]] },
  rules: { menu: [/학칙|규정/], proof: [] },
  depts: { menu: [/학과\s*(?:안내|소개)|학부\s*[·/]?\s*학과|단과\s*대학|전공\s*(?:소개|안내)|대학\s*(?:안내|소개)$/, /^대학$|^학부|학사\s*조직/], proof: [] },
};

const clueOf = (item: InfoItem): Clue => CLUES[item.id] ?? { menu: [], proof: [] };

/** 이 메뉴에 그 칸의 답이 있을 만한가. 0이면 아니다 */
export function menuScore(item: InfoItem, { text, site }: { readonly text: string; readonly site: string }): number {
  const { menu, site: home } = clueOf(item);
  const at = menu.findIndex((name) => name.test(text));
  if (at < 0) return 0;
  // 도서관 사이트의 "이용안내"는 도서관 이야기다. 다른 칸은 대표 사이트를 먼저 본다
  const place = site === "" ? 0.3 : site === home ? 0.6 : home === undefined ? -0.7 : -0.5;
  return Math.max(0.1, (at === 0 ? 3 : at === 1 ? 2 : 1) + place - Math.min(text.length, 30) / 60);
}

const NEAR_LINES = 6;
const NEAR_CHARS = 700;

/** 한 묶음의 낱말이 모두 가까이 있는 첫 자리 */
function placeOf(lines: readonly string[], words: readonly RegExp[], { not, near: wide = NEAR_LINES }: Clue): number {
  const [first, ...rest] = words;
  if (!first) return -1;
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at] ?? "";
    if (!first.test(line) || not?.test(line)) continue;
    const near = [lines[at - 1] ?? "", ...lines.slice(at, at + wide)].join("\n").slice(0, NEAR_CHARS);
    // 메뉴 이름 몇 개가 나란히 있는 것은 답이 아니다. 글다운 줄이 하나는 있어야 한다
    if (rest.every((word) => word.test(near)) && !(not?.test(near.slice(0, 200)) ?? false) && near.split("\n").some((part) => part.length >= 15)) return at;
  }
  return -1;
}

const distinct = (lines: readonly string[], pattern: RegExp): number => new Set(lines.flatMap((line) => [...line.matchAll(new RegExp(pattern.source, "g"))].map(([word]) => word.replace(/\s/g, "")))).size;

/** 낱말 몇 개로는 알 수 없고, 목록이 충분히 긴지 세어야 하는 칸 */
const COUNTED: Readonly<Record<string, (lines: readonly string[], title: string) => boolean>> = {
  rules: (lines) => distinct(lines, /[가-힣·]{2,20}\s?(?:규정|세칙|내규|지침)/) >= 10 || (lines.some((line) => /제\s*1\s*조/.test(line)) && lines.some((line) => /제\s*5\s*조/.test(line))),
  depts: (lines) => distinct(lines, /[가-힣A-Za-z·]{2,14}(?:학과|학부)(?![가-힣])/) >= 15 && distinct(lines, /[가-힣A-Z]{2,10}대학(?!교|원|생)/) >= 3,
  clubs: (lines, title) => /동아리/.test(title + lines.slice(0, 12).join("")) && (distinct(lines, /[가-힣]{2,5}분과/) >= 3 || lines.filter((line) => line.length <= 60 && /\||동아리|밴드|댄스|봉사|축구|농구|연극|사진|기타/.test(line)).length >= 12),
  shops: (lines) => distinct(lines, /편의점|카페|커피|서점|문구|은행|우체국|복사|매점|안경|미용|ATM/) >= 4 && lines.some((line) => /\d\s*층|호관|위치|\d{3}호/.test(line)),
  contacts: (lines) => distinct(lines, /0\d{1,2}[-)]\s*\d{3,4}-\d{4}|(?<![\d-])\d{3,4}-\d{4}(?!\d)/) >= 10 && /장학/.test(lines.join(" ")) && /학사|교무|수업|학적/.test(lines.join(" ")),
  curriculum: (lines) => lines.filter((line) => /전공\s*필수|전필/.test(line) && line.length <= 160).length >= 5 && distinct(lines, /[가-힣]{2,10}(?:론|학|개론|실습|설계|실험)(?![가-힣])/) >= 12,
};

export type Proof = { readonly found: boolean; /** 증거가 있는 줄 */ readonly at: number };

/** 글에 그 칸의 답이 적혀 있다는 증거가 있나 */
export function proofIn(item: InfoItem, lines: readonly string[], title: string): Proof {
  const counted = COUNTED[item.id];
  if (counted) return { found: counted(lines, title), at: 0 };
  const clue = clueOf(item);
  for (const words of clue.proof) {
    const at = placeOf(lines, words, clue);
    if (at >= 0) return { found: true, at };
  }
  return { found: false, at: -1 };
}

/** 일반 재학생의 이야기가 아닌 글. 제목으로 본다 */
const NOT_OURS = /대학원|외국인|유학생|교직원|교원|평생교육|산업체|초빙|채용|입찰|합격자/;
const EXCHANGE = /교환\s*학생|학점\s*교류|교류\s*학생|incoming/i;
/** 학과 하나의 홈페이지. 그 학과만의 이야기다 */
const ONE_DEPARTMENT = /^[가-힣A-Za-z·&\s]{2,20}(?:학부|학과)$/;
const ABOUT_DEPARTMENTS = new Set(["depts", "curriculum"]);
/** 규정에는 답이 있을 수 없는 칸. 올해 날짜, 지금의 시간표와 가게와 전화번호는 규정에 적지 않는다 */
const NOT_IN_RULES = new Set(["calendar", "hours", "food", "bus", "clubs", "computers", "shops", "contacts", "health", "career", "curriculum", "sch_board", "notice"]);

/**
 * 코드가 본 확실함. 증거가 있고 제목까지 그 칸의 이름이면 0.85, 제목이 비슷하면 0.75다.
 *
 * 제목이 그 칸과 상관없으면 낱말이 우연히 맞은 것이 많았다. 새 학교에서 직접 읽어 보니 10칸 가운데 4칸만 맞았다(2027-01-02).
 * 그래서 0.5로 두어 찬 것으로 세지 않는다. 규정은 "학칙"처럼 이름이 뭉뚱그려져 있어도 조문이 분명해서 0.65로 둔다.
 */
export function codeVerdict(item: InfoItem, lines: readonly string[], title: string, kind: "page" | "rule" = "page"): number {
  if (NOT_OURS.test(title) || (item.id !== "exchange" && EXCHANGE.test(title))) return 0;
  if (ONE_DEPARTMENT.test(title.trim()) && !ABOUT_DEPARTMENTS.has(item.id)) return 0;
  if (kind === "rule" && NOT_IN_RULES.has(item.id)) return 0;
  if (!proofIn(item, lines, title).found) return 0;
  const score = menuScore(item, { text: title, site: "" });
  return score >= 2.3 ? 0.85 : score > 0 ? 0.75 : kind === "rule" ? 0.65 : 0.5;
}
