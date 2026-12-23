/**
 * 경기대학교 공식 졸업요건·이수학점·전공필수 정적 카탈로그.
 *
 * 기준일: 2026-12-20
 * 출처: 경기대 학칙(2026-08-20), 학사혁신팀 교육과정 구성(key=7773),
 *       졸업요건 안내(key=8418), 2026 교육과정 책자, 2026 전공선택 길라잡이,
 *       각 학과 공식 교과과정 페이지·공지사항(2026-12-20 확인).
 *
 * 원칙:
 * - 공식 자료로 확인하지 못한 값은 null로 두고 추측하지 않는다.
 * - 빈 배열([])은 원문 표에 해당 필수 과목이 "없음(해당사항 없음)"으로 확인된 경우다.
 * - 모든 학과 항목은 공식 원문 URL을 가진다.
 */

import { KGU_CORE_AREAS, type CoreArea } from "./kgu-core-education.ts";
import { findKguDepartment } from "./kgu-departments.ts";

export { KGU_CORE_AREAS, KGU_CORE_BASIS, type CoreArea } from "./kgu-core-education.ts";

export const KGU_GRADUATION_CHECKED_AT = "2026-12-20";
export const KGU_GRADUATION_RULE_URL = "https://www.kyonggi.ac.kr/www/contents.do?key=8418";
export const KGU_CURRICULUM_URL = "https://www.kyonggi.ac.kr/www/contents.do?key=7773";
export const KGU_GE_2022_URL = "https://commu.kyonggi.ac.kr/ko/intro/edumap";
export const KGU_GE_2023_URL = "https://www.kyonggi.ac.kr/ge/contents.do?key=7027";
export const KGU_GE_2024_URL = "https://www.kyonggi.ac.kr/ge/contents.do?key=9588";

export type GeGroup = "A" | "B" | "C";

export type CourseItem = {
  readonly name: string;
  readonly credits: number | null;
  readonly term?: string;
  readonly code?: string;
};

export type CoursePool = {
  readonly choose: number;
  readonly courses: readonly CourseItem[];
  readonly note?: string;
};

export type MajorCreditRule = {
  /** 적용 입학년도 구간(양끝 포함). null이면 제한 없음 */
  readonly fromYear: number | null;
  readonly toYear: number | null;
  readonly graduation: number;
  readonly single: number | null;
  readonly double: number | null;
  readonly minor: number | null;
  readonly ge: number | null;
  readonly msc: number | null;
  readonly note?: string;
};

export type MajorGraduationSpec = {
  readonly majorName: string;
  readonly geGroup: GeGroup | null;
  readonly freeMajorSelectable?: boolean;
  readonly curriculumBasis: string;
  readonly creditRules: readonly MajorCreditRule[];
  /** 전공필수. null=미확인, []=공식 원문 기준 없음 확정 */
  readonly majorRequired: readonly CourseItem[] | null;
  /** 학부기초필수(단과대/학부 공통 필수) */
  readonly facultyRequired?: readonly CourseItem[];
  /** 학부기초선택(지정 풀에서 N과목) */
  readonly facultyElective?: CoursePool;
  /** 지정 전공선택(◆ 표시 풀에서 N과목) */
  readonly designatedElectives?: CoursePool;
  readonly assessment?: string;
  /**
   * 졸업논문·시험을 대신하거나 졸업 때 내는 자격증. assessment 글에 이름이 적힌 것만 옮긴다.
   * "회계사 1차"처럼 1차 합격은 자격증이 아니라 넣지 않는다. use는 화면에 붙이는 짧은 말이다.
   */
  readonly assessmentCerts?: { readonly use: string; readonly names: readonly string[] };
  readonly accreditation?: string;
  readonly teacherCert?: string;
  readonly notes?: readonly string[];
  readonly sourceUrl: string;
};

export type GradCertArea = {
  readonly id: "deepMajor" | "multiMajor" | "fieldPractice" | "language" | "kguPlus";
  readonly name: string;
  readonly rule: string;
  readonly tourismRule?: string;
};

export const KGU_GRAD_CERT_AREAS: readonly GradCertArea[] = [
  {
    id: "deepMajor",
    name: "심화전공인증",
    rule: "주전공 80학점 이상 또는 공학·건축학인증 이수",
  },
  {
    id: "multiMajor",
    name: "다전공인증",
    rule: "복수전공·부전공·교직·ROTC 중 1개 이상 이수",
  },
  {
    id: "fieldPractice",
    name: "현장실습학기제인증",
    rule: "현장실습학기제 규정 6학점 이상 이수",
  },
  {
    id: "language",
    name: "외국어인증",
    rule: "TOEIC 650·TOEFL 70·TEPS 245·TS 90·OPIc IL 이상, 또는 대학영어 1~5 총 15학점",
    tourismRule: "관광계열 기준(적용 학과 목록 미확인, 학과 문의 권장): TOEIC 700·TOEFL 79·TEPS 264·TS 120·OPIc IM2 이상",
  },
  {
    id: "kguPlus",
    name: "KGU+인증",
    rule: "KGU+ 포인트 140점 이상(편입 70점) 또는 취·창업 교양 6학점 + 비교과 80포인트",
  },
];

export type CommonRequirement = {
  readonly id: "thesis" | "humanRights" | "topik";
  readonly name: string;
  readonly rule: string;
};

export const KGU_COMMON_GRADUATION = {
  defaultCredits: 130,
  exceptionCredits: 136,
  architectureCredits: 160,
  gradeCompletion: {
    normal: { y1: 33, y2: 65, y3: 98, y4: 130 },
    exception: { y1: 34, y2: 68, y3: 102, y4: 136 },
    architectureY5: 160,
  },
  requirements: [
    {
      id: "thesis",
      name: "졸업논문 등 심사",
      rule: "학과별 논문·시험·작품·자격증 대체 기준 통과(졸업학년도 마지막 학기 시작 후 2개월 내 지도교수 승인 제출)",
    },
    {
      id: "humanRights",
      name: "인권과 성평등교육",
      rule: "재학 중 16시간 이상(편입생 8시간, 6학기 조기졸업 12시간 · 2020학번 이후 필수)",
    },
  ] as readonly CommonRequirement[],
  foreignerKoreanNote: "TOPIK 3급 등으로 입학한 외국인 학생은 졸업 전 TOPIK 4급 또는 사회통합프로그램 4단계 이상이 필요해요.",
  gradCertStartYear: 2017,
  gradCertRequiredCount: 2,
  sourceUrl: KGU_GRADUATION_RULE_URL,
} as const;

/** 이름을 확인한 필수교양 과목. aliases는 같은 요건을 채우는 다른 과목 이름, hint는 고를 수 있는 과목이 여럿일 때 보여 줄 설명 */
export type GeneralCourse = CourseItem & { readonly aliases?: readonly string[]; readonly hint?: string };

export type GeneralRequirement = {
  readonly name: string;
  readonly credits: number;
  readonly note?: string;
  /** 이 요건에 드는 과목 중 이름을 확인한 것. 과목 목록이 없으면 비운다(추측하지 않는다). */
  readonly courses?: readonly GeneralCourse[];
  /** 핵심교양: KGU_CORE_AREAS 6개 영역 중 서로 다른 몇 개 영역에서 1과목씩 들어야 하는지. 영역이 다른 2022학번에는 적지 않는다 */
  readonly coreAreas?: number;
  /** 공학인증 대상자가 영역을 채우는 대신 듣는 핵심교양 과목. 둘 다 같은 영역이라 영역으로만 세면 모자라 보인다 */
  readonly accredited?: readonly string[];
  /** accredited가 적힌 마지막 학번. 없으면 그 표의 모든 학번에 댄다 */
  readonly accreditedUntil?: number;
};

export type GeneralEducationSpec = {
  readonly label: string;
  readonly minCredits: number;
  readonly required: readonly GeneralRequirement[];
  readonly sourceUrl: string;
  readonly note?: string;
};

const GE_THINKING: GeneralCourse = { name: "사고와 표현", credits: 3 };
// 인성·기초교양 이름은 2025학년도 교육과정 책자 23·30쪽과 맞춰 봤다(docs/sources.md 12절).
const GE_ENGLISH: GeneralCourse = {
  name: "대학영어",
  credits: 3,
  aliases: ["대학영어1"],
};
// 책자 30쪽 "외영(외국어영역)" 14과목. 대학영어2~5는 필수 "대학영어"가 아니라 여기에 든다.
const GE_FOREIGN: GeneralCourse = {
  name: "외국어영역",
  credits: 3,
  hint: "대학영어2~5나 독일어·중국어·일본어·프랑스어·러시아어의 입문·회화 중 1과목",
  aliases: [
    "대학영어2",
    "대학영어3",
    "대학영어3(생활영어)",
    "대학영어4",
    "대학영어4(읽기와쓰기)",
    "대학영어5",
    "대학영어5(시사영어)",
    "독일어입문",
    "중국어입문",
    "일본어입문",
    "프랑스어입문",
    "러시아어입문",
    "독일어회화",
    "러시아어회화",
    "일본어회화",
    "중국어회화",
    "프랑스어회화",
  ],
};
const GE_COMPUTING: GeneralCourse = { name: "컴퓨팅사고", credits: 3 };
const GE_SOFTWARE: GeneralCourse = { name: "소프트웨어기초", credits: 3 };
const GE_CHARACTER: GeneralCourse = { name: "진성애인성", credits: 3 };
// 2023 표는 "2학점 또는 진성애인성 3학점"이라 어느 쪽을 들었는지 모르면 학점을 정하지 않는다
const GE_CHARACTER_2023: GeneralCourse = { name: "진성애인성", credits: null, aliases: ["진성애"] };
const GE_LOCAL: GeneralCourse = { name: "지역문제의창의적해결", credits: 3 };
const GE_LOCAL_2023: GeneralCourse = { ...GE_LOCAL, aliases: ["창의적문제해결"] };
const GE_CREATIVE: GeneralCourse = { name: "창의적 문제해결", credits: 3 };

const ACCREDITED_COURSES: readonly string[] = ["공학윤리", "특허와기술개발"];

const GE_COMMON_LANG: readonly GeneralRequirement[] = [
  { name: "사고와 표현", credits: 3, courses: [GE_THINKING] },
  { name: "대학영어", credits: 3, courses: [GE_ENGLISH] },
  { name: "외국어영역", credits: 3, courses: [GE_FOREIGN] },
];

export const KGU_GENERAL_EDUCATION: Readonly<
  Record<"2022" | "2023" | "2024" | "2025plus", Readonly<Record<GeGroup, GeneralEducationSpec>>>
> = {
  "2022": {
    A: {
      label: "2022 교양 · A그룹",
      minCredits: 34,
      required: [
        { name: "진·성·애(인성)", credits: 4 },
        ...GE_COMMON_LANG,
        { name: "컴퓨팅사고", credits: 3, courses: [GE_COMPUTING] },
        { name: "창의적 문제해결", credits: 3, courses: [GE_CREATIVE] },
        { name: "핵심교양(5영역 각 1과목+)", credits: 15 },
      ],
      sourceUrl: KGU_GE_2022_URL,
    },
    B: {
      label: "2022 교양 · B그룹",
      minCredits: 34,
      required: [
        { name: "진·성·애(인성)", credits: 4 },
        ...GE_COMMON_LANG,
        { name: "소프트웨어 기초", credits: 3, courses: [GE_SOFTWARE] },
        { name: "창의적 문제해결", credits: 3, courses: [GE_CREATIVE] },
        { name: "핵심교양(5영역 각 1과목+)", credits: 15 },
      ],
      sourceUrl: KGU_GE_2022_URL,
    },
    C: {
      label: "2022 교양 · C그룹",
      minCredits: 19,
      required: [
        { name: "진·성·애(인성)", credits: 4 },
        ...GE_COMMON_LANG,
        { name: "핵심교양(2영역+)", credits: 6, note: "공학인증 대상자는 공학윤리·특허와기술개발 6학점" },
      ],
      sourceUrl: KGU_GE_2022_URL,
    },
  },
  "2023": {
    A: {
      label: "2023학번 교양 · A그룹",
      minCredits: 34,
      required: [
        { name: "진성애(인성)", credits: 2, note: "2학점 또는 진성애인성 3학점", courses: [GE_CHARACTER_2023] },
        ...GE_COMMON_LANG,
        { name: "컴퓨팅사고", credits: 3, courses: [GE_COMPUTING] },
        { name: "창의적·지역문제해결", credits: 3, courses: [GE_LOCAL_2023] },
      ],
      sourceUrl: KGU_GE_2023_URL,
      note: "핵심교양 필수 영역 없음(나머지 학점 이수 필요).",
    },
    B: {
      label: "2023학번 교양 · B그룹",
      minCredits: 34,
      required: [
        { name: "진성애(인성)", credits: 2, note: "2학점 또는 진성애인성 3학점", courses: [GE_CHARACTER_2023] },
        ...GE_COMMON_LANG,
        { name: "소프트웨어기초", credits: 3, courses: [GE_SOFTWARE] },
        { name: "창의적·지역문제해결", credits: 3, courses: [GE_LOCAL_2023] },
      ],
      sourceUrl: KGU_GE_2023_URL,
      note: "핵심교양 필수 영역 없음(나머지 학점 이수 필요).",
    },
    C: {
      label: "2023학번 교양 · C그룹",
      minCredits: 19,
      required: [
        { name: "진성애(인성)", credits: 2, note: "2학점 또는 진성애인성 3학점", courses: [GE_CHARACTER_2023] },
        ...GE_COMMON_LANG,
      ],
      sourceUrl: KGU_GE_2023_URL,
      note: "C그룹 공학인증 대상자는 공학윤리·특허와기술개발 6학점.",
    },
  },
  "2024": {
    A: {
      label: "2024학번 교양 · A그룹",
      minCredits: 36,
      required: [
        { name: "진성애인성", credits: 3, courses: [GE_CHARACTER] },
        { name: "지역문제의창의적해결", credits: 3, courses: [GE_LOCAL] },
        ...GE_COMMON_LANG,
        { name: "컴퓨팅사고", credits: 3, courses: [GE_COMPUTING] },
        { name: "핵심교양(6영역 각 1과목+)", credits: 18, coreAreas: 6 },
      ],
      sourceUrl: KGU_GE_2024_URL,
    },
    B: {
      label: "2024학번 교양 · B그룹",
      minCredits: 36,
      required: [
        { name: "진성애인성", credits: 3, courses: [GE_CHARACTER] },
        { name: "지역문제의창의적해결", credits: 3, courses: [GE_LOCAL] },
        ...GE_COMMON_LANG,
        { name: "소프트웨어기초", credits: 3, courses: [GE_SOFTWARE] },
        { name: "핵심교양(6영역 각 1과목+)", credits: 18, coreAreas: 6 },
      ],
      sourceUrl: KGU_GE_2024_URL,
    },
    C: {
      label: "2024학번 교양 · C그룹",
      minCredits: 21,
      required: [
        { name: "진성애인성", credits: 3, courses: [GE_CHARACTER] },
        { name: "지역문제의창의적해결", credits: 3, courses: [GE_LOCAL] },
        ...GE_COMMON_LANG,
        {
          name: "핵심교양(2영역+)",
          credits: 6,
          coreAreas: 2,
          accredited: ACCREDITED_COURSES,
          note: "공학인증 대상자는 공학윤리·특허와기술개발 6학점",
        },
      ],
      sourceUrl: KGU_GE_2024_URL,
    },
  },
  "2025plus": {
    A: {
      label: "2025~2026 교육과정 교양 · A그룹",
      minCredits: 36,
      required: [
        { name: "인성교양(진성애인성·지역문제 등)", credits: 6, courses: [GE_CHARACTER, GE_LOCAL] },
        { name: "핵심교양(6영역 각 1과목+)", credits: 18, coreAreas: 6 },
        { name: "기초교양(언어·컴퓨팅사고)", credits: 12, courses: [GE_THINKING, GE_ENGLISH, GE_FOREIGN, GE_COMPUTING] },
      ],
      sourceUrl: KGU_CURRICULUM_URL,
      note: "중앙 교육과정 구성 표 기준(적용 학번 명시는 미확인).",
    },
    B: {
      label: "2025~2026 교육과정 교양 · B그룹",
      minCredits: 36,
      required: [
        { name: "인성교양(진성애인성·지역문제 등)", credits: 6, courses: [GE_CHARACTER, GE_LOCAL] },
        { name: "핵심교양(6영역 각 1과목+)", credits: 18, coreAreas: 6 },
        { name: "기초교양(언어·SW기초)", credits: 12, courses: [GE_THINKING, GE_ENGLISH, GE_FOREIGN, GE_SOFTWARE] },
      ],
      sourceUrl: KGU_CURRICULUM_URL,
      note: "중앙 교육과정 구성 표 기준(적용 학번 명시는 미확인).",
    },
    C: {
      label: "2025~2026 교육과정 교양 · C그룹",
      minCredits: 21,
      required: [
        { name: "인성교양(진성애인성·지역문제 등)", credits: 6, courses: [GE_CHARACTER, GE_LOCAL] },
        // 공학인증 문구는 2025 책자 11쪽에 있고 2026 표에는 없다
        { name: "핵심교양(2영역+)", credits: 6, coreAreas: 2, accredited: ACCREDITED_COURSES, accreditedUntil: 2025 },
        { name: "기초교양(사고·영어·외국어)", credits: 9, courses: [GE_THINKING, GE_ENGLISH, GE_FOREIGN] },
      ],
      sourceUrl: KGU_CURRICULUM_URL,
      note: "중앙 교육과정 구성 표 기준(2025 파일은 공학인증 전문교양 6학점 별도 표기).",
    },
  },
};

function c(name: string, credits: number | null, term?: string, code?: string): CourseItem {
  return {
    name,
    credits,
    ...(term ? { term } : {}),
    ...(code ? { code } : {}),
  };
}

function c3(names: readonly string[]): CourseItem[] {
  return names.map((name) => ({ name, credits: 3 }));
}

function r(
  fromYear: number | null,
  toYear: number | null,
  graduation: number,
  single: number | null,
  double: number | null,
  minor: number | null,
  ge: number | null,
  msc: number | null = null,
  note?: string,
): MajorCreditRule {
  return {
    fromYear,
    toYear,
    graduation,
    single,
    double,
    minor,
    ge,
    msc,
    ...(note ? { note } : {}),
  };
}

const STD_130_GE36 = [r(null, null, 130, 60, 42, 21, 36)] as const;
const STD_130_A = [
  r(2024, null, 130, 60, 42, 21, 36),
  r(2021, 2023, 130, 60, 42, 21, 34),
] as const;
const STD_130_B = STD_130_A;

const AI_CS_FACULTY_REQ = [c("AI컴퓨터공학부전공및진로탐색", 1, "1-1", "DD848")] as const;
const EE_FACULTY_REQ = [
  c("전자공학부전공및진로탐색", 1, "1-1"),
  c("창의공학설계", 3, "1-2"),
  c("공학설계(캡스톤디자인)", 3, "3-2"),
  c("전자공학설계(캡스톤디자인)", 3, "4-1"),
] as const;
const MSE_CHEM_FACULTY_REQ = [
  c("신소재화학공학부전공및진로탐색", 1, "1-1", "ED785"),
  c("창의공학설계", 3, "1-2", "EC016"),
] as const;
const SMART_CITY_FACULTY_REQ = [
  c("스마트시티공학부전공및진로탐색", 1, "1-1", "EA764"),
  c("창의공학설계", 3, "1-2", "EC016"),
] as const;
const BIO_FACULTY_REQ = [
  c("바이오융합학부전공및진로탐색", 1, "1-1", "DS710"),
  c("바이오·식품과학", 3, "1-1", "DE766"),
] as const;
const BIZ_FACULTY_REQ = [
  c("경영학원론", 3),
  c("경영학부전공및진로탐색", 1, "1-1"),
] as const;
const ECON_FACULTY_REQ = [
  c("전공설계", 3),
  c("경제학부전공및진로탐색", 1, "1-1"),
] as const;
const GLOBAL_LANG_FACULTY_REQ = [
  c("글로벌어문학부전공및진로탐색", 1, "1-1"),
  c("글로벌문화의이해", 3, "1-1"),
] as const;
const GLOBAL_LANG_FACULTY_ELEC: CoursePool = {
  choose: 2,
  courses: c3([
    "독일인의생활과문화",
    "프랑스문화테마기행",
    "일본어첫걸음",
    "중국어첫걸음",
    "러시아어와예술산책",
    "기초독일어",
    "기초프랑스어",
    "기초러시아어",
    "기초중국어",
    "기초일본어",
  ]),
};
const PUBLIC_SAFETY_FACULTY_REQ = [
  c("공공안전학부전공및진로탐색", 1, "1-1"),
  c("공공안전학개론", 3, "1-1"),
] as const;
const PUBLIC_SAFETY_FACULTY_ELEC: CoursePool = {
  choose: 1,
  courses: c3(["범죄학개론", "범죄에관한심리학적 이해"]),
};
const HUMAN_SERVICE_FACULTY_REQ = [c("휴먼서비스학부전공및진로탐색", 1, "1-1")] as const;
const HUMAN_SERVICE_FACULTY_ELEC: CoursePool = {
  choose: 1,
  courses: c3(["사회복지학개론", "청소년학개론", "청소년복지론"]),
};
const PUBLIC_TALENT_FACULTY_REQ = [
  c("행정학개론", 3, "1-1"),
  c("공공인재학부전공및진로탐색", 1, "1-1"),
  c("정치외교학입문", 3, "1-1"),
] as const;
const SPORTS_FACULTY_REQ = [
  c("스포츠학개론", 3),
  c("스포츠과학부전공및진로탐색", 1, "1-1"),
] as const;
const SPORTS_FACULTY_ELEC: CoursePool = {
  choose: 1,
  courses: c3(["스포츠레저산업론", "스포츠건강과학론"]),
};
const HOTEL_FACULTY_REQ = [
  c("관광학원론", 3),
  c("호텔외식경영학부전공및진로탐색", 1, "1-1"),
] as const;
const HOTEL_FACULTY_ELEC: CoursePool = {
  choose: 1,
  courses: c3(["호텔산업과경영", "외식경영관리론"]),
};

const COMP_ENG_THESIS =
  "졸업논문 내규(2026-03): 기초·심화 캡스톤디자인 이수자가 심사 대상이며, 정보처리기사 등 자격증·대회 수상 등으로 대체 인정(심화캡스톤 이수자).";

export const KGU_MAJOR_GRADUATION: readonly MajorGraduationSpec[] = [
  // ── 창의공과대학 (수원) ────────────────────────────────────────────────────
  {
    majorName: "건축학과",
    geGroup: "B",
    curriculumBasis: "2025 교육과정 (5년제)",
    creditRules: [
      r(2026, null, 160, 110, 110, 55, 36, null, "5년제, 조기졸업 불가"),
      r(2022, 2025, 160, 110, 110, null, 36, null, "5년제, 부전공 기준 미확인"),
    ],
    majorRequired: [
      c("설계기초스튜디오1", 6, "1-1", "EI065"),
      c("건축학전공및진로탐색", 1, "1-1", "EB043"),
      c("건축조형과 AI", 3, "1-1", "EI901"),
      c("설계기초스튜디오2", 6, "1-2", "EI066"),
      c("설계스튜디오1", 6, "2-1", "EI067"),
      c("한국건축사", 3, "2-1", "EB715"),
      c("건축구조1", 3, "2-1", "EI033"),
      c("설계스튜디오2", 6, "2-2", "EI068"),
      c("유럽건축사", 3, "2-2", "EI038"),
      c("건축재료와구법", 3, "2-2", "EI039"),
      c("설계스튜디오3", 6, "3-1", "EI069"),
      c("건축구조2", 3, "3-1", "EI034"),
      c("생태건축", 3, "3-1", "EI010"),
      c("건축시공", 3, "3-1", "EB325"),
      c("설계스튜디오4", 6, "3-2", "EI070"),
      c("도시설계", 3, "3-2", "EG713"),
      c("근대건축사", 3, "3-2", "EI042"),
      c("건축법규", 3, "3-2", "EB307"),
      c("설계스튜디오5(캡스톤디자인)", 6, "4-1", "EI900"),
      c("컴퓨터응용실기", 3, "4-1", "EI064"),
      c("건축설비", 3, "4-1", "EI013"),
      c("설계스튜디오6", 6, "4-2", "EI072"),
      c("건설시스템설계", 3, "4-2", "EI021"),
      c("졸업설계스튜디오1(캡스톤디자인)", 6, "5-1", "EI073"),
      c("건축실무", 3, "5-1", "EI020"),
      c("졸업설계스튜디오2", 6, "5-2", "EI074"),
    ],
    accreditation: "KAAB 5년제 건축학교육인증 운영",
    assessment: "졸업설계스튜디오1·2(5학년)가 전공필수예요.",
    notes: ["교양 36학점(MSC 구분 없음). 기존 교육과정은 건축조형과 AI 제외 25과목."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_architecture/contents.do?key=2558",
  },
  {
    majorName: "사회에너지시스템공학과",
    geGroup: "C",
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: [
      r(2025, null, 130, 60, 42, 21, 21, 18),
      r(2023, 2024, 130, 60, 42, 21, 21, 24),
      r(null, 2022, 136, 67, 42, 21, 19, 30, "구 건설시스템·환경에너지공학전공 기준"),
    ],
    majorRequired: [
      c("사회에너지시스템공학전공및진로탐색", 1, "1-1", "EM001"),
      c("창의공학설계", 3, "1-2", "EC016"),
      c("사회에너지시스템공학종합설계(캡스톤디자인)", 3, "4-2", "EM023"),
    ],
    assessment: "종합설계(캡스톤디자인)가 전공필수예요.",
    accreditation: "현재 공학인증 대상 아님(2026·2027 요강)",
    notes: ["학과 2025 표는 MSC 24, 학사혁신팀 표는 MSC 18로 달라 학과 확인 권장."],
    sourceUrl: "https://www.kyonggi.ac.kr/cee/contents.do?key=9852",
  },
  {
    majorName: "기계시스템공학과",
    geGroup: "C",
    curriculumBasis: "2025 교육과정",
    creditRules: [
      r(2025, null, 136, 67, 42, 21, 21, 24),
      r(2022, 2024, 136, 67, 42, 21, null, 30),
    ],
    majorRequired: [c("기계시스템공학전공및진로탐색", 1, "1-1", "EH337")],
    accreditation: "ABEEK 기계공학전문 운영(인증기준: 졸업 136, 전문교양 18, MSC 30, 전공 67, 설계 12)",
    notes: ["기존 교육과정은 창의공학설계 포함 전필 2과목."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_mechanical/contents.do?key=2716",
  },
  {
    majorName: "나노·반도체전공",
    geGroup: "C",
    curriculumBasis: "학과 공식 교육과정",
    creditRules: [
      r(2024, null, 130, 60, 42, 21, 21, 21),
      r(2022, 2023, 130, 60, 42, 21, 19, 21),
    ],
    majorRequired: [],
    facultyRequired: EE_FACULTY_REQ,
    assessment: "캡스톤 작품 논문·자율 논문·졸업시험(2026 기준 3과목, 과목별 70점+) 중 택1.",
    accreditation: "공학인증 대상 아님",
    notes: ["복수전공 시에도 학부기초필수 4과목 이수 필요."],
    sourceUrl: "https://ee.kgu.ac.kr/index.php?hCode=INTRO_01_02",
  },
  {
    majorName: "정보통신시스템전공",
    geGroup: "C",
    curriculumBasis: "학과 공식 교육과정",
    creditRules: [
      r(2024, null, 130, 60, 42, 21, 21, 21),
      r(2023, 2023, 130, 60, 42, 21, 19, 21),
      r(null, 2022, 136, 67, 42, 21, 19, 30, "구 전자공학과(공학인증 적용)"),
    ],
    majorRequired: [],
    facultyRequired: EE_FACULTY_REQ,
    assessment: "2026 졸업시험 3과목 선택, 과목별 70점 이상.",
    accreditation: "22학번까지 전자공학전문 적용, 현재 대상 아님",
    notes: ["복수전공 시에도 학부기초필수 4과목 이수 필요."],
    sourceUrl: "https://ee.kgu.ac.kr/index.php?hCode=INTRO_01_02_01",
  },
  {
    majorName: "로봇공학전공",
    geGroup: "C",
    curriculumBasis: "2027 모집요강 신설(공개 자료 없음)",
    creditRules: [],
    majorRequired: null,
    notes: ["2027학년도 모집요강에 처음 등장해 공식 이수학점·전공필수 표가 아직 공개되지 않았어요."],
    sourceUrl: "https://www.kyonggi.ac.kr/www/contents.do?key=7773",
  },
  {
    majorName: "신소재공학전공",
    geGroup: "C",
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: [
      r(2026, null, 136, 67, 42, 21, 21, 18),
      r(2025, 2025, 136, 67, 42, 21, 21, 24),
      r(2022, 2024, 136, 67, 42, 21, null, 30),
    ],
    majorRequired: [c("반도체·배터리종합설계(캡스톤디자인)", 3, "4-1", "ED802")],
    facultyRequired: MSE_CHEM_FACULTY_REQ,
    notes: ["고유 졸업조건은 공통 요건만 적용. 기존 과목명 '신소재공학종합설계'에서 변경."],
    sourceUrl: "https://mse.kyonggi.ac.kr/sub3_2_a.php",
  },
  {
    majorName: "화학공학전공",
    geGroup: "C",
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: [
      r(2025, null, 136, 67, 42, 21, 21, 24),
      r(2022, 2024, 136, 67, 42, 21, null, 30),
    ],
    majorRequired: [
      c("공업유기화학1", 3, "2-1", "EI023"),
      c("화공유체역학", 3, "2-2", "EI024"),
      c("화공열역학", 3, "2-2", "EI733"),
      c("열전달", 3, "3-1", "EI706"),
      c("반응공학", 3, "3-1", "EI735"),
      c("물질전달", 3, "3-2", "EI711"),
      c("화학공학종합설계", 4, "4-1", "EI751"),
    ],
    facultyRequired: MSE_CHEM_FACULTY_REQ,
    accreditation: "ABEEK 화학공학전문 운영(2026·2027 요강)",
    notes: ["2026 교육과정 책자 기준 화학공학종합설계 4학점(일부 요약 표는 3학점 표기)."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_chemeng/contents.do?key=2623",
  },
  {
    majorName: "건축공학전공",
    geGroup: "C",
    curriculumBasis: "2025 교육과정",
    creditRules: [
      r(2026, null, 136, 67, 42, 21, 21, 18),
      r(2025, 2025, 136, 67, 42, 21, 21, 24),
      r(2022, 2024, 136, 67, 42, 21, null, 30),
    ],
    majorRequired: [
      c("종합건축시스템1(캡스톤디자인)", 3, "3-2", "EB016"),
      c("종합건축시스템2(캡스톤디자인)", 3, "4-1", "EB017"),
    ],
    facultyRequired: SMART_CITY_FACULTY_REQ,
    assessment: "캡스톤 2과목이 전공필수예요.",
    notes: ["기존 교육과정은 전필 4과목(철근콘크리트구조1, 강구조설계2, 건설사업관리, 종합건축시스템2)."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_archieng/contents.do?key=2674",
  },
  {
    majorName: "도시·교통공학전공",
    geGroup: "C",
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: [
      r(2025, null, 136, 67, 42, 21, 21, 24),
      r(2022, 2024, 136, 67, 42, 21, null, 30),
    ],
    majorRequired: [
      c("도시계획론", 3, "2-1", "EG704"),
      c("교통데이터분석및프로그래밍", 3, "2-2", "EG779"),
      c("교통안전기초", 3, "2-2", "EG769"),
      c("교통운영기초", 3, "3-1", "EG709"),
      c("교통계획분석론", 3, "3-2", "EG729"),
      c("도시부동산개발론", 3, undefined, "EG792"),
      c("도시·교통종합설계", 3, "4-1", "EG757"),
    ],
    facultyRequired: SMART_CITY_FACULTY_REQ,
    assessment: "도시·교통종합설계가 전공필수예요.",
    accreditation: "2026 요강 인증 대상, 2027 요강 제외",
    notes: ["2026 책자에서 도시공간정보분석(2025)이 도시부동산개발론으로 교체됨."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_urban/contents.do?key=2698",
  },

  // ── 융합과학대학 (수원) ────────────────────────────────────────────────────
  {
    majorName: "수학과",
    geGroup: "C",
    curriculumBasis: "2026 교육과정",
    creditRules: [r(2022, null, 130, 60, 42, 21, 21, 18)],
    majorRequired: [c("수학전공및진로탐색", 1, "1-1", "DA028")],
    assessment: "졸업시험: 수학 전공과목 중 3과목 선택, 각 100점 중 70점 이상(불합격 시 재시험).",
    teacherCert: "교직과정(수학) 설치",
    notes: ["지정 전공선택 14과목 중 7과목 이수 필요(세부 목록은 학과 페이지 확인)."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_math/contents.do?key=10221",
  },
  {
    majorName: "화학과",
    geGroup: "C",
    curriculumBasis: "학과 교과과정(적용 학년도 미표기)",
    creditRules: [
      r(2025, null, 130, 60, 42, 21, 21, 18),
      r(2022, 2024, 130, 60, 42, 21, null, 24),
    ],
    majorRequired: [c("화학전공및진로탐색", 1, "1-1", "DC324")],
    teacherCert: "교직과정(화학) 설치",
    sourceUrl: "https://www.kyonggi.ac.kr/u_chemistry/contents.do?key=2314",
  },
  {
    majorName: "생명과학전공",
    geGroup: "C",
    curriculumBasis: "2025 교육과정",
    creditRules: [r(2022, null, 130, 60, 42, 21, 21, 18)],
    majorRequired: [],
    facultyRequired: BIO_FACULTY_REQ,
    accreditation: "공학인증 없음",
    sourceUrl: "https://www.kyonggi.ac.kr/u_life/contents.do?key=2298",
  },
  {
    majorName: "식품생물공학전공",
    geGroup: "C",
    curriculumBasis: "2025 교육과정",
    creditRules: [r(2022, null, 130, 60, 42, 21, 21, 18)],
    majorRequired: [],
    facultyRequired: BIO_FACULTY_REQ,
    accreditation: "공학인증 없음",
    sourceUrl: "https://www.kyonggi.ac.kr/u_foodbio/contents.do?key=3362",
  },

  // ── 소프트웨어경영대학 (수원) ──────────────────────────────────────────────
  {
    majorName: "소프트웨어경영학부",
    geGroup: null,
    curriculumBasis: "전공자율선택제 유형Ⅱ",
    creditRules: [],
    majorRequired: null,
    notes: [
      "1학년 2학기 중 단과대 안 학과(경영·회계세무·산업경영공학과 등)를 주전공으로 고르고 그 학과 요건을 따라요.",
      "자유전공 3학점(전공탐색세미나 1 + 전공설계세미나 2) 필수, 단일전공 가능.",
    ],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "컴퓨터공학전공",
    geGroup: "C",
    curriculumBasis: "2026 교육과정",
    creditRules: [r(2022, null, 136, 67, 42, 21, 21, 15)],
    majorRequired: [],
    facultyRequired: AI_CS_FACULTY_REQ,
    assessment: COMP_ENG_THESIS,
    assessmentCerts: { use: "졸업논문 대체", names: ["정보처리기사"] },
    accreditation: "ABEEK 컴퓨터공학전문(2027.8 졸업생까지 표기, 요강 대상 아님)",
    sourceUrl: "https://www.kyonggi.ac.kr/u_computer/contents.do?key=9116",
  },
  {
    majorName: "AI컴퓨터공학부",
    geGroup: "C",
    curriculumBasis: "2026 교육과정 (학부 공통)",
    creditRules: [
      r(2025, null, 136, 67, 42, 21, 21, 15, "2025학번부터 전 전공 136/67"),
      r(2022, 2024, 130, 60, 42, 21, null, 15, "컴퓨터공학전공은 136/67 — 세부 전공을 고르면 정확해요"),
    ],
    majorRequired: [],
    facultyRequired: AI_CS_FACULTY_REQ,
    notes: ["세부 전공(컴퓨터공학·인공지능·SW안전보안·모빌리티SW)에 따라 2022~2024학번 졸업학점이 달라요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "인공지능전공",
    geGroup: "C",
    curriculumBasis: "2026 교육과정",
    creditRules: [
      r(2025, null, 136, 67, 42, 21, 21, 15),
      r(2022, 2024, 130, 60, 42, 21, null, 15),
    ],
    majorRequired: [],
    facultyRequired: AI_CS_FACULTY_REQ,
    notes: ["2025 입학생부터 136학점(단일전공 67학점)으로 변경됨."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_ai/contents.do?key=9122",
  },
  {
    majorName: "SW안전보안전공",
    geGroup: "C",
    curriculumBasis: "2026 교육과정",
    creditRules: [
      r(2025, null, 136, 67, 42, 21, 21, 15),
      r(2023, 2024, 130, 60, 42, 21, null, 15),
    ],
    majorRequired: [],
    facultyRequired: AI_CS_FACULTY_REQ,
    notes: ["2023년 신설. 2025 입학생부터 136학점(단일전공 67학점)."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_security/contents.do?key=9306",
  },
  {
    majorName: "모빌리티SW전공",
    geGroup: "C",
    curriculumBasis: "2025 교육과정",
    creditRules: [r(2025, null, 136, 67, 42, 21, 21, 15)],
    majorRequired: [],
    facultyRequired: AI_CS_FACULTY_REQ,
    notes: ["2024년 모바일로봇SW전공으로 신설."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_mobility/contents.do?key=9940",
  },
  {
    majorName: "산업경영공학과",
    geGroup: "C",
    curriculumBasis: "2026 교육과정 길라잡이",
    creditRules: [
      r(2025, null, 136, 67, 42, 21, 21, 18),
      r(2024, 2024, 136, 67, 42, 21, 21, 24, "PDF 내 1쪽 MSC 18 / 2쪽 MSC 24로 달라 확인 필요"),
      r(2023, 2023, 136, 67, 42, 21, 19, 24, "당시 명칭: 산업경영정보공학과"),
      r(2022, 2022, 136, 67, 42, 21, 19, 24, "당시 명칭: 산업시스템공학전공"),
      r(2021, 2021, 136, 67, 42, 21, 19, 24),
      r(2020, 2020, 136, 67, 42, 21, 21, 24, "당시 명칭: 산업시스템공학전공"),
    ],
    majorRequired: [c("산업경영공학전공및진로탐색", 1, "1-1", "EC028")],
    designatedElectives: {
      choose: 8,
      courses: c3([
        "공학통계1",
        "경제성공학",
        "작업분석및설계",
        "프로그래밍응용",
        "데이터베이스관리",
        "e비즈니스시스템",
        "생산계획",
        "경영과학1및실습",
        "통계적품질관리",
        "정보시스템전략분석",
        "생산통제",
        "경영과학2",
        "시스템분석및설계",
        "데이터마이닝1",
        "정보시스템관리론",
        "신뢰성공학",
        "의사결정분석",
        "시뮬레이션및실습",
        "SCM",
      ]),
      note: "2021~2025 교육과정 기준 지정 전공선택 19과목 중 8과목 이수(2026 표기 의미는 학과 확인 권장).",
    },
    assessment:
      "자격증(품질경영기사·정보처리기사·인간공학기사·산업안전기사·물류관리사·ADsP·유통관리사 2급·CPIM) 또는 졸업시험(평균 70점, 과목별 50점 과락).",
    assessmentCerts: { use: "졸업시험 대체", names: ["품질경영기사", "정보처리기사", "인간공학기사", "산업안전기사", "물류관리사", "ADsP", "유통관리사 2급", "CPIM"] },
    accreditation: "요강 인증 대상 아님(ABEEK 산업경영정보공학전문 2028.2 졸업생까지 표기)",
    sourceUrl: "https://www.kyonggi.ac.kr/u-industrial/contents.do?key=2197",
  },
  {
    majorName: "경영학전공",
    geGroup: "B",
    curriculumBasis: "2026 교육과정 길라잡이",
    creditRules: [
      r(2024, null, 130, 60, 42, 21, 36),
      r(2021, 2023, 130, 60, 42, 21, 34),
      r(null, 2020, 130, 60, 45, 21, 35),
    ],
    majorRequired: [
      c("마케팅원론", 3, "2학년"),
      c("조직행동론", 3, "2학년"),
      c("재무관리", 3, "2학년"),
      c("인적자원관리", 3, "2학년"),
      c("생산운영관리", 3, "3학년"),
      c("투자론", 3, "3학년"),
      c("마케팅리서치", 3, "3학년"),
    ],
    facultyRequired: BIZ_FACULTY_REQ,
    assessment:
      "졸업시험(마케팅·인사·재무·생산 객관식 50문항, 70점 이상; 복수전공 포함·부전공 제외). 대체 리포트 가능: TOEIC 850·OPIc IM3·TOEIC Speaking 140·TOPIK 5급·HSK 5급 등, 개인사업자·기취업(인턴·알바 제외), 회계사·세무사·노무사·CFA 1차, 재경관리사·전산회계1급·전산세무1급·ADsP·SQLD·물류관리사·CPIM 등(2026-09-01 공지).",
    assessmentCerts: { use: "졸업시험 대체", names: ["재경관리사", "전산회계 1급", "전산세무 1급", "ADsP", "SQLD", "물류관리사", "CPIM"] },
    notes: ["2021~2023학번은 마케팅리서치→마케팅조사, 생산운영관리→생산운영으로 표기."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_business/contents.do?key=3301",
  },
  {
    majorName: "회계세무학전공",
    geGroup: "B",
    curriculumBasis: "2026 교육과정 길라잡이",
    creditRules: [
      r(2024, null, 130, 60, 42, 21, 36),
      r(2021, 2023, 130, 60, 42, 21, 34),
      r(null, 2020, 130, 60, 45, 21, 35),
    ],
    majorRequired: [
      c("원가회계", 3, "2학년"),
      c("중급회계1", 3, "2학년"),
      c("조세법개론", 3, "2학년"),
      c("회계이론", 3, "2학년"),
      c("컴퓨테이셔널회계정보활용론", 3, "3학년"),
      c("세무회계2", 3, "3학년"),
    ],
    facultyRequired: BIZ_FACULTY_REQ,
    assessment:
      "졸업논문(30매 내외, 표절률 20% 미만, 미제출 시 졸업 불가). 회계사·세무사 1차, 전산세무1급, 재경관리사, CFA 1차 등으로 면제(2026 면제 목록은 학과 확인 권장).",
    assessmentCerts: { use: "졸업논문 면제", names: ["전산세무 1급", "재경관리사"] },
    notes: ["학과 고유 토익 기준은 현행 재학생 적용 없음 확인(2017학번 이후 공통 졸업인증제)."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_accounting/contents.do?key=2250",
  },

  // ── 인문대학 (수원, 교양 A그룹) ────────────────────────────────────────────
  {
    majorName: "국어국문학과",
    geGroup: "A",
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_A,
    majorRequired: [
      c("국어국문학전공및진로탐색", 1, "1-1"),
      c("한국어학의이해", 3, "1-1"),
    ],
    designatedElectives: {
      choose: 6,
      courses: [
        ...c3([
          "전공한문",
          "고소설의이해",
          "한국어문법론",
          "한국현대시론",
          "말문학",
          "글문학",
          "전자문학",
          "한국어의역사",
          "고전시가의이해",
          "서사분석연습",
        ]),
        c("국어국문학계발전로연구", 1, "3-2"),
        ...c3(["지식생산과의사소통연습(캡스톤)", "국어정보학"]),
      ],
    },
    assessment: "졸업논문(분량 제한 없음, 표절률 30% 미만, 11pt·줄간격 160%).",
    teacherCert: "중등 국어(승인 여부 학과 확인)",
    sourceUrl: "https://www.kyonggi.ac.kr/gm/contents.do?key=3535",
  },
  {
    majorName: "영어영문학과",
    geGroup: "A",
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_A,
    majorRequired: [
      c("영어영문학전공및진로탐색", 1, "1-1"),
      c("영어학개론", 3, "2-2"),
      c("영국문학사", 3, "2-2"),
      c("고급영어독해", 3, "3-1"),
    ],
    assessment: "졸업시험 대체 TOEIC 성적 제출: 750점 이상(2022학번부터 800점 이상, 복수전공 700점+).",
    teacherCert: "중등 영어(승인 여부 학과 확인)",
    sourceUrl: "https://www.kyonggi.ac.kr/u_english/contents.do?key=9422",
  },
  {
    majorName: "사학과",
    geGroup: "A",
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_A,
    majorRequired: [
      c("사학전공및진로탐색", 1, "1-1"),
      c("문화유적현장실습1", 1, "1-2"),
      c("문화유적현장실습2", 1, "2-1"),
      c("문화유적현장실습3", 1, "2-2"),
    ],
    designatedElectives: {
      choose: 5,
      courses: c3([
        "역사학입문",
        "한국사입문",
        "서양사입문",
        "동아시아사입문",
        "서양고대사",
        "한국중세사",
        "동아시아근세사",
        "한국근세사",
        "동아시아현대사",
        "한국사특강",
      ]),
    },
    assessment: "졸업논문(20쪽 내외·발표회) + 답사 참여 확인서 + 한국사능력검정시험 자격증 제출(요구 등급 미확인).",
    assessmentCerts: { use: "졸업 때 제출", names: ["한국사능력검정시험 1급", "한국사능력검정시험 2급"] },
    teacherCert: "중등 역사(승인 여부 학과 확인)",
    sourceUrl: "https://www.kyonggi.ac.kr/u_history/contents.do?key=9484",
  },
  {
    majorName: "문헌정보학과",
    geGroup: "A",
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_A,
    majorRequired: [
      c("문헌정보학전공및진로탐색", 1, "1-1"),
      c("도서관실습", 3, "4-1"),
    ],
    designatedElectives: {
      choose: 5,
      courses: c3([
        "문헌정보학의이해",
        "정보기술및시스템개론",
        "정보자원목록론",
        "도서관정보센터경영",
        "정보서비스론",
        "정보자원분류론",
        "독서교육",
        "장서개발론",
        "정보미디어론",
        "정보검색론",
      ]),
    },
    assessment: "졸업시험 3과목(정보서비스론·정보자원조직론·정보검색론) 각 50문항 70점 이상(매년 2학기 시행).",
    teacherCert: "사서교사 2급",
    sourceUrl: "https://www.kyonggi.ac.kr/u_library/contents.do?key=9436",
  },
  {
    majorName: "유아교육과",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2025 교육과정 (사범계)",
    creditRules: [
      r(2024, null, 130, 60, 50, 21, 36, null, "복수전공은 교직 복수전공 규정 50학점(기본이수 21 포함)"),
      r(2021, 2023, 130, 60, 50, 21, 34),
    ],
    majorRequired: [
      c("유아교육학전공및진로탐색", 1, "1-1"),
      c("유아교육론", 3, "1-1"),
      c("유아교과교재연구및지도법", 3, "3-1"),
      c("유아교과교육론(캡스톤)", 3, "3-2"),
      c("유아교육논리및논술", 3, "4-2"),
    ],
    designatedElectives: {
      choose: 3,
      courses: c3([
        "유아놀이지도",
        "유아교육과정",
        "영유아발달과교육",
        "유아관찰및실습",
        "유아교육기관운영관리",
        "유아교사론",
      ]),
    },
    assessment: "2021년 기준 졸업시험 공지(부모교육·유아교육과정·유아수학교육 각 70점+)가 있으나 현재 시행 여부는 미확인.",
    teacherCert: "유치원 정교사 2급(사범계)",
    sourceUrl: "https://www.kyonggi.ac.kr/u_child/contents.do?key=9435",
  },
  {
    majorName: "독어독문전공",
    geGroup: "A",
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_A,
    majorRequired: [],
    facultyRequired: GLOBAL_LANG_FACULTY_REQ,
    facultyElective: GLOBAL_LANG_FACULTY_ELEC,
    designatedElectives: {
      choose: 4,
      courses: c3([
        "독일명작의이해",
        "독일어문법2",
        "독문번역연습",
        "독일어작문",
        "독어학의이해",
        "B1독일어",
        "독일드라마와공연예술",
        "독일어문장의이해",
      ]),
    },
    assessment: "졸업시험(총 4과목), Goethe-Zertifikat B1(4영역) 또는 TestDaF 3등급 이상 대체 가능.",
    teacherCert: "중등 독일어(승인 여부 학과 확인)",
    sourceUrl: "https://www.kyonggi.ac.kr/u_german/contents.do?key=6725",
  },
  {
    majorName: "프랑스어문전공",
    geGroup: "A",
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_A,
    majorRequired: [],
    facultyRequired: GLOBAL_LANG_FACULTY_REQ,
    facultyElective: GLOBAL_LANG_FACULTY_ELEC,
    designatedElectives: {
      choose: 5,
      courses: c3([
        "기본프랑스어문법1",
        "프랑스어회화1",
        "쉬운프랑스텍스트읽기1",
        "기본프랑스어문법2",
        "프랑스어회화2",
        "비즈니스프랑스어",
        "소설속프랑스예술사",
        "프랑스어권연구",
      ]),
    },
    assessment: "졸업시험, DELF 대체 가능(본전공 B1, 복수·편입 A2). 과목·합격선 미확인.",
    sourceUrl: "https://www.kyonggi.ac.kr/u_french/contents.do?key=9456",
  },
  {
    majorName: "일어일문전공",
    geGroup: "A",
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_A,
    majorRequired: [c("일어일문전공개별진로연구", 1, "3-2", "AE790")],
    facultyRequired: GLOBAL_LANG_FACULTY_REQ,
    facultyElective: GLOBAL_LANG_FACULTY_ELEC,
    assessment:
      "졸업논문·보고서 택1 + 어학 기준(전공자 JLPT N2/JPT 700/SJPT 6/FLEX 700 택1, 2026 입학자~ N1/JPT 800/SJPT 7/FLEX 800 추가; 복수전공자 N3/JPT 600/SJPT 5/FLEX 600; 4학년 1학기까지 취득).",
    notes: ["2025 학과 파일에는 전필 5과목으로 적혀 있었으나 2026 책자에서는 1과목으로 확인됨."],
    sourceUrl: "https://www.kyonggi.ac.kr/JPLM/contents.do?key=9463",
  },
  {
    majorName: "중어중문전공",
    geGroup: "A",
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_A,
    majorRequired: [],
    facultyRequired: GLOBAL_LANG_FACULTY_REQ,
    facultyElective: GLOBAL_LANG_FACULTY_ELEC,
    designatedElectives: {
      choose: 4,
      courses: c3([
        "중급중국어회화연습",
        "중국사회빅데이터분석(캡스톤)",
        "중국어학의이해",
        "중국고전명작과콘텐츠",
        "고급중국어회화",
        "중국어AI번역작문",
      ]),
    },
    assessment: "내국인: HSK 5급+ / HSK 4급+ + TOEIC 650+ / 졸업논문 + TOEIC 650+ 중 택1.",
    teacherCert: "중등 중국어(승인 여부 학과 확인)",
    sourceUrl: "https://www.kyonggi.ac.kr/u_chinese/contents.do?key=9470",
  },
  {
    majorName: "러시아어문전공",
    geGroup: "A",
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_A,
    majorRequired: [
      c("초급러시아어1", 3, "2-1", "BF714"),
      c("초급러시아어2", 3, "2-2", "BF717"),
      c("중급러시아어", 3, "3-1", "BF739"),
    ],
    facultyRequired: GLOBAL_LANG_FACULTY_REQ,
    facultyElective: GLOBAL_LANG_FACULTY_ELEC,
    designatedElectives: {
      choose: 4,
      courses: c3([
        "초급러시아어회화1",
        "러시아어작문연습1",
        "러시아어학의이해",
        "러시아어토르플1",
        "러시아문학텍스트분석1",
        "현대러시아어독해",
        "러시아어문법연구세미나",
        "시사러시아어",
      ]),
    },
    assessment: "졸업시험 2과목(문법과 어휘, 독해와 작문) 각 70점+(TORFL 1단계·FLEX 650+ 대체).",
    sourceUrl: "https://www.kyonggi.ac.kr/u_russian/contents.do?key=7084",
  },

  // ── 사회과학대학 (수원, 교양 B그룹) ────────────────────────────────────────
  {
    majorName: "법학과",
    geGroup: "B",
    curriculumBasis: "2025 교육과정",
    creditRules: [
      r(2024, null, 130, 60, 42, 21, 36),
      r(2021, 2023, 130, 60, 42, 21, 34),
      r(null, 2020, 136, 60, 42, 21, null, null, "2020학번 이전은 136학점"),
    ],
    majorRequired: [c("법학전공및진로탐색", 1, "1-1")],
    designatedElectives: {
      choose: 5,
      courses: c3([
        "민법총칙",
        "헌법1",
        "형법총론",
        "법철학",
        "회사법",
        "행정법1",
        "국제법1",
        "노동법1",
        "민사소송법1",
        "형사소송법",
      ]),
    },
    assessment: "졸업논문 필수(복수전공생도 제출).",
    sourceUrl: "https://www.kyonggi.ac.kr/dol/contents.do?key=6915",
  },
  {
    majorName: "무역학과",
    geGroup: "B",
    curriculumBasis: "2026 교육과정 길라잡이",
    creditRules: [
      r(2025, null, 130, 60, 42, 21, 36),
      r(2024, 2024, 130, 60, 42, 21, 34),
      r(2021, 2023, 130, 60, 42, 21, 34, null, "전필 교과목표 미확인"),
      r(null, 2020, 130, 60, 45, 21, 35, null, "복수전공 45학점, 전필 교과목표 미확인"),
    ],
    majorRequired: [
      c("무역학전공및진로탐색", 1, "1학년"),
      c("무역학개론", 3, "1학년"),
      c("무역실무론", 3, "2학년"),
      c("국제경영론", 3, "3학년"),
      c("국제경제학", 3, "3학년"),
    ],
    assessment: "졸업시험 80점 이상 통과(재시험 1회, 미통과 시 졸업 불가). 과목·대체 조건 미확인.",
    notes: ["2024 교육과정은 전필 8과목 22학점. 2020~2023 교과목표는 공개 자료 없음."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_trade/contents.do?key=2047",
  },
  {
    majorName: "범죄교정심리학전공",
    geGroup: "B",
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_B,
    majorRequired: [],
    facultyRequired: PUBLIC_SAFETY_FACULTY_REQ,
    facultyElective: PUBLIC_SAFETY_FACULTY_ELEC,
    designatedElectives: {
      choose: 8,
      courses: c3([
        "교정과 이상심리학",
        "교정연구방법론",
        "형사사법개론",
        "범죄교정학개론",
        "범죄원인론",
        "교정보호처우론",
        "교정통계",
        "심리치료 및 상담이론",
        "청소년심리와 비행",
        "사회심리학의 이해",
        "심리검사 및 실습",
        "보호관찰론",
        "임상심리학 및 실습",
        "교정학개론",
        "교정상담",
        "사회복귀 및 복지론",
      ]),
    },
    sourceUrl: "https://www.kyonggi.ac.kr/miccp/contents.do?key=6930",
  },
  {
    majorName: "경찰행정학전공",
    geGroup: "B",
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_B,
    majorRequired: [],
    facultyRequired: PUBLIC_SAFETY_FACULTY_REQ,
    facultyElective: PUBLIC_SAFETY_FACULTY_ELEC,
    designatedElectives: {
      choose: 7,
      courses: c3([
        "형사사법개론",
        "경찰학",
        "형사사법연구방법론",
        "사회문제론",
        "헌법",
        "형사사법통계론",
        "비교경찰제도론",
        "경찰조직 및 인사관리",
        "경찰학원강",
        "수사학개론",
        "형법각론",
        "지역사회경찰론",
        "범죄예방디자인",
        "경찰윤리",
      ]),
    },
    sourceUrl: "https://www.kyonggi.ac.kr/moci/contents.do?key=6945",
  },
  {
    majorName: "사회복지학전공",
    geGroup: "B",
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_B,
    majorRequired: [
      c("사회복지정책론", 3, "2-1"),
      c("인간행동과 사회환경", 3, "2-1"),
      c("사회복지실천론", 3, "3-1"),
      c("사회복지행정론", 3, "3-2"),
    ],
    facultyRequired: HUMAN_SERVICE_FACULTY_REQ,
    facultyElective: HUMAN_SERVICE_FACULTY_ELEC,
    designatedElectives: {
      choose: 3,
      courses: c3([
        "사회복지역사",
        "사회복지조사론",
        "사회복지실천기술론",
        "사회복지현장실습1",
        "사회복지윤리와 철학",
        "사회복지법제와 실천",
      ]),
      note: "사회복지현장실습1은 졸업 필수가 아니며 지정 전공선택 풀 중 하나예요(자격 취득 요건과 별개).",
    },
    sourceUrl: "https://www.kyonggi.ac.kr/misw/contents.do?key=6960",
  },
  {
    majorName: "청소년학전공",
    geGroup: "B",
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_B,
    majorRequired: [
      c("이상행동과 심리", 3, "2-2"),
      c("교육조사방법론", 3, "2-2"),
      c("청소년정책론", 3, "3-2"),
    ],
    facultyRequired: HUMAN_SERVICE_FACULTY_REQ,
    facultyElective: HUMAN_SERVICE_FACULTY_ELEC,
    designatedElectives: {
      choose: 4,
      courses: c3([
        "청소년활동",
        "평생교육론",
        "상담이론",
        "청소년프로그램개발과평가(캡스톤)",
        "청소년문화",
        "평생교육프로그램개발론(캡스톤)",
        "청소년문제와 보호",
      ]),
    },
    sourceUrl: "https://www.kyonggi.ac.kr/miys/contents.do?key=6975",
  },
  {
    majorName: "행정학전공",
    geGroup: "B",
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_B,
    majorRequired: [],
    facultyRequired: PUBLIC_TALENT_FACULTY_REQ,
    designatedElectives: {
      choose: 7,
      courses: c3([
        "재무행정론",
        "정부조직구조론",
        "행정이론",
        "인사행정론",
        "행정기초통계",
        "도시행정론",
        "지방정부론",
        "조직관리론",
        "정부간관계론",
        "공기업론",
        "관료제와 시민사회",
        "행정혁신세미나",
        "행정윤리 및 철학",
        "정책혁신세미나",
      ]),
    },
    assessment: "졸업시험 필수(면제 없음, 비대면 오픈북 행정학개론 논술, 합격 유효 1년; 복수 포함·부전공 제외).",
    sourceUrl: "https://www.kyonggi.ac.kr/u_admin/contents.do?key=2017",
  },
  {
    majorName: "정치외교학전공",
    geGroup: "B",
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_B,
    majorRequired: [],
    facultyRequired: PUBLIC_TALENT_FACULTY_REQ,
    designatedElectives: {
      choose: 5,
      courses: c3([
        "비교정치론",
        "국제기구론",
        "정치학방법론",
        "국제정치경제학",
        "외교정책론",
        "현대한국정치의 이해",
        "미국정치론",
        "일본정치론",
        "중국정치론",
        "동아시아와 세계정치",
      ]),
    },
    sourceUrl: "https://www.kyonggi.ac.kr/psd/contents.do?key=7309",
  },
  {
    majorName: "경제학전공",
    geGroup: "B",
    curriculumBasis: "2026 교육과정 길라잡이",
    creditRules: STD_130_B,
    majorRequired: [
      c("미시경제학", 3, "2학년"),
      c("거시경제학", 3, "2학년"),
      c("기초계량경제학", 3, "3학년"),
    ],
    facultyRequired: ECON_FACULTY_REQ,
    assessment: "TESAT 3급 이상 성적증명서 제출(다른 대체 수단 미확인).",
    assessmentCerts: { use: "졸업 때 제출", names: ["TESAT S급", "TESAT 1급"] },
    sourceUrl: "https://www.kyonggi.ac.kr/u_economics/contents.do?key=2032",
  },
  {
    majorName: "응용통계학전공",
    geGroup: "B",
    curriculumBasis: "2026 교육과정 길라잡이",
    creditRules: STD_130_B,
    majorRequired: [
      c("통계학개론2", 3, "2학년"),
      c("통계적추론1", 3, "2학년"),
      c("통계적추론2", 3, "3학년"),
      c("회귀분석및실습1", 3, "3학년"),
      c("최적화방법및실습", 3, "3학년"),
    ],
    facultyRequired: ECON_FACULTY_REQ,
    assessment:
      "셋 중 하나: ① 졸업시험(통계적추론·회귀분석 각 70점+) ② 통계 자격증(사회조사분석사·SAS Base·ADsP·ADP·빅데이터분석기사·SQLD) ③ 승인 공모전 장려상 이상(2학년 이후).",
    assessmentCerts: { use: "졸업시험 대체", names: ["사회조사분석사 2급", "SAS Base", "ADsP", "빅데이터분석기사", "SQLD"] },
    sourceUrl: "https://www.kyonggi.ac.kr/u_tattistics/contents.do?key=2062",
  },
  {
    majorName: "지식재산학전공",
    geGroup: "B",
    curriculumBasis: "2026 교육과정 길라잡이",
    creditRules: STD_130_B,
    majorRequired: [],
    facultyRequired: ECON_FACULTY_REQ,
    designatedElectives: {
      choose: 5,
      courses: c3([
        "특허법1",
        "특허법2",
        "지식재산권법총론",
        "기술경영론",
        "저작권법의이해",
        "현대경제와지식재산",
        "기술가치평가실무",
        "상표법의이해",
        "기술경제론",
        "기술이전론",
      ]),
    },
    assessment: "졸업논문(9월 계획서·12월 제출) 또는 IPAT(지식재산능력시험) 4급 이상 대체.",
    assessmentCerts: { use: "졸업논문 대체", names: ["지식재산능력시험 1급", "지식재산능력시험 2급", "지식재산능력시험 3급", "지식재산능력시험 4급"] },
    sourceUrl: "https://www.kyonggi.ac.kr/u_property/contents.do?key=2077",
  },

  // ── 예술체육대학 (수원, 교양 A그룹, 자유전공 선택 불가 ☆) ─────────────────
  {
    majorName: "입체조형학과",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_GE36,
    majorRequired: [
      c("입체미술의역사", null, undefined, "FL582"),
      c("입체조형학전공및진로탐색", 1, "1-1", "FL513"),
      c("3D프린팅(Rhino)", null, undefined, "FL586"),
      c("현대입체미술이해", null, undefined, "FL587"),
      c("3D-MAX기초", null, undefined, "FL592"),
      c("3D-MAX응용", null, undefined, "FL597"),
      c("조형워크샵(캡스톤디자인)", null, undefined, "FL602"),
      c("아트콜라보레이션워크샵(캡스톤디자인)", null, undefined, "FL603"),
      c("환경조형워크샵(캡스톤디자인)", null, undefined, "FL605"),
      c("아트콜라보레이션아트(캡스톤디자인)", null, undefined, "FL606"),
      c("환경세라믹(캡스톤디자인)", null, undefined, "FL607"),
    ],
    notes: ["2026 교육과정 책자 기준 11과목(과목별 학점은 학과 표 확인)."],
    sourceUrl: "https://www.kyonggi.ac.kr/3Dimensional_Art/contents.do?key=2342",
  },
  {
    majorName: "시각정보디자인전공",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_GE36,
    majorRequired: [
      c("시각정보디자인전공개별진로연구", 1, undefined, "FD823"),
      c("디자인콘텐츠개발프로젝트1", 3, undefined, "FD814"),
      c("디자인콘텐츠개발프로젝트2", 3, undefined, "FD818"),
      c("디지털디자인비즈니스프로젝트1", 3, undefined, "FD815"),
      c("디지털디자인비즈니스프로젝트2", 3, undefined, "FD819"),
      c("산학디자인프로젝트", 3, undefined, "FD824"),
    ],
    notes: ["학과 웹 표가 2~4학년만 있어 1학년 학부 공통 과목은 KUTIS에서 확인 권장."],
    sourceUrl: "https://www.kyonggi.ac.kr/VCD/contents.do?key=7250",
  },
  {
    majorName: "산업디자인전공",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_GE36,
    majorRequired: [],
    notes: ["2026 책자 기준 전공필수 해당사항 없음(학부기초필수 4과목 별도, 과목명 미확인)."],
    sourceUrl: "https://www.kyonggi.ac.kr/ID/contents.do?key=7265",
  },
  {
    majorName: "리빙·주얼리디자인전공",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_GE36,
    majorRequired: [
      c("컴퓨터모델링1", 3, undefined, "FF754"),
      c("기초금속공예기법", 3, undefined, "FF804"),
      c("디자인비즈커뮤니케이션", 3, undefined, "FF734"),
      c("장신구디자인", 3, undefined, "FF807"),
      c("디자인마케팅", 3, undefined, "FF737"),
      c("보석가공", 3, undefined, "FF017"),
    ],
    notes: ["2~4학년 표 기준(1학년 학부 공통 과목 미확인)."],
    sourceUrl: "https://www.kyonggi.ac.kr/JMD/contents.do?key=2408",
  },
  {
    majorName: "한국화전공",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2023 학과 표(적용 학년도 미표기)",
    creditRules: STD_130_GE36,
    majorRequired: [c("근대한국화연구", 2)],
    notes: ["2~4학년 표 기준(졸업작품주제연구·졸업작품포트폴리오연구 개설)."],
    sourceUrl: "https://www.kyonggi.ac.kr/KoreanPainting/contents.do?key=2421",
  },
  {
    majorName: "서양화전공",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_GE36,
    majorRequired: [],
    notes: ["2026 책자 기준 전공필수 해당사항 없음(2023 표의 6과목 폐지)."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_western/contents.do?key=6757",
  },
  {
    majorName: "미술경영전공",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_GE36,
    majorRequired: [],
    notes: ["2026 책자 기준 전공필수 해당사항 없음(학부기초필수 2과목 별도, 과목명 미확인)."],
    sourceUrl: "https://www.kyonggi.ac.kr/am/contents.do?key=6767",
  },
  {
    majorName: "서예전공",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_GE36,
    majorRequired: [],
    notes: ["2026 책자 기준 전공필수 해당사항 없음(학부기초필수 2과목 별도, 과목명 미확인)."],
    sourceUrl: "https://www.kyonggi.ac.kr/calligraphy/contents.do?key=2454",
  },
  {
    majorName: "체육학과",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2023 학과 표(적용 학년도 미표기)",
    creditRules: STD_130_GE36,
    majorRequired: [c("체육학전공및진로탐색", 1, "1-1")],
    teacherCert: "교직과정 2명(중등 체육)",
    sourceUrl: "https://www.kyonggi.ac.kr/pe/contents.do?key=2329",
  },
  {
    majorName: "경호보안학과",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_GE36,
    majorRequired: [
      c("경호보안전공및진로탐색", 1, "1-1", "GE257"),
      c("경호학", 3, undefined, "GE071"),
      c("민간경비론", 3, undefined, "GE025"),
      c("경호무도기초", 3, undefined, "GE244"),
      c("경비업법", 3, undefined, "GE057"),
    ],
    sourceUrl: "https://www.kyonggi.ac.kr/SM/contents.do?key=2356",
  },
  {
    majorName: "스포츠건강과학전공",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_GE36,
    majorRequired: [],
    facultyRequired: SPORTS_FACULTY_REQ,
    facultyElective: SPORTS_FACULTY_ELEC,
    notes: ["체육특기자는 전공선택유연화 신청 불가."],
    sourceUrl: "https://www.kyonggi.ac.kr/sports_science/contents.do?key=2468",
  },
  {
    majorName: "스포츠레저산업전공",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_GE36,
    majorRequired: [],
    facultyRequired: SPORTS_FACULTY_REQ,
    facultyElective: SPORTS_FACULTY_ELEC,
    sourceUrl: "https://www.kyonggi.ac.kr/SLI/contents.do?key=2483",
  },

  // ── 관광문화대학 (서울) ────────────────────────────────────────────────────
  {
    majorName: "미디어영상학과",
    geGroup: "A",
    freeMajorSelectable: true,
    curriculumBasis: "2026 교육과정 책자 검증",
    creditRules: STD_130_GE36,
    majorRequired: [
      c("미디어영상학전공및진로탐색", 1, "1-1", "HM477"),
      c("영상기초와문법", 3, undefined, "HK041"),
      c("뉴스와저널리즘", 3, undefined, "HM498"),
      c("감성커뮤니케이션", 3, undefined, "HM499"),
      c("영상기획론", 3, undefined, "HK073"),
    ],
    sourceUrl: "https://www.kyonggi.ac.kr/u_media/contents.do?key=2779",
  },
  {
    majorName: "관광개발경영학과",
    geGroup: "B",
    freeMajorSelectable: true,
    curriculumBasis: "2023 학과 표(적용 학년도 미표기)",
    creditRules: STD_130_GE36,
    majorRequired: [
      c("관광개발경영학전공및진로탐색", 1, "1-1"),
      c("관광학원론", 3),
    ],
    notes: ["관광계열 외국어인증 기준(TOEIC 700 등) 적용 학과 목록은 학과 문의 권장."],
    sourceUrl: "https://www.kyonggi.ac.kr/u_tourrm/contents.do?key=2838",
  },
  {
    majorName: "관광문화콘텐츠학과",
    geGroup: "B",
    freeMajorSelectable: true,
    curriculumBasis: "2026 교육과정",
    creditRules: STD_130_GE36,
    majorRequired: [
      c("관광문화콘텐츠학전공및진로탐색", 1, "1-1"),
      c("관광학원론", 3),
    ],
    designatedElectives: {
      choose: 4,
      courses: c3([
        "관광문화콘텐츠산업론",
        "컨벤션산업론",
        "전시박람회관리",
        "지역축제콘텐츠",
        "관광문화상품기획",
        "이벤트위기관리론",
      ]),
    },
    sourceUrl: "https://www.kyonggi.ac.kr/u_tourcc/contents.do?key=2852",
  },
  {
    majorName: "호텔경영전공",
    geGroup: "B",
    freeMajorSelectable: true,
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_GE36,
    majorRequired: [],
    facultyRequired: HOTEL_FACULTY_REQ,
    facultyElective: HOTEL_FACULTY_ELEC,
    designatedElectives: {
      choose: 3,
      courses: c3([
        "객실실무론",
        "소비자커뮤니케이션관리",
        "호텔마케팅",
        "서비스조직행동론",
        "호텔재무관리",
        "호텔경영전략",
      ]),
    },
    teacherCert: "교직과정 2명(관광)",
    sourceUrl: "https://www.kyonggi.ac.kr/u_hotel/contents.do?key=2867",
  },
  {
    majorName: "외식·조리전공",
    geGroup: "B",
    freeMajorSelectable: true,
    curriculumBasis: "2025 교육과정",
    creditRules: STD_130_GE36,
    majorRequired: [],
    facultyRequired: HOTEL_FACULTY_REQ,
    facultyElective: HOTEL_FACULTY_ELEC,
    designatedElectives: {
      choose: 5,
      courses: c3([
        "기초조리실무실습",
        "식품과조리과학",
        "고급서양조리실습",
        "단체급식론",
        "외식소비자행동론",
        "한식조리실기2",
        "외식마케팅관리론",
        "외식주방관리실무론",
      ]),
    },
    teacherCert: "교직과정 2명(조리)",
    sourceUrl: "https://www.kyonggi.ac.kr/u_foodservice/contents.do?key=2882",
  },
  {
    majorName: "연기학과",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2023 학과 표(적용 학년도 미표기)",
    creditRules: STD_130_GE36,
    majorRequired: [c("연기전공및진로탐색", 1, "1-1")],
    teacherCert: "교직과정 2명(연극영화)",
    sourceUrl: "https://www.kyonggi.ac.kr/u_acting/contents.do?key=2749",
  },
  {
    majorName: "애니메이션학과",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2023 학과 표(적용 학년도 미표기)",
    creditRules: STD_130_GE36,
    majorRequired: [
      c("애니메이션학전공및진로탐색", 1, "1-1"),
      c("3D입문", 3),
      c("애니메이션워크숍", 3),
      c("애니메이션영상론", 3),
      c("졸업작품워크숍2", 3),
    ],
    sourceUrl: "https://www.kyonggi.ac.kr/u_animation/contents.do?key=2764",
  },
  {
    majorName: "실용음악학과",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2023 학과 표(적용 학년도 미표기)",
    creditRules: STD_130_GE36,
    majorRequired: [c("실용음악학전공및진로탐색", 1, "1-1")],
    sourceUrl: "https://www.kyonggi.ac.kr/u_music/contents.do?key=2794",
  },

  // ── 자유전공학부 · 통합모집 ────────────────────────────────────────────────
  {
    majorName: "자유전공학부(수원)",
    geGroup: null,
    curriculumBasis: "2027 정시모집요강",
    creditRules: [],
    majorRequired: null,
    notes: [
      "2학년 진급 때 캠퍼스 구분 없이 주전공을 선택해요(☆ 학과 제외).",
      "주전공 외 다전공(복수전공 42 또는 부전공 21학점) 필수. 창의공과대·산업경영공학과를 주전공으로 고르면 면제.",
      "공통 필수: 전공탐색세미나(1) + 전공설계세미나(2).",
    ],
    sourceUrl: KGU_GRADUATION_RULE_URL,
  },
  {
    majorName: "자유전공학부(서울)",
    geGroup: null,
    curriculumBasis: "2027 정시모집요강",
    creditRules: [],
    majorRequired: null,
    notes: [
      "2학년 진급 때 캠퍼스 구분 없이 주전공을 선택해요(☆ 학과 제외).",
      "주전공 외 다전공(복수전공 42 또는 부전공 21학점) 필수. 창의공과대·산업경영공학과를 주전공으로 고르면 면제.",
      "공통 필수: 전공탐색세미나(1) + 전공설계세미나(2).",
    ],
    sourceUrl: KGU_GRADUATION_RULE_URL,
  },
  {
    majorName: "자유전공학부",
    geGroup: null,
    curriculumBasis: "2027 정시모집요강",
    creditRules: [],
    majorRequired: null,
    notes: [
      "2학년 진급 때 주전공을 선택해요(☆ 학과 제외). 창의공과대·산업경영공학과 제외 시 다전공 필수.",
    ],
    sourceUrl: KGU_GRADUATION_RULE_URL,
  },
  {
    majorName: "인문학부",
    geGroup: "A",
    curriculumBasis: "2026 통합모집 안내",
    creditRules: STD_130_A,
    majorRequired: null,
    notes: ["2학년 진급 때 단과대학 안 세부 학과(유아교육과 제외)를 선택해요. 선택 후 해당 학과 필수과목이 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "사회과학부",
    geGroup: "B",
    curriculumBasis: "2026 통합모집 안내",
    creditRules: STD_130_B,
    majorRequired: null,
    notes: ["2학년 진급 때 단과대학 안 세부 학과를 선택해요. 선택 후 해당 학과 필수과목이 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "창의공학부",
    geGroup: "C",
    curriculumBasis: "2026 통합모집 안내",
    creditRules: [],
    majorRequired: null,
    notes: ["세부 학과·전공에 따라 졸업학점이 130·136·160학점으로 달라요. 세부 전공을 골라 주세요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "융합과학부",
    geGroup: "C",
    curriculumBasis: "2026 통합모집 안내",
    creditRules: [r(2022, null, 130, 60, 42, 21, 21, 18)],
    majorRequired: null,
    notes: ["세부 전공(수학·화학·생명과학·식품생물공학)을 고르면 공식 필수과목이 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },

  // ── 학부 단위 공통 · 명칭 변경 전공 ────────────────────────────────────────
  {
    majorName: "경영학부",
    geGroup: "B",
    curriculumBasis: "2026 교육과정 길라잡이 (학부 공통)",
    creditRules: [
      r(2024, null, 130, 60, 42, 21, 36),
      r(2021, 2023, 130, 60, 42, 21, 34),
      r(null, 2020, 130, 60, 45, 21, 35),
    ],
    majorRequired: null,
    facultyRequired: BIZ_FACULTY_REQ,
    notes: ["세부 전공(경영학전공·회계세무학전공)을 고르면 전공필수 과목까지 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "글로벌어문학부",
    geGroup: "A",
    curriculumBasis: "2025 교육과정 (학부 공통)",
    creditRules: STD_130_A,
    majorRequired: null,
    facultyRequired: GLOBAL_LANG_FACULTY_REQ,
    facultyElective: GLOBAL_LANG_FACULTY_ELEC,
    notes: ["세부 전공(독어독문·프랑스어문·일어일문·중어중문·러시아어문)을 고르면 전공필수·지정 전공선택이 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "공공안전학부",
    geGroup: "B",
    curriculumBasis: "2025 교육과정 (학부 공통)",
    creditRules: STD_130_B,
    majorRequired: null,
    facultyRequired: PUBLIC_SAFETY_FACULTY_REQ,
    facultyElective: PUBLIC_SAFETY_FACULTY_ELEC,
    notes: ["세부 전공(범죄교정심리학전공·경찰행정학전공)을 고르면 지정 전공선택이 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "휴먼서비스학부",
    geGroup: "B",
    curriculumBasis: "2025 교육과정 (학부 공통)",
    creditRules: STD_130_B,
    majorRequired: null,
    facultyRequired: HUMAN_SERVICE_FACULTY_REQ,
    facultyElective: HUMAN_SERVICE_FACULTY_ELEC,
    notes: ["세부 전공(사회복지학전공·청소년학전공)을 고르면 전공필수·지정 전공선택이 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "공공인재학부",
    geGroup: "B",
    curriculumBasis: "2025 교육과정 (학부 공통)",
    creditRules: STD_130_B,
    majorRequired: null,
    facultyRequired: PUBLIC_TALENT_FACULTY_REQ,
    notes: ["세부 전공(행정학전공·정치외교학전공)을 고르면 지정 전공선택·고유 졸업조건이 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "경제학부",
    geGroup: "B",
    curriculumBasis: "2026 교육과정 길라잡이 (학부 공통)",
    creditRules: STD_130_B,
    majorRequired: null,
    facultyRequired: ECON_FACULTY_REQ,
    notes: ["세부 전공(경제학·응용통계학·지식재산학)을 고르면 전공필수·지정 전공선택이 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "바이오융합학부",
    geGroup: "C",
    curriculumBasis: "2025 교육과정 (학부 공통)",
    creditRules: [r(2022, null, 130, 60, 42, 21, 21, 18)],
    majorRequired: null,
    facultyRequired: BIO_FACULTY_REQ,
    notes: ["세부 전공(생명과학전공·식품생물공학전공)을 고르면 학과별 원문 링크를 확인할 수 있어요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "전자공학부",
    geGroup: "C",
    curriculumBasis: "학과 공식 교육과정 (학부 공통)",
    creditRules: [],
    majorRequired: null,
    facultyRequired: EE_FACULTY_REQ,
    notes: ["세부 전공(나노·반도체·정보통신시스템·로봇공학)과 입학년도에 따라 졸업학점이 달라요."],
    sourceUrl: "https://ee.kgu.ac.kr/index.php?hCode=INTRO_01_02",
  },
  {
    majorName: "신소재화학공학부",
    geGroup: "C",
    curriculumBasis: "2026 교육과정 책자 검증 (학부 공통)",
    creditRules: [
      r(2025, null, 136, 67, 42, 21, 21, null, "세부 전공·학번에 따라 MSC 18~30학점이 달라요"),
      r(2022, 2024, 136, 67, 42, 21, null, 30),
    ],
    majorRequired: null,
    facultyRequired: MSE_CHEM_FACULTY_REQ,
    notes: ["세부 전공(신소재공학전공·화학공학전공)을 고르면 전공필수 과목이 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "스마트시티공학부",
    geGroup: "C",
    curriculumBasis: "2026 교육과정 책자 검증 (학부 공통)",
    creditRules: [
      r(2025, null, 136, 67, 42, 21, 21, null, "세부 전공·학번에 따라 MSC 18~30학점이 달라요"),
      r(2022, 2024, 136, 67, 42, 21, null, 30),
    ],
    majorRequired: null,
    facultyRequired: SMART_CITY_FACULTY_REQ,
    notes: ["세부 전공(건축공학전공·도시·교통공학전공)을 고르면 전공필수 과목이 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "디자인비즈학부",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2026 교육과정 책자 검증 (학부 공통)",
    creditRules: STD_130_GE36,
    majorRequired: null,
    notes: ["세부 전공(시각정보디자인·산업디자인·리빙·주얼리디자인)을 고르면 전공필수 과목이 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "Fine Arts학부",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2026 교육과정 책자 검증 (학부 공통)",
    creditRules: STD_130_GE36,
    majorRequired: null,
    notes: ["세부 전공(한국화·서양화·미술경영·서예)을 고르면 전공필수 과목이 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "스포츠과학부",
    geGroup: "A",
    freeMajorSelectable: false,
    curriculumBasis: "2025 교육과정 (학부 공통)",
    creditRules: STD_130_GE36,
    majorRequired: null,
    facultyRequired: SPORTS_FACULTY_REQ,
    facultyElective: SPORTS_FACULTY_ELEC,
    notes: ["세부 전공(스포츠건강과학전공·스포츠레저산업전공)을 고르면 학과별 원문 링크를 확인할 수 있어요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "호텔외식경영학부",
    geGroup: "B",
    freeMajorSelectable: true,
    curriculumBasis: "2025 교육과정 (학부 공통)",
    creditRules: STD_130_GE36,
    majorRequired: null,
    facultyRequired: HOTEL_FACULTY_REQ,
    facultyElective: HOTEL_FACULTY_ELEC,
    notes: ["세부 전공(호텔경영전공·외식·조리전공)을 고르면 지정 전공선택이 표시돼요."],
    sourceUrl: KGU_CURRICULUM_URL,
  },
  {
    majorName: "국제학전공",
    geGroup: "B",
    curriculumBasis: "2024 명칭 변경 안내",
    creditRules: STD_130_B,
    majorRequired: null,
    facultyRequired: PUBLIC_TALENT_FACULTY_REQ,
    notes: ["2024학년도 학칙 부칙으로 정치외교학전공으로 명칭이 변경됐어요. 세부 요건은 정치외교학전공을 확인해 주세요."],
    sourceUrl: "https://www.kyonggi.ac.kr/psd/contents.do?key=7309",
  },
];

const GRAD_BY_NAME = new Map<string, MajorGraduationSpec>();
for (const spec of KGU_MAJOR_GRADUATION) {
  GRAD_BY_NAME.set(spec.majorName, spec);
}

/** 학과명(별칭·구 학과명 포함)으로 공식 졸업요건 정보를 찾는다. 없으면 null. */
export function findMajorGraduation(major: string): MajorGraduationSpec | null {
  const trimmed = major.trim();
  if (!trimmed) return null;
  const direct = GRAD_BY_NAME.get(trimmed);
  if (direct) return direct;
  const dept = findKguDepartment(trimmed);
  if (!dept) return null;
  return GRAD_BY_NAME.get(dept.name) ?? null;
}

function parseEntryYear(raw: string | number | null | undefined): number | null {
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1990 && raw <= 2100) {
    return raw;
  }
  if (typeof raw === "string" && /^\d{4}$/.test(raw.trim())) {
    return Number(raw.trim());
  }
  return null;
}

function matchesYear(rule: MajorCreditRule, year: number): boolean {
  if (rule.fromYear !== null && year < rule.fromYear) return false;
  if (rule.toYear !== null && year > rule.toYear) return false;
  return true;
}

export type ResolvedCreditRule = {
  readonly rule: MajorCreditRule;
  /** 입학년도가 비어 있거나 일치하는 연도 규칙이 없어 최신 기준을 참고로 적용했는지 */
  readonly variesByYear: boolean;
  /** 실제 일치한 입학년도(모르거나 폴백이면 null) */
  readonly matchedYear: number | null;
  /** 입학년도는 입력됐지만 해당 연도 규칙이 없어 최신 기준을 참고로 보여 주는지 */
  readonly fallbackToLatest?: boolean;
};

/** 학과·입학년도에 맞는 이수학점 규칙을 돌려준다. 미확인 학과는 null. */
export function resolveCreditRule(
  major: string,
  admissionYear?: string | number | null,
): ResolvedCreditRule | null {
  const spec = findMajorGraduation(major);
  if (!spec || spec.creditRules.length === 0) return null;
  const year = parseEntryYear(admissionYear);
  const distinctGrads = new Set(spec.creditRules.map((item) => item.graduation));
  const variesByYear = year === null && distinctGrads.size > 1;
  if (year !== null) {
    const matched = spec.creditRules.find((item) => matchesYear(item, year));
    if (matched) return { rule: matched, variesByYear: false, matchedYear: year };
    const latest = spec.creditRules[0];
    return latest
      ? { rule: latest, variesByYear: true, matchedYear: null, fallbackToLatest: true }
      : null;
  }
  const latest = spec.creditRules[0];
  return latest ? { rule: latest, variesByYear, matchedYear: null } : null;
}

/** 졸업에 필요한 최소 학점(미확인 학과는 기본 130). */
export function graduationCreditsFor(
  major: string,
  admissionYear?: string | number | null,
): number {
  const resolved = resolveCreditRule(major, admissionYear);
  if (resolved) return resolved.rule.graduation;
  return KGU_COMMON_GRADUATION.defaultCredits;
}

/** 학과·입학년도에 맞는 교양 이수 기준. 그룹 미확인 또는 2021학번 이하는 null(2022 교양표 오적용 방지). */
export function generalEducationFor(
  major: string,
  admissionYear?: string | number | null,
): GeneralEducationSpec | null {
  const spec = findMajorGraduation(major);
  if (!spec || !spec.geGroup) return null;
  const year = parseEntryYear(admissionYear);
  if (year !== null && year < 2022) return null;
  const bucket =
    year === null || year >= 2025
      ? "2025plus"
      : year === 2024
        ? "2024"
        : year === 2023
          ? "2023"
          : "2022";
  return KGU_GENERAL_EDUCATION[bucket][spec.geGroup];
}

/** 과목 이름 견주기: 띄어쓰기·기호·로마 숫자(Ⅱ)와 아라비아 숫자(2)의 차이를 없앤다 */
export function courseKey(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/[\s·ᆞ・‧.,:_()-]+/g, "")
    .replace(/(?<![A-Za-z])(III|II|I)$/, (roman) => String(roman.length))
    .toLowerCase();
}

/** 학과·입학년도의 필수교양 중 이름을 확인한 과목. 교양 기준을 모르면 빈 목록 */
export function generalRequiredCoursesFor(
  major: string,
  admissionYear?: string | number | null,
): readonly GeneralCourse[] {
  return (generalEducationFor(major, admissionYear)?.required ?? []).flatMap((item) => item.courses ?? []);
}

export type CoreRequirement = {
  /** 1과목씩 들어야 하는 영역 수 */
  readonly needed: number;
  /** 핵심교양에서 모두 들어야 하는 학점 */
  readonly credits: number;
  readonly areas: readonly CoreArea[];
  /** 공학인증 대상자가 영역을 채우는 대신 듣는 과목 */
  readonly accredited: readonly string[];
};

/** 학과·입학년도의 핵심교양 영역 기준. 영역이 다른 2022학번, 필수 영역이 없는 2023학번, 교양 기준을 모르는 학과는 null */
export function coreRequirementFor(
  major: string,
  admissionYear?: string | number | null,
): CoreRequirement | null {
  const item = generalEducationFor(major, admissionYear)?.required.find((entry) => entry.coreAreas !== undefined);
  if (!item?.coreAreas) return null;
  const year = parseEntryYear(admissionYear);
  const inForce = item.accreditedUntil === undefined || (year !== null && year <= item.accreditedUntil);
  return { needed: item.coreAreas, credits: item.credits, areas: KGU_CORE_AREAS, accredited: (inForce && item.accredited) || [] };
}

/** 여기서 셀 수 없는 필수교양(2022학번의 핵심교양과 진·성·애)과 그 학점. 학생이 직접 확인하도록 알려 준다. */
export function uncountedGeneralEducation(
  spec: GeneralEducationSpec,
): readonly { readonly name: string; readonly credits: number }[] {
  return spec.required.flatMap((item) => {
    if (item.coreAreas) return [];
    const named = (item.courses ?? []).reduce((sum, course) => sum + (course.credits ?? item.credits), 0);
    return named < item.credits ? [{ name: item.name, credits: item.credits - named }] : [];
  });
}

/** 공식 필수과목 목록(학부기초필수 + 전공필수). 학과 미확인·미확인 메모·공개 자료 없으면 null. */
export function officialRequiredCoursesFor(major: string): readonly CourseItem[] | null {
  const spec = findMajorGraduation(major);
  if (!spec) return null;
  if (spec.majorRequired === null && !spec.facultyRequired?.length) return null;
  const seen = new Set<string>();
  const out: CourseItem[] = [];
  for (const item of [...(spec.facultyRequired ?? []), ...(spec.majorRequired ?? [])]) {
    if (seen.has(item.name)) continue;
    seen.add(item.name);
    out.push(item);
  }
  if (out.length === 0 && (spec.notes ?? []).some((note) => note.includes("미확인"))) {
    return null;
  }
  return out;
}
