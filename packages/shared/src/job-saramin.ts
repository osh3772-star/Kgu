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
  if (/IT|개발|SW|소프트웨어|프론트|백엔드/i.test(text)) out.push("it_dev");
  if (/데이터|AI|인공지능/i.test(text)) out.push("data_ai");
  if (/기획|PM|서비스/i.test(text)) out.push("product_pm");
  if (/마케팅|홍보|광고/i.test(text)) out.push("marketing");
  if (/디자인|UX|UI/i.test(text)) out.push("design_ux");
  if (/경영|회계|재무|세무/i.test(text)) out.push("business_finance");
  if (/영업|제휴/i.test(text)) out.push("sales_bd");
  return out.length > 0 ? out : ["other"];
}

function mapSaraminRegions(raw: string | undefined): JobRegion[] {
  const text = raw ?? "";
  const out: JobRegion[] = [];
  if (/서울/.test(text)) out.push("seoul");
  if (/경기|인천/.test(text)) out.push("gyeonggi_incheon");
  if (/전국/.test(text)) out.push("nationwide");
  return out;
}

export function parseSaraminResponse(raw: unknown): JobPosting[] | null {
  const parsed = saraminResponseSchema.safeParse(raw);
  if (!parsed.success) return null;

  const items: JobPosting[] = [];
  for (const row of parsed.data.jobs.job) {
    const urlText = row.url.trim();
    if (!/^https?:\/\/[^\s]+$/i.test(urlText)) continue;
    const endsAt = epochToKstIso(row["expiration-timestamp"]);
    const startsAt = epochToKstIso(row["posting-timestamp"]);
    const loc = row.position.location?.name?.trim() ?? "";
    items.push({
      id: `saramin-${String(row.id)}`.slice(0, 160),
      source: "saramin",
      company: row.company.detail.name.trim().slice(0, 120),
      title: row.position.title.trim().slice(0, 200),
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
