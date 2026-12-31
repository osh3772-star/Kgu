/**
 * 경기대학교 공식 단과대학·학부·학과(전공) 정적 카탈로그.
 *
 * 출처(2026-12-20 직접 확인):
 * - 대학ㆍ조직: https://www.kyonggi.ac.kr/www/contents.do?key=5157
 * - 2026 교육과정 구성: https://www.kyonggi.ac.kr/www/contents.do?key=7773
 * - 미래잡끼 어학 지급 목록표: packages/scholarship-data/src/mirae-jobkki-language.ts
 *
 * 단과대학(college)과 장학 판정용 계열(field)을 분리해 관리한다.
 * 예: 경영학부 → college "소프트웨어경영대학", field "인문·사회", langGroup "3"
 *     AI컴퓨터공학부 → college "소프트웨어경영대학", field "이공·자연", langGroup "3"
 *
 * 통합선발 학부처럼 계열이 확정되지 않은 항목은 field를 ""로 둔다(추측 금지).
 */

export const KGU_DEPARTMENTS_SOURCE_URL = "https://www.kyonggi.ac.kr/www/contents.do?key=5157";
export const KGU_DEPARTMENTS_CHECKED_AT = "2026-12-20";

export type KguAcademicField = "인문·사회" | "이공·자연" | "예체능" | "교육" | "기타" | "";
export type KguCampus = "수원" | "서울";
export type KguLangGroup = "1" | "2" | "3";

export type KguDepartment = {
  readonly name: string;
  readonly college: string;
  readonly school?: string;
  readonly field: KguAcademicField;
  readonly campus: KguCampus | null;
  readonly langGroup: KguLangGroup;
  readonly langGroupNote?: string;
  readonly aliases?: readonly string[];
};

const LANG_NOTE_RELATED = "전공 어학 시험은 1그룹, 그 외 외국어는 3그룹 기준이에요";

export const KGU_DEPARTMENTS: readonly KguDepartment[] = [
  // ── 소프트웨어경영대학 (수원, 어학 3그룹) ───────────────────────────────────
  {
    name: "소프트웨어경영학부",
    college: "소프트웨어경영대학",
    field: "",
    campus: "수원",
    langGroup: "3",
  },
  {
    name: "경영학부",
    college: "소프트웨어경영대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["경영학과", "경영정보학과"],
  },
  {
    name: "경영학전공",
    college: "소프트웨어경영대학",
    school: "경영학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["경영학부 경영학전공"],
  },
  {
    name: "회계세무학전공",
    college: "소프트웨어경영대학",
    school: "경영학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["회계세무학과", "경영학부 회계세무학전공"],
  },
  {
    name: "산업경영공학과",
    college: "소프트웨어경영대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "3",
    aliases: ["산업경영공학전공", "산업경영정보공학과", "산업시스템공학전공", "산업시스템공학과"],
  },
  {
    name: "AI컴퓨터공학부",
    college: "소프트웨어경영대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "3",
    aliases: ["컴퓨터공학부", "컴퓨터과학과", "AI컴퓨터공학과"],
  },
  {
    name: "컴퓨터공학전공",
    college: "소프트웨어경영대학",
    school: "AI컴퓨터공학부",
    field: "이공·자연",
    campus: "수원",
    langGroup: "3",
    aliases: ["컴퓨터공학과", "AI컴퓨터공학부 컴퓨터공학전공"],
  },
  {
    name: "인공지능전공",
    college: "소프트웨어경영대학",
    school: "AI컴퓨터공학부",
    field: "이공·자연",
    campus: "수원",
    langGroup: "3",
    aliases: ["인공지능학과", "AI컴퓨터공학부 인공지능전공"],
  },
  {
    name: "SW안전보안전공",
    college: "소프트웨어경영대학",
    school: "AI컴퓨터공학부",
    field: "이공·자연",
    campus: "수원",
    langGroup: "3",
    aliases: ["소프트웨어안전보안전공", "AI컴퓨터공학부 SW안전보안전공"],
  },
  {
    name: "모빌리티SW전공",
    college: "소프트웨어경영대학",
    school: "AI컴퓨터공학부",
    field: "이공·자연",
    campus: "수원",
    langGroup: "3",
    aliases: ["모바일로봇SW전공", "AI컴퓨터공학부 모빌리티SW전공"],
  },

  // ── 인문대학 (수원) ─────────────────────────────────────────────────────────
  {
    name: "인문학부",
    college: "인문대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
  },
  {
    name: "국어국문학과",
    college: "인문대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["국어국문전공"],
  },
  {
    name: "영어영문학과",
    college: "인문대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "1",
    langGroupNote: "영어 시험은 1그룹, 그 외 외국어는 3그룹 기준이에요",
    aliases: ["영어영문전공"],
  },
  {
    name: "사학과",
    college: "인문대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["사학전공"],
  },
  {
    name: "문헌정보학과",
    college: "인문대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["문헌정보전공"],
  },
  {
    name: "문예창작학과",
    college: "인문대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["문예창작전공"],
  },
  {
    name: "유아교육과",
    college: "인문대학",
    field: "교육",
    campus: "수원",
    langGroup: "3",
    aliases: ["유아교육전공"],
  },
  {
    name: "글로벌어문학부",
    college: "인문대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "1",
    langGroupNote: LANG_NOTE_RELATED,
  },
  {
    name: "독어독문전공",
    college: "인문대학",
    school: "글로벌어문학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "1",
    langGroupNote: "독일어 시험은 1그룹, 그 외 외국어는 3그룹 기준이에요",
    aliases: ["독어독문학과", "글로벌어문학부 독어독문전공", "독어독문학전공", "글로벌어문학부 독어독문학전공"],
  },
  {
    name: "프랑스어문전공",
    college: "인문대학",
    school: "글로벌어문학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "1",
    langGroupNote: "프랑스어 시험은 1그룹, 그 외 외국어는 3그룹 기준이에요",
    aliases: ["프랑스어문학과", "불어불문학과", "글로벌어문학부 프랑스어문전공", "프랑스어문학전공", "글로벌어문학부 프랑스어문학전공"],
  },
  {
    name: "일어일문전공",
    college: "인문대학",
    school: "글로벌어문학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "1",
    langGroupNote: "일본어 시험은 1그룹, 그 외 외국어는 3그룹 기준이에요",
    aliases: ["일어일문학과", "글로벌어문학부 일어일문전공", "일어일문학전공", "글로벌어문학부 일어일문학전공"],
  },
  {
    name: "중어중문전공",
    college: "인문대학",
    school: "글로벌어문학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "1",
    langGroupNote: "중국어 시험은 1그룹, 그 외 외국어는 3그룹 기준이에요",
    aliases: ["중어중문학과", "글로벌어문학부 중어중문전공", "중어중문학전공", "글로벌어문학부 중어중문학전공"],
  },
  {
    name: "러시아어문전공",
    college: "인문대학",
    school: "글로벌어문학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "1",
    langGroupNote: "러시아어 시험은 1그룹, 그 외 외국어는 3그룹 기준이에요",
    aliases: ["러시아어문학과", "글로벌어문학부 러시아어문전공", "러시아어문학전공", "글로벌어문학부 러시아어문학전공"],
  },

  // ── 사회과학대학 (수원, 인문·사회, 어학 3그룹) ─────────────────────────────
  {
    name: "사회과학부",
    college: "사회과학대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
  },
  {
    name: "법학과",
    college: "사회과학대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["법학전공"],
  },
  {
    name: "무역학과",
    college: "사회과학대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["무역학전공"],
  },
  {
    name: "공공안전학부",
    college: "사회과학대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
  },
  {
    name: "범죄교정심리학전공",
    college: "사회과학대학",
    school: "공공안전학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["범죄교정심리학과", "교정보호학과", "공공안전학부 범죄교정심리학전공"],
  },
  {
    name: "경찰행정학전공",
    college: "사회과학대학",
    school: "공공안전학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["경찰행정학과", "공공안전학부 경찰행정학전공"],
  },
  {
    name: "휴먼서비스학부",
    college: "사회과학대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["사회복지·청소년학과"],
  },
  {
    name: "사회복지학전공",
    college: "사회과학대학",
    school: "휴먼서비스학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["사회복지학과", "휴먼서비스학부 사회복지학전공"],
  },
  {
    name: "청소년학전공",
    college: "사회과학대학",
    school: "휴먼서비스학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["청소년학과", "휴먼서비스학부 청소년학전공"],
  },
  {
    name: "공공인재학부",
    college: "사회과학대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
  },
  {
    name: "행정학전공",
    college: "사회과학대학",
    school: "공공인재학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["행정학과", "공공인재학부 행정학전공"],
  },
  {
    name: "정치외교학전공",
    college: "사회과학대학",
    school: "공공인재학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["정치외교학과", "공공인재학부 정치외교학전공"],
  },
  {
    name: "국제학전공",
    college: "사회과학대학",
    school: "공공인재학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    langGroupNote: "2023학번 이전 국제계열은 영어 시험 1그룹, 그 외 외국어·2024학번 이후는 3그룹 기준이에요",
    aliases: ["국제산업정보학과", "공공인재학부 국제학전공"],
  },
  {
    name: "경제학부",
    college: "사회과학대학",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
  },
  {
    name: "경제학전공",
    college: "사회과학대학",
    school: "경제학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["경제학과", "경제학부 경제학전공"],
  },
  {
    name: "응용통계학전공",
    college: "사회과학대학",
    school: "경제학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["응용통계학과", "경제학부 응용통계학전공"],
  },
  {
    name: "지식재산학전공",
    college: "사회과학대학",
    school: "경제학부",
    field: "인문·사회",
    campus: "수원",
    langGroup: "3",
    aliases: ["지식재산학과", "경제학부 지식재산학전공"],
  },

  // ── 융합과학대학 (수원, 이공·자연, 어학 2그룹) ─────────────────────────────
  {
    name: "융합과학부",
    college: "융합과학대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
  },
  {
    name: "수학과",
    college: "융합과학대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["수학전공"],
  },
  {
    name: "화학과",
    college: "융합과학대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["화학전공"],
  },
  {
    name: "바이오융합학부",
    college: "융합과학대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
  },
  {
    name: "생명과학전공",
    college: "융합과학대학",
    school: "바이오융합학부",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["생명과학과", "바이오융합학부 생명과학전공"],
  },
  {
    name: "식품생물공학전공",
    college: "융합과학대학",
    school: "바이오융합학부",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["식품생물공학과", "바이오융합학부 식품생물공학전공"],
  },

  // ── 창의공과대학 (수원, 이공·자연, 어학 2그룹) ─────────────────────────────
  {
    name: "창의공학부",
    college: "창의공과대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
  },
  {
    name: "건축학과",
    college: "창의공과대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["건축학전공", "건축학과(5년제)"],
  },
  {
    name: "사회에너지시스템공학과",
    college: "창의공과대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["토목공학과", "환경에너지공학과", "환경에너지시스템공학과", "토목공학전공", "건설시스템공학전공", "환경에너지공학전공"],
  },
  {
    name: "기계시스템공학과",
    college: "창의공과대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["기계시스템공학전공", "기계시스템공학부", "기계공학전공", "지능형로봇전공"],
  },
  {
    name: "전자공학부",
    college: "창의공과대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["전자공학과", "전자물리학과", "전자공학부(학부졸업자)"],
  },
  {
    name: "나노·반도체전공",
    college: "창의공과대학",
    school: "전자공학부",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["나노공학과", "전자공학부 나노·반도체전공"],
  },
  {
    name: "정보통신시스템전공",
    college: "창의공과대학",
    school: "전자공학부",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["정보통신공학과", "전자공학부 정보통신시스템전공"],
  },
  {
    name: "로봇공학전공",
    college: "창의공과대학",
    school: "전자공학부",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["전자공학부 로봇공학전공"],
  },
  {
    name: "신소재화학공학부",
    college: "창의공과대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["화공·에너지시스템공학부"],
  },
  {
    name: "신소재공학전공",
    college: "창의공과대학",
    school: "신소재화학공학부",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["신소재공학과", "신소재화학공학부 신소재공학전공"],
  },
  {
    name: "화학공학전공",
    college: "창의공과대학",
    school: "신소재화학공학부",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["화학공학과", "신소재화학공학부 화학공학전공"],
  },
  {
    name: "스마트시티공학부",
    college: "창의공과대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
  },
  {
    name: "건축공학전공",
    college: "창의공과대학",
    school: "스마트시티공학부",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["건축공학과", "스마트시티공학부 건축공학전공"],
  },
  {
    name: "도시·교통공학전공",
    college: "창의공과대학",
    school: "스마트시티공학부",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["도시교통공학과", "스마트시티공학부 도시·교통공학전공"],
  },
  {
    name: "건축안전공학과(계약학과)",
    college: "창의공과대학",
    field: "이공·자연",
    campus: "수원",
    langGroup: "2",
    aliases: ["건축안전공학과"],
  },

  // ── 예술체육대학 (수원, 예체능, 어학 2그룹) ─────────────────────────────────
  {
    name: "입체조형학과",
    college: "예술체육대학",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
  },
  {
    name: "체육학과",
    college: "예술체육대학",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
  },
  {
    name: "경호보안학과",
    college: "예술체육대학",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
    aliases: ["시큐리티매니지먼트학과", "시큐리티매니지먼트전공"],
  },
  {
    name: "디자인비즈학부",
    college: "예술체육대학",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
    aliases: ["디자인학부"],
  },
  {
    name: "시각정보디자인전공",
    college: "예술체육대학",
    school: "디자인비즈학부",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
    aliases: ["시각정보디자인학과", "디자인비즈학부 시각정보디자인전공", "디자인학부 시각정보디자인전공"],
  },
  {
    name: "산업디자인전공",
    college: "예술체육대학",
    school: "디자인비즈학부",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
    aliases: ["산업디자인학과", "디자인비즈학부 산업디자인전공", "디자인학부 산업디자인전공"],
  },
  {
    name: "리빙·주얼리디자인전공",
    college: "예술체육대학",
    school: "디자인비즈학부",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
    aliases: [
      "장신구·금속디자인전공",
      "장신구금속디자인학과",
      "디자인비즈학부 리빙·주얼리디자인전공",
      "디자인학부 리빙·주얼리디자인전공",
    ],
  },
  {
    name: "Fine Arts학부",
    college: "예술체육대학",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
    aliases: ["파인아츠학부"],
  },
  {
    name: "한국화전공",
    college: "예술체육대학",
    school: "Fine Arts학부",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
    aliases: ["한국화학과", "한국화·서예학과"],
  },
  {
    name: "서양화전공",
    college: "예술체육대학",
    school: "Fine Arts학부",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
    aliases: ["서양화학과", "서양화·미술경영학과"],
  },
  {
    name: "미술경영전공",
    college: "예술체육대학",
    school: "Fine Arts학부",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
    aliases: ["미술경영학과"],
  },
  {
    name: "서예전공",
    college: "예술체육대학",
    school: "Fine Arts학부",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
    aliases: ["서예문자예술학과", "서예학과"],
  },
  {
    name: "스포츠과학부",
    college: "예술체육대학",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
  },
  {
    name: "스포츠건강과학전공",
    college: "예술체육대학",
    school: "스포츠과학부",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
    aliases: ["스포츠건강과학과", "스포츠과학부 스포츠건강과학전공"],
  },
  {
    name: "스포츠레저산업전공",
    college: "예술체육대학",
    school: "스포츠과학부",
    field: "예체능",
    campus: "수원",
    langGroup: "2",
    aliases: ["스포츠레저산업학과", "스포츠과학부 스포츠레저산업전공"],
  },

  // ── 관광문화대학 (서울) ─────────────────────────────────────────────────────
  {
    name: "관광개발경영학과",
    college: "관광문화대학",
    field: "인문·사회",
    campus: "서울",
    langGroup: "1",
    aliases: ["관광경영학과", "관광개발학과", "관광학부", "관광이벤트학과"],
  },
  {
    name: "관광문화콘텐츠학과",
    college: "관광문화대학",
    field: "인문·사회",
    campus: "서울",
    langGroup: "1",
  },
  {
    name: "호텔외식경영학부",
    college: "관광문화대학",
    field: "인문·사회",
    campus: "서울",
    langGroup: "1",
  },
  {
    name: "호텔경영전공",
    college: "관광문화대학",
    school: "호텔외식경영학부",
    field: "인문·사회",
    campus: "서울",
    langGroup: "1",
    aliases: ["호텔경영학과", "호텔외식경영학부 호텔경영전공"],
  },
  {
    name: "외식·조리전공",
    college: "관광문화대학",
    school: "호텔외식경영학부",
    field: "인문·사회",
    campus: "서울",
    langGroup: "1",
    aliases: ["외식조리학과", "호텔외식경영학부 외식·조리전공"],
  },
  {
    name: "외식조리·관광서비스학과",
    college: "관광문화대학",
    field: "인문·사회",
    campus: "서울",
    langGroup: "1",
  },
  {
    name: "미디어영상학과",
    college: "관광문화대학",
    field: "예체능",
    campus: "서울",
    langGroup: "2",
  },
  {
    name: "실용음악학과",
    college: "관광문화대학",
    field: "예체능",
    campus: "서울",
    langGroup: "2",
  },
  {
    name: "연기학과",
    college: "관광문화대학",
    field: "예체능",
    campus: "서울",
    langGroup: "2",
  },
  {
    name: "애니메이션학과",
    college: "관광문화대학",
    field: "예체능",
    campus: "서울",
    langGroup: "2",
    aliases: ["애니메이션영상학과"],
  },

  // ── 자유전공학부 (통합선발) ─────────────────────────────────────────────────
  {
    name: "자유전공학부(수원)",
    college: "자유교양대학",
    field: "",
    campus: "수원",
    langGroup: "3",
  },
  {
    name: "자유전공학부(서울)",
    college: "관광문화대학",
    field: "",
    campus: "서울",
    langGroup: "3",
  },
  {
    name: "자유전공학부",
    college: "자유전공학부",
    field: "",
    campus: null,
    langGroup: "3",
  },
];

/** 비교용 정규화 키: 공백·가운뎃점·마침표 제거 후 소문자화. */
export function normalizeDeptKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s·‧ㆍ.]+/g, "");
}

const DEPT_BY_KEY = new Map<string, KguDepartment>();
for (const dept of KGU_DEPARTMENTS) {
  DEPT_BY_KEY.set(normalizeDeptKey(dept.name), dept);
  for (const alias of dept.aliases ?? []) {
    DEPT_BY_KEY.set(normalizeDeptKey(alias), dept);
  }
}

/** 학과·전공명(구 학과명 별칭 포함)이 경기대 목록에 정확히 있으면 돌려준다. */
export function findKguDepartment(major: string): KguDepartment | null {
  const key = normalizeDeptKey(major);
  return key ? (DEPT_BY_KEY.get(key) ?? null) : null;
}

/** "컴공"이 "컴퓨터공학전공"의 글자를 차례로 따온 줄임말인지. 앞에서부터 줄였으면 0, 가운데부터면 1, 아니면 null */
function shortenedFrom(name: string, key: string): 0 | 1 | null {
  let at = -1;
  for (const letter of key) {
    at = name.indexOf(letter, at + 1);
    if (at < 0) return null;
  }
  return name.startsWith(key.charAt(0)) ? 0 : 1;
}

/** 검색어로 학과명·단과대학·학부·별칭을 찾는다. 비어 있으면 전체 목록을 돌려준다. 정확 일치·앞글자 일치를 먼저 두고, 하나도 없으면 줄임말로 본다. */
export function searchKguDepartments(query: string): readonly KguDepartment[] {
  const key = normalizeDeptKey(query);
  if (!key) return KGU_DEPARTMENTS;
  const ranked: Array<{ readonly rank: number; readonly index: number; readonly dept: KguDepartment }> = [];
  KGU_DEPARTMENTS.forEach((dept, index) => {
    const nameKey = normalizeDeptKey(dept.name);
    const aliasKeys = (dept.aliases ?? []).map(normalizeDeptKey);
    const schoolKey = dept.school ? normalizeDeptKey(dept.school) : "";
    const collegeKey = normalizeDeptKey(dept.college);
    let rank = -1;
    if (nameKey === key) rank = 0;
    else if (nameKey.startsWith(key)) rank = 1;
    else if (aliasKeys.includes(key)) rank = 2;
    else if (nameKey.includes(key)) rank = 3;
    else if (
      aliasKeys.some((item) => item.includes(key)) ||
      schoolKey.includes(key) ||
      collegeKey.includes(key)
    ) {
      rank = 4;
    }
    if (rank >= 0) ranked.push({ rank, index, dept });
  });
  if (ranked.length === 0 && key.length >= 2) {
    KGU_DEPARTMENTS.forEach((dept, index) => {
      const rank = shortenedFrom(normalizeDeptKey(dept.name), key);
      if (rank !== null) ranked.push({ rank, index, dept });
    });
  }
  return ranked.sort((a, b) => a.rank - b.rank || a.index - b.index).map((item) => item.dept);
}

/**
 * 학과와 입학년도로 미래잡끼 어학 지급 목록표의 그룹 번호("1"|"2"|"3")를 고른다.
 * 2026학번 이후 표는 아직 없으므로 null을 돌려준다.
 */
export function inferLangGroupForDepartment(
  dept: KguDepartment,
  admissionYear: string,
): KguLangGroup | null {
  if (!/^\d{4}$/.test(admissionYear)) return null;
  const year = Number(admissionYear);
  if (year > 2025) return null;
  if (year <= 2017) {
    if (dept.langGroup === "1" || dept.name === "국제학전공") return "1";
    if (dept.field === "인문·사회" || dept.field === "교육") return "2";
    if (dept.field === "이공·자연" || dept.field === "예체능") return "3";
    return null;
  }
  if (dept.name === "국제학전공") {
    return year <= 2023 ? "1" : "3";
  }
  return dept.langGroup;
}
