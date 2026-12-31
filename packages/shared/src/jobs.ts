import { z } from "zod";

import { isValidKstIso } from "./ai-extraction.ts";
import {
  careerAvailabilitySchema,
  careerSpecKeySchema,
  jobCategorySchema,
  jobDeadlineTypeSchema,
  jobEmploymentTypeSchema,
  jobRegionSchema,
  jobSourceSchema,
  jobStatusSchema,
} from "./enums.ts";

/**
 * 인턴·취업 공고, 비식별 커리어 프로필, Gemini AI 추천/추출 스키마.
 *
 * 보안·데이터 원칙(AGENTS.md 4~5장):
 * - 모든 공개 공고에는 http(s) sourceUrl이 필수다.
 * - careerProfileSchema에는 이름·학번·연락처·캠퍼스·소득분위·취약계층 플래그를 절대 넣지 않는다.
 * - AI 출력은 구조화 출력(JSON Schema) + zod 재검증 + 후보 jobId 화이트리스트 검증을 거친다.
 */

const httpUrlSchema = z
  .string()
  .trim()
  .regex(/^https?:\/\/[^\s]+$/i, { message: "http(s) 주소여야 합니다." })
  .max(500);

const kstIsoOrNullSchema = z
  .string()
  .refine(isValidKstIso, {
    message: "시각은 2027-01-07T18:00:00+09:00 같은 한국 시간 ISO 형식이어야 합니다.",
  })
  .nullable();

const isoDateTimeOrNullSchema = z.iso.datetime({ offset: true }).nullable();

const academicStatusSchema = z.enum(["재학", "휴학", "졸업예정"]);
const gpaScaleSchema = z.enum(["4.5", "4.3", "4.0"]);

export const jobPostingSchema = z.object({
  id: z.string().trim().min(1).max(160),
  source: jobSourceSchema,
  company: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  employmentType: jobEmploymentTypeSchema,
  jobCategories: z.array(jobCategorySchema).max(10),
  majors: z.array(z.string().trim().min(1).max(80)).max(20),
  fields: z.array(z.string().trim().min(1).max(40)).max(10),
  regions: z.array(jobRegionSchema).max(5),
  targetGrades: z.array(z.number().int().min(1).max(6)).max(6),
  allowedStatuses: z.array(academicStatusSchema).max(3),
  minGpa: z.number().min(0).max(4.5).nullable(),
  requiredSpecs: z.array(careerSpecKeySchema).max(5),
  preferredSkills: z.array(z.string().trim().min(1).max(40)).max(25),
  requiredCerts: z.array(z.string().trim().min(1).max(80)).max(15),
  requiredLang: z.string().trim().min(1).max(120).nullable(),
  startsAt: isoDateTimeOrNullSchema,
  endsAt: isoDateTimeOrNullSchema,
  deadlineType: jobDeadlineTypeSchema,
  compensation: z.string().trim().min(1).max(200).nullable(),
  summary: z.string().trim().max(1500),
  requirements: z.array(z.string().trim().min(1).max(300)).max(25),
  preferred: z.array(z.string().trim().min(1).max(300)).max(25),
  evidenceQuote: z.string().trim().max(1000),
  /** 공공기관 공고의 학력 칸(학력무관·고졸·대졸(4년)·석사·박사 등). 칸이 없는 출처는 비운다 */
  education: z.array(z.string().max(20)).max(8).optional(),
  sourceUrl: httpUrlSchema,
  status: jobStatusSchema,
  verifiedAt: isoDateTimeOrNullSchema,
  updatedAt: isoDateTimeOrNullSchema.optional(),
  rejectReason: z.string().trim().min(1).max(500).nullable().optional(),
});

export type JobPosting = z.infer<typeof jobPostingSchema>;

export const langScoreEntrySchema = z.object({
  test: z.string().trim().min(1).max(40),
  score: z.string().trim().min(1).max(40),
});

/**
 * 비식별 커리어 프로필(.strict()로 예상치 못한 PII 필드가 섞여 들어오는 것을 거부한다).
 */
export const careerProfileSchema = z
  .object({
    major: z.string().trim().max(80).default(""),
    major2: z.string().trim().max(80).default(""),
    field: z.string().trim().max(40).default(""),
    year: z.number().int().min(1).max(6).nullable().default(null),
    status: academicStatusSchema.nullable().default(null),
    gpa: z.number().min(0).max(4.5).nullable().default(null),
    gpaMax: gpaScaleSchema.nullable().default(null),
    certs: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
    langScores: z.array(langScoreEntrySchema).max(10).default([]),
    specs: z.array(careerSpecKeySchema).max(5).default([]),
    targetRoles: z.array(jobCategorySchema).max(5).default([]),
    employmentTypes: z.array(jobEmploymentTypeSchema).max(5).default([]),
    preferredRegions: z.array(jobRegionSchema).max(5).default([]),
    skills: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
    availability: careerAvailabilitySchema.nullable().default(null),
    bio: z.string().trim().max(300).default(""),
  })
  .strict();

export type CareerProfile = z.infer<typeof careerProfileSchema>;

export const aiJobRecommendRequestSchema = z
  .object({
    profile: careerProfileSchema,
    filters: z
      .object({
        employmentTypes: z.array(jobEmploymentTypeSchema).max(5).optional(),
        categories: z.array(jobCategorySchema).max(10).optional(),
        regions: z.array(jobRegionSchema).max(5).optional(),
      })
      .strict()
      .optional(),
    /** 서버 공고 풀이 비어 있을 때(로컬/체험) 클라이언트가 넘기는 체험 후보(최대 20건). */
    candidates: z.array(jobPostingSchema).max(20).optional(),
  })
  .strict();

export type AiJobRecommendRequest = z.infer<typeof aiJobRecommendRequestSchema>;

const answerText = (max: number) =>
  z
    .string()
    .trim()
    .min(1, { message: "빈 문자열은 쓸 수 없습니다." })
    .max(max, { message: `${max}자 이하로 써 주세요.` });

export const aiJobMatchGradeSchema = z.enum(["강력 추천", "추천", "도전"]);
export type AiJobMatchGrade = z.infer<typeof aiJobMatchGradeSchema>;

export const aiJobRecommendItemSchema = z.object({
  jobId: answerText(160),
  matchGrade: aiJobMatchGradeSchema,
  matchScore: z.number().int().min(0).max(100),
  headlineReason: answerText(180),
  strengths: z.array(answerText(140)).max(5),
  gaps: z.array(answerText(140)).max(5),
  prepTips: z.array(answerText(180)).max(4),
});

export type AiJobRecommendItem = z.infer<typeof aiJobRecommendItemSchema>;

export const aiSkillRoadmapItemSchema = z.object({
  item: answerText(80),
  kind: z.enum(["cert", "lang", "skill", "spec"]),
  why: answerText(180),
  action: answerText(180),
});

export type AiSkillRoadmapItem = z.infer<typeof aiSkillRoadmapItemSchema>;

export const aiJobRecommendationSchema = z.object({
  overallSummary: answerText(500),
  recommendations: z.array(aiJobRecommendItemSchema).max(8),
  skillRoadmap: z.array(aiSkillRoadmapItemSchema).max(3),
  caution: answerText(300),
});

export type AiJobRecommendation = z.infer<typeof aiJobRecommendationSchema>;

/** 추천 한 번이 지나는 단계. 공고 모으기 → 고르고 쓰기 → 검사 → (걸린 것만) 다시 쓰기 */
export const jobRecommendStageSchema = z.enum(["collect", "write", "review", "rewrite"]);
export type JobRecommendStage = z.infer<typeof jobRecommendStageSchema>;

/** `accept`에 이 값을 넣어 추천을 부르면 진행 단계를 한 줄에 하나씩 먼저 보내고, 마지막 줄에 결과를 보낸다. */
export const JOB_RECOMMEND_STREAM_TYPE = "application/x-ndjson";

export const jobRecommendStreamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stage"), stage: jobRecommendStageSchema }),
  /** status·body는 단계를 보내지 않을 때의 HTTP 상태·본문과 같다 */
  z.object({ type: z.literal("done"), status: z.number().int(), body: z.unknown() }),
]);
export type JobRecommendStreamEvent = z.infer<typeof jobRecommendStreamEventSchema>;

/** Gemini 구조화 출력용 JSON Schema (aiJobRecommendationSchema와 1:1 일치). */
export const AI_JOB_RECOMMEND_JSON_SCHEMA = {
  type: "object",
  properties: {
    overallSummary: {
      type: "string",
      description: "이 학생의 현재 스펙 위치와 지원 전략을 쉬운 한국어('~해요'체) 2~3문장으로 요약.",
    },
    recommendations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          jobId: {
            type: "string",
            description: "반드시 <jobs> 목록에 있는 id를 글자 그대로 복사한다.",
          },
          matchGrade: {
            type: "string",
            enum: ["강력 추천", "추천", "도전"],
            description: "1차 규칙 점수와 조건 충족도를 근거로 추천 등급 선택.",
          },
          matchScore: {
            type: "integer",
            minimum: 0,
            maximum: 100,
            description: "학생 조건과 공고 요구사항의 적합도 점수(0~100).",
          },
          headlineReason: {
            type: "string",
            description: "이 공고가 왜 맞는지(또는 왜 도전인지) 한 줄 이유.",
          },
          strengths: {
            type: "array",
            items: { type: "string" },
            description: "학생이 이미 갖춘 강점 매칭 항목(최대 4개).",
          },
          gaps: {
            type: "array",
            items: { type: "string" },
            description: "부족하거나 원문에서 꼭 확인해야 하는 항목(최대 4개).",
          },
          prepTips: {
            type: "array",
            items: { type: "string" },
            description: "자소서·포트폴리오·면접에서 어필할 준비 팁(최대 3개).",
          },
        },
        required: [
          "jobId",
          "matchGrade",
          "matchScore",
          "headlineReason",
          "strengths",
          "gaps",
          "prepTips",
        ],
      },
      description: "후보 중 학생에게 가장 적합한 공고 최대 8건(적합 순).",
    },
    skillRoadmap: {
      type: "array",
      items: {
        type: "object",
        properties: {
          item: { type: "string", description: "보강하면 좋은 자격증·어학·기술·스펙 이름." },
          kind: {
            type: "string",
            enum: ["cert", "lang", "skill", "spec"],
            description: "항목 종류.",
          },
          why: { type: "string", description: "공고 후보 근거로 왜 도움이 되는지 한 줄." },
          action: { type: "string", description: "학생이 당장 해볼 수 있는 작은 실천 한 줄." },
        },
        required: ["item", "kind", "why", "action"],
      },
      description: "지금 준비하면 지원 폭이 가장 커지는 스펙/역량 최대 3개.",
    },
    caution: {
      type: "string",
      description: "최종 자격 요건과 마감 시각은 반드시 원문 공고에서 확인하라는 안내 한 줄.",
    },
  },
  required: ["overallSummary", "recommendations", "skillRoadmap", "caution"],
} as const;

export const aiJobExtractRequestSchema = z
  .object({
    title: z.string().trim().max(200).optional(),
    sourceUrl: httpUrlSchema,
    rawText: z.string().trim().min(10, { message: "공고 본문을 10자 이상 입력해 주세요." }).max(20_000),
  })
  .strict();

export type AiJobExtractRequest = z.infer<typeof aiJobExtractRequestSchema>;

const trimmedNonEmpty = z
  .string()
  .trim()
  .min(1, { message: "빈 문자열은 쓸 수 없습니다. 모르면 null 또는 빈 배열로 두세요." });

export const aiJobExtractDraftSchema = z
  .object({
    company: trimmedNonEmpty.max(120),
    title: trimmedNonEmpty.max(200),
    employmentType: jobEmploymentTypeSchema,
    jobCategories: z.array(jobCategorySchema).max(10),
    majors: z.array(trimmedNonEmpty.max(80)).max(20),
    fields: z.array(trimmedNonEmpty.max(40)).max(10),
    regions: z.array(jobRegionSchema).max(5),
    targetGrades: z.array(z.number().int().min(1).max(6)).max(6),
    allowedStatuses: z.array(academicStatusSchema).max(3),
    minGpa: z.number().min(0).max(4.5).nullable(),
    requiredSpecs: z.array(careerSpecKeySchema).max(5),
    preferredSkills: z.array(trimmedNonEmpty.max(40)).max(25),
    requiredCerts: z.array(trimmedNonEmpty.max(80)).max(15),
    requiredLang: trimmedNonEmpty.max(120).nullable(),
    startsAt: kstIsoOrNullSchema,
    endsAt: kstIsoOrNullSchema,
    deadlineType: jobDeadlineTypeSchema,
    compensation: trimmedNonEmpty.max(200).nullable(),
    summary: z.string().trim().min(1).max(1500),
    requirements: z.array(trimmedNonEmpty.max(300)).max(25),
    preferred: z.array(trimmedNonEmpty.max(300)).max(25),
    evidenceQuote: trimmedNonEmpty.max(1000),
  })
  .refine(
    (value) =>
      value.startsAt === null ||
      value.endsAt === null ||
      Date.parse(value.endsAt) >= Date.parse(value.startsAt),
    { message: "마감(endsAt)이 시작(startsAt)보다 빠를 수 없습니다.", path: ["endsAt"] },
  );

export type AiJobExtractDraft = z.infer<typeof aiJobExtractDraftSchema>;

const nullableString = { type: ["string", "null"] } as const;

export const AI_JOB_EXTRACT_JSON_SCHEMA = {
  type: "object",
  properties: {
    company: { type: "string", description: "기업 또는 기관명." },
    title: { type: "string", description: "채용·인턴 공고 제목." },
    employmentType: {
      type: "string",
      enum: [...jobEmploymentTypeSchema.options],
      description: "intern_exp(체험형 인턴), intern_hire(채용연계형 인턴), field_practice(현장실습), entry_fulltime(신입·정규직), contract(단기·계약).",
    },
    jobCategories: {
      type: "array",
      items: { type: "string", enum: [...jobCategorySchema.options] },
      description: "해당 직무군 배열.",
    },
    majors: {
      type: "array",
      items: { type: "string" },
      description: "특정 전공 제한·우대 시 전공명. 무관이면 빈 배열.",
    },
    fields: {
      type: "array",
      items: { type: "string" },
      description: "계열(인문·사회, 이공·자연, 의약·보건, 예체능, 교육, 기타). 무관이면 빈 배열.",
    },
    regions: {
      type: "array",
      items: { type: "string", enum: [...jobRegionSchema.options] },
      description: "근무 지역 코드 배열.",
    },
    targetGrades: {
      type: "array",
      items: { type: "integer", minimum: 1, maximum: 6 },
      description: "대상 학년. 제한 없으면 빈 배열.",
    },
    allowedStatuses: {
      type: "array",
      items: { type: "string", enum: ["재학", "휴학", "졸업예정"] },
      description: "지원 가능한 학적. 언급 없으면 빈 배열.",
    },
    minGpa: {
      type: ["number", "null"],
      minimum: 0,
      maximum: 4.5,
      description: "최소 평점(원문에 명시된 경우만). 없으면 null.",
    },
    requiredSpecs: {
      type: "array",
      items: { type: "string", enum: [...careerSpecKeySchema.options] },
      description: "요구/핵심 스펙(cert=자격증, lang=어학, folio=포트폴리오, award=공모전 수상, intern=인턴 경험).",
    },
    preferredSkills: {
      type: "array",
      items: { type: "string" },
      description: "요구·우대 기술/도구/역량 키워드(예: Python, SQL, React, Figma, Excel).",
    },
    requiredCerts: {
      type: "array",
      items: { type: "string" },
      description: "명시된 자격증 이름(예: 정보처리기사, 컴활 1급).",
    },
    requiredLang: {
      ...nullableString,
      description: "어학 조건 원문 요약(예: 토익 700점 이상). 없으면 null.",
    },
    startsAt: {
      ...nullableString,
      description: "접수 시작 시각(한국 시간 ISO, 예: 2026-12-21T09:00:00+09:00). 없으면 null.",
    },
    endsAt: {
      ...nullableString,
      description: "접수 마감 시각(한국 시간 ISO, 예: 2027-01-10T18:00:00+09:00). 없으면 null.",
    },
    deadlineType: {
      type: "string",
      enum: [...jobDeadlineTypeSchema.options],
      description: "fixed(마감일 고정), rolling(상시), until_filled(채용 시 마감).",
    },
    compensation: {
      ...nullableString,
      description: "급여·실습비 원문 표기. 없으면 null.",
    },
    summary: {
      type: "string",
      description: "학생이 바로 이해할 쉬운 한국어 2문장 요약.",
    },
    requirements: {
      type: "array",
      items: { type: "string" },
      description: "지원 자격·필수 요건 목록. 없으면 빈 배열.",
    },
    preferred: {
      type: "array",
      items: { type: "string" },
      description: "우대 사항 목록. 없으면 빈 배열.",
    },
    evidenceQuote: {
      type: "string",
      description: "마감일 또는 핵심 자격이 적힌 원문 문장을 글자 그대로 한 줄 복사.",
    },
  },
  required: [
    "company",
    "title",
    "employmentType",
    "jobCategories",
    "majors",
    "fields",
    "regions",
    "targetGrades",
    "allowedStatuses",
    "minGpa",
    "requiredSpecs",
    "preferredSkills",
    "requiredCerts",
    "requiredLang",
    "startsAt",
    "endsAt",
    "deadlineType",
    "compensation",
    "summary",
    "requirements",
    "preferred",
    "evidenceQuote",
  ],
} as const;

export const manualJobCreateSchema = z
  .object({
    company: z.string().trim().min(1).max(120),
    title: z.string().trim().min(1).max(200),
    employmentType: jobEmploymentTypeSchema,
    jobCategories: z.array(jobCategorySchema).max(10).default([]),
    majors: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
    fields: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
    regions: z.array(jobRegionSchema).max(5).default([]),
    targetGrades: z.array(z.number().int().min(1).max(6)).max(6).default([]),
    allowedStatuses: z.array(academicStatusSchema).max(3).default([]),
    minGpa: z.number().min(0).max(4.5).nullable().optional(),
    requiredSpecs: z.array(careerSpecKeySchema).max(5).default([]),
    preferredSkills: z.array(z.string().trim().min(1).max(40)).max(25).default([]),
    requiredCerts: z.array(z.string().trim().min(1).max(80)).max(15).default([]),
    requiredLang: z.string().trim().max(120).nullable().optional(),
    startsAt: kstIsoOrNullSchema.optional(),
    endsAt: kstIsoOrNullSchema.optional(),
    deadlineType: jobDeadlineTypeSchema.default("fixed"),
    compensation: z.string().trim().max(200).nullable().optional(),
    summary: z.string().trim().max(1500).default(""),
    requirements: z.array(z.string().trim().min(1).max(300)).max(25).default([]),
    preferred: z.array(z.string().trim().min(1).max(300)).max(25).default([]),
    evidenceQuote: z.string().trim().max(1000).default(""),
    sourceUrl: httpUrlSchema,
    publishImmediately: z.boolean().default(false),
  })
  .strict()
  .refine(
    (value) =>
      !value.startsAt ||
      !value.endsAt ||
      Date.parse(value.endsAt) >= Date.parse(value.startsAt),
    {
      message: "마감 시각은 시작 시각보다 빠를 수 없어요.",
      path: ["endsAt"],
    },
  );

export type ManualJobCreateInput = z.infer<typeof manualJobCreateSchema>;

export const jobPatchSchema = z
  .object({
    company: z.string().trim().min(1).max(120).optional(),
    title: z.string().trim().min(1).max(200).optional(),
    employmentType: jobEmploymentTypeSchema.optional(),
    jobCategories: z.array(jobCategorySchema).max(10).optional(),
    majors: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
    fields: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    regions: z.array(jobRegionSchema).max(5).optional(),
    targetGrades: z.array(z.number().int().min(1).max(6)).max(6).optional(),
    allowedStatuses: z.array(academicStatusSchema).max(3).optional(),
    minGpa: z.number().min(0).max(4.5).nullable().optional(),
    requiredSpecs: z.array(careerSpecKeySchema).max(5).optional(),
    preferredSkills: z.array(z.string().trim().min(1).max(40)).max(25).optional(),
    requiredCerts: z.array(z.string().trim().min(1).max(80)).max(15).optional(),
    requiredLang: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? null : v),
      z.string().trim().min(1).max(120).nullable().optional(),
    ),
    startsAt: kstIsoOrNullSchema.optional(),
    endsAt: kstIsoOrNullSchema.optional(),
    deadlineType: jobDeadlineTypeSchema.optional(),
    compensation: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? null : v),
      z.string().trim().min(1).max(200).nullable().optional(),
    ),
    summary: z.string().trim().max(1500).optional(),
    requirements: z.array(z.string().trim().min(1).max(300)).max(25).optional(),
    preferred: z.array(z.string().trim().min(1).max(300)).max(25).optional(),
    evidenceQuote: z.string().trim().max(1000).optional(),
    sourceUrl: httpUrlSchema.optional(),
  })
  .strict()
  .refine(
    (data) =>
      !data.startsAt || !data.endsAt || Date.parse(data.endsAt) >= Date.parse(data.startsAt),
    {
      message: "마감 시각이 시작 시각보다 빠릅니다.",
      path: ["endsAt"],
    },
  );

export type JobPatchInput = z.infer<typeof jobPatchSchema>;

export const jobStatusPatchSchema = z
  .object({
    status: jobStatusSchema,
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export type JobStatusPatchInput = z.infer<typeof jobStatusPatchSchema>;

/**
 * 공개 공고 목록을 나눠 받는 쪽 수(`GET /api/jobs?page=1..3`). 한 쪽은 잡알리오 최신순 100건이다.
 * 한 요청이 한 쪽만 맡아서, 공고를 더 보여 줘도 요청 하나가 쓰는 Workers CPU는 늘지 않는다.
 * 3쪽인 까닭: 2026-12-22 진행 중 공고 447건 중 정보통신(NCS) 20건이 모두 앞 300건에 있었고, 그 뒤는 거의 병원·의료직이었다.
 */
export const JOBS_PAGE_COUNT = 3;

/** 같은 공고는 먼저 나온 것 하나만 남긴다. 쪽을 받는 사이 새 공고가 올라오면 밀린 공고가 다음 쪽에 또 나온다. */
export function uniqueJobPostings(jobs: readonly JobPosting[]): JobPosting[] {
  const seen = new Set<string>();
  return jobs.filter((job) => {
    if (seen.has(job.id)) return false;
    seen.add(job.id);
    return true;
  });
}

/** Workers `/api/jobs` 응답 형식. */
export const jobSourcesMetaSchema = z.object({
  db: z.number().int().min(0),
  alio: z.object({
    status: z.enum(["ok", "not_configured", "unavailable"]),
    count: z.number().int().min(0),
    stale: z.boolean().optional(),
  }),
  saramin: z.object({
    status: z.enum(["ok", "not_configured", "unavailable"]),
    count: z.number().int().min(0),
  }),
});

export type JobSourcesMeta = z.infer<typeof jobSourcesMetaSchema>;
