import type {
  LanguageGradeRow,
  LanguageGroup,
  LanguageList,
  LanguageScores,
  LanguageTable,
  LetterGrade,
} from "./schema.ts";
import { languageListSource } from "./sources.ts";

const AMOUNT = { A: 600_000, B: 400_000, C: 200_000 } as const;

/**
 * 표의 한 줄(16칸)을 열 이름에 붙인다. 순서는 표 머리글 순서다.
 * TOEIC, TEPS, NEW TEPS, TOEFL(IBT), TOEIC SPEAKING(2022.06.04. 시험 이전),
 * TOEIC SPEAKING(2022.06.04. 시험 이후), OPIC, JPT, JLPT, HSK, TSC, DELF, TORFL,
 * ZD/GOETHE-ZERTIFIKAT(B1이상), Test-DaF, 한자(국가공인).
 * "/"는 해당 등급 없음이라 null로 바꾸고, 그 쪽에 없는 열은 null로 넘긴다.
 */
type Cell = string | null;
type Line = readonly [
  Cell, Cell, Cell, Cell, Cell, Cell, Cell, Cell,
  Cell, Cell, Cell, Cell, Cell, Cell, Cell, Cell,
];

function cell(value: Cell): string | null {
  return value === null || value === "/" ? null : value;
}

function scores(line: Line): LanguageScores {
  const [
    toeic, teps, newTeps, toefl, tosBefore, tosAfter, opic, jpt,
    jlpt, hsk, tsc, delf, torfl, zd, testDaf, hanja,
  ] = line;
  return {
    toeic: cell(toeic),
    teps: cell(teps),
    new_teps: cell(newTeps),
    toefl_ibt: cell(toefl),
    toeic_speaking_before_2022_06_04: cell(tosBefore),
    toeic_speaking_after_2022_06_04: cell(tosAfter),
    opic: cell(opic),
    jpt: cell(jpt),
    jlpt: cell(jlpt),
    hsk: cell(hsk),
    tsc: cell(tsc),
    delf: cell(delf),
    torfl: cell(torfl),
    zd_goethe: cell(zd),
    test_daf: cell(testDaf),
    hanja: cell(hanja),
  };
}

function row(grade: LetterGrade, line: Line, check?: string): LanguageGradeRow {
  return {
    grade,
    amount_krw: AMOUNT[grade],
    scores: scores(line),
    needs_check: check !== undefined,
    check_reason: check ?? null,
  };
}

function group(
  number: number | null,
  departments: string[],
  rows: [LanguageGradeRow, LanguageGradeRow, LanguageGradeRow],
): LanguageGroup {
  return { group: number, departments, rows };
}

// ── 1쪽: ~2017학번 (Test-DaF 열 없음, 그룹 번호 없음) ─────────────────────────

const JLPT_P1_NOTE =
  "JLPT 칸은 '1급' 한 칸 안에 점수 두 줄이 적혀 있어 두 줄을 ' / '로 이어 옮겼다.";

const page1: LanguageTable = {
  cohort_label: "~2017학번",
  admission_year_from: null,
  admission_year_to: 2017,
  page: 1,
  title: "미래잡끼 장학금 어학분야 지급 목록표 (~2017학번)",
  has_test_daf_column: false,
  groups: [
    group(null, ["인문대학 중 관련어문 계열학과 1)", "2012학번이후 국제대학, 국제학부 2)", "관광계열학과"], [
      row("A", ["950", "904", "528", "114", "190", "AH", "AL", "950", "1급 350점~ / 155점~", "6급", "Lv.8~10", "C1", "1급", "320점~", null, "/"], JLPT_P1_NOTE),
      row("B", ["900", "832", "473", "107", "180", "AM", "IH", "900", "1급 320점~ / 145점~", "5급", "Lv.6~7", "B2", "/", "280점~", null, "/"], JLPT_P1_NOTE),
      row("C", ["850", "760", "426", "100", "170", "AL", "IM3", "850", "1급 300점~ / 135점~", "/", "/", "B1", "/", "240점~", null, "1급"], JLPT_P1_NOTE),
    ]),
    group(null, ["인문/사회/경상"], [
      row("A", ["950", "832", "473", "107", "190", "AM", "AL", "900", "1급(2010.01.29) N1", "6급", "Lv.8~10", "B2", "1급", "280점~", null, "/"]),
      row("B", ["850", "760", "426", "94", "170", "AL", "IH", "800", "2급(2010.01.29) N2", "5급", "Lv.6~7", "B1", "/", "240점~", null, "/"]),
      row("C", ["750", "692", "381", "82", "160", "IH", "IM3", "700", "/", "4급", "Lv.3~5", "A2", "/", "/", null, "1급"]),
    ]),
    group(null, ["이공/예체능"], [
      row("A", ["900", "760", "426", "100", "180", "AM", "IH", "850", "1급(2010.01.29) N1", "6급", "Lv.8~10", "B1", "1급", "280점~", null, "/"]),
      row("B", ["800", "692", "381", "87", "160", "AL", "IM3", "750", "2급(2010.01.29) N2", "5급", "Lv.6~7", "A2", "/", "240점~", null, "/"]),
      row("C", ["700", "631", "343", "73", "140", "IM3", "M2", "650", "/", "4급", "Lv.3~5", "/", "/", "/", null, "1급"],
        "OPIC 칸이 PDF에 'M2'로 적혀 있다. 다른 쪽은 같은 자리가 'IM2'라 오타로 보이지만 고치지 않았다."),
    ]),
  ],
  notes: [
    "* 2010.10.01.이후/ 본교 학적 취득 이후 활동분, 유효기간 내 성적만 신청 가능",
    "1) 영어 Ⅰ,Ⅱ: 영어영문학과 / 일어: 일어일문학과 / 중국어: 중어중문학과 / 불어: 프랑스어문학과 / 러시아어: 러시아어문학과 / 독일어: 독어독문학과",
    "2) 국제계열은 영어 Ⅰ,Ⅱ에 한해 해당등급을 적용하고, 이외 분야는 경상계열 기준을 적용함",
  ],
};

// ── 2~8쪽: 2018학번 이후. 점수 칸은 8쪽 모두 같고 계열과 각주만 다르다. ────────

const LINES_2018_PLUS: Record<1 | 2 | 3, [Line, Line, Line]> = {
  1: [
    ["950", "904", "528", "114", "190", "AH", "AL", "950", "N1 160점~", "6급", "Lv.8~10", "C2 ~ C1", "4급 ~ 1급", "B1 320점~ / B2 이상 합격", "등급3~", "/"],
    ["900", "832", "473", "107", "180", "AM", "IH", "900", "N1 140점~", "5급", "Lv.6~7", "B2", "/", "B1 280점~", "/", "/"],
    ["850", "760", "426", "100", "170", "AL", "IM3", "850", "N1 120점~", "/", "/", "B1", "/", "B1 240점~", "/", "1급"],
  ],
  2: [
    ["900", "760", "426", "100", "180", "AM", "IH", "900", "N1", "6급", "Lv.8~10", "C2 ~ B1", "4급 ~ 1급", "B1 320점~ / B2 이상 합격", "등급3~", "/"],
    ["800", "692", "381", "87", "160", "AL", "IM3", "800", "N2", "5급", "Lv.6~7", "A2", "/", "B1 280점~", "/", "/"],
    ["700", "631", "343", "73", "140", "IM3", "IM2", "700", "/", "4급", "Lv.3~5", "/", "/", "B1 240점~", "/", "1급"],
  ],
  3: [
    ["950", "832", "473", "107", "190", "AM", "AL", "850", "N1", "6급", "Lv.8~10", "C2 ~ B2", "4급 ~ 1급", "B1 320점~ / B2 이상 합격", "등급3~", "/"],
    ["850", "760", "426", "94", "170", "AL", "IH", "750", "N2", "5급", "Lv.6~7", "B1", "/", "B1 280점~", "/", "/"],
    ["750", "692", "381", "82", "160", "IH", "IM3", "650", "/", "4급", "Lv.3~5", "A2", "/", "B1 240점~", "/", "1급"],
  ],
};

function rows2018Plus(n: 1 | 2 | 3): [LanguageGradeRow, LanguageGradeRow, LanguageGradeRow] {
  const [a, b, c] = LINES_2018_PLUS[n];
  return [row("A", a), row("B", b), row("C", c)];
}

const ACTIVITY_NOTE = "* 본교 학적 취득 이후 활동분, 유효기간 내 성적만 신청 가능";

function table2018Plus(
  page: number,
  cohortLabel: string,
  from: number,
  to: number,
  departments: [string[], string[], string[]],
  notes: string[],
): LanguageTable {
  return {
    cohort_label: cohortLabel,
    admission_year_from: from,
    admission_year_to: to,
    page,
    title: `미래잡끼 장학금 어학분야 지급 목록표 (${cohortLabel})`,
    has_test_daf_column: true,
    groups: [
      group(1, departments[0], rows2018Plus(1)),
      group(2, departments[1], rows2018Plus(2)),
      group(3, departments[2], rows2018Plus(3)),
    ],
    notes: [ACTIVITY_NOTE, ...notes],
  };
}

const DEPTS_2018_2022: [string[], string[], string[]] = [
  ["인문대학 中 관련어문계열 1)", "사회과학대학 中 국제계열 2)", "관광문화대학 中 관광계열 3)"],
  ["예술체육대학 4)", "관광문화대학 中 예체능계열 5)", "융합과학대학", "창의공과대학"],
  ["인문대학 中 관련어문계열을 제외한 학과", "사회과학대학 中 국제계열을 제외한 학부", "소프트웨어 경영대학"],
];

const NOTES_2018_2021 = [
  "1) 분야별 관련어문계열은 다음과 같음 : 영어 I,II-영어영문학과/일어-일어일문전공/중국어-중어중문전공/불어-프랑스어문학과/러시아어-러시아어문전공/독일어-독어독문전공. ex) 영어영문학과 재학생은 영어 I,II의 취득성적분에 대하여는 1그룹의 점수를 적용하나, 그 외 외국어 취득성적분에 대해서는 3그룹의 점수를 적용함",
  "2) 사회과학대학 국제계열은 다음과 같음: 공공인재학부 국제학전공 / 국제계열은 영어 I,II에 한해 해당등급을 적용하고 그 외 외국어 취득성적분에 대해서는 3그룹의 점수를 적용함",
  "3) 관광문화대학 관광계열은 다음과 같음: 관광학부(관광경영전공, 관광개발전공, 호텔경영전공, 외식·조리전공, 관광이벤트전공)",
  "4) 예술체육대학은 다음과 같음 : 입체조형학과, 디자인비즈학부, Fine Arts학부, 스포츠과학부, 체육학과, 시큐리티매니지먼트 학과",
  "5) 관광문화대학 예체능계열은 다음과 같음 : 연기학과, 애니메이션학과, 미디어영상학과, 실용음악학과",
];

const NOTES_2022 = [
  "1) 분야별 관련어문계열은 다음과 같음: 영어 I, II - 영어영문학과 / 일어 - 일어일문전공 / 중국어 - 중어중문전공 / 불어 - 프랑스어문전공 / 러시아어 - 러시아어문전공 / 독일어 - 독어독문전공",
  "2) 사회과학대학 국제계열은 다음과 같음: 공공인재학부 국제학 전공 / 국제계열은 영어 I,II에 한해 해당등급을 적용하고 그 외 외국어 취득성적분에 대해서는 3그룹의 점수를 적용함",
  "3) 관광문화대학 관광계열은 다음과 같음: 관광개발경영학과, 관광문화콘텐츠학과, 호텔외식경영학부(호텔경영전공, 외식·조리 전공)",
  "4) 예술체육대학은 다음과 같음: 입체조형학과, 디자인비즈학부, Fine Arts학부, 체육학과, 시큐리티매니지먼트학과, 스포츠과학부",
  "5) 관광문화대학 예체능계열은 다음과 같음: 연기학과, 애니메이션학과, 미디어영상학과, 실용음악학과",
];

const NOTE_LANG_2023_PLUS =
  "1) 분야별 관련어문계열은 다음과 같음: 영어 I, 영어 II - 영어영문학과, 일어 - 일어일문전공, 중국어 - 중어중문전공, 불어 - 프랑스어문전공, 러시아어 - 러시아어문전공, 독일어 - 독어독문전공";
const NOTE_TOURISM_2023_PLUS =
  "관광문화대학 관광계열은 다음과 같음: 관광개발경영학과, 관광문화콘텐츠학과, 호텔외식경영학부(호텔경영전공, 외식·조리 전공)";
const NOTE_ARTS_2023_PLUS =
  "관광문화대학 예체능계열은 다음과 같음: 연기학과, 애니메이션 학과, 미디어영상학과, 실용음악학과";

const page6: LanguageTable = table2018Plus(
  6,
  "2023학번",
  2023,
  2023,
  [
    ["인문대학 中 관련어문계열 1)", "사회과학대학 中 국제계열 2)", "관광문화대학 中 관광계열 3)"],
    ["예술체육대학", "융합과학대학", "창의공과대학", "관광문화대학 中 예체능계열"],
    ["인문대학 中 관련어문계열을 제외한 학과", "사회과학대학 中 국제계열을 제외한 학과 및 학부", "소프트웨어경영대학"],
  ],
  [
    NOTE_LANG_2023_PLUS,
    "2) 사회과학대학 국제계열은 다음과 같음: 공공인재학부 국제학 전공 - 국제계열은 영어 I,II에 한하여 해당등급을 적용하고, 그 외 외국어 취득성적분에 대해서는 3그룹의 점수를 적용함",
    `3) ${NOTE_TOURISM_2023_PLUS}`,
    `4) ${NOTE_ARTS_2023_PLUS}`,
  ],
);

const DEPTS_2024: [string[], string[], string[]] = [
  ["인문대학 中 관련어문계열 1)", "관광문화대학 中 관광계열 2)"],
  ["예술체육대학", "융합과학대학", "창의공과대학", "관광문화대학 中 예체능계열 3)"],
  ["인문대학 中 관련어문계열을 제외한 학과", "사회과학대학", "소프트웨어경영대학"],
];
const NOTES_2024 = [
  NOTE_LANG_2023_PLUS,
  `2) ${NOTE_TOURISM_2023_PLUS}`,
  `3) ${NOTE_ARTS_2023_PLUS}`,
];

export const miraeJobkkiLanguage: LanguageList = {
  title: "2026학년도 2학기 미래잡끼 장학금 어학분야 지급 목록표",
  source: languageListSource,
  amount_krw: AMOUNT,
  tables: [
    page1,
    table2018Plus(2, "2018~2019학번", 2018, 2019, DEPTS_2018_2022, NOTES_2018_2021),
    table2018Plus(3, "2020학번", 2020, 2020, DEPTS_2018_2022, NOTES_2018_2021),
    table2018Plus(4, "2021학번", 2021, 2021, DEPTS_2018_2022, NOTES_2018_2021),
    table2018Plus(5, "2022학번", 2022, 2022, DEPTS_2018_2022, NOTES_2022),
    page6,
    table2018Plus(7, "2024학번", 2024, 2024, DEPTS_2024, NOTES_2024),
    table2018Plus(
      8,
      "2025학번",
      2025,
      2025,
      [DEPTS_2024[0], DEPTS_2024[1], [...DEPTS_2024[2], "자유전공학부"]],
      [
        ...NOTES_2024,
        "4) 자유전공학부: 입학 시 모집단위가 '자유전공학부(수원)', '자유전공학부(서울)'인 경우만 해당함 ('단과대학(통합)'으로 선발된 학생은 각 학부(단과대학) 기준에 따름)",
      ],
    ),
  ],
};

/** 입학년도에 맞는 어학 표. 표가 없는 학번(예: 2026학번)은 undefined. */
export function findLanguageTable(admissionYear: number): LanguageTable | undefined {
  return miraeJobkkiLanguage.tables.find(
    (table) =>
      (table.admission_year_from === null || admissionYear >= table.admission_year_from) &&
      admissionYear <= table.admission_year_to,
  );
}
