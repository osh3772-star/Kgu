import type { JobCategory } from "./enums.ts";
import { JEV_MAJOR_ROLES } from "./major-roles.jev.ts";

/**
 * 학과와 가까운 직무(가까운 순서). 경기대 학과 목록(kgu-departments.ts) 전부를 덮는다.
 * 위에서부터 먼저 맞는 줄을 쓴다(예: "관광개발경영"은 "경영"보다 "관광" 줄이 먼저).
 * 희망 직무 칸의 순서와 기술 태그 추천, 희망 직무를 아직 안 고른 학생의 공고 순서에 쓴다. 학생 대신 고르지는 않는다.
 */
const MAJOR_ROLE_HINTS: readonly (readonly [RegExp, readonly JobCategory[]])[] = [
  [/소프트웨어경영/, ["it_dev", "product_pm", "business_finance"]],
  [/회계|세무/, ["business_finance", "public_admin", "sales_bd"]],
  [/산업경영공학/, ["engineering", "data_ai", "product_pm"]],
  [/통계/, ["data_ai", "business_finance", "it_dev"]],
  [/지식재산/, ["public_admin", "business_finance", "product_pm"]],
  [/컴퓨터|인공지능|AI|SW|소프트웨어/, ["it_dev", "data_ai", "product_pm"]],
  [/정보통신|전자|반도체|로봇/, ["engineering", "it_dev", "data_ai"]],
  [/관광|호텔|외식|조리/, ["hospitality_tourism", "sales_bd", "marketing"]],
  [/미술|디자인|조형|애니메이션|한국화|서양화|서예|Fine Arts/, ["design_ux", "marketing", "product_pm"]],
  [/미디어|영상|문예창작|연기|실용음악/, ["media_arts", "marketing", "product_pm"]],
  [/경영|경제|무역/, ["business_finance", "sales_bd", "marketing"]],
  [/국제학|어문|독어|프랑스|일어|중어|러시아|영어영문/, ["sales_bd", "marketing", "public_admin"]],
  [/국어국문|인문학부/, ["media_arts", "education_research", "marketing"]],
  [/사학|문헌정보/, ["education_research", "public_admin", "media_arts"]],
  [/사회과학부/, ["public_admin", "business_finance", "sales_bd"]],
  [/법학|행정|정치외교|경찰|범죄|교정|경호|공공/, ["public_admin", "social_welfare", "business_finance"]],
  [/유아교육/, ["education_research", "social_welfare", "public_admin"]],
  [/사회복지|청소년|휴먼서비스/, ["social_welfare", "public_admin", "education_research"]],
  [/체육|스포츠|레저/, ["hospitality_tourism", "education_research", "marketing"]],
  [/도시·교통/, ["engineering", "logistics", "public_admin"]],
  [/건축|도시|에너지|기계|신소재|화학공학|스마트시티|창의공학/, ["engineering", "product_pm", "data_ai"]],
  [/수학/, ["data_ai", "education_research", "business_finance"]],
  [/화학|생명|식품|바이오|융합과학/, ["engineering", "education_research", "health_medical"]],
];

/** Jev 판단을 믿는 기준: 1순위 확률이 이보다 낮으면(예: 체육 계열) 이름 규칙을 쓴다 */
export const JEV_TRUST = 0.3;

/**
 * 학과와 가까운 직무(최대 3개). 경기대 학과는 Jev가 미리 고른 순서(major-roles.jev.ts)를 먼저 쓰고,
 * Jev가 자신 없거나 목록에 없는 이름이면 이름 규칙으로 채운다. 모르는 학과(자유전공 등)는 빈 목록.
 */
export function rolesFromMajor(major: string): readonly JobCategory[] {
  const name = major.trim();
  if (!name) return [];
  const rule = MAJOR_ROLE_HINTS.find(([pattern]) => pattern.test(name))?.[1] ?? [];
  const jev = JEV_MAJOR_ROLES[name];
  if (!jev || jev.top < JEV_TRUST) return rule;
  return [...new Set([...jev.roles, ...rule])].slice(0, 3);
}
