import assert from "node:assert/strict";
import { test } from "node:test";

import { parseJobAlioResponse } from "./job-alio.ts";
import { computeSkillImpact, evaluateJobForStudent, rankJobPostings } from "./job-matching.ts";
import {
  AI_JOB_EXTRACT_JSON_SCHEMA,
  AI_JOB_RECOMMEND_JSON_SCHEMA,
  aiJobExtractDraftSchema,
  aiJobRecommendationSchema,
  careerProfileSchema,
  jobPostingSchema,
  type CareerProfile,
  type JobPosting,
} from "./jobs.ts";

const NOW = "2026-12-20T12:00:00+09:00";

const SAMPLE_JOBS: readonly JobPosting[] = [
  {
    id: "job-frontend",
    source: "curated_db",
    company: "경기테크",
    title: "프론트엔드 개발 체험형 인턴",
    employmentType: "intern_exp",
    jobCategories: ["it_dev"],
    majors: ["컴퓨터공학"],
    fields: ["이공·자연"],
    regions: ["gyeonggi_incheon", "seoul"],
    targetGrades: [3, 4],
    allowedStatuses: ["재학", "졸업예정"],
    minGpa: 3.0,
    requiredSpecs: ["folio"],
    preferredSkills: ["React", "TypeScript"],
    requiredCerts: [],
    requiredLang: null,
    startsAt: "2026-12-10T09:00:00+09:00",
    endsAt: "2026-12-25T18:00:00+09:00",
    deadlineType: "fixed",
    compensation: "월 220만원",
    summary: "웹 프론트엔드 UI 개발 체험형 인턴십입니다.",
    requirements: ["React 기초 역량", "포트폴리오 제출"],
    preferred: ["TypeScript 경험"],
    evidenceQuote: "마감: 2026-12-25 18:00",
    sourceUrl: "https://job.kyonggi.ac.kr/ko/intro/notice",
    status: "verified",
    verifiedAt: NOW,
  },
  {
    id: "job-public",
    source: "job_alio",
    company: "한국수자원공사",
    title: "행정 청년인턴(체험형)",
    employmentType: "intern_exp",
    jobCategories: ["public_admin", "business_finance"],
    majors: [],
    fields: [],
    regions: ["nationwide"],
    targetGrades: [],
    allowedStatuses: [],
    minGpa: null,
    requiredSpecs: ["cert", "lang"],
    preferredSkills: ["Excel"],
    requiredCerts: ["컴퓨터활용능력 1급"],
    requiredLang: "토익 700점 이상",
    startsAt: "2026-12-01T09:00:00+09:00",
    endsAt: "2027-01-10T18:00:00+09:00",
    deadlineType: "fixed",
    compensation: null,
    summary: "행정 지원 청년인턴",
    requirements: ["청년(만 34세 이하)"],
    preferred: ["컴활 1급 우대"],
    evidenceQuote: "청년(만 34세 이하)",
    sourceUrl: "https://job.alio.go.kr/recruitview.do?idx=99999",
    status: "verified",
    verifiedAt: NOW,
  },
  {
    id: "job-closed",
    source: "curated_db",
    company: "지난회사",
    title: "마감된 마케팅 인턴",
    employmentType: "intern_exp",
    jobCategories: ["marketing"],
    majors: [],
    fields: [],
    regions: ["seoul"],
    targetGrades: [],
    allowedStatuses: [],
    minGpa: null,
    requiredSpecs: [],
    preferredSkills: [],
    requiredCerts: [],
    requiredLang: null,
    startsAt: "2026-11-01T09:00:00+09:00",
    endsAt: "2026-12-01T18:00:00+09:00",
    deadlineType: "fixed",
    compensation: null,
    summary: "종료된 공고",
    requirements: [],
    preferred: [],
    evidenceQuote: "2026-12-01 마감",
    sourceUrl: "https://example.org/closed",
    status: "verified",
    verifiedAt: NOW,
  },
];

const DEV_PROFILE: CareerProfile = {
  major: "AI컴퓨터공학부",
  major2: "",
  field: "이공·자연",
  year: 3,
  status: "재학",
  gpa: 3.7,
  gpaMax: "4.5",
  certs: ["정보처리기사"],
  langScores: [],
  specs: ["folio", "cert"],
  targetRoles: ["it_dev"],
  employmentTypes: ["intern_exp"],
  preferredRegions: ["metro_any"],
  skills: ["React", "TypeScript"],
  availability: "vacation",
  bio: "동아리에서 React 웹 서비스 개발 경험이 있어요.",
};

test("jobPostingSchema는 원문 주소 없는 항목과 잘못된 프로토콜을 거부한다", () => {
  const valid = jobPostingSchema.safeParse(SAMPLE_JOBS[0]);
  assert.equal(valid.success, true);

  const badUrl = jobPostingSchema.safeParse({
    ...SAMPLE_JOBS[0],
    sourceUrl: "javascript:alert(1)",
  });
  assert.equal(badUrl.success, false);
});

test("careerProfileSchema는 strict 모드로 PII 필드 유입을 거부한다", () => {
  assert.equal(careerProfileSchema.safeParse(DEV_PROFILE).success, true);
  assert.equal(
    careerProfileSchema.safeParse({ ...DEV_PROFILE, realName: "홍길동" }).success,
    false,
  );
  assert.equal(
    careerProfileSchema.safeParse({ ...DEV_PROFILE, studentId: "202312345" }).success,
    false,
  );
});

test("1차 매칭 엔진은 적합도 순 정렬, 자격 미충족/마감 분리, 부족 스펙 임팩트를 정확히 계산한다", () => {
  const ranked = rankJobPostings(SAMPLE_JOBS, DEV_PROFILE, NOW);
  assert.equal(ranked[0]?.job.id, "job-frontend");
  assert.ok((ranked[0]?.score ?? 0) >= 85);
  assert.equal(ranked[0]?.daysLeft, 5);
  assert.equal(ranked[0]?.phase, "open");
  assert.equal(ranked[2]?.job.id, "job-closed");
  assert.equal(ranked[2]?.phase, "closed");

  const lowGpa = evaluateJobForStudent(
    SAMPLE_JOBS[0]!,
    { ...DEV_PROFILE, gpa: 2.5 },
    NOW,
  );
  assert.equal(lowGpa.eligible, false);
  assert.ok(lowGpa.ineligibleReasons.length > 0);

  const impact = computeSkillImpact(ranked);
  assert.ok(impact.some((item) => item.key === "spec:lang"));
});

test("AI JSON Schema와 Zod 스키마 최상위 키가 정확히 일치한다", () => {
  assert.deepEqual(
    Object.keys(AI_JOB_RECOMMEND_JSON_SCHEMA.properties).sort(),
    Object.keys(aiJobRecommendationSchema.shape).sort(),
  );
  assert.deepEqual(
    Object.keys(AI_JOB_EXTRACT_JSON_SCHEMA.properties).sort(),
    Object.keys(aiJobExtractDraftSchema.shape).sort(),
  );
});

test("잡알리오 응답 파서는 진행 중 공고만 정규화하고 마감 공고는 제외한다", () => {
  const raw = {
    resultCode: 200,
    result: [
      {
        recrutPblntSn: 123456,
        instNm: "국민건강보험공단",
        recrutPbancTtl: "2027년 상반기 청년인턴(체험형) 채용",
        pbancBgngYmd: "20261215",
        pbancEndYmd: "20270105",
        hireTypeNmLst: "청년인턴(체험형)",
        ncsCdNmLst: "정보통신,경영·회계·사무",
        workRgnNmLst: "서울,경기",
        aplyQlfcCn: "만 34세 이하 청년\n토익 700점 이상 우대",
        prefCn: "정보처리기사 자격증 우대",
        ongoingYn: "Y",
      },
      {
        recrutPblntSn: 111111,
        instNm: "지난기관",
        recrutPbancTtl: "종료된 공고",
        pbancEndYmd: "20261201",
        ongoingYn: "Y",
      },
    ],
  };

  const parsed = parseJobAlioResponse(raw, "2026-12-20");
  assert.ok(parsed);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0]?.source, "job_alio");
  assert.equal(parsed[0]?.employmentType, "intern_exp");
  assert.equal(parsed[0]?.sourceUrl, "https://job.alio.go.kr/recruitview.do?idx=123456");
  assert.ok(parsed[0]?.jobCategories.includes("it_dev"));
  assert.ok(parsed[0]?.requiredSpecs.includes("lang"));
  assert.ok(parsed[0]?.regions.includes("metro_any"));

  assert.equal(parseJobAlioResponse({ unexpected: true }, "2026-12-20"), null);
});
