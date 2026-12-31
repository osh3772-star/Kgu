import { z } from "zod";

import type { CareerSpecKey, JobCategory, JobEmploymentType, JobRegion } from "./enums.ts";
import type { JobPosting } from "./jobs.ts";

/**
 * 기획재정부(잡알리오) 공공기관 채용정보 조회서비스 오픈API 응답 정규화 파서.
 * 공식 엔드포인트: https://apis.data.go.kr/1051000/recruitment/list
 * - 외부 응답은 zod로 검증하고, 형식이 맞지 않으면 null을 돌려 저장·표시하지 않는다.
 * - 원문 주소(srcUrl 또는 잡알리오 상세 URL)가 없는 항목은 버린다.
 */

export const JOB_ALIO_API_BASE = "https://apis.data.go.kr/1051000/recruitment/list";
const JOB_ALIO_DETAIL_BASE = "https://job.alio.go.kr/recruitview.do?idx=";

const jobAlioItemSchema = z
  .object({
    recrutPblntSn: z.union([z.string(), z.number()]).optional(),
    instNm: z.string().optional(),
    recrutPbancTtl: z.string().optional(),
    pbancBgngYmd: z.string().optional(),
    pbancEndYmd: z.string().optional(),
    hireTypeNmLst: z.string().optional(),
    ncsCdNmLst: z.string().optional(),
    workRgnNmLst: z.string().optional(),
    acbgCondNmLst: z.string().optional(),
    aplyQlfcCn: z.string().optional(),
    prefCn: z.string().optional(),
    srcUrl: z.string().optional(),
    ongoingYn: z.string().optional(),
  })
  .loose();

const jobAlioEnvelopeA = z.object({
  result: z.array(jobAlioItemSchema),
});

const jobAlioEnvelopeB = z.object({
  response: z.object({
    body: z.object({
      items: z.union([
        z.array(jobAlioItemSchema),
        z.object({ item: z.union([z.array(jobAlioItemSchema), jobAlioItemSchema]) }),
      ]),
    }),
  }),
});

export function jobAlioUrl(serviceKey: string, pageNo = 1, numOfRows = 100): string {
  const query = [
    `serviceKey=${encodeURIComponent(serviceKey)}`,
    `pageNo=${pageNo}`,
    `numOfRows=${numOfRows}`,
    "resultType=json",
    "ongoingYn=Y",
  ].join("&");
  return `${JOB_ALIO_API_BASE}?${query}`;
}

function toKstIso(ymd: string | undefined, endOfDay: boolean): string | null {
  if (!ymd) return null;
  const clean = ymd.replace(/\D/g, "");
  if (!/^\d{8}$/.test(clean)) return null;
  const y = Number(clean.slice(0, 4));
  const m = Number(clean.slice(4, 6));
  const d = Number(clean.slice(6, 8));
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (
    probe.getUTCFullYear() !== y ||
    probe.getUTCMonth() !== m - 1 ||
    probe.getUTCDate() !== d
  ) {
    return null;
  }
  const datePart = `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  return `${datePart}T${endOfDay ? "23:59:00" : "09:00:00"}+09:00`;
}

function mapEmploymentType(raw: string | undefined, title: string): JobEmploymentType {
  const text = `${raw ?? ""} ${title}`;
  if (/체험형/.test(text)) return "intern_exp";
  if (/채용형|채용연계/.test(text)) return "intern_hire";
  if (/현장실습/.test(text)) return "field_practice";
  if (/청년인턴|인턴/.test(text)) return "intern_exp";
  if (/기간제|계약직|비정규|무기계약/.test(text)) return "contract";
  return "entry_fulltime";
}

function mapCategories(ncs: string | undefined, title: string): JobCategory[] {
  const text = `${ncs ?? ""} ${title}`;
  const out: JobCategory[] = [];
  if (/정보통신|전산|IT|SW|개발|소프트웨어|시스템/i.test(text)) out.push("it_dev");
  if (/데이터|AI|인공지능|통계|빅데이터/i.test(text)) out.push("data_ai");
  if (/기획|전략|사업관리/.test(text)) out.push("product_pm");
  if (/홍보|마케팅|SNS|콘텐츠|광고/i.test(text)) out.push("marketing");
  if (/디자인|UX|UI|영상|시각/i.test(text)) out.push("design_ux");
  if (/경영|회계|세무|재무|금융|감사/.test(text)) out.push("business_finance");
  if (/영업|고객|상담|제휴/.test(text)) out.push("sales_bd");
  if (/행정|사무|법무|법률|인사|총무|공공|경찰|소방|교도|국방|재난/.test(text)) out.push("public_admin");
  if (/기계|전기|전자|토목|건축|건설|화학|바이오|재료|환경|에너지|안전|엔지니어|식품가공/.test(text)) out.push("engineering");
  if (/교육|연구|자연과학|사회과학/.test(text)) out.push("education_research");
  if (/보건|의료|간호|약무|병원/.test(text)) out.push("health_medical");
  if (/사회복지|복지|상담|종교/.test(text)) out.push("social_welfare");
  if (/문화|예술|방송|공연|출판/.test(text)) out.push("media_arts");
  if (/숙박|여행|관광|오락|스포츠|음식|조리|외식/.test(text)) out.push("hospitality_tourism");
  if (/운전|운송|물류|항공|해운|철도/.test(text)) out.push("logistics");
  return out.length > 0 ? [...new Set(out)] : ["public_admin"];
}

const LOCAL_REGION_PATTERN = /(부산|대구|광주|대전|울산|세종|강원|충북|충남|전북|전남|경북|경남|제주|창원|청주|전주|포항|울산|천안|아산|김해|구미|여수|순천|춘천|원주|강릉)/;

function mapRegions(raw: string | undefined): JobRegion[] {
  if (!raw || !raw.trim()) return [];
  const text = raw.trim();
  const regions: JobRegion[] = [];
  if (/서울/.test(text)) regions.push("seoul");
  if (/경기|인천/.test(text)) regions.push("gyeonggi_incheon");
  const hasSpecificLocal = LOCAL_REGION_PATTERN.test(text);
  if (/전국|전지역/.test(text) || (!hasSpecificLocal && regions.length === 0 && /본사|지사/.test(text))) {
    regions.push("nationwide");
  } else if (/본사.*지사|지사.*본사/.test(text) && !hasSpecificLocal) {
    regions.push("nationwide");
  }
  if (/원격|재택/.test(text)) regions.push("remote_hybrid");
  if (regions.includes("seoul") && regions.includes("gyeonggi_incheon")) {
    regions.push("metro_any");
  }
  return regions.length > 0 ? [...new Set(regions)] : ["other_local"];
}

function splitLines(raw: string | undefined, maxItems = 8, maxLen = 280): string[] {
  if (!raw) return [];
  return raw
    .split(/[\r\n•■▶]+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 2)
    .map((line) => (line.length > maxLen ? `${line.slice(0, maxLen - 1)}…` : line))
    .slice(0, maxItems);
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function inferSpecs(
  text: string,
  employmentType: JobEmploymentType,
): { specs: CareerSpecKey[]; lang: string | null } {
  const specs: CareerSpecKey[] = [];
  if (/자격증|기사|컴퓨터활용|한국사|면허/.test(text)) specs.push("cert");
  const langMatch = text.match(/(토익|TOEIC|토스|OPIc|오픽|TEPS|텝스)[^.,;\n]{0,30}/i);
  if (langMatch || /어학|영어\s*성적|공인\s*외국어/.test(text)) specs.push("lang");
  if (/포트폴리오/.test(text)) specs.push("folio");
  if (/수상|공모전/.test(text)) specs.push("award");
  const isInternRole =
    employmentType === "intern_exp" ||
    employmentType === "intern_hire" ||
    employmentType === "field_practice";
  const internPattern = isInternRole
    ? /경력\s*증빙|실무\s*경험|유관\s*경력/
    : /인턴|경력\s*증빙|실무\s*경험/;
  if (internPattern.test(text)) specs.push("intern");
  return {
    specs: [...new Set(specs)],
    lang: langMatch ? langMatch[0].trim().slice(0, 120) : null,
  };
}

function extractItems(raw: unknown): z.infer<typeof jobAlioItemSchema>[] | null {
  const a = jobAlioEnvelopeA.safeParse(raw);
  if (a.success) return a.data.result;
  const b = jobAlioEnvelopeB.safeParse(raw);
  if (!b.success) return null;
  const items = b.data.response.body.items;
  if (Array.isArray(items)) return items;
  return Array.isArray(items.item) ? items.item : [items.item];
}

/**
 * 잡알리오 API 응답을 정규화 JobPosting 목록으로 변환한다.
 * 형식이 예상과 다르면 null, 유효 항목이 없으면 빈 배열.
 */
export function parseJobAlioResponse(raw: unknown, todayKst: string): JobPosting[] | null {
  const rows = extractItems(raw);
  if (!rows) return null;

  const jobs: JobPosting[] = [];
  const todayCompact = todayKst.replace(/\D/g, "");

  for (const row of rows) {
    const sn = row.recrutPblntSn !== undefined ? String(row.recrutPblntSn).trim() : "";
    const company = (row.instNm ?? "").trim().slice(0, 120);
    const title = (row.recrutPbancTtl ?? "").trim().slice(0, 200);
    if (!company || !title) continue;

    if (row.ongoingYn && row.ongoingYn.toUpperCase() === "N") continue;

    const endCompact = (row.pbancEndYmd ?? "").replace(/\D/g, "");
    if (endCompact.length === 8 && todayCompact.length === 8 && endCompact < todayCompact) {
      continue;
    }

    const rawUrl = (row.srcUrl ?? "").trim();
    const sourceUrl = /^https?:\/\/[^\s]+$/i.test(rawUrl)
      ? rawUrl.slice(0, 500)
      : /^\d+$/.test(sn)
        ? `${JOB_ALIO_DETAIL_BASE}${sn}`
        : "";
    if (!sourceUrl) continue;

    const startsAt = toKstIso(row.pbancBgngYmd, false);
    const endsAt = toKstIso(row.pbancEndYmd, true);
    const employmentType = mapEmploymentType(row.hireTypeNmLst, title);
    const combinedText = `${row.aplyQlfcCn ?? ""}\n${row.prefCn ?? ""}`;
    const { specs, lang } = inferSpecs(combinedText, employmentType);
    const requirements = splitLines(row.aplyQlfcCn);
    const preferred = splitLines(row.prefCn);

    const summaryParts = [
      row.hireTypeNmLst ? `${row.hireTypeNmLst.trim()}` : "",
      row.workRgnNmLst ? `근무지: ${row.workRgnNmLst.trim()}` : "",
      row.acbgCondNmLst ? `학력: ${row.acbgCondNmLst.trim()}` : "",
      row.ncsCdNmLst ? `분야: ${row.ncsCdNmLst.trim()}` : "",
    ].filter(Boolean);

    const fallbackId = `alio-${company}-${endCompact || "open"}-${fnv1aHex(`${sourceUrl}|${title}`)}`;
    jobs.push({
      id: (sn ? `alio-${sn}` : fallbackId).slice(0, 160),
      source: "job_alio",
      company,
      title,
      employmentType,
      jobCategories: mapCategories(row.ncsCdNmLst, title),
      majors: [],
      fields: [],
      regions: mapRegions(row.workRgnNmLst),
      targetGrades: [],
      allowedStatuses: [],
      minGpa: null,
      requiredSpecs: specs,
      preferredSkills: [],
      requiredCerts: [],
      requiredLang: lang,
      startsAt,
      endsAt,
      deadlineType: endsAt ? "fixed" : "rolling",
      compensation: null,
      summary: summaryParts.join(" · ").slice(0, 1500) || "공공기관 채용공고예요. 세부 내용은 원문에서 확인해요.",
      requirements,
      preferred,
      education: (row.acbgCondNmLst ?? "").split(",").map((item) => item.trim()).filter(Boolean).slice(0, 8),
      evidenceQuote: (row.aplyQlfcCn ?? summaryParts.join(" · ") ?? title).trim().slice(0, 1000),
      sourceUrl,
      status: "verified",
      verifiedAt: null,
    });
  }

  return jobs;
}
