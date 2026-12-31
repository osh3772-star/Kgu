import type { InfoTarget } from "./campus.ts";

const FIELDS: readonly (readonly [RegExp, InfoTarget])[] = [
  [/^학년을/, { tab: "academic", field: "year" }],
  [/학점 기준|이수학점/, { tab: "grades", field: "credits" }],
  [/평점/, { tab: "grades", field: "gpa" }],
  [/KGU\+/, { tab: "grades", field: "kguPoints" }],
  [/자격증|어학/, { tab: "grades", field: "certs" }],
  [/봉사/, { tab: "grades", field: "volunteer" }],
  [/소득이 있는지/, { tab: "family", field: "partTime" }],
  [/소득분위/, { tab: "family", field: "bracket" }],
  [/자녀/, { tab: "family", field: "children" }],
  [/거주지/, { tab: "family", field: "region" }],
  [/학기 수/, { tab: "academic", field: "semesters" }],
  [/학년/, { tab: "academic", field: "year" }],
  [/학과/, { tab: "academic", field: "major" }],
  [/내 정보에서/, { tab: "family", field: "flags" }],
];

/** 아직 모르는 조건이 내 정보의 어느 칸인지. 공고를 봐야 아는 조건이면 null. 웹과 앱이 같이 쓴다 */
export function fieldFor(text: string): InfoTarget | null {
  if (!/입력|골라|넣/.test(text)) return null;
  return FIELDS.find(([words]) => words.test(text))?.[1] ?? null;
}
