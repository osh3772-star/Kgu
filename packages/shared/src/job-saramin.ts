import { z } from "zod";

import type { JobCategory, JobEmploymentType, JobRegion } from "./enums.ts";
import type { JobPosting } from "./jobs.ts";

/**
 * 선택 확장: 사람인 Open API 응답 정규화 파서.
 * 외부 응답은 zod로 검증하고 형식이 맞지 않으면 null을 돌려준다.
 */

const saraminResponseSchema = z
  .object({
    jobs: z.object({
      job: z.array(
        z
          .object({
            id: z.union([z.string(), z.number()]),
            url: z.string(),
            company: z.object({ detail: z.object({ name: z.string() }).loose() }).loose(),
            position: z
              .object({
                title: z.string(),
                location: z.object({ name: z.string().optional() }).loose().optional(),
                "job-type": z.object({ name: z.string().optional() }).loose().optional(),
                "job-mid-code": z.object({ name: z.string().optional() }).loose().optional(),
              })
              .loose(),
            "posting-timestamp": z.union([z.string(), z.number()]).optional(),
            "expiration-timestamp": z.union([z.string(), z.number()]).optional(),
          })
          .loose(),
      ),
    }),
  })
  .loose();

function epochToKstIso(value: string | number | undefined): string | null {
  if (value === undefined) return null;
  const sec = Number(value);
  if (!Number.isFinite(sec) || sec <= 0) return null;
  return `${new Date(sec * 1000 + 9 * 3_600_000).toISOString().slice(0, 19)}+09:00`;
}

function mapSaraminType(raw: string | undefined): JobEmploymentType {
  const text = raw ?? "";
  if (/인턴/.test(text)) return "intern_exp";
  if (/계약|기간/.test(text)) return "contract";
  return "entry_fulltime";
}

function mapSaraminCategories(raw: string | undefined, title: string): JobCategory[] {
  const text = `${raw ?? ""} ${title}`;
  const out: JobCategory[] = [];
  if (/\b(?:IT|SW)\b|개발|소프트웨어|프론트|백엔드/.test(text)) out.push("it_dev");
  if (/\bAI\b|데이터|인공지능/.test(text)) out.push("data_ai");
  if (/\bPM\b|기획|서비스/.test(text)) out.push("product_pm");
  if (/마케팅|홍보|광고/.test(text)) out.push("marketing");
  if (/\b(?:UX|UI)\b|디자인/.test(text)) out.push("design_ux");
  if (/경영|회계|재무|세무/.test(text)) out.push("business_finance");
  if (/영업|제휴|판매/.test(text)) out.push("sales_bd");
  if (/공무원|공공|행정|법무/.test(text)) out.push("public_admin");
  if (/기계|전기|전자|건설|건축|화학|생산|품질|설계/.test(text)) out.push("engineering");
  if (/교육|강사|연구원/.test(text)) out.push("education_research");
  if (/의료|간호|병원|보건/.test(text)) out.push("health_medical");
  if (/사회복지|상담/.test(text)) out.push("social_welfare");
  if (/방송|공연|예술|출판|영상/.test(text)) out.push("media_arts");
  if (/호텔|여행|관광|외식|조리|스포츠/.test(text)) out.push("hospitality_tourism");
  if (/물류|운송|유통/.test(text)) out.push("logistics");
  return out.length > 0 ? out : ["other"];
}

function mapSaraminRegions(raw: string | undefined): JobRegion[] {
  const text = raw?.trim() ?? "";
  if (!text) return [];
  const out: JobRegion[] = [];
  if (/서울/.test(text)) out.push("seoul");
  if (/경기|인천/.test(text)) out.push("gyeonggi_incheon");
  if (/전국/.test(text)) out.push("nationwide");
  if (/원격|재택/.test(text)) out.push("remote_hybrid");
  return out.length > 0 ? out : ["other_local"];
}

export function parseSaraminResponse(raw: unknown): JobPosting[] | null {
  const parsed = saraminResponseSchema.safeParse(raw);
  if (!parsed.success) return null;

  const items: JobPosting[] = [];
  for (const row of parsed.data.jobs.job) {
    const company = row.company.detail.name.trim().slice(0, 120);
    const title = row.position.title.trim().slice(0, 200);
    if (!company || !title) continue;
    const urlText = row.url.trim();
    if (!/^https?:\/\/[^\s]+$/i.test(urlText)) continue;
    const endsAt = epochToKstIso(row["expiration-timestamp"]);
    const startsAt = epochToKstIso(row["posting-timestamp"]);
    const loc = row.position.location?.name?.trim() ?? "";
    items.push({
      id: `saramin-${String(row.id)}`.slice(0, 160),
      source: "saramin",
      company,
      title,
      employmentType: mapSaraminType(row.position["job-type"]?.name),
      jobCategories: mapSaraminCategories(row.position["job-mid-code"]?.name, row.position.title),
      majors: [],
      fields: [],
      regions: mapSaraminRegions(loc),
      targetGrades: [],
      allowedStatuses: [],
      minGpa: null,
      requiredSpecs: [],
      preferredSkills: [],
      requiredCerts: [],
      requiredLang: null,
      startsAt,
      endsAt,
      deadlineType: endsAt ? "fixed" : "rolling",
      compensation: null,
      summary: loc ? `근무지: ${loc}` : "민간 채용공고예요. 세부 요건은 원문에서 확인해요.",
      requirements: [],
      preferred: [],
      evidenceQuote: row.position.title.trim().slice(0, 1000),
      sourceUrl: urlText.slice(0, 500),
      status: "verified",
      verifiedAt: null,
    });
  }
  return items;
}
