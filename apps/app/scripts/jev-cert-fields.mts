/**
 * 미래잡끼 자격증 목록표의 자격증과 경기대 학과를 같은 분야로 나눠, 학과마다 가까운 자격증을 고를 수 있게 한다.
 * TypeSafe Jev(판정형 AI)의 choice 질문으로 한 번 판단해 파일로 남긴다. 사이트는 이 파일만 읽는다(화면이 열릴 때 AI를 부르지 않는다).
 * 목록표나 학과가 바뀌면 다시 돌린다.
 *
 *   node scripts/jev-cert-fields.mts --key-file <키 파일>   (또는 환경 변수 JEV_API_KEY)
 *
 * 키는 출력하지 않는다. 보내는 것은 자격증 이름과 학과 이름뿐이다(학생 정보 없음).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { KGU_DEPARTMENTS } from "../../../packages/scholarship-data/src/kgu-departments.ts";
import { miraeJobkkiCertificates } from "../../../packages/scholarship-data/src/mirae-jobkki-certificates.ts";
import { DEFAULT_JEV_MODEL, JEV_API_URL } from "../../../packages/shared/src/jev.ts";

const FIELD_CRITERIA = {
  accounting: "회계·세무: 회계사, 세무사, 전산회계, 전산세무, 회계관리, 원가",
  finance: "금융·투자·보험: 증권, 펀드, 외환, 신용분석, 재무설계, 손해사정, 경제 시험",
  trade_logistics: "무역·물류·유통: 무역영어, 관세사, 보세사, 물류관리사, 유통관리사, 원산지",
  management: "경영·인사·사무: 경영지도사, 노무사, 비서, 인사관리, 고객 서비스, 마케팅, 광고",
  it: "IT·보안·네트워크: 정보처리, 프로그래밍, 리눅스, 네트워크, 정보보안, 소프트웨어 테스트",
  data: "데이터·통계: 데이터 분석, 데이터베이스, SQL, 통계, 사회조사",
  electrical: "전기·전자·통신: 전기, 전자, 무선설비, 정보통신, 방송통신",
  mechanical: "기계·재료·제조: 기계, 자동차, 금속, 용접, 승강기, 냉동, 컴퓨터응용가공, CAD, 3D 프린팅",
  construction: "건축·토목·도시: 건축, 토목, 교통, 도시계획, 측량, 지적, 조경, 실내건축, 콘크리트",
  chemistry_energy: "화학·환경·에너지: 화공, 화학분석, 위험물, 가스, 대기·수질·폐기물, 온실가스, 에너지관리",
  safety_quality: "안전·품질·소방: 산업안전, 건설안전, 소방, 품질경영, 산업보안",
  food_health: "식품·위생·농산물: 식품, 위생사, 농산물품질관리",
  design_media: "디자인·영상·출판: 시각디자인, 제품디자인, 컬러리스트, 그래픽, 포토샵, 웹디자인, 전자출판, 멀티미디어",
  tourism_aviation: "관광·항공·행사: 관광통역안내, 항공예약, 컨벤션기획, 항공 무선·정비",
  sports: "체육·스포츠: 스포츠지도사, 건강운동관리사, 스포츠경영, 수상구조, 생활체육",
  education_welfare: "교육·보육·상담: 보육교사, 직업상담사, 임상심리사",
  law_public: "법률·행정·부동산: 행정관리사, 공인중개사, 감정평가사, 경비지도사, 지식재산, 가맹거래사",
  korean_history: "국어·한국사: 한국사, 한국어능력, 글쓰기, 국어 시험, 문화재",
  office: "컴퓨터 활용·문서 작성: 워드프로세서, 컴퓨터활용능력, ITQ, MOS, 문서실무",
  other: "기타: 위 분야에 잘 맞지 않음",
} as const;
type Field = keyof typeof FIELD_CRITERIA;
const FIELDS = Object.keys(FIELD_CRITERIA) as Field[];

/** 약자만 있어 이름으로는 분야를 알 수 없는 자격증의 정식 이름 */
const FULL_NAMES: Readonly<Record<string, string>> = {
  "AT자격시험 TAT 1급/2급": "세무 정보처리, 한국공인회계사회 회계·세무 실무 시험",
  "AT자격시험 FAT 1급/2급": "회계 정보처리, 한국공인회계사회 회계 실무 시험",
  "TESAT S급/1급(9회 이후)": "한국경제신문 경제이해력검증시험",
  "OCSA(=SCSA)": "Oracle Certified Solaris Administrator, 서버 운영체제 관리",
  DIAT: "디지털정보활용능력, 워드·엑셀·파워포인트 시험",
  "ERP생산정보관리사 1급/2급": "ERP 생산관리, 한국생산성본부 경영 정보 시스템 시험",
  "CS leaders관리사": "고객 만족(Customer Satisfaction) 서비스 관리",
};

function readKey(): string {
  const at = process.argv.indexOf("--key-file");
  const raw = at > 0 ? readFileSync(process.argv[at + 1] ?? "", "utf8") : (process.env["JEV_API_KEY"] ?? "");
  const value = raw.includes("=") ? raw.slice(raw.indexOf("=") + 1) : raw;
  const key = value.trim().replace(/^["']|["']$/g, "");
  if (!key) throw new Error("Jev 키가 없습니다(--key-file 또는 JEV_API_KEY).");
  return key;
}

type Probabilities = Record<Field, number>;

async function ask(key: string, name: string, state: string, instructions: string): Promise<Probabilities> {
  const body = { model: DEFAULT_JEV_MODEL, state, questions: { field: { type: "choice", instructions, criteria: FIELD_CRITERIA } } };
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(JEV_API_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.status === 429 || response.status >= 500) {
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
      continue;
    }
    if (!response.ok) throw new Error(`${name}: http_${response.status}`);
    const json = (await response.json()) as { answers?: { field?: { probabilities?: Record<string, unknown> } } };
    const raw = json.answers?.field?.probabilities ?? {};
    const out = {} as Probabilities;
    for (const field of FIELDS) {
      const value = raw[field];
      out[field] = typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
    }
    return out;
  }
  throw new Error(`${name}: 요청이 계속 밀림`);
}

/** 확률 높은 순. 1순위는 늘 두고, 나머지는 min 이상만 */
function pick(probabilities: Probabilities, min: number, max: number): Field[] {
  return FIELDS.filter((field) => field !== "other")
    .sort((a, b) => probabilities[b] - probabilities[a])
    .filter((field, index) => probabilities[field] > probabilities.other * (index === 0 ? 1 : 0) && (index === 0 || probabilities[field] >= min))
    .slice(0, max);
}

const key = readKey();
const names = [...new Set(miraeJobkkiCertificates.entries.map((entry) => entry.name))];
const departments = KGU_DEPARTMENTS.filter((dept) => !dept.name.startsWith("자유전공"));
const certFields: Record<string, Field[]> = {};
const majorFields: Record<string, Field[]> = {};
const tasks: (() => Promise<void>)[] = [
  ...names.map((name) => async () => {
    const result = await ask(key, name, `자격증: ${name}${FULL_NAMES[name] ? ` (${FULL_NAMES[name]})` : ""}`, "이 자격증은 어느 분야의 자격증인가? 이름만 보고 하나를 고른다.");
    certFields[name] = pick(result, 0.3, 2);
  }),
  ...departments.map((dept) => async () => {
    const result = await ask(
      key,
      dept.name,
      `경기대학교 학과: ${dept.name}\n단과대학: ${dept.college || "-"}\n계열: ${dept.field || "-"}`,
      "이 학과 학생이 전공과 관련해 따는 자격증은 어느 분야인가? 학과 이름만 보고 가장 가까운 것을 고른다.",
    );
    majorFields[dept.name] = pick(result, 0.08, 3);
  }),
];
let next = 0;
const worker = async () => {
  while (next < tasks.length) await tasks[next++]?.();
};
await Promise.all(Array.from({ length: 8 }, worker));

const row = (name: string, fields: readonly Field[] | undefined): string => {
  if (!fields) throw new Error(`${name}: 결과 없음`);
  return `  ${JSON.stringify(name)}: ${JSON.stringify(fields).replaceAll(",", ", ")},`;
};
const out = join(dirname(fileURLToPath(import.meta.url)), "../src/content/cert-fields.jev.ts");
writeFileSync(
  out,
  [
    "// 이 파일은 scripts/jev-cert-fields.mts가 만든다. 손으로 고치지 말고 스크립트를 다시 돌린다.",
    `// Jev ${DEFAULT_JEV_MODEL} · ${new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)} · 자격증 ${names.length}개, 경기대 학과 ${departments.length}개(자유전공 제외)`,
    `export type CertField = ${FIELDS.filter((field) => field !== "other").map((field) => JSON.stringify(field)).join(" | ")};`,
    "",
    "/** 목록표 자격증 → 분야(가까운 순). 맞는 분야가 없으면 빈 목록 */",
    "export const CERT_FIELDS: Readonly<Record<string, readonly CertField[]>> = {",
    ...names.map((name) => row(name, certFields[name])),
    "};",
    "",
    "/** 학과 → 전공과 가까운 자격증 분야(가까운 순). 맞는 분야가 없으면 빈 목록 */",
    "export const MAJOR_CERT_FIELDS: Readonly<Record<string, readonly CertField[]>> = {",
    ...departments.map((dept) => row(dept.name, majorFields[dept.name])),
    "};",
    "",
  ].join("\n"),
);
process.stdout.write(`자격증 ${names.length}개, 학과 ${departments.length}개를 판단해 저장했어요.\n`);
