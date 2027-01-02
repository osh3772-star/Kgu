/**
 * 대학생zip(첫 화면 `/`, 내 대학생활 `/my`)의 문구와 자료.
 *
 * - "실제"라고 적은 값은 출처가 있다. 바꿀 때는 docs/sources.md도 같이 고친다.
 * - DEMO_* 는 첫 화면에서 예시 학생을 보여 줄 때만 쓴다. 학생 본인의 결과처럼 보여 주면 안 된다(AGENTS.md 4-5 추측 금지).
 */

/** 천 색. 휴대폰 주소창 색도 여기에 맞춘다(theme/zip-css.ts의 --fabric과 같은 값) */
import type { AcademicStatus } from "../lib/manager-engine.ts";

export const ZIP_FABRIC = "#F3E8D2";

export const ZIP_NAME = "대학생zip";
/** 모든 웹 화면의 꼬리말. 학교 캐릭터를 쓰므로 학교가 운영하는 곳으로 오해하지 않게 적어 둔다 */
export const NOT_OFFICIAL = "대학생zip은 경기대학교가 만든 공식 사이트가 아니에요. 기룡이는 경기대학교의 캐릭터예요.";

/** 대표 주소. 공유 미리보기(og:image)와 검색 대표 주소(canonical)에 쓴다 */
export const SITE_ORIGIN = "https://kgu-calendar.pages.dev";

export const ZIP_META = {
  title: `${ZIP_NAME} · 정보 한 번 넣으면 대학생활이 세팅돼요`,
  description:
    "질문 세 개에 답하면 남은 학점, 필수과목, 장학금, 인턴·취업, 마감일을 챙겨 주는 경기대학교 학생의 대학생활 매니저.",
} as const;

export const MY_META = {
  title: `내 대학생활 · ${ZIP_NAME}`,
  description: "지금 할 일과 남은 학점, 필수과목, 장학금, 인턴·취업, 마감일을 한 화면에서 챙겨요.",
} as const;

export const START_META = {
  title: `내 정보 넣기 · ${ZIP_NAME}`,
  description: "질문 세 개에 답하면 남은 학점, 장학금, 인턴·취업, 마감일을 내 정보로 정리해 줘요. 로그인하면 폰·PC 어디서든 이어 봐요.",
} as const;

/**
 * 첫 화면 예시를 화면이 뜨기 전(정적 HTML)에 계산할 기준 시각. 뜨고 나면 실제 지금 시각으로 바뀐다.
 * 그래서 처음 받은 HTML에도 장학금·마감 숫자가 비지 않는다.
 */
export const DEMO_CLOCK = Date.parse("2026-12-21T09:00:00+09:00");

/** 처음 온 사람에게 보여 주는 단추. 첫 화면·하단 고정·마지막이 모두 같은 말을 한다 */
export const START_CTA = "내 정보 넣고 결과 보기";
/** 이미 답한 사람에게 보여 주는 단추 */
export const MY_CTA = "내 대학생활 보기";

export const JOBS_META = {
  title: `인턴·취업 AI 추천 · ${ZIP_NAME}`,
  description: "내 전공·스펙·희망 직무에 맞는 인턴과 채용 공고를 AI가 골라 주고 부족한 스펙까지 알려 줘요.",
} as const;

export const TIMETABLE_META = {
  title: `시간표 · ${ZIP_NAME}`,
  description: "시간표 캡처를 올리면 강의명과 강의실을 읽어 주간 시간표와 캘린더에 넣어 줘요. 지난 학기까지 한 번에 올릴 수 있어요.",
} as const;

/** 첫 화면 비교("기존엔 8곳")에 보여 주는 곳. 숫자는 이 목록을 세어 쓴다. 이 사이트에서 대신 챙기는 일과 이어진 곳만 넣는다 */
export const USUAL_PLACES = [
  "경기대 장학지원팀",
  "경기대 학사일정",
  "경기대 BARUN",
  "경기대 인재개발처 공지",
  "한국장학재단",
  "에브리타임",
  "취업 사이트",
  "인턴 사이트",
] as const;

/** 같은 일을 직접 할 때와 여기서 할 때 걸린 시간(분). 팀이 직접 잰 값이다(docs/making.md). 다시 재면 두 곳을 같이 바꾼다. */
export const TIME_ROWS = [
  { task: "내 정보 정리하기", before: 10, after: 5, did: "평점, 소득구간, 자격증을 찾아 적기" },
  { task: "받을 수 있는 장학금 찾기", before: 30, after: 3, did: "장학금 9개의 조건을 내 정보와 맞춰 보기" },
  { task: "내게 맞는 채용공고 고르기", before: 24, after: 5, did: "공고 8건을 읽고 맞는 순서로 고르기" },
] as const;
export const TIME_BEFORE = TIME_ROWS.reduce((sum, row) => sum + row.before, 0);
export const TIME_AFTER = TIME_ROWS.reduce((sum, row) => sum + row.after, 0);

/**
 * 첫 화면 "판정은 규칙이, 글은 AI가, 공개는 사람이" 옆에 두는 실제 예. 공개된 에몬스 공지를 데모 학생 조건으로 본 결과다.
 * 규칙 문장과 AI 문장이 실제 결과와 같은지는 tests/making.test.mts가 본다.
 */
export const HOW_EXAMPLE = {
  key: "sch:sched_200365cc-f610-42e7-a4ef-f85f351c0eb0",
  name: "2027 에몬스 장학생 19기 모집",
  rule: "성적 3.85/4.5 (기준 3.5/4.5 이상)",
  fit: "중",
  ai: "학과장 또는 지도교수 추천이 필요한지 확인하고 추천서를 준비해요.",
  sourceUrl: "https://www.kyonggi.ac.kr/scholarship/selectBbsNttView.do?key=8862&bbsNo=1073&nttNo=627387",
} as const;

/** 데모 학생으로 보는 동안 화면마다 띄우는 말. 가상 데이터라는 것을 먼저 밝힌다 */
export const DEMO_NOTE = "가상 데이터로 만든 예시 학생이에요.";

export type TopicKey = "credits" | "books" | "coins" | "career" | "calendar";

export type Topic = {
  readonly key: TopicKey;
  readonly name: string;
  /** 첫 화면에서 이 주제를 설명하는 자리 */
  readonly anchor: string;
  /** 내 대학생활 화면의 탭 */
  readonly tab: string;
  readonly width: number;
  readonly height: number;
};

/** 다섯 가지. 메뉴·첫 화면·결과·탭에서 이름과 순서를 똑같이 쓴다. */
export const TOPICS: readonly Topic[] = [
  { key: "credits", name: "남은 학점", anchor: "credits", tab: "credits", width: 532, height: 546 },
  { key: "books", name: "필수과목", anchor: "plan", tab: "plan", width: 566, height: 420 },
  { key: "coins", name: "장학금", anchor: "money", tab: "money", width: 544, height: 426 },
  { key: "career", name: "인턴·취업", anchor: "jobs", tab: "jobs", width: 508, height: 456 },
  { key: "calendar", name: "마감일", anchor: "days", tab: "days", width: 550, height: 447 },
];

export function topicOf(key: TopicKey): Topic {
  const topic = TOPICS.find((item) => item.key === key);
  if (!topic) throw new Error(`알 수 없는 주제: ${key}`);
  return topic;
}

// ── 실제: 졸업 학점 ─────────────────────────────────────────────────────────

/** 경기대 졸업요건 안내(최종수정 2025-12-17, 2026-12-17 확인): 130학점, 일부 학과 136, 건축학과 160 */
export const GRADUATION_CREDITS = 130;
export const ARCHITECTURE_CREDITS = 160;
export const GRADUATION_SOURCE_URL = "https://www.kyonggi.ac.kr/www/contents.do?key=8418";

/** 들은 학점을 모른다고 했을 때 학년으로 어림하는 값. 화면에는 항상 "약"을 붙인다. */
export const TYPICAL_EARNED: Readonly<Record<number, number>> = { 1: 18, 2: 53, 3: 89, 4: 118, 5: 125, 6: 125 };

// ── 실제: 국가장학금 Ⅰ유형 ──────────────────────────────────────────────────

export type IncomeBand = {
  readonly label: string;
  readonly from: number;
  readonly to: number;
  /** 연간 금액(만원). 등록금 전액이나 대상이 아니면 null */
  readonly amount: number | null;
  readonly text: string;
};

/** 2027년 정부 예산안 기준(scholarship-catalog.ts의 nat1과 같은 출처) */
export const INCOME_BANDS: readonly IncomeBand[] = [
  { label: "기초·차상위", from: 0, to: 0, amount: null, text: "등록금 전액" },
  { label: "1~3구간", from: 1, to: 3, amount: 600, text: "600만원" },
  { label: "4~6구간", from: 4, to: 6, amount: 440, text: "440만원" },
  { label: "7~8구간", from: 7, to: 8, amount: 360, text: "360만원" },
  { label: "9구간", from: 9, to: 9, amount: 100, text: "100만원" },
  { label: "10구간", from: 10, to: 10, amount: null, text: "대상이 아니에요" },
];

/** 국가장학금 다자녀, 연간 만원. 2027년 정부 예산안 기준(scholarship-catalog.ts의 nat3과 같은 출처). 셋째부터는 8구간까지 등록금 전액(null) */
export const MULTICHILD_BANDS: readonly { readonly from: number; readonly to: number; readonly first: number; readonly third: number | null }[] = [
  { from: 1, to: 3, first: 610, third: null },
  { from: 4, to: 6, first: 505, third: null },
  { from: 7, to: 8, first: 465, third: null },
  { from: 9, to: 9, first: 135, third: 200 },
];
export const KOSAF_APPLY_URL = "https://www.kosaf.go.kr";
export const HOMETAX_URL = "https://www.hometax.go.kr";

// ── 실제: 일정(docs/sources.md 1·5절에서 확인한 날짜) ─────────────────────────

const ACADEMIC_URL = "https://www.kyonggi.ac.kr/www/selectTnSchafsSchdulListUS.do?key=5695&sc1=10";

export type FixedDate = {
  readonly id: string;
  readonly title: string;
  /** YYYY-MM-DD(KST) */
  readonly from: string;
  readonly to: string;
  /** 정확한 마감 시각(KST ISO). 있으면 날짜 대신 시각까지 확인한다 */
  readonly endsAt?: string;
  /** 마감일에 덧붙이는 말 */
  readonly until: string;
  /** 아직 시작 전일 때 보여 줄 설명(없으면 기간) */
  readonly before?: string;
  readonly kind: "academic" | "deadline";
  /** 달력에 붙는 분류 이름. 없으면 "학사 일정" */
  readonly label?: string;
  readonly sourceUrl: string;
  /** 할 일 목록에 넣는다. 전과 신청처럼 일부만 하는 일은 달력에만 둔다 */
  readonly todo: boolean;
  /** 다음 학기에 담을 필수과목을 같이 보여 준다 */
  readonly course?: boolean;
  /** 국가장학금 대상(9구간 이하)에게만 보여 준다 */
  readonly grant?: boolean;
  /** 이 학적의 학생에게만 보여 준다. 없으면 모두. "신입"은 합격했지만 아직 입학하지 않은 학생이다 */
  readonly only?: readonly (AcademicStatus | "신입")[];
};

export const FIXED_DATES: readonly FixedDate[] = [
  {
    id: "consent-2027-1",
    title: "국가장학금 서류와 가구원 동의",
    from: "2026-11-24",
    to: "2027-01-14",
    endsAt: "2027-01-14T18:00:00+09:00",
    until: "18시까지",
    kind: "deadline",
    sourceUrl: "https://www.kosaf.go.kr/ko/notice.do?mode=view&seqNo=21508",
    todo: true,
    grant: true,
  },
  {
    id: "grade-2026-2",
    title: "기말 성적 확인",
    from: "2026-12-29",
    to: "2027-01-05",
    endsAt: "2027-01-05T13:00:00+09:00",
    until: "13시까지 정정할 수 있어요",
    before: "12월 29일 10시에 나와요. 정정은 1월 4일부터예요",
    kind: "academic",
    sourceUrl: ACADEMIC_URL,
    todo: true,
    only: ["재학", "졸업예정"],
  },
  {
    id: "return-2027-1",
    title: "복학 신청",
    from: "2027-01-04",
    to: "2027-02-26",
    until: "까지",
    kind: "academic",
    sourceUrl: ACADEMIC_URL,
    todo: true,
    only: ["휴학"],
  },
  {
    // 재학생·복학생 모집. 신입생은 나중에 따로 뽑는다
    id: "dorm-2027-1",
    title: "수원 기숙사 신청",
    label: "기숙사",
    from: "2027-01-04",
    to: "2027-01-10",
    endsAt: "2027-01-10T23:00:00+09:00",
    until: "23시까지",
    kind: "academic",
    sourceUrl: "https://dorm.kyonggi.ac.kr/Khostel/mall_main.php?viewform=B0001_noticeboard_view&board_no=11&no=981",
    todo: false,
    only: ["재학", "휴학"],
  },
  {
    // 학사일정표에는 22일까지로 나오지만 공지의 신청 기간은 19일까지다. 그 안에 두 학과장과 상담도 해야 한다
    id: "transfer-2027-1",
    title: "전과 신청",
    from: "2027-01-11",
    to: "2027-01-19",
    until: "까지 신청하고 두 학과장 상담도 마쳐요",
    kind: "academic",
    sourceUrl: "https://www.kyonggi.ac.kr/www/selectBbsNttView.do?key=7520&bbsNo=1073&nttNo=627790",
    todo: false,
    only: ["재학"],
  },
  {
    id: "leave-2027-1",
    title: "휴학 신청",
    from: "2027-02-01",
    to: "2027-03-05",
    until: "까지",
    kind: "academic",
    sourceUrl: ACADEMIC_URL,
    todo: false,
    only: ["재학"],
  },
  {
    id: "wish-2027-1",
    title: "소망가방 예비수강신청",
    from: "2027-02-01",
    to: "2027-02-05",
    until: "까지",
    kind: "academic",
    sourceUrl: ACADEMIC_URL,
    todo: true,
    course: true,
    only: ["재학", "휴학", "졸업예정"],
  },
  {
    id: "register-2027-1",
    title: "1학기 수강신청",
    from: "2027-02-16",
    to: "2027-02-18",
    until: "까지",
    kind: "academic",
    sourceUrl: ACADEMIC_URL,
    todo: true,
    course: true,
    only: ["재학", "휴학", "졸업예정"],
  },
  {
    id: "register-new-2027-1",
    title: "신입생 수강신청",
    from: "2027-02-22",
    to: "2027-02-23",
    until: "까지",
    kind: "academic",
    sourceUrl: ACADEMIC_URL,
    todo: true,
    course: true,
    only: ["신입"],
  },
  {
    id: "ceremony-2027-2",
    title: "학위수여식",
    from: "2027-02-19",
    to: "2027-02-19",
    until: "까지",
    kind: "academic",
    sourceUrl: ACADEMIC_URL,
    todo: false,
    only: ["졸업예정"],
  },
  {
    id: "enroll-2027-1",
    title: "1학기 재학생 등록",
    from: "2027-02-22",
    to: "2027-02-26",
    until: "까지 등록금을 내요",
    kind: "academic",
    sourceUrl: ACADEMIC_URL,
    todo: true,
    only: ["재학", "휴학"],
  },
  {
    id: "adjust-2027-1",
    title: "1학기 수강정정",
    from: "2027-02-25",
    to: "2027-02-26",
    until: "까지",
    kind: "academic",
    sourceUrl: ACADEMIC_URL,
    todo: true,
    course: true,
  },
];

// ── 스펙 ────────────────────────────────────────────────────────────────────

export type SpecKey = "cert" | "lang" | "folio" | "award" | "intern" | "job";
export type Spec = { readonly key: SpecKey; readonly label: string };

/** 자격증·어학·알바는 장학금 추천(ManagerProfile)에도 같이 쓰인다. */
export const SPECS: readonly Spec[] = [
  { key: "cert", label: "자격증" },
  { key: "lang", label: "어학 성적" },
  { key: "folio", label: "포트폴리오" },
  { key: "award", label: "공모전 수상" },
  { key: "intern", label: "인턴 경험" },
  { key: "job", label: "알바하는 중" },
];
/** 공고 매칭에 쓰는 스펙(알바는 장려금 판단에만 쓴다) */
export const CAREER_SPECS: readonly Spec[] = SPECS.filter((spec) => spec.key !== "job");

export const CAREER_NOTICE_URL = "https://job.kyonggi.ac.kr/ko/intro/notice";

// ── 예시(첫 화면 전용) ──────────────────────────────────────────────────────

export type DemoMajor = {
  readonly key: string;
  readonly name: string;
  readonly short: string;
  readonly required: readonly string[];
};

export const DEMO_MAJORS: readonly DemoMajor[] = [
  {
    key: "biz",
    name: "경영학전공",
    short: "경영 전공",
    required: ["경영학원론", "회계원리", "마케팅원론", "경영통계학", "조직행동론", "재무관리", "생산운영관리", "경영전략"],
  },
  {
    key: "acc",
    name: "회계세무학전공",
    short: "회계 전공",
    required: ["경영학원론", "원가회계", "중급회계1", "조세법개론", "회계이론", "세무회계2"],
  },
  {
    key: "cs",
    name: "컴퓨터공학전공",
    short: "컴퓨터 전공",
    required: ["프로그래밍기초", "이산수학", "자료구조", "컴퓨터구조", "알고리즘", "운영체제", "데이터베이스", "캡스톤디자인"],
  },
  {
    key: "vis",
    name: "시각정보디자인전공",
    short: "디자인 전공",
    required: ["기초디자인", "타이포그래피", "그래픽디자인", "편집디자인", "브랜드디자인", "UX디자인", "영상디자인", "졸업전시"],
  },
];

export type DemoJob = {
  readonly id: string;
  readonly title: string;
  /** 이 전공만 뽑는다(없으면 누구나) */
  readonly major?: string;
  readonly needs: readonly SpecKey[];
};

export const DEMO_JOBS: readonly DemoJob[] = [
  { id: "public", title: "공공기관 체험형 인턴", needs: ["cert", "lang"] },
  { id: "audit", title: "회계법인 시즌 인턴", major: "biz", needs: ["cert", "lang"] },
  { id: "tax", title: "세무법인 결산 인턴", major: "acc", needs: ["cert"] },
  { id: "ledger", title: "회계팀 신입", major: "acc", needs: ["cert", "intern"] },
  { id: "plan", title: "IT 서비스 기획 인턴", needs: ["folio"] },
  { id: "front", title: "프론트엔드 개발 인턴", major: "cs", needs: ["folio"] },
  { id: "brand", title: "브랜드 디자인 인턴", major: "vis", needs: ["folio", "award"] },
  { id: "marketing", title: "마케팅 신입", major: "biz", needs: ["award", "intern"] },
  { id: "back", title: "백엔드 개발 신입", major: "cs", needs: ["cert", "intern"] },
];

/** 크게 보여 줄 짧은 금액. scholarship-catalog.ts의 금액을 줄여 쓴 것이라, 그쪽이 바뀌면 같이 고친다 */
export const SHORT_AMOUNTS: Readonly<Record<string, string>> = {
  natwork: "시급 10,320원부터",
  natbest: "등록금 전액",
  cmerit: "수업료 30~100%",
  cimprove: "50~100만원",
  cneed: "소득구간마다 달라요",
  cwork: "한 학기 120만원쯤",
  cserve: "70만원",
};

export type DemoFactKey = "gpa" | "credits" | "bracket" | "cert";

/** 첫 화면 장학금에서 켜고 끄는 예시 정보. 켜면 장학닷컴 판정 규칙에 그대로 넣는다 */
export const DEMO_FACTS: readonly { readonly key: DemoFactKey; readonly label: string }[] = [
  { key: "gpa", label: "지난 학기 평점 3.8" },
  { key: "credits", label: "이수학점 18학점" },
  { key: "bracket", label: "지원구간 5구간" },
  // 화면에는 고른 전공의 자격증 이름을 앞에 붙인다("SQLD 있음")
  { key: "cert", label: "자격증 있음" },
];

export type DemoStudent = {
  readonly major: string;
  readonly year: number;
  readonly earned: number;
  readonly load: 15 | 18 | 21;
  /** 장학금 판정에 쓰라고 알려 준 정보(DEMO_FACTS의 열쇠) */
  readonly facts: readonly DemoFactKey[];
  readonly specs: readonly SpecKey[];
};

/** "데모 학생으로 바로 보기"(content/demo-student.ts)와 같은 전공·학년·학점. 첫 화면 숫자가 데모에서도 그대로 이어진다 */
export const DEMO_STUDENT: DemoStudent = {
  major: "cs",
  year: 3,
  earned: 89,
  load: 18,
  facts: ["bracket", "gpa", "credits", "cert"],
  specs: ["cert", "folio"],
};
