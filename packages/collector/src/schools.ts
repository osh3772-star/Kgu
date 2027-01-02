/** 수집할 학교. 학교 표(schools)가 DB에 생기면 거기서 읽는다(구현 명세 9장 1번) */
export type School = {
  readonly name: string;
  readonly home: string;
  /** 홈페이지와 뿌리가 다른 주소. 옛 주소에 안쪽 사이트가 남아 있는 학교가 있다 */
  readonly alsoDomains?: readonly string[];
};

/** 2027-01-02에 무작위로 골라 시험한 12곳. 프로그램이 나아졌는지 늘 같은 학교로 잰다 */
export const TRIAL_SCHOOLS: readonly School[] = [
  { name: "광운대학교", home: "https://www.kw.ac.kr/ko/" },
  { name: "국립한밭대학교", home: "https://www.hanbat.ac.kr/kor.do" },
  { name: "안양대학교", home: "https://www.anyang.ac.kr/main/index.do" },
  { name: "숙명여자대학교", home: "https://www.sookmyung.ac.kr/kr/index.do" },
  { name: "서경대학교", home: "https://www.skuniv.ac.kr/main" },
  { name: "대림대학교", home: "https://www.daelim.ac.kr/index.do" },
  { name: "한경국립대학교", home: "https://www.hknu.ac.kr/sites/kor/index.do" },
  { name: "우송대학교", home: "https://www.wsu.ac.kr/main/index.jsp" },
  { name: "전북대학교", home: "https://www.jbnu.ac.kr/web/index.do" },
  { name: "충북대학교", home: "https://www.cbnu.ac.kr/www/index.do", alsoDomains: ["chungbuk.ac.kr"] },
  { name: "중앙대학교", home: "https://www.cau.ac.kr/index.do" },
  { name: "남서울대학교", home: "https://nsu.ac.kr/?m1=home" },
];

/** "광운대"처럼 줄여 적어도 찾는다 */
export function findSchool(name: string, schools: readonly School[] = TRIAL_SCHOOLS): School | null {
  const exact = schools.find((school) => school.name === name);
  if (exact) return exact;
  const short = name.replace(/학교$/, "");
  const found = schools.filter((school) => school.name.replace(/학교$/, "") === short || school.name.replace(/(?:여자)?대학교$/, "") === name.replace(/(?:여)?대$/, ""));
  return found.length === 1 ? (found[0] ?? null) : null;
}
