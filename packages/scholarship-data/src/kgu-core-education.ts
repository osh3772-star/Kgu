import type { CourseItem } from "./kgu-graduation.ts";

/**
 * 핵심교양 6개 영역의 과목. 경기대 2025학년도 교육과정 책자 24~29쪽 표를 사람이 옮긴 목록이다(2026-12-23 받음, docs/sources.md 12절).
 *
 * - 6개 영역은 2023학번 교양 안내부터 쓴다. 2022학번(BARUN 5개 영역)에는 이 표를 대지 않는다.
 * - TODO(확인 필요): 과학기술·심미 영역은 받은 목록에 과목코드가 없고 책자와 다른 흔적이 있어 null로 둔다.
 *   학제적 융합 영역은 받은 목록에 20과목이라 적혀 있지만 이름은 19개다. 책자 쪽을 확인하면 채운다.
 */
export type CoreArea = {
  readonly id: "human" | "society" | "history" | "science" | "aesthetic" | "fusion";
  readonly name: string;
  /** 확인한 과목. null=아직 확인하지 못함(지어내지 않는다) */
  readonly courses: readonly CourseItem[] | null;
};

export const KGU_CORE_BASIS = "2025학년도 교육과정 책자";

/** 한 줄에 "과목코드 이름"을 적은 표. 모두 3학점이다. */
function table(rows: string): CourseItem[] {
  return rows
    .trim()
    .split("\n")
    .map((row) => row.trim())
    .map((row) => ({ code: row.slice(0, 5), name: row.slice(6), credits: 3 }));
}

export const KGU_CORE_AREAS: readonly CoreArea[] = [
  {
    id: "human",
    name: "인간의 본성과 공동체의 가치",
    courses: table(`
      AS477 문학으로떠나는한국사회
      AS978 삶과철학
      AT006 이슈로만나는공동체
      AS202 인간발달과자기이해
      AS044 인간심리의이해
      AS269 현대사회와심리학
      AT016 동서양철학고전읽기
      AS323 마음과뇌
      AS476 미래공동체와시민교육
      AT017 에피소드로읽는서양철학의인물과사상
      AS992 청년기갈등과자기이해
      AT018 가족의삶
      AT019 공동선을찾아서
      AT020 법정드라마속정의탐구
      AT021 인간관계의심리학
      AS909 정의란무엇인가
      AT023 공동체의윤리와개인
      AT024 자기계발과인지심리학
    `),
  },
  {
    id: "society",
    name: "사회와 정치·경제적 현실",
    courses: table(`
      AT025 소셜리빙랩과지역혁신
      AS408 소셜미디어와디지털시민성
      AT026 Introduction to Globalization
      AS407 경제학이해하기
      AS018 표절과저작권
      AS060 현대사회와법치
      AT027 현대한국사회의문제와이해
      AS449 양성평등과성차
      AT028 4차산업시대의관광
      AT029 리더십과커뮤니케이션
      AT030 사회계층과불평등
      AT031 생활속의국제법읽기
      AT032 생활속의적응심리
      AT033 웰빙과사회
      AT034 인구와사회발전
      AT035 정치경제적소통을위한심리학
      AT036 현대인의세금생활
      AT014 디지털전환시대의사회안전
      AS406 세계경제로의여행
      AT015 삶과노동인권
    `),
  },
  {
    id: "history",
    name: "역사와 다원적 세계",
    courses: table(`
      AS421 명지와문화콘텐츠읽기
      AS416 상호문화사회의이해
      AS298 서유럽사회와문화
      AS673 세계화와국제관계
      AS411 역사속의재판
      AS024 역사와문화유산
      AT037 한국문화와타문화의이해
      AT038 21세기프랑스문화콘텐츠
      AT039 디지털콘텐츠로만나는세계의교육
      AS427 러시아문화의풍경
      AT040 산업사회와노동인권의이해
      AS423 세상과소통하는언어와문화
      AT041 스토리텔링을통한프랑스문화와예술
      AS425 유럽과독일문화
      AS213 지도로읽는역사
      AS429 한류와세계문화
      AT042 한문으로만나는동아시아
      AT043 경기지역의전쟁과평화의역사
      AT044 다양성속의일본문화
      AS470 다중매체로상상하는동아시아공동체
      AS481 수원의역사와문화
    `).concat({ code: "AT107", name: "유라시아공동체의이해", credits: 2 }),
  },
  {
    id: "science",
    name: "과학기술과 현대문명",
    courses: null,
  },
  {
    id: "aesthetic",
    name: "심미적 공감과 삶의 토대",
    courses: null,
  },
  {
    id: "fusion",
    name: "학제적 융합과 분석·추론",
    courses: table(`
      AT068 AI시대의논리이야기
      AS441 게임이론과성공적인의사결정
      AS442 경제·사회지표의이해와활용
      AS446 데이터와통계
      AS513 공적말하기연습
      AT013 사회서비스를위한데이터분석
      AS921 수학의산책
      AT010 안전의이해
      AT069 예술과소프트웨어
      AS440 인공지능을위한기초수학
      AS300 스포츠미디어리터러시
      AT070 데이터시각화의이해
      AT071 청년의경제·금융이해와건전한자산관리
      AS412 빅히스토리문명사
      AT004 소통을위한통계
      AS507 문학지리학
      AT104 셰익스피어와법
      AT105 기후위기와문학예술
      AT106 좋은삶을위한배움과뇌과학
    `),
  },
];
