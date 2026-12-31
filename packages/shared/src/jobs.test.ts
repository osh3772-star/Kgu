import assert from "node:assert/strict";
import { test } from "node:test";

import { parseJobAlioResponse } from "./job-alio.ts";
import { judgeLanguage } from "./job-language.ts";
import { jobLimit, studentLimit } from "./job-limits.ts";
import { computeSkillImpact, evaluateJobForStudent, JOB_SCORE_PARTS, rankJobPostings } from "./job-matching.ts";
import { parseSaraminResponse } from "./job-saramin.ts";
import {
  AI_JOB_EXTRACT_JSON_SCHEMA,
  AI_JOB_RECOMMEND_JSON_SCHEMA,
  aiJobExtractDraftSchema,
  aiJobRecommendationSchema,
  careerProfileSchema,
  jobPatchSchema,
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

test("부분 일치 오탐을 막고 별칭·기타 지역·잡알리오/사람인 경계 케이스를 정확히 처리한다", () => {
  // 기술 'C'는 React/Excel/Docker를 충족하지 않고, 'Go'는 Google Analytics를 충족하지 않아야 한다.
  const skillJob: JobPosting = {
    ...SAMPLE_JOBS[0]!,
    id: "job-skill-check",
    preferredSkills: ["React", "Excel", "Docker", "Google Analytics"],
  };
  const evaluated = evaluateJobForStudent(
    skillJob,
    { ...DEV_PROFILE, skills: ["C", "Go"] },
    NOW,
  );
  assert.deepEqual(evaluated.missingSkills, ["React", "Excel", "Docker", "Google Analytics"]);

  // 별칭(js -> JavaScript)은 정확히 매칭된다.
  const jsJob: JobPosting = {
    ...SAMPLE_JOBS[0]!,
    id: "job-js-alias",
    preferredSkills: ["JavaScript"],
  };
  const jsEval = evaluateJobForStudent(jsJob, { ...DEV_PROFILE, skills: ["JS"] }, NOW);
  assert.deepEqual(jsEval.missingSkills, []);

  // 지방(other_local) 공고는 서울 희망 학생에게 불일치 감점(5점), 전국 희망 학생에겐 15점이다.
  const busanJob: JobPosting = {
    ...SAMPLE_JOBS[0]!,
    id: "job-busan",
    regions: ["other_local"],
  };
  const seoulEval = evaluateJobForStudent(
    busanJob,
    { ...DEV_PROFILE, preferredRegions: ["seoul"] },
    NOW,
  );
  const nationwideEval = evaluateJobForStudent(
    busanJob,
    { ...DEV_PROFILE, preferredRegions: ["nationwide"] },
    NOW,
  );
  assert.ok(nationwideEval.score > seoulEval.score);

  // 잡알리오: 인턴 공고는 '인턴 경험 필요'를 오추론하지 않고, 부산은 other_local, '·'은 보존, 무일련번호 ID는 고유 해시로 분리.
  const alioParsed = parseJobAlioResponse(
    {
      result: [
        {
          instNm: "부산기관",
          recrutPbancTtl: "청년인턴(체험형) A",
          pbancEndYmd: "20270115",
          hireTypeNmLst: "청년인턴(체험형)",
          workRgnNmLst: "부산 본사",
          aplyQlfcCn: "인문·사회 계열 전공자\n청년인턴 모집",
          srcUrl: "https://example.org/a",
        },
        {
          instNm: "부산기관",
          recrutPbancTtl: "청년인턴(체험형) B",
          pbancEndYmd: "20270115",
          hireTypeNmLst: "청년인턴(체험형)",
          workRgnNmLst: "부산",
          srcUrl: "https://example.org/b",
        },
      ],
    },
    "2026-12-20",
  );
  assert.ok(alioParsed && alioParsed.length === 2);
  assert.notEqual(alioParsed[0]!.id, alioParsed[1]!.id);
  assert.deepEqual(alioParsed[0]!.regions, ["other_local"]);
  assert.equal(alioParsed[0]!.requiredSpecs.includes("intern"), false);
  assert.equal(alioParsed[0]!.requirements[0], "인문·사회 계열 전공자");

  // 2글자 전공 단방향 매칭 및 비일치 차단 + 자격증 급수 구분.
  const bizJob: JobPosting = { ...SAMPLE_JOBS[0]!, id: "job-biz", majors: ["경영"] };
  assert.ok(evaluateJobForStudent(bizJob, { ...DEV_PROFILE, major: "경영학부" }, NOW).matched.includes("전공 우대·일치"));
  assert.equal(evaluateJobForStudent(bizJob, { ...DEV_PROFILE, major: "AI컴퓨터공학부" }, NOW).matched.includes("전공 우대·일치"), false);

  const acctJob: JobPosting = { ...SAMPLE_JOBS[0]!, id: "job-acct", majors: ["회계", "세무"] };
  assert.ok(evaluateJobForStudent(acctJob, { ...DEV_PROFILE, major: "회계세무학전공" }, NOW).matched.includes("전공 우대·일치"));

  const statJob: JobPosting = { ...SAMPLE_JOBS[0]!, id: "job-stat", majors: ["통계"] };
  assert.ok(evaluateJobForStudent(statJob, { ...DEV_PROFILE, major: "응용통계학과" }, NOW).matched.includes("전공 우대·일치"));

  const histJob: JobPosting = { ...SAMPLE_JOBS[0]!, id: "job-hist", majors: ["역사"] };
  assert.equal(evaluateJobForStudent(histJob, { ...DEV_PROFILE, major: "사학과" }, NOW).matched.includes("전공 우대·일치"), false);

  const certJob: JobPosting = { ...SAMPLE_JOBS[0]!, id: "job-cert-grade", requiredCerts: ["컴퓨터활용능력1급"] };
  assert.deepEqual(evaluateJobForStudent(certJob, { ...DEV_PROFILE, certs: ["컴퓨터활용능력"] }, NOW).missingCerts, ["컴퓨터활용능력1급"]);
  assert.deepEqual(evaluateJobForStudent(certJob, { ...DEV_PROFILE, certs: ["컴퓨터활용능력 1급"] }, NOW).missingCerts, []);

  // 사람인: 영문 단어 경계 및 빈 회사명 건너뛰기.
  const saraminParsed = parseSaraminResponse({
    jobs: {
      job: [
        {
          id: "1",
          url: "https://example.org/s1",
          company: { detail: { name: "테스트사" } },
          position: { title: "Recruiter / Email Maintenance", location: { name: "대전" } },
        },
        {
          id: "2",
          url: "https://example.org/s2",
          company: { detail: { name: "   " } },
          position: { title: "Blank Company" },
        },
      ],
    },
  });
  assert.ok(saraminParsed && saraminParsed.length === 1);
  assert.deepEqual(saraminParsed[0]!.jobCategories, ["other"]);
  assert.deepEqual(saraminParsed[0]!.regions, ["other_local"]);

  // jobPatchSchema: 빈 문자열 -> null, 시작/마감 역순 거부.
  const patched = jobPatchSchema.safeParse({ requiredLang: "", compensation: "   " });
  assert.equal(patched.success, true);
  if (patched.success) {
    assert.equal(patched.data.requiredLang, null);
    assert.equal(patched.data.compensation, null);
  }
  const badRange = jobPatchSchema.safeParse({
    startsAt: "2027-01-10T09:00:00+09:00",
    endsAt: "2027-01-01T18:00:00+09:00",
  });
  assert.equal(badRange.success, false);
});

test("화면에 보여 주는 점수 구성은 합이 100점이고, 조건이 다 맞으면 실제로 100점이 나온다", () => {
  assert.equal(JOB_SCORE_PARTS.reduce((sum, part) => sum + part.max, 0), 100);
  const job = SAMPLE_JOBS[0];
  assert.ok(job);
  const perfect: CareerProfile = {
    ...DEV_PROFILE,
    major: "컴퓨터공학전공",
    specs: ["folio"],
    skills: ["React", "TypeScript"],
    targetRoles: ["it_dev"],
    employmentTypes: ["intern_exp"],
    preferredRegions: ["seoul"],
    availability: "vacation",
  };
  assert.equal(evaluateJobForStudent(job, perfect, NOW).score, 100);
});

test("희망 직무를 안 고른 학생은 학과와 가까운 직무 공고가 먼저 온다", () => {
  const base = SAMPLE_JOBS[0]!;
  const post = (id: string, jobCategories: JobPosting["jobCategories"], over: Partial<JobPosting> = {}): JobPosting => ({
    ...base, id, title: id, jobCategories, majors: [], fields: [], targetGrades: [], preferredSkills: [], requiredSpecs: [], ...over,
  });
  // 2026-12-23 운영에서 회계 전공 학생의 맨 위 30건이 의사 초빙·운전원 공고였다
  const doctor = post("의사 초빙", ["health_medical"], { requiredSpecs: ["cert"], requirements: ["전문의자격증 소지자"] });
  const office = post("회계 사무", ["business_finance"]);
  const student: CareerProfile = {
    ...DEV_PROFILE, major: "회계세무학전공", field: "인문·사회", targetRoles: [], certs: ["전산세무 2급"], specs: ["cert"], skills: [],
  };
  const [first, second] = rankJobPostings([doctor, office], student, NOW);
  assert.equal(first?.job.id, "회계 사무");
  assert.ok(first?.matched.includes("전공과 가까운 직무"));
  assert.equal(second?.matched.length, second?.matched.filter((item) => item !== "자격증").length);
  // 희망 직무를 고르면 그것이 먼저다
  assert.ok(evaluateJobForStudent(office, { ...student, targetRoles: ["business_finance"] }, NOW).score > (first?.score ?? 0));
});

test("정해진 사람만 뽑는 공고를 제목에서 가려내고, 회사 이름이나 일반 전형이 있는 공고는 그대로 둔다", () => {
  const read = (title: string, evidenceQuote = "") => jobLimit({ title, requirements: [], evidenceQuote });
  // 2026-12-24 운영 공고 제목 그대로
  for (const title of [
    "[에너지경제연구원] 공공기관 청년인턴(장애인제한경쟁) 채용 공고(운영지원팀)",
    "[한국수자원공사] 아산권지사 사회형평적 인재 단기계약근로자(사무관리_서무보조) 채용 공고(장애인 제한채용)",
    "2026년 제18차 청년인턴(장애인 제한경쟁-업무지원/감염관리실, 총무인사팀) 채용 공고",
    "[안산병원] 2026년도 하반기 청년(체험형)인턴 장애전형 채용 공고",
    "2026년 한국어촌어항공단 기간제계약직(사무지원(장애)) 제한경쟁 공개채용 공고",
    "2027년 한국폴리텍대학 동부산캠퍼스 체험형 청년인턴(장애) 채용 공고",
    "한국저작권보호원 2027년도 온라인 모니터링단(온라인 저작권 침해 재택근로자) 채용 공고 (장애인)",
    "계약직 단시간근로자-장애인(진단검사의학과) 채용 재공고",
    "2026-52(중증 장애인 청년인턴) 채용공고",
    "[세종] 2026년 12월 계약직(장애인체육선수) 채용공고",
  ]) {
    assert.deepEqual(read(title), { groups: ["disabled"], reason: "장애인만 지원할 수 있는 공고예요" }, title);
  }
  assert.deepEqual(read("한국형사·법무정책연구원 2026년도 제14차 채용공고[청년인턴, 취업지원대상자 제한경쟁]")?.groups, ["veteran"]);
  // 대상을 응시자격에 늘어놓는 사회형평 채용
  const social = read("2026년도 국토안전관리원 사회형평적 인재 채용 공고", "① 취업지원대상자 ② 장애인 ③ 기초생활수급자 ④ 한부모가족 지원대상자");
  assert.deepEqual(social?.groups, ["disabled", "veteran", "basic", "singleParent"]);
  assert.match(social?.reason ?? "", /등 정해진 사람만/);

  for (const title of [
    "[한국장애인고용공단 광주지역본부·전북지사] 2027년 기간제 근로자(체험형 청년인턴) 채용",
    "[대구보훈병원] 계약직(업무지원직-약무보조) 채용 공고",
    "[부산보훈병원] 청년인턴(체험형-일반 간호조무사) 긴급채용공고",
    "[제2026-128호] 2026년도 제2차 세종장애아동·발달장애인지원센터(권익옹호팀) 육아휴직 대체 기간제 계약직 채용 공고",
    "제주대학교병원 사업인력 계약직(발달장애인거점병원·행동발달증진센터_행동치료사) 모집공고",
    "[안산병원] 2026년도 하반기 청년(체험형)인턴 일반전형 채용 공고",
    "2026년도 제3차 정규직(부연구위원) 제한경쟁 채용 공고",
    "2027년 상반기 신입사원(일반, 장애인 제한경쟁) 채용 공고",
  ]) {
    assert.equal(read(title), null, title);
  }
  // 응시자격에 일반 전형과 섞여 나오면 누구나 볼 수 있어야 한다
  assert.equal(read("2027년 한국남동발전(주) 신입사원 채용공고", "[일반]제한없음, [보훈] 취업지원대상자, [장애] 장애인 등록자"), null);
});

test("재학생을 받지 않는 공고를 읽되, 대학원생 이야기나 지원할 수 있다는 말은 세지 않는다", () => {
  const read = (evidenceQuote: string) => studentLimit({ title: "청년인턴", requirements: [], evidenceQuote });
  const both = { enrolled: true, onLeave: true, graduating: false };
  assert.deepEqual(read("기업 등 취업이 결정된 자, 대학(원) 재·휴학생 응시불가"), both);
  assert.deepEqual(read("- 기졸업자 (휴학생, 재학생은 제외)"), both);
  assert.deepEqual(read("(전문)대학교 재학생 및 휴학생 또는 취업이 결정된 자는 응시 제외 대상자로 함"), both);
  assert.deepEqual(read("○ 재학생(졸업예정자 포함), 휴학생 제외"), { ...both, graduating: true });
  // 뒤에서 졸업예정자를 받아 준다고 적은 공고
  assert.deepEqual(read("대학(원) 재·휴학생 응시불가 / 해당분야의 학사학위 소지자(졸업예정자 포함)"), both);
  assert.deepEqual(read("재학생만 지원 가능(휴학생 제외)"), { enrolled: false, onLeave: true, graduating: false });
  const none = { enrolled: false, onLeave: false, graduating: false };
  for (const text of [
    "재학생 및 휴학생 지원 가능 (단, 졸업예정자 제외)",
    "박사학위 과정 재학·수료·휴학·취득자는 응시 불가",
    "석사·박사 통합과정 재학생은 3학기 이상을 이수한 자",
    "대학원 재학생 제외",
    "간호(학)과에 재학 중이며 2027년 2월 졸업 예정인 자 ※ 기졸업자는 지원 불가",
  ]) {
    assert.deepEqual(read(text), none, text);
  }
});

test("지원할 수 없는 공고는 점수가 높아도 뒤로 가고, 해당하는 학생에게는 그대로 보인다", () => {
  const base = SAMPLE_JOBS[1]!;
  const limited: JobPosting = { ...base, id: "limited", title: "공공기관 청년인턴(장애인제한경쟁) 채용 공고", requiredSpecs: [], requiredCerts: [], requiredLang: null, preferredSkills: [] };
  const open: JobPosting = { ...base, id: "open", title: "공공기관 청년인턴 채용 공고", requiredSpecs: ["lang", "cert"] };
  const student: CareerProfile = { ...DEV_PROFILE, targetRoles: ["public_admin"], certs: [], specs: [], langScores: [] };

  const ranked = rankJobPostings([limited, open], student, NOW);
  assert.deepEqual(ranked.map((entry) => [entry.job.id, entry.eligible]), [["open", true], ["limited", false]]);
  assert.ok((ranked[1]?.score ?? 0) > (ranked[0]?.score ?? 0));
  assert.deepEqual(ranked[1]?.ineligibleReasons, ["장애인만 지원할 수 있는 공고예요"]);
  // 지원할 수 없는 공고는 "하나만 더하면 유리해지는 스펙"에도 세지 않는다
  assert.deepEqual(computeSkillImpact(rankJobPostings([{ ...limited, requiredSpecs: ["award"] }, open], student, NOW)).map((item) => item.label).includes("공모전 수상"), false);

  assert.equal(rankJobPostings([limited, open], student, NOW, ["disabled"])[0]?.job.id, "limited");
  assert.equal(evaluateJobForStudent(limited, student, NOW, ["veteran"]).eligible, false);

  const graduatesOnly: JobPosting = { ...open, id: "grad", evidenceQuote: "기졸업자 (휴학생, 재학생은 제외)" };
  const as = (patch: Partial<CareerProfile>) => evaluateJobForStudent(graduatesOnly, { ...student, ...patch }, NOW);
  assert.deepEqual(as({ status: "재학" }).ineligibleReasons, ["재학생은 지원할 수 없는 공고예요"]);
  assert.deepEqual(as({ status: "휴학" }).ineligibleReasons, ["휴학생은 지원할 수 없는 공고예요"]);
  assert.equal(as({ status: null, year: 3 }).eligible, false);
  // 졸업 예정이거나 아무것도 모르면 막지 않고 확인하라고만 한다
  assert.deepEqual([as({ status: "졸업예정" }).eligible, as({ status: null, year: null }).eligible], [true, true]);
  assert.ok(as({ status: "졸업예정" }).checkItems.some((item) => item.includes("재학생을 받지 않는")));
});

test("공고가 찾는 자격증은 이름과 급수가 맞을 때만 맞는 조건으로 센다", () => {
  const job: JobPosting = {
    ...SAMPLE_JOBS[0]!, id: "cert-name", requiredSpecs: ["cert"], requiredCerts: [],
    requirements: ["컴퓨터활용능력 1급 이상 소지자 우대"], preferred: ["정보처리기사 우대"], evidenceQuote: "",
  };
  const with_ = (certs: string[]) => evaluateJobForStudent(job, { ...DEV_PROFILE, certs }, NOW);
  assert.ok(with_(["정보처리기사"]).matched.includes("정보처리기사"));
  assert.ok(with_(["컴퓨터활용능력 1급"]).matched.includes("컴퓨터활용능력 1급"));
  const lower = with_(["컴퓨터활용능력 2급"]);
  assert.equal(lower.matched.includes("컴퓨터활용능력 2급"), false);
  assert.ok(lower.checkItems.some((item) => item.includes("내 자격증인지")));
  assert.ok(lower.score < with_(["컴퓨터활용능력 1급"]).score);
  // 자격증이 하나도 없으면 전처럼 부족한 스펙으로 남는다
  assert.deepEqual(evaluateJobForStudent(job, { ...DEV_PROFILE, certs: [], specs: [] }, NOW).missingSpecs, ["cert"]);
});

test("공고의 어학 기준을 내 점수와 견주고, 못 읽으면 판단하지 않는다", () => {
  const toeic = (score: string) => [{ test: "toeic", score }];
  // 2026-12-30 운영 공고에 실제로 적힌 글
  for (const text of ["TOEIC(750점)", "TOEIC(730점 이상)", "토익 700점이상", "TOEIC 700점 이상) 보유자"]) {
    assert.equal(judgeLanguage(text, toeic("760"))?.met, true, text);
    assert.equal(judgeLanguage(text, toeic("690"))?.met, false, text);
  }
  const either = "TOEIC: 700점 이상 / TOEIC-S: IM2 이상 /";
  assert.deepEqual(judgeLanguage(either, toeic("650")), { met: false, need: "TOEIC 700점", mine: "650점" });
  assert.equal(judgeLanguage(either, [...toeic("650"), { test: "toeic_speaking_after_2022_06_04", score: "IH" }])?.met, true);
  assert.equal(judgeLanguage("토익스피킹 IM2 이상", toeic("900")), null);
  assert.equal(judgeLanguage("OPIc IM3", [{ test: "opic", score: "im2" }])?.met, false);
  assert.equal(judgeLanguage("영어 능통자", toeic("900")), null);
  assert.equal(judgeLanguage("TOEIC 700점", []), null);
});

test("재학생(휴학생 제외)은 재학생이 지원할 수 있는 공고다", () => {
  const limit = (evidenceQuote: string) => studentLimit({ title: "인턴", requirements: [], evidenceQuote });
  assert.deepEqual(limit("4년제 대학 재학생(휴학생 제외)"), { enrolled: false, onLeave: true, graduating: false });
  assert.deepEqual(limit("재학생, 졸업예정자(대학원생 제외)"), { enrolled: false, onLeave: false, graduating: false });
  assert.equal(limit("재학생 및 휴학생 지원 불가").enrolled, true);
  assert.equal(limit("재학생(지원 불가)").enrolled, true);
  assert.equal(limit("재학생(졸업예정자 포함) 제외").enrolled, true);
});

test("공공기관 공고의 학력 칸: 석·박사만 뽑으면 학부생을 빼고, 고졸·대졸 채용은 확인하라고 한다", () => {
  const read = (acbgCondNmLst: string) => {
    const [job] = parseJobAlioResponse({ result: [{ recrutPblntSn: 1, instNm: "어느공단", recrutPbancTtl: "연구원 채용", pbancBgngYmd: "20261220", pbancEndYmd: "20270115", srcUrl: "https://example.go.kr/1", acbgCondNmLst }] }, "2026-12-31") ?? [];
    assert.ok(job);
    return job;
  };
  const judge = (education: string, over: Partial<CareerProfile> = {}) => {
    const { ineligibleReasons, checkItems } = evaluateJobForStudent(read(education), careerProfileSchema.parse({ major: "컴퓨터공학전공", year: 3, status: "재학", ...over }), "2026-12-31T12:00:00+09:00");
    return { out: ineligibleReasons.filter((text) => text.includes("학위")), ask: checkItems.filter((text) => /고졸 채용|졸업 시기/.test(text)).length };
  };
  assert.deepEqual(read("학력무관,대졸(4년)").education, ["학력무관", "대졸(4년)"]);
  assert.deepEqual(judge("석사,박사").out, ["석사·박사 학위가 있어야 지원할 수 있는 공고예요"]);
  for (const open of ["", "학력무관", "학력무관,박사", "고졸,대졸(4년)"]) assert.deepEqual(judge(open), { out: [], ask: 0 }, open);
  assert.deepEqual(judge("대졸(4년),석사,박사"), { out: [], ask: 1 });
  assert.deepEqual(judge("대졸(4년)", { status: "졸업예정", year: 4 }), { out: [], ask: 0 });
  assert.deepEqual(judge("고졸"), { out: [], ask: 1 });
});
