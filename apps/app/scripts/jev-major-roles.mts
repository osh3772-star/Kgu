/**
 * 경기대 학과마다 가까운 직무를 TypeSafe Jev(판정형 AI)의 choice 질문으로 한 번 판단해 파일로 남긴다.
 * 사이트는 이 파일만 읽는다(화면이 열릴 때 AI를 부르지 않는다). 학과가 바뀌면 다시 돌린다.
 *
 *   node scripts/jev-major-roles.mts --key-file <키 파일>   (또는 환경 변수 JEV_API_KEY)
 *
 * 키는 출력하지 않는다. 보내는 것은 학과 이름·단과대·계열과 직무 설명뿐이다(학생 정보 없음).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { KGU_DEPARTMENTS } from "../../../packages/scholarship-data/src/kgu-departments.ts";
import { DEFAULT_JEV_MODEL, JEV_API_URL } from "../../../packages/shared/src/jev.ts";

const ROLE_CRITERIA = {
  it_dev: "IT·개발: 소프트웨어·웹·앱·보안 개발",
  data_ai: "데이터·AI: 데이터 분석, 통계, 인공지능 모델",
  product_pm: "기획·사업관리: 서비스·상품 기획, 프로젝트·사업 관리",
  marketing: "마케팅·홍보: 광고, 브랜드, 콘텐츠, SNS, 홍보",
  design_ux: "디자인·UX: 시각·제품·공간·패션 디자인, UI/UX, 미술 창작",
  business_finance: "경영·회계·금융: 회계, 세무, 재무, 금융·보험, 경영 지원",
  sales_bd: "영업·판매: 영업, 해외영업·무역, 판매, 제휴",
  public_admin: "공공·행정·법률: 공무원, 공공기관, 법률·경찰·소방·국방",
  engineering: "공학·엔지니어링: 건설·기계·재료·화학·전기전자·에너지 설계, 생산·품질",
  education_research: "교육·연구: 교사·강사·교육기관, 연구소·연구 보조, 자연·사회과학 연구",
  health_medical: "보건·의료: 병원·보건기관, 의료 행정, 건강 관리",
  social_welfare: "사회복지·상담: 복지기관, 상담, 청소년·아동 지원",
  media_arts: "문화·예술·방송: 방송·영상 제작, 공연·음악·연기, 출판·문화 콘텐츠",
  hospitality_tourism: "관광·숙박·외식·스포츠: 호텔·여행·외식 서비스, 스포츠·레저",
  logistics: "운송·물류: 물류·유통·운송 관리",
  other: "기타: 위 분야에 잘 맞지 않음",
} as const;
type Role = keyof typeof ROLE_CRITERIA;
const ROLES = Object.keys(ROLE_CRITERIA) as Role[];

function readKey(): string {
  const at = process.argv.indexOf("--key-file");
  const raw = at > 0 ? readFileSync(process.argv[at + 1] ?? "", "utf8") : (process.env["JEV_API_KEY"] ?? "");
  const value = raw.includes("=") ? raw.slice(raw.indexOf("=") + 1) : raw;
  const key = value.trim().replace(/^["']|["']$/g, "");
  if (!key) throw new Error("Jev 키가 없습니다(--key-file 또는 JEV_API_KEY).");
  return key;
}

type Probabilities = Record<Role, number>;

async function ask(key: string, name: string, college: string, field: string): Promise<Probabilities> {
  const body = {
    model: DEFAULT_JEV_MODEL,
    state: `경기대학교 학과: ${name}\n단과대학: ${college || "-"}\n계열: ${field || "-"}`,
    questions: {
      role: {
        type: "choice",
        instructions:
          "이 학과 학생이 인턴·취업을 준비할 때, 전공과 가장 가까운 직무 분야는 무엇인가? 학과 이름과 계열만 보고 고른다.",
        criteria: ROLE_CRITERIA,
      },
    },
  };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(JEV_API_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.status === 429 || response.status === 529) {
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
      continue;
    }
    if (!response.ok) throw new Error(`${name}: http_${response.status}`);
    const json = (await response.json()) as { answers?: { role?: { probabilities?: Record<string, unknown> } } };
    const raw = json.answers?.role?.probabilities ?? {};
    const out = {} as Probabilities;
    for (const role of ROLES) {
      const value = raw[role];
      out[role] = typeof value === "number" && Number.isFinite(value) ? Math.round(value * 1000) / 1000 : 0;
    }
    return out;
  }
  throw new Error(`${name}: 요청이 계속 밀림`);
}

const key = readKey();
const departments = KGU_DEPARTMENTS.filter((dept) => !dept.name.startsWith("자유전공"));
const results: Record<string, { roles: Role[]; probabilities: Probabilities }> = {};
let index = 0;
const worker = async () => {
  while (index < departments.length) {
    const dept = departments[index++];
    if (!dept) break;
    const probabilities = await ask(key, dept.name, dept.college, dept.field);
    // 확률 높은 순으로 최대 3개. 0.08 미만이거나 "기타"는 빼서 억지로 채우지 않는다(최소 1개는 남긴다).
    const ranked = ROLES.filter((role) => role !== "other").sort((a, b) => probabilities[b] - probabilities[a]);
    const roles = ranked.filter((role, i) => i === 0 || probabilities[role] >= 0.08).slice(0, 3);
    results[dept.name] = { roles, probabilities };
  }
};
await Promise.all([worker(), worker(), worker(), worker()]);

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../../../packages/shared/src/major-roles.jev.ts");
const lines = departments.map((dept) => {
  const hit = results[dept.name];
  if (!hit) throw new Error(`${dept.name}: 결과 없음`);
  const top = hit.probabilities[hit.roles[0] ?? "other"];
  return `  ${JSON.stringify(dept.name)}: { roles: [${hit.roles.map((role) => JSON.stringify(role)).join(", ")}], top: ${top} },`;
});
writeFileSync(
  out,
  [
    "// 이 파일은 scripts/jev-major-roles.mts가 만든다. 손으로 고치지 말고 스크립트를 다시 돌린다.",
    `// Jev ${DEFAULT_JEV_MODEL} · ${new Date().toISOString().slice(0, 10)} · 경기대 학과 ${departments.length}개(자유전공 제외)`,
    'import type { JobCategory } from "./enums.ts";',
    "",
    "/** 학과 → Jev가 고른 가까운 직무(확률 높은 순)와 1순위 확률 */",
    "export const JEV_MAJOR_ROLES: Readonly<Record<string, { readonly roles: readonly JobCategory[]; readonly top: number }>> = {",
    ...lines,
    "};",
    "",
  ].join("\n"),
);
process.stdout.write(`학과 ${departments.length}개를 판단해 ${out}에 저장했어요.\n`);
