import assert from "node:assert/strict";
import { test } from "node:test";

import { canJudgeKosaf, judgeKosaf, kosafPlace, kosafTitle, type KosafStudent } from "./kosaf-match.ts";
import type { KosafItem } from "./kosaf.ts";

/** 칸의 모양은 2026-12-15 자료에서 그대로 가져왔다. 값 사이에 띄어쓰기도 쉼표도 없다 */
const EVERY_FIELD = "공학계열교육계열사회계열예체능계열의약계열인문계열자연계열제한없음";
const item = (over: Partial<KosafItem>): KosafItem => ({
  name: "장학생", org: "어느재단", orgType: null, kind: "장학금", start: null, end: "2027-01-15", support: null, income: null, grade: null, link: null,
  schools: "4년제(5~6년제포함)", years: "대학2학기대학3학기대학4학기대학5학기대학6학기대학7학기대학8학기이상", majors: EVERY_FIELD, region: null, need: null, recommend: null,
  ...over,
});
const student = (over: Partial<KosafStudent> = {}): KosafStudent => ({ semesters: 5, year: 3, incoming: false, fields: ["이공·자연"], majors: ["컴퓨터공학전공"], region: "경기", bracket: 5, traits: [], ...over });
const judge = (over: Partial<KosafItem>, who = student()): string => {
  const { group, why } = judgeKosaf(item(over), who);
  return why ? `${group}: ${why}` : group;
};

test("대학·학년·계열이 맞으면 맞는 것으로 두고, 신청할 수 있다고 하지는 않는다", () => {
  assert.equal(judge({}), "mine");
  assert.equal(judge({ schools: null, years: null, majors: null }), "mine");
});

test("학교 칸: 대학원생이나 다른 대학만 받으면 대상이 아니다", () => {
  assert.equal(judge({ schools: "일반대학원", years: "박사과정석사2학기이상" }), "no: 대학원생만 받아요");
  assert.equal(judge({ schools: "4년제(5~6년제포함)특정대학", need: "정규학기 등록 대상자 · 고려대학교 재학생" }), "no: 다른 대학 학생만 받아요");
  assert.equal(judge({ schools: "특정대학", need: "교계 대학교(가톨릭대학교/서강대학교) 재학생" }), "no: 다른 대학 학생만 받아요");
  assert.equal(judge({ schools: "특정대학", need: "아주대학교·경기대학교 재학생" }), "mine", "경기대가 들어 있으면 뺀다고 하지 않는다");
  assert.equal(judge({ schools: "특정대학", need: "이공계 대학교 재학생" }), "special: 정해진 대학만 받아요", "이름이 안 적혀 있으면 단정하지 않는다");
  assert.equal(judge({ schools: "4년제(5~6년제포함)제한없음특정대학", need: "서울예술대학교 연기 전공자 · 창작 지원금: 학교 무관" }), "mine");
  // 칸에는 4년제라고 적혀 있어도 글이 대학원생만 말한다
  assert.equal(judge({ years: null, need: "대학교 대학원 도시계획학 전공자로서 석사 혹은 박사과정 재학생" }), "no: 대학원생만 받아요");
  assert.equal(judge({ years: null, need: "도시계획 전공자로서 학사 석사 혹은 박사과정" }), "mine");
  assert.equal(judge({ need: "비수도권(영남권/호남권) 소재 대학교 재학생" }), "no: 비수도권 대학만 받아요");
});

test("학년 칸: 지금 학기나 다음 학기가 들어 있으면 맞고, 신입생 전용은 입학 전 학생에게만 맞다", () => {
  assert.equal(judge({ years: "대학5학기대학6학기" }), "mine");
  assert.equal(judge({ years: "대학5학기대학6학기" }, student({ semesters: 4, year: 2 })), "mine", "2학년 2학기는 다음 학기에 5학기가 된다");
  assert.equal(judge({ years: "대학2학기대학3학기" }), "no: 2~3학기 학생만 받아요");
  assert.equal(judge({ years: "대학7학기대학8학기이상" }), "no: 7학기 이상 학생만 받아요");
  assert.equal(judge({ years: "대학신입생" }), "no: 신입생만 받아요");
  assert.equal(judge({ years: "대학신입생" }, student({ semesters: null, year: 1, incoming: true })), "mine");
  assert.equal(judge({ years: "대학5학기대학6학기" }, student({ semesters: null })), "mine", "학기 수를 몰라도 학년으로 본다");
  assert.equal(judge({ years: "연령제한" }), "mine");
});

test("학과·소득 칸: 계열이 다르거나 구간을 넘으면 대상이 아니고, 정해진 학과는 내 학과 이름이 있어야 맞다", () => {
  assert.equal(judge({ majors: "공학계열자연계열" }, student({ fields: ["인문·사회"] })), "no: 공학·자연 계열만 받아요");
  assert.equal(judge({ majors: "공학계열자연계열" }, student({ fields: ["인문·사회", "이공·자연"] })), "mine", "복수전공도 본다");
  const traffic = { majors: "공학계열특정학과", need: "교통관련 학과 학부 3학년 학생 (2026년 12월 기준)" };
  assert.equal(judge(traffic), "special: 정해진 학과만 받아요");
  assert.equal(judge(traffic, student({ majors: ["도시·교통공학전공"] })), "mine");
  assert.equal(judge({ income: "학자금지원구간통지서 8분위 이내" }, student({ bracket: 9 })), "no: 소득 8구간까지만 받아요");
  assert.equal(judge({ income: "한국장학재단 학자금지원구간(소득분위)이 라구간(9구간) 이하" }, student({ bracket: 10 })), "no: 소득 9구간까지만 받아요");
  assert.equal(judge({ income: "소득분위 5구간 이하 우대" }, student({ bracket: 9 })), "mine", "우대는 자격이 아니다");
  assert.equal(judge({ income: "학자금지원구간통지서 8분위 이내" }, student({ bracket: null })), "mine");
});

test("글로 적힌 자격은 판정하지 않고, 무엇을 읽어 봐야 하는지 말한다", () => {
  assert.equal(judge({ region: "공고일 현재 1년 이상 영천시에 주소를 두고 있는 자(본인 또는 보호자)" }), "special: 사는 곳 조건이 있어요");
  assert.equal(judge({ region: "주민등록 주소지가 인천 거주자" }, student({ region: "인천" })), "mine: 사는 곳 조건을 확인해 주세요");
  assert.equal(judge({ need: "사고로 사망한 사업용 화물자동차 운전자의 유가족" }), "special: 가족 조건이 있어요");
  assert.equal(judge({ need: "감리교회 출석 학생", recommend: "담임목사 추천 필요" }), "special: 종교 조건이 있어요");
  assert.equal(judge({ need: "학업성적이 우수한 자 또는 저소득층 자녀" }), "mine");
  assert.equal(judge({ need: "다자녀 가정 우대" }), "mine");
  const poor = { need: "수급자/차상위계층/한부모가정 대학생" };
  assert.equal(judge(poor), "special: 형편 조건이 있어요");
  assert.equal(judge(poor, student({ traits: ["lowIncome"] })), "mine");
});

test("사는 곳 조건에서 지역 이름을 읽고, 못 읽으면 지어내지 않는다", () => {
  const at = (region: string | null, org: string | null = null): string | null => kosafPlace({ region, org });
  assert.equal(at("장학생 선발계획 공고일 현재 1년 이상 영천시에 주소를 두고 있는 자(본인 또는 보호자)"), "영천");
  assert.equal(at("농업경영을 목적으로 가족이 영주시 농촌지역에 함께 이주하여"), "영주");
  assert.equal(at("수상 기준일 본인 또는 보호자가 남원시에 3년 이상 주민등록상 주소지를 두고"), "남원");
  assert.equal(at("신청일 현재 학부모 또는 학생이 부산광역시 중구에 3년 이상 주소가 되어 있으며"), "부산");
  assert.equal(at("신청일 현재 학부모 또는 학생이 중구에 3년 이상 주소가 되어 있으며", "부산중구장학회"), "부산");
  assert.equal(at("선발 공지 기준일 현재 주민등록 주소지가 인천 거주자"), "인천");
  assert.equal(at("전라남도 영암군에 주소를 둔 학생"), "영암");
  assert.equal(at("관내에 거주하는 자", "어느장학회"), null);
  assert.equal(at(null, "영천시장학회"), null);
});

test("학년이나 계열을 모르면 나누지 않는다", () => {
  assert.equal(canJudgeKosaf(student()), true);
  assert.equal(canJudgeKosaf(student({ semesters: null, year: null })), false);
  assert.equal(canJudgeKosaf(student({ fields: [] })), false);
});

test("'장학생'처럼 짧은 이름에는 재단 이름을 붙인다", () => {
  assert.equal(kosafTitle({ name: "장학생", org: "오뚜기함태호재단" }), "오뚜기함태호재단 장학생");
  assert.equal(kosafTitle({ name: "신규장학생", org: "재단법인 신한장학재단" }), "신한장학재단 신규장학생");
  assert.equal(kosafTitle({ name: "장학생", org: null }), "장학생");
  assert.equal(kosafTitle({ name: "부산·울산·경남지역 고교 출신 협성장학생", org: "(재)협성문화재단" }), "부산·울산·경남지역 고교 출신 협성장학생");
});
