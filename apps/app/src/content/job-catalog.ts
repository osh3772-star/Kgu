import type {
  CareerAvailability,
  JobCategory,
  JobEmploymentType,
  JobPosting,
  JobRegion,
} from "@kgu/shared";

import type { SavedJobStage } from "../lib/student-plan.ts";
import { JEV_MAJOR_ROLES } from "./major-roles.jev.ts";

/**
 * 인턴·취업(/jobs) 화면용 라벨, 직무별 추천 기술 태그, 명시적 체험 공고 목록.
 * - DEMO_JOB_POSTINGS는 DB와 공공 API가 모두 비어 있을 때만 "예시 공고 체험 모드" 배지와 함께 보여 준다.
 * - 실제 공고처럼 속이지 않으며 모든 항목에 실제 공식 안내 URL을 연결한다.
 */

/**
 * 희망 직무 칸. NCS 대분류(ncs.go.kr, 24개)를 대학생 취업에 맞게 묶었다. ncs는 대응하는 대분류 번호.
 * 11 경비·청소, 18 섬유·의복, 22 인쇄·목재·가구·공예, 24 농림어업은 따로 두지 않고 "기타"로 받는다.
 */
export const JOB_CATEGORY_OPTIONS: readonly { readonly key: JobCategory; readonly label: string; readonly ncs: readonly string[] }[] = [
  { key: "it_dev", label: "IT·개발", ncs: ["20 정보통신"] },
  { key: "data_ai", label: "데이터·AI", ncs: ["20 정보통신"] },
  { key: "product_pm", label: "기획·사업관리", ncs: ["01 사업관리", "02 경영·회계·사무"] },
  { key: "marketing", label: "마케팅·홍보", ncs: ["02 경영·회계·사무", "10 영업판매"] },
  { key: "design_ux", label: "디자인·UX", ncs: ["08 문화·예술·디자인·방송"] },
  { key: "business_finance", label: "경영·회계·금융", ncs: ["02 경영·회계·사무", "03 금융·보험"] },
  { key: "sales_bd", label: "영업·판매", ncs: ["10 영업판매"] },
  { key: "public_admin", label: "공공·행정·법률", ncs: ["05 법률·재난·경찰·소방·교도·국방", "02 경영·회계·사무"] },
  { key: "engineering", label: "공학·엔지니어링", ncs: ["14 건설", "15 기계", "16 재료", "17 화학·바이오", "19 전기·전자", "21 식품가공", "23 환경·에너지·안전"] },
  { key: "education_research", label: "교육·연구", ncs: ["04 교육·자연·사회과학"] },
  { key: "health_medical", label: "보건·의료", ncs: ["06 보건·의료"] },
  { key: "social_welfare", label: "사회복지·상담", ncs: ["07 사회복지·종교"] },
  { key: "media_arts", label: "문화·예술·방송", ncs: ["08 문화·예술·디자인·방송"] },
  { key: "hospitality_tourism", label: "관광·숙박·외식·스포츠", ncs: ["12 이용·숙박·여행·오락·스포츠", "13 음식서비스"] },
  { key: "logistics", label: "운송·물류", ncs: ["09 운전·운송"] },
  { key: "other", label: "기타", ncs: [] },
];

export const JOB_CATEGORY_LABELS: Readonly<Record<JobCategory, string>> = Object.fromEntries(
  JOB_CATEGORY_OPTIONS.map((item) => [item.key, item.label]),
) as Record<JobCategory, string>;

export const JOB_EMPLOYMENT_TYPE_OPTIONS: readonly {
  readonly key: JobEmploymentType;
  readonly label: string;
}[] = [
  { key: "intern_exp", label: "체험형 인턴" },
  { key: "intern_hire", label: "채용연계형 인턴" },
  { key: "field_practice", label: "현장실습" },
  { key: "entry_fulltime", label: "신입·정규직" },
  { key: "contract", label: "단기·계약직" },
];

export const JOB_EMPLOYMENT_TYPE_LABELS: Readonly<Record<JobEmploymentType, string>> =
  Object.fromEntries(
    JOB_EMPLOYMENT_TYPE_OPTIONS.map((item) => [item.key, item.label]),
  ) as Record<JobEmploymentType, string>;

export const JOB_REGION_OPTIONS: readonly { readonly key: JobRegion; readonly label: string }[] = [
  { key: "seoul", label: "서울" },
  { key: "gyeonggi_incheon", label: "경기·인천" },
  { key: "metro_any", label: "수도권 무관" },
  { key: "nationwide", label: "전국" },
  { key: "remote_hybrid", label: "원격·하이브리드" },
];

export const JOB_REGION_LABELS: Readonly<Record<JobRegion, string>> = {
  ...(Object.fromEntries(
    JOB_REGION_OPTIONS.map((item) => [item.key, item.label]),
  ) as Record<Exclude<JobRegion, "other_local">, string>),
  other_local: "기타 지역",
};

export const CAREER_AVAILABILITY_OPTIONS: readonly {
  readonly key: CareerAvailability;
  readonly label: string;
}[] = [
  { key: "vacation", label: "방학 중" },
  { key: "semester", label: "학기 병행" },
  { key: "leave", label: "휴학·풀타임" },
  { key: "graduating", label: "졸업예정·즉시" },
];

export const SAVED_JOB_STAGE_OPTIONS: readonly {
  readonly key: SavedJobStage;
  readonly label: string;
}[] = [
  { key: "saved", label: "관심" },
  { key: "preparing", label: "서류 준비" },
  { key: "applied", label: "지원 완료" },
  { key: "interview", label: "면접·결과" },
];

export const SAVED_JOB_STAGE_LABELS: Readonly<Record<SavedJobStage, string>> = Object.fromEntries(
  SAVED_JOB_STAGE_OPTIONS.map((item) => [item.key, item.label]),
) as Record<SavedJobStage, string>;

export const ROLE_SKILL_PRESETS: Readonly<Record<JobCategory, readonly string[]>> = {
  it_dev: ["TypeScript", "React", "Python", "Java", "SQL", "Git", "Node.js"],
  data_ai: ["Python", "SQL", "Pandas", "데이터 분석", "PyTorch", "Tableau", "Excel"],
  product_pm: ["서비스 기획", "Figma", "SQL", "GA4", "Notion", "데이터 분석", "와이어프레임"],
  marketing: ["GA4", "콘텐츠 기획", "SNS 운영", "Excel", "퍼포먼스 마케팅", "카피라이팅"],
  design_ux: ["Figma", "UI/UX", "Illustrator", "Photoshop", "프로토타이핑", "리서치"],
  business_finance: ["Excel", "회계원리", "재무제표 분석", "전산회계", "ERP", "세무 기초", "컴활 1급"],
  sales_bd: ["제안서 작성", "Excel", "CRM", "커뮤니케이션", "시장조사", "영문 이메일"],
  public_admin: ["컴활 1급", "한국사능력검정", "한글·문서작성", "Excel", "NCS 준비"],
  engineering: ["CAD", "MATLAB", "Python", "실험 분석", "Excel", "품질관리"],
  education_research: ["교육 프로그램 기획", "연구 보조", "논문·자료 조사", "SPSS", "발표"],
  health_medical: ["보건교육", "의료 행정", "응급처치", "건강 상담", "엑셀 자료 정리"],
  social_welfare: ["사회복지사", "상담 기록", "프로그램 기획", "청소년지도사", "자원봉사 운영"],
  media_arts: ["영상 편집", "프리미어", "공연·행사 기획", "콘텐츠 제작", "카피라이팅"],
  hospitality_tourism: ["고객 응대", "외국어 회화", "관광통역", "예약·호텔 시스템", "생활스포츠지도사"],
  logistics: ["물류관리사", "Excel", "재고·출고 관리", "무역 서류", "운전면허"],
  other: ["Excel", "문서작성", "데이터 분석", "협업 툴", "외국어 회화"],
};

/**
 * 학과와 가까운 직무(가까운 순서). 경기대 학과 목록(kgu-departments.ts) 전부를 덮는다.
 * 위에서부터 먼저 맞는 줄을 쓴다(예: "관광개발경영"은 "경영"보다 "관광" 줄이 먼저).
 * 희망 직무 칸의 순서와 기술 태그 추천에만 쓰고, 학생 대신 고르지는 않는다.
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

/** 희망 직무 칸: 학과와 가까운 직무를 앞에, 나머지를 뒤에 */
export function roleOptionsFor(major: string): {
  readonly near: typeof JOB_CATEGORY_OPTIONS;
  readonly rest: typeof JOB_CATEGORY_OPTIONS;
} {
  const near: readonly JobCategory[] = rolesFromMajor(major).filter((key) => key !== "other");
  return {
    near: near.flatMap((key) => JOB_CATEGORY_OPTIONS.filter((option) => option.key === key)),
    rest: JOB_CATEGORY_OPTIONS.filter((option) => !near.includes(option.key)),
  };
}

/** 직무와 상관없이 누구나 쓰는 역량 */
export const COMMON_SKILLS: readonly string[] = ["Excel", "PPT·문서작성", "컴활 1급"];

export const JOB_SOURCE_LABELS = {
  curated_db: "검수 공고",
  job_alio: "잡알리오 공공기관",
  saramin: "사람인",
  demo: "예시 체험",
} as const;

const KGU_JOB_NOTICE_URL = "https://job.kyonggi.ac.kr/ko/intro/notice";
const JOB_ALIO_HOME_URL = "https://job.alio.go.kr/";

const KST_DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 3_600_000;

function relativeKstIso(nowMs: number, offsetDays: number, time: string): string {
  const datePart = new Date(nowMs + KST_OFFSET_MS + offsetDays * KST_DAY_MS)
    .toISOString()
    .slice(0, 10);
  return `${datePart}T${time}+09:00`;
}

/**
 * 실제 DB·공공 API 공고가 0건일 때만 쓰는 명시적 체험용 공고 목록.
 * 회사명·마감일은 오늘(KST) 기준 상대 날짜로 생성해 어느 시점에 시연해도 마감되지 않고,
 * 원문 버튼은 공식 인재개발처/잡알리오 포털로 연결한다.
 */
export function getDemoJobPostings(nowMs: number = Date.now()): JobPosting[] {
  return [
    {
      id: "demo-frontend-intern",
      source: "demo",
      company: "예시 · IT 플랫폼",
      title: "프론트엔드 개발 체험형 인턴",
      employmentType: "intern_exp",
      jobCategories: ["it_dev"],
      majors: ["컴퓨터공학", "AI컴퓨터", "소프트웨어"],
      fields: ["이공·자연"],
      regions: ["seoul", "gyeonggi_incheon", "remote_hybrid"],
      targetGrades: [3, 4],
      allowedStatuses: ["재학", "휴학", "졸업예정"],
      minGpa: null,
      requiredSpecs: ["folio"],
      preferredSkills: ["React", "TypeScript", "Git"],
      requiredCerts: [],
      requiredLang: null,
      startsAt: relativeKstIso(nowMs, -10, "09:00:00"),
      endsAt: relativeKstIso(nowMs, 18, "18:00:00"),
      deadlineType: "fixed",
      compensation: "예시 · 월 220만원 내외",
      summary: "React·TypeScript 기반 웹 서비스 UI 개선과 컴포넌트 정리를 경험하는 체험형 인턴 예시 공고예요.",
      requirements: ["HTML/CSS/JavaScript 기초 역량", "본인 작업 포트폴리오 또는 GitHub 링크"],
      preferred: ["React·TypeScript 프로젝트 경험", "협업 툴(Git) 사용 경험"],
      evidenceQuote: "예시 공고 — 실제 공고는 원문 사이트에서 확인해 주세요.",
      sourceUrl: KGU_JOB_NOTICE_URL,
      status: "verified",
      verifiedAt: null,
    },
    {
      id: "demo-public-admin-intern",
      source: "demo",
      company: "예시 · 공공기관",
      title: "수도권 청년인턴(체험형 · 행정/경영)",
      employmentType: "intern_exp",
      jobCategories: ["public_admin", "business_finance"],
      majors: [],
      fields: [],
      regions: ["gyeonggi_incheon", "seoul", "metro_any"],
      targetGrades: [],
      allowedStatuses: ["재학", "휴학", "졸업예정"],
      minGpa: null,
      requiredSpecs: ["cert", "lang"],
      preferredSkills: ["Excel", "한글·문서작성"],
      requiredCerts: ["컴퓨터활용능력 1급"],
      requiredLang: "토익 700점 이상 우대",
      startsAt: relativeKstIso(nowMs, -8, "09:00:00"),
      endsAt: relativeKstIso(nowMs, 14, "18:00:00"),
      deadlineType: "fixed",
      compensation: "예시 · 공공기관 보수 규정 기준",
      summary: "공공기관 행정·사업 운영 보조 및 자료 정리를 수행하는 체험형 청년인턴 예시 공고예요.",
      requirements: ["전공 무관 지원 가능", "자격증·어학 우대 기준은 기관별 공고 확인"],
      preferred: ["컴활 1급·한국사능력검정 보유", "공공데이터·엑셀 정리 경험"],
      evidenceQuote: "예시 공고 — 실제 공고는 잡알리오에서 확인해 주세요.",
      sourceUrl: JOB_ALIO_HOME_URL,
      status: "verified",
      verifiedAt: null,
    },
    {
      id: "demo-data-ai-intern",
      source: "demo",
      company: "예시 · 데이터/AI 스타트업",
      title: "데이터 분석·AI 서비스 인턴",
      employmentType: "intern_hire",
      jobCategories: ["data_ai", "it_dev"],
      majors: ["컴퓨터", "통계", "산업공학", "데이터"],
      fields: ["이공·자연"],
      regions: ["seoul", "metro_any"],
      targetGrades: [3, 4],
      allowedStatuses: ["재학", "휴학", "졸업예정"],
      minGpa: 3.0,
      requiredSpecs: ["folio"],
      preferredSkills: ["Python", "SQL", "Pandas", "데이터 분석"],
      requiredCerts: [],
      requiredLang: null,
      startsAt: relativeKstIso(nowMs, -5, "09:00:00"),
      endsAt: relativeKstIso(nowMs, 26, "18:00:00"),
      deadlineType: "fixed",
      compensation: "예시 · 월 230만원 내외",
      summary: "서비스 로그 분석과 리포트 자동화, LLM 평가셋 정리를 함께 하는 채용연계형 인턴 예시 공고예요.",
      requirements: ["Python·SQL 기본 활용 능력", "데이터 분석 프로젝트 결과물"],
      preferred: ["BI 대시보드·Pandas 활용 경험", "공모전 수상 경력"],
      evidenceQuote: "예시 공고 — 실제 공고는 원문 사이트에서 확인해 주세요.",
      sourceUrl: KGU_JOB_NOTICE_URL,
      status: "verified",
      verifiedAt: null,
    },
    {
      id: "demo-pm-intern",
      source: "demo",
      company: "예시 · 모바일 커머스",
      title: "IT 서비스 기획(PM) 인턴",
      employmentType: "intern_exp",
      jobCategories: ["product_pm"],
      majors: [],
      fields: [],
      regions: ["seoul", "remote_hybrid"],
      targetGrades: [2, 3, 4],
      allowedStatuses: ["재학", "휴학", "졸업예정"],
      minGpa: null,
      requiredSpecs: ["folio"],
      preferredSkills: ["서비스 기획", "Figma", "GA4", "Notion"],
      requiredCerts: [],
      requiredLang: null,
      startsAt: relativeKstIso(nowMs, -5, "09:00:00"),
      endsAt: relativeKstIso(nowMs, 11, "18:00:00"),
      deadlineType: "fixed",
      compensation: "예시 · 월 215만원 내외",
      summary: "사용자 피드백 정리, 화면 설계서(와이어프레임) 작성, 지표 확인을 맡는 기획 인턴 예시 공고예요.",
      requirements: ["서비스 분석·개선 제안 포트폴리오 1건 이상"],
      preferred: ["Figma·GA4 사용 경험", "학생회·동아리 프로젝트 리딩"],
      evidenceQuote: "예시 공고 — 실제 공고는 원문 사이트에서 확인해 주세요.",
      sourceUrl: KGU_JOB_NOTICE_URL,
      status: "verified",
      verifiedAt: null,
    },
    {
      id: "demo-marketing-intern",
      source: "demo",
      company: "예시 · 브랜드/콘텐츠 기업",
      title: "디지털 마케팅·SNS 콘텐츠 인턴",
      employmentType: "intern_exp",
      jobCategories: ["marketing"],
      majors: ["경영", "미디어", "광고", "커뮤니케이션"],
      fields: ["인문·사회"],
      regions: ["seoul", "gyeonggi_incheon"],
      targetGrades: [2, 3, 4],
      allowedStatuses: ["재학", "휴학", "졸업예정"],
      minGpa: null,
      requiredSpecs: ["folio"],
      preferredSkills: ["SNS 운영", "콘텐츠 기획", "GA4", "Excel"],
      requiredCerts: [],
      requiredLang: null,
      startsAt: relativeKstIso(nowMs, -3, "09:00:00"),
      endsAt: relativeKstIso(nowMs, 9, "23:59:00"),
      deadlineType: "fixed",
      compensation: "예시 · 월 210만원 내외",
      summary: "브랜드 SNS 캠페인 기획, 콘텐츠 제작, 성과 리포트 정리를 배우는 마케팅 인턴 예시 공고예요.",
      requirements: ["SNS 계정·블로그·콘텐츠 제작 포트폴리오"],
      preferred: ["공모전 수상 경력", "GA4·광고 리포트 기초 이해"],
      evidenceQuote: "예시 공고 — 실제 공고는 원문 사이트에서 확인해 주세요.",
      sourceUrl: KGU_JOB_NOTICE_URL,
      status: "verified",
      verifiedAt: null,
    },
    {
      id: "demo-audit-season",
      source: "demo",
      company: "예시 · 회계·세무법인",
      title: "회계·재무 시즌 인턴",
      employmentType: "field_practice",
      jobCategories: ["business_finance"],
      majors: ["경영", "회계", "세무", "경제"],
      fields: ["인문·사회"],
      regions: ["seoul", "metro_any"],
      targetGrades: [3, 4],
      allowedStatuses: ["재학", "휴학", "졸업예정"],
      minGpa: 3.2,
      requiredSpecs: ["cert", "lang"],
      preferredSkills: ["Excel", "회계원리", "재무분석"],
      requiredCerts: ["전산회계 1급"],
      requiredLang: "토익 750점 이상 우대",
      startsAt: relativeKstIso(nowMs, -7, "09:00:00"),
      endsAt: relativeKstIso(nowMs, 21, "18:00:00"),
      deadlineType: "fixed",
      compensation: "예시 · 실습비 별도 안내",
      summary: "감사 시즌 데이터 대사, 증빙 문서 정리, Excel 분석을 돕는 회계·재무 인턴 예시 공고예요.",
      requirements: ["회계 기초 지식", "성실한 문서·데이터 검증 역량"],
      preferred: ["전산회계·재경관리사 자격증", "Excel 함수·피벗 활용"],
      evidenceQuote: "예시 공고 — 실제 공고는 원문 사이트에서 확인해 주세요.",
      sourceUrl: KGU_JOB_NOTICE_URL,
      status: "verified",
      verifiedAt: null,
    },
    {
      id: "demo-ux-design-intern",
      source: "demo",
      company: "예시 · 디자인 에이전시",
      title: "UI/UX · 브랜드 디자인 인턴",
      employmentType: "intern_exp",
      jobCategories: ["design_ux"],
      majors: ["시각", "디자인", "산업디자인"],
      fields: ["예체능"],
      regions: ["seoul", "gyeonggi_incheon", "remote_hybrid"],
      targetGrades: [],
      allowedStatuses: ["재학", "휴학", "졸업예정"],
      minGpa: null,
      requiredSpecs: ["folio", "award"],
      preferredSkills: ["Figma", "UI/UX", "프로토타이핑", "Illustrator"],
      requiredCerts: [],
      requiredLang: null,
      startsAt: relativeKstIso(nowMs, -15, "09:00:00"),
      endsAt: null,
      deadlineType: "rolling",
      compensation: "예시 · 협의",
      summary: "웹·모바일 화면 디자인 시스템과 브랜드 그래픽 작업을 보조하는 인턴 예시 공고예요.",
      requirements: ["PDF 또는 웹 디자인 포트폴리오 필수"],
      preferred: ["Figma 컴포넌트 설계 경험", "디자인 공모전 수상"],
      evidenceQuote: "예시 공고 — 실제 공고는 원문 사이트에서 확인해 주세요.",
      sourceUrl: KGU_JOB_NOTICE_URL,
      status: "verified",
      verifiedAt: null,
    },
    {
      id: "demo-backend-entry",
      source: "demo",
      company: "예시 · 클라우드/B2B SaaS",
      title: "백엔드 개발 신입(채용연계형)",
      employmentType: "entry_fulltime",
      jobCategories: ["it_dev"],
      majors: ["컴퓨터", "소프트웨어", "정보통신"],
      fields: ["이공·자연"],
      regions: ["gyeonggi_incheon", "seoul"],
      targetGrades: [4],
      allowedStatuses: ["졸업예정", "재학"],
      minGpa: null,
      requiredSpecs: ["cert", "intern"],
      preferredSkills: ["Java", "Python", "SQL", "Git"],
      requiredCerts: ["정보처리기사"],
      requiredLang: null,
      startsAt: relativeKstIso(nowMs, -4, "09:00:00"),
      endsAt: relativeKstIso(nowMs, 35, "18:00:00"),
      deadlineType: "fixed",
      compensation: "예시 · 내규에 따름",
      summary: "API 서버 개발과 데이터베이스 운영을 담당하는 주니어 백엔드 개발자 예시 공고예요.",
      requirements: ["CS 기초 및 REST API 개발 경험"],
      preferred: ["인턴·현장실습 경험", "정보처리기사 자격증"],
      evidenceQuote: "예시 공고 — 실제 공고는 원문 사이트에서 확인해 주세요.",
      sourceUrl: KGU_JOB_NOTICE_URL,
      status: "verified",
      verifiedAt: null,
    },
  ];
}

export const DEMO_JOB_POSTINGS: readonly JobPosting[] = getDemoJobPostings();
