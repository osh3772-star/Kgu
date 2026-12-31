import { z } from "zod";

/**
 * 온통청년 청년정책API(국무조정실·한국고용정보원) 공유 스키마, 파서, 맞춤 매칭 엔진.
 *
 * 출처: GET https://www.youthcenter.go.kr/go/ythip/getPlcy
 * 원칙(AGENTS.md 4장):
 * - 외부 응답은 Zod로 검증하고, 공지에 없는 날짜·연령은 추측하지 않고 null로 둔다.
 * - 학생에게 보이는 모든 행은 http(s) 원문 URL(sourceUrl)을 반드시 가진다.
 * - 날짜는 한국 시간(YYYY-MM-DD) 기준으로 해석·비교한다.
 */

export const YOUTH_POLICY_API_BASE = "https://www.youthcenter.go.kr/go/ythip/getPlcy";
export const YOUTH_POLICY_DETAIL_BASE =
  "https://www.youthcenter.go.kr/youthPolicy/ythPlcyTotalSearch/ythPlcyDetail/";

export const YOUTH_POLICY_CATEGORIES = [
  "교육",
  "주거",
  "금융·복지",
  "일자리",
  "참여",
] as const;

export type YouthPolicyCategory = (typeof YOUTH_POLICY_CATEGORIES)[number];

export type YouthPolicyDateSource = "apply" | "business" | "none";

const SIDO_BY_PREFIX: Readonly<Record<string, string>> = {
  "11": "서울",
  "26": "부산",
  "27": "대구",
  "28": "인천",
  "29": "광주",
  "30": "대전",
  "31": "울산",
  "36": "세종",
  "41": "경기",
  "42": "강원",
  "51": "강원",
  "43": "충북",
  "44": "충남",
  "45": "전북",
  "52": "전북",
  "46": "전남",
  "47": "경북",
  "48": "경남",
  "50": "제주",
};

/** 전남광주통합특별시(12)에서 옛 광주의 다섯 구: 동구·서구·남구·북구·광산구. 나머지 시·군은 옛 전남이다 */
const GWANGJU_DISTRICTS: ReadonlySet<string> = new Set(["12210", "12240", "12270", "12300", "12330"]);

/**
 * 법정동 코드의 시·도. 2026년에 광주와 전남이 합쳐져 코드가 12로 바뀌었지만, 학생은 옛 이름으로 사는 곳을 고르므로 나눠 읽는다.
 * 이것을 몰라서 광주·전남 정책 249건이 "지역 없음"으로 저장돼 있었다(2026-12-30 운영에서 확인).
 */
function sidosOf(code: string): readonly string[] {
  if (code.startsWith("12")) {
    if (code.length < 5 || code.slice(2, 5) === "000") return ["광주", "전남"];
    return [GWANGJU_DISTRICTS.has(code.slice(0, 5)) ? "광주" : "전남"];
  }
  const sido = SIDO_BY_PREFIX[code.slice(0, 2)];
  return sido ? [sido] : [];
}

/** 시·군·구가 열 개보다 적은 시·도. 이만큼 모두 적혀 있으면 그 시·도 전체가 대상이다 */
const FEW_DISTRICTS: Readonly<Record<string, number>> = { 광주: 5, 대전: 5, 울산: 5, 제주: 2, 대구: 9 };

const SIGUNGU_NAME_BY_CODE: Readonly<Record<string, string>> = {
  "4111": "수원",
  "41111": "수원",
  "41113": "수원",
  "41115": "수원",
  "41117": "수원",
  "4113": "성남",
  "41131": "성남",
  "41133": "성남",
  "41135": "성남",
  "41150": "의정부",
  "4117": "안양",
  "41171": "안양",
  "41173": "안양",
  "4119": "부천",
  "41190": "부천",
  "41192": "부천",
  "41194": "부천",
  "41196": "부천",
  "41210": "광명",
  "41220": "평택",
  "41250": "동두천",
  "4127": "안산",
  "41271": "안산",
  "41273": "안산",
  "4128": "고양",
  "41281": "고양",
  "41285": "고양",
  "41287": "고양",
  "41290": "과천",
  "41310": "구리",
  "41360": "남양주",
  "41370": "오산",
  "41390": "시흥",
  "41410": "군포",
  "41430": "의왕",
  "41450": "하남",
  "4146": "용인",
  "41461": "용인",
  "41463": "용인",
  "41465": "용인",
  "41480": "파주",
  "41500": "이천",
  "41550": "안성",
  "41570": "김포",
  "41590": "화성",
  "41610": "경기 광주",
  "41630": "양주",
  "41650": "포천",
  "41670": "여주",
  "41800": "연천",
  "41820": "가평",
  "41830": "양평",
  "11410": "서대문구",
};

const SIGUNGU_HIGHLIGHTS = SIGUNGU_NAME_BY_CODE;

const REGION_SYNONYMS: Readonly<Record<string, string>> = {
  서울특별시: "서울",
  서울시: "서울",
  서울: "서울",
  경기도: "경기",
  경기: "경기",
  수원시: "수원",
  수원: "수원",
  인천광역시: "인천",
  인천시: "인천",
  인천: "인천",
  부산광역시: "부산",
  부산시: "부산",
  부산: "부산",
  대구광역시: "대구",
  대구시: "대구",
  대구: "대구",
  광주광역시: "광주",
  광주시: "광주",
  광주: "광주",
  대전광역시: "대전",
  대전시: "대전",
  대전: "대전",
  울산광역시: "울산",
  울산시: "울산",
  울산: "울산",
  세종특별자치시: "세종",
  세종시: "세종",
  세종: "세종",
  강원특별자치도: "강원",
  강원도: "강원",
  강원: "강원",
  충청북도: "충북",
  충북: "충북",
  충청남도: "충남",
  충남: "충남",
  전북특별자치도: "전북",
  전라북도: "전북",
  전북: "전북",
  전라남도: "전남",
  전남: "전남",
  경상북도: "경북",
  경북: "경북",
  경상남도: "경남",
  경남: "경남",
  제주특별자치도: "제주",
  제주도: "제주",
  제주: "제주",
  서대문구: "서대문구",
};

function asTrimmed(value: unknown, maxLen: number): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value).slice(0, maxLen);
  }
  if (typeof value !== "string") return "";
  return value.replace(/\r\n/g, "\n").trim().slice(0, maxLen);
}

function asNullableText(value: unknown, maxLen: number): string | null {
  const s = asTrimmed(value, maxLen);
  return s.length > 0 ? s : null;
}

function safeHttpUrl(value: unknown): string | null {
  const raw = asTrimmed(value, 500);
  if (!raw) return null;
  if (!/^https?:\/\/\S+$/i.test(raw)) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/** YYYYMMDD / YYYY-MM-DD / YYYY.MM.DD 문자열을 달력상 유효한 YYYY-MM-DD로 정규화한다. */
export function parseYmdDate(raw: unknown): string | null {
  const text = asTrimmed(raw, 40);
  if (!text) return null;
  const match = text.match(/(\d{4})[.-]?(\d{2})[.-]?(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export type ParsedYouthPeriod = {
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly dateSource: YouthPolicyDateSource;
};

/**
 * 온통청년 신청기간(`aplyYmd`: "YYYYMMDD ~ YYYYMMDD")을 파싱한다.
 * 여러 구간이 줄바꿈/쉼표로 들어오면 가장 늦은 유효 마감 구간을 선택하고,
 * 비어 있으면 `bizPrdBgngYmd`·`bizPrdEndYmd`로 대체한다.
 */
export function parseYouthApplyPeriod(
  aplyYmd: unknown,
  bizStart: unknown,
  bizEnd: unknown,
): ParsedYouthPeriod {
  const raw = asTrimmed(aplyYmd, 300);
  if (raw) {
    const segments = raw
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const pairs: Array<{ start: string | null; end: string | null }> = [];
    for (const seg of segments) {
      if (seg.includes("~")) {
        const [left, right] = seg.split("~", 2);
        const start = parseYmdDate(left);
        const end = parseYmdDate(right);
        if (start && end && end >= start) {
          pairs.push({ start, end });
        } else if (start && !end) {
          pairs.push({ start, end: null });
        } else if (!start && end) {
          pairs.push({ start: null, end });
        }
      } else {
        const single = parseYmdDate(seg);
        if (single) pairs.push({ start: single, end: single });
      }
    }
    if (pairs.length > 0) {
      pairs.sort((a, b) => (b.end ?? b.start ?? "").localeCompare(a.end ?? a.start ?? ""));
      const best = pairs[0];
      if (best) {
        return { startDate: best.start, endDate: best.end, dateSource: "apply" };
      }
    }
  }

  const bStart = parseYmdDate(bizStart);
  const bEnd = parseYmdDate(bizEnd);
  if (bStart || bEnd) {
    if (bStart && bEnd && bEnd < bStart) {
      return { startDate: bStart, endDate: null, dateSource: "business" };
    }
    return { startDate: bStart, endDate: bEnd, dateSource: "business" };
  }

  return { startDate: null, endDate: null, dateSource: "none" };
}

function parseAgeInt(raw: unknown): number | null {
  const text = asTrimmed(raw, 10);
  if (!text || !/^\d+$/.test(text)) return null;
  const n = Number(text);
  if (!Number.isInteger(n) || n <= 0 || n > 99) return null;
  return n;
}

export type ParsedYouthAge = {
  readonly minAge: number | null;
  readonly maxAge: number | null;
  readonly ageLimited: boolean;
};

/**
 * `sprtTrgtAgeLmtYn`이 "N"이어도 최소/최대 나이가 함께 적힌 행이 있어
 * 연령 제한 여부와 min/max 숫자를 함께 검증한다.
 */
export function parseYouthAgeRange(
  minRaw: unknown,
  maxRaw: unknown,
  lmtYnRaw: unknown,
): ParsedYouthAge {
  let minAge = parseAgeInt(minRaw);
  let maxAge = parseAgeInt(maxRaw);
  if (minAge !== null && maxAge !== null && maxAge < minAge) {
    [minAge, maxAge] = [maxAge, minAge];
  }
  const lmtYn = asTrimmed(lmtYnRaw, 8).toUpperCase();
  const ageLimited = lmtYn === "Y" || minAge !== null || maxAge !== null;
  return { minAge, maxAge, ageLimited };
}

function parseNonNegInt(raw: unknown): number | null {
  const text = asTrimmed(raw, 20).replaceAll(",", "");
  if (!text || !/^\d+$/.test(text)) return null;
  const n = Number(text);
  // Postgres INTEGER 상한(약 21억) 초과 시 배치 upsert가 실패하지 않도록 null 처리한다.
  if (!Number.isSafeInteger(n) || n <= 0 || n > 2_000_000_000) return null;
  return n;
}

export type ParsedYouthRegions = {
  readonly regions: readonly string[];
  readonly zipCodes: readonly string[];
  readonly isNationwide: boolean;
};

/**
 * 쉼표 구분 법정동 코드(`zipCd`)를 시도·주요 시군구 라벨로 정규화한다.
 * 비어 있거나 모든 시도가 포함되면 전국("전국")으로 간주해 행 비대화를 막는다.
 */
export function mapZipCodesToRegions(zipCdRaw: unknown): ParsedYouthRegions {
  const raw = asTrimmed(zipCdRaw, 4000);
  if (!raw) {
    return { regions: ["전국"], zipCodes: [], isNationwide: true };
  }
  const codes = [
    ...new Set(
      raw
        .split(/[,\s]+/)
        .map((c) => c.trim())
        .filter((c) => /^\d{2,10}$/.test(c)),
    ),
  ];
  if (codes.length === 0) {
    return { regions: ["전국"], zipCodes: [], isNationwide: true };
  }

  const sidos = new Set<string>();
  const highlights = new Set<string>();
  for (const code of codes) {
    for (const sido of sidosOf(code)) sidos.add(sido);
    const sig5 = SIGUNGU_HIGHLIGHTS[code.slice(0, 5)];
    const sig4 = SIGUNGU_HIGHLIGHTS[code.slice(0, 4)];
    if (sig5) highlights.add(sig5);
    else if (sig4) highlights.add(sig4);
  }

  if (sidos.size === 0) {
    return { regions: [], zipCodes: codes.slice(0, 40), isNationwide: false };
  }
  if (sidos.size >= 17) {
    return { regions: ["전국"], zipCodes: [], isNationwide: true };
  }

  const regions = [...sidos, ...highlights];
  return {
    regions,
    zipCodes: codes.slice(0, 40),
    isNationwide: false,
  };
}

/** 온통청년 단건 원시 응답 검증용 느슨한 스키마(알 수 없는 여분 필드는 무시). */
export const youthPolicyRawItemSchema = z
  .object({
    plcyNo: z.union([z.string(), z.number()]),
    plcyNm: z.string(),
    lclsfNm: z.string().nullable().optional(),
    mclsfNm: z.string().nullable().optional(),
    plcyKywdNm: z.string().nullable().optional(),
    plcyExplnCn: z.string().nullable().optional(),
    plcySprtCn: z.string().nullable().optional(),
    sprtTrgtMinAge: z.union([z.string(), z.number()]).nullable().optional(),
    sprtTrgtMaxAge: z.union([z.string(), z.number()]).nullable().optional(),
    sprtTrgtAgeLmtYn: z.string().nullable().optional(),
    schoolCd: z.string().nullable().optional(),
    plcyMajorCd: z.string().nullable().optional(),
    jobCd: z.string().nullable().optional(),
    earnCndSeCd: z.string().nullable().optional(),
    earnMinAmt: z.union([z.string(), z.number()]).nullable().optional(),
    earnMaxAmt: z.union([z.string(), z.number()]).nullable().optional(),
    addAplyQlfcCndCn: z.string().nullable().optional(),
    zipCd: z.string().nullable().optional(),
    aplyYmd: z.string().nullable().optional(),
    bizPrdBgngYmd: z.string().nullable().optional(),
    bizPrdEndYmd: z.string().nullable().optional(),
    plcyAplyMthdCn: z.string().nullable().optional(),
    aplyUrlAddr: z.string().nullable().optional(),
    refUrlAddr1: z.string().nullable().optional(),
    sbmsnDcmntCn: z.string().nullable().optional(),
  })
  .passthrough();

export type YouthPolicyRawItem = z.infer<typeof youthPolicyRawItemSchema>;

const countCoerce = z.preprocess((value) => {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  return undefined;
}, z.number().int().min(0));

/** 온통청년 API 응답 최상위 검증 스키마(`pagging` 철자 그대로 수용). */
export const youthPolicyApiResponseSchema = z
  .object({
    result: z
      .object({
        pagging: z
          .object({
            totCount: countCoerce,
          })
          .passthrough(),
        youthPolicyList: z.array(z.unknown()).default([]),
      })
      .passthrough(),
  })
  .passthrough();

const dateStrSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const youthPolicySchema = z.object({
  plcyNo: z.string().min(1).max(60),
  title: z.string().min(1).max(300),
  lclsfNm: z.string().max(60),
  mclsfNm: z.string().max(60),
  keywords: z.array(z.string().max(40)).max(20),
  summary: z.string().max(1500),
  support: z.string().max(1500),
  minAge: z.number().int().min(1).max(99).nullable(),
  maxAge: z.number().int().min(1).max(99).nullable(),
  ageLimited: z.boolean(),
  schoolCd: z.string().max(120).nullable(),
  majorCd: z.string().max(120).nullable(),
  jobCd: z.string().max(120).nullable(),
  earnCndSeCd: z.string().max(120).nullable(),
  earnMinAmt: z.number().int().min(0).nullable(),
  earnMaxAmt: z.number().int().min(0).nullable(),
  extraQual: z.string().max(1000),
  regions: z.array(z.string().max(40)).max(25),
  zipCodes: z.array(z.string().max(12)).max(40),
  isNationwide: z.boolean(),
  applyPeriodRaw: z.string().max(300),
  startDate: dateStrSchema.nullable(),
  endDate: dateStrSchema.nullable(),
  dateSource: z.enum(["apply", "business", "none"]),
  applyMethod: z.string().max(1000),
  documents: z.string().max(1000),
  sourceUrl: z.string().regex(/^https?:\/\/\S+$/i).max(500),
  refUrl: z.string().regex(/^https?:\/\/\S+$/i).max(500).nullable(),
  syncedAt: z.string().max(40).nullable(),
});

export type YouthPolicy = z.infer<typeof youthPolicySchema>;

export const youthPolicyRowSchema = z.object({
  plcy_no: z.string().min(1).max(60),
  title: z.string().min(1).max(300),
  lclsf_nm: z.string().default(""),
  mclsf_nm: z.string().default(""),
  keywords: z.array(z.string()).default([]),
  summary: z.string().default(""),
  support: z.string().default(""),
  min_age: z.number().int().nullable(),
  max_age: z.number().int().nullable(),
  age_limited: z.boolean().default(false),
  school_cd: z.string().nullable(),
  major_cd: z.string().nullable(),
  job_cd: z.string().nullable(),
  earn_cnd_se_cd: z.string().nullable(),
  earn_min_amt: z.number().int().nullable(),
  earn_max_amt: z.number().int().nullable(),
  extra_qual: z.string().default(""),
  regions: z.array(z.string()).default([]),
  zip_codes: z.array(z.string()).default([]),
  is_nationwide: z.boolean().default(false),
  apply_period_raw: z.string().default(""),
  start_date: dateStrSchema.nullable(),
  end_date: dateStrSchema.nullable(),
  date_source: z.enum(["apply", "business", "none"]).default("none"),
  apply_method: z.string().default(""),
  documents: z.string().default(""),
  source_url: z.string().regex(/^https?:\/\/\S+$/i),
  ref_url: z.string().regex(/^https?:\/\/\S+$/i).nullable(),
  synced_at: z.string().nullable().optional(),
});

export type YouthPolicyRow = z.infer<typeof youthPolicyRowSchema>;

export const youthPolicyRowsSchema = z.array(youthPolicyRowSchema);

export const youthPolicyListResponseSchema = z.object({
  items: z.array(youthPolicySchema),
  count: z.number().int().min(0),
  syncedAt: z.string().nullable(),
  stale: z.boolean().optional(),
});

export type YouthPolicyListResponse = z.infer<typeof youthPolicyListResponseSchema>;

function normalizeCategoryLabel(raw: unknown): string {
  const parts = [
    ...new Set(
      asTrimmed(raw, 120)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  return parts.join(", ").slice(0, 60);
}

const CATEGORY_MATCHERS: Readonly<Record<string, RegExp>> = {
  교육: /교육|직업훈련/,
  주거: /주거/,
  "금융·복지": /금융|복지|문화/,
  복지문화: /금융|복지|문화/,
  일자리: /일자리/,
  참여: /참여|기반|권리/,
  참여권리: /참여|기반|권리/,
};

/** 온통청년 원시 항목 1건을 정규화된 YouthPolicy로 변환한다. 필수값(ID·제목)이 없으면 null. */
export function normalizeYouthPolicyRaw(raw: unknown, syncedAtIso: string | null = null): YouthPolicy | null {
  const parsed = youthPolicyRawItemSchema.safeParse(raw);
  if (!parsed.success) return null;
  const item = parsed.data;
  const plcyNo = asTrimmed(item.plcyNo, 60);
  const title = asTrimmed(item.plcyNm, 300);
  if (!plcyNo || !title) return null;

  const keywords = [
    ...new Set(
      asTrimmed(item.plcyKywdNm, 400)
        .split(/[,\s#/]+/)
        .map((k) => k.trim().slice(0, 40))
        .filter((k) => k.length >= 2),
    ),
  ].slice(0, 20);

  const period = parseYouthApplyPeriod(item.aplyYmd, item.bizPrdBgngYmd, item.bizPrdEndYmd);
  const age = parseYouthAgeRange(item.sprtTrgtMinAge, item.sprtTrgtMaxAge, item.sprtTrgtAgeLmtYn);
  const regionInfo = mapZipCodesToRegions(item.zipCd);

  const applyUrl = safeHttpUrl(item.aplyUrlAddr);
  const refUrl = safeHttpUrl(item.refUrlAddr1);
  const fallbackUrl = `${YOUTH_POLICY_DETAIL_BASE}${encodeURIComponent(plcyNo)}`;
  const sourceUrl = applyUrl ?? refUrl ?? fallbackUrl;

  let earnMinAmt = parseNonNegInt(item.earnMinAmt);
  let earnMaxAmt = parseNonNegInt(item.earnMaxAmt);
  if (earnMinAmt !== null && earnMaxAmt !== null && earnMaxAmt < earnMinAmt) {
    [earnMinAmt, earnMaxAmt] = [earnMaxAmt, earnMinAmt];
  }

  const candidate: YouthPolicy = {
    plcyNo,
    title,
    lclsfNm: normalizeCategoryLabel(item.lclsfNm),
    mclsfNm: normalizeCategoryLabel(item.mclsfNm),
    keywords,
    summary: asTrimmed(item.plcyExplnCn, 1500),
    support: asTrimmed(item.plcySprtCn, 1500),
    minAge: age.minAge,
    maxAge: age.maxAge,
    ageLimited: age.ageLimited,
    schoolCd: asNullableText(item.schoolCd, 120),
    majorCd: asNullableText(item.plcyMajorCd, 120),
    jobCd: asNullableText(item.jobCd, 120),
    earnCndSeCd: asNullableText(item.earnCndSeCd, 120),
    earnMinAmt,
    earnMaxAmt,
    extraQual: asTrimmed(item.addAplyQlfcCndCn, 1000),
    regions: [...regionInfo.regions],
    zipCodes: [...regionInfo.zipCodes],
    isNationwide: regionInfo.isNationwide,
    applyPeriodRaw: asTrimmed(item.aplyYmd, 300),
    startDate: period.startDate,
    endDate: period.endDate,
    dateSource: period.dateSource,
    applyMethod: asTrimmed(item.plcyAplyMthdCn, 1000),
    documents: asTrimmed(item.sbmsnDcmntCn, 1000),
    sourceUrl,
    refUrl: refUrl && refUrl !== sourceUrl ? refUrl : null,
    syncedAt: syncedAtIso,
  };

  const checked = youthPolicySchema.safeParse(candidate);
  return checked.success ? checked.data : null;
}

export function youthPolicyRowToModel(row: YouthPolicyRow): YouthPolicy {
  return {
    plcyNo: row.plcy_no,
    title: row.title,
    lclsfNm: row.lclsf_nm,
    mclsfNm: row.mclsf_nm,
    keywords: row.keywords,
    summary: row.summary,
    support: row.support,
    minAge: row.min_age,
    maxAge: row.max_age,
    ageLimited: row.age_limited,
    schoolCd: row.school_cd,
    majorCd: row.major_cd,
    jobCd: row.job_cd,
    earnCndSeCd: row.earn_cnd_se_cd,
    earnMinAmt: row.earn_min_amt,
    earnMaxAmt: row.earn_max_amt,
    extraQual: row.extra_qual,
    regions: row.regions,
    zipCodes: row.zip_codes,
    isNationwide: row.is_nationwide,
    applyPeriodRaw: row.apply_period_raw,
    startDate: row.start_date,
    endDate: row.end_date,
    dateSource: row.date_source,
    applyMethod: row.apply_method,
    documents: row.documents,
    sourceUrl: row.source_url,
    refUrl: row.ref_url,
    syncedAt: row.synced_at ?? null,
  };
}

export function youthPolicyToDbRow(policy: YouthPolicy, syncedAtIso: string): YouthPolicyRow {
  return {
    plcy_no: policy.plcyNo,
    title: policy.title,
    lclsf_nm: policy.lclsfNm,
    mclsf_nm: policy.mclsfNm,
    keywords: [...policy.keywords],
    summary: policy.summary,
    support: policy.support,
    min_age: policy.minAge,
    max_age: policy.maxAge,
    age_limited: policy.ageLimited,
    school_cd: policy.schoolCd,
    major_cd: policy.majorCd,
    job_cd: policy.jobCd,
    earn_cnd_se_cd: policy.earnCndSeCd,
    earn_min_amt: policy.earnMinAmt,
    earn_max_amt: policy.earnMaxAmt,
    extra_qual: policy.extraQual,
    regions: [...policy.regions],
    zip_codes: [...policy.zipCodes],
    is_nationwide: policy.isNationwide,
    apply_period_raw: policy.applyPeriodRaw,
    start_date: policy.startDate,
    end_date: policy.endDate,
    date_source: policy.dateSource,
    apply_method: policy.applyMethod,
    documents: policy.documents,
    source_url: policy.sourceUrl,
    ref_url: policy.refUrl,
    synced_at: syncedAtIso,
  };
}

// ── 맞춤 추천·정렬 엔진 ─────────────────────────────────────────────────────

export type YouthPolicyFilter = {
  /** 학생 거주지 문자열(예: "경기 수원시", "서울 마포구") */
  readonly region?: string;
  /** 경기대 캠퍼스("수원" | "서울" | "") */
  readonly campus?: string;
  /** 선택: 학생 만 나이(없으면 연령 필터 생략) */
  readonly age?: number | null;
  /** 선택: 출생연도 기반 가능한 만 나이 범위([생일 전, 생일 후]) */
  readonly ageRange?: readonly [number, number] | null;
  /** 대분류 필터("전체" 또는 "교육" 등) */
  readonly category?: string;
  /** 검색어 */
  readonly query?: string;
  /** 내 지역 + 전국 정책만 보기 */
  readonly onlyMyRegion?: boolean;
  /** 사는 곳을 알 때 다른 시·도 정책을 뺀다. 내 시·도의 시·군 정책은 "사는 시·군 확인"을 붙여 남긴다 */
  readonly hideOtherRegions?: boolean;
  /** 내 학력·취업 상태·전공 코드. 주면 그 칸이 하나도 겹치지 않는 정책(재직자·석박사 전용 등)을 뺀다 */
  readonly codes?: YouthStudentCodes | null;
  /** 14일 이내 신청 마감 임박만 보기(사업기간 종료일은 제외) */
  readonly onlyUrgent?: boolean;
  /** 한국 시간 오늘 날짜(YYYY-MM-DD) */
  readonly today: string;
};

export type YouthPolicyRegionScope = {
  readonly scope: "nationwide" | "sido" | "sigungu";
  readonly sidoNames: readonly string[];
  readonly sigunguNames: readonly string[];
};

const KNOWN_SIDO_NAMES = new Set(Object.values(SIDO_BY_PREFIX));

/** 시·도 이름인지. 목록을 지역으로 거를 때 아는 이름만 받는다 */
export function isSidoName(value: string): boolean {
  return KNOWN_SIDO_NAMES.has(value);
}
const KNOWN_SIGUNGU_NAMES = new Set(Object.values(SIGUNGU_NAME_BY_CODE));

/** 정책의 zipCodes·regions에서 전국 / 시도 전체 / 특정 시군구 전용 범위를 판정한다. */
export function policyRegionScope(
  policy: Pick<YouthPolicy, "isNationwide" | "regions" | "zipCodes">,
): YouthPolicyRegionScope {
  if (policy.isNationwide) {
    return { scope: "nationwide", sidoNames: [], sigunguNames: [] };
  }
  const sidoSet = new Set<string>();
  const sigunguSet = new Set<string>();
  const countBySido = new Map<string, Set<string>>();
  let hasWildcardSido = false;

  for (const code of policy.zipCodes) {
    const prefix = code.slice(0, 2);
    for (const sido of sidosOf(code)) {
      sidoSet.add(sido);
      const bucket = countBySido.get(sido) ?? new Set<string>();
      bucket.add(code.slice(0, 5));
      countBySido.set(sido, bucket);
      if (prefix === "36" || (code.length >= 5 && code.slice(2, 5) === "000")) {
        hasWildcardSido = true;
      }
    }
    const sig5 = SIGUNGU_NAME_BY_CODE[code.slice(0, 5)];
    const sig4 = SIGUNGU_NAME_BY_CODE[code.slice(0, 4)];
    if (sig5) sigunguSet.add(sig5);
    else if (sig4) sigunguSet.add(sig4);
  }

  for (const r of policy.regions) {
    if (KNOWN_SIDO_NAMES.has(r)) sidoSet.add(r);
    else if (KNOWN_SIGUNGU_NAMES.has(r)) sigunguSet.add(r);
  }

  if (policy.zipCodes.length === 0) {
    if (sigunguSet.size > 0) {
      return { scope: "sigungu", sidoNames: [...sidoSet], sigunguNames: [...sigunguSet] };
    }
    return { scope: "sido", sidoNames: [...sidoSet], sigunguNames: [] };
  }

  const wholeSido = [...countBySido].some(([sido, codes]) => codes.size >= (FEW_DISTRICTS[sido] ?? 10));
  if (hasWildcardSido || wholeSido) {
    return { scope: "sido", sidoNames: [...sidoSet], sigunguNames: [...sigunguSet] };
  }
  return { scope: "sigungu", sidoNames: [...sidoSet], sigunguNames: [...sigunguSet] };
}

/** 카드·목록용 지역 배지 문구(시군구 전용 정책은 "경기(성남)" 또는 "경기 일부"로 구분). */
export function formatYouthPolicyRegionLabel(
  policy: Pick<YouthPolicy, "isNationwide" | "regions" | "zipCodes">,
): string {
  if (policy.isNationwide) return "전국";
  const info = policyRegionScope(policy);
  if (info.scope === "sigungu") {
    const sido = info.sidoNames[0] ?? "";
    if (info.sigunguNames.length === 1) {
      const sig = info.sigunguNames[0]!;
      return sido && !sig.startsWith(sido) ? `${sido}(${sig})` : sig;
    }
    if (info.sigunguNames.length > 1) {
      return sido ? `${sido}(${info.sigunguNames[0]} 외)` : `${info.sigunguNames[0]} 외`;
    }
    return sido ? `${sido} 일부` : "일부 지역";
  }
  if (info.sidoNames.length === 0) {
    return policy.regions.length > 0 ? policy.regions.slice(0, 2).join(" · ") : "지역 확인";
  }
  if (info.sidoNames.length <= 2) return info.sidoNames.join(" · ");
  return `${info.sidoNames.slice(0, 2).join(" · ")} 외 ${info.sidoNames.length - 2}`;
}

export type RankedYouthPolicy = {
  readonly policy: YouthPolicy;
  readonly score: number;
  readonly daysLeft: number | null;
  readonly regionMatched: boolean;
  /** 0: 내 지역·전국 · 1: 내 시·도의 다른 시·군 정책(그 시·군에 살면 신청) · 2: 다른 지역. 사는 곳을 모르면 0 */
  readonly regionTier: 0 | 1 | 2;
  readonly matchTags: readonly string[];
};

function daysBetweenYmd(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000,
  );
}

/** 학생 거주지·캠퍼스에서 비교용 지역 키 집합을 뽑는다. */
export function extractStudentRegionKeys(region?: string, campus?: string): string[] {
  const keys = new Set<string>();
  const raw = (region ?? "").trim();
  if (raw) {
    for (const part of raw.split(/[\s,·/]+/)) {
      const token = part.trim();
      if (!token) continue;
      const mapped = REGION_SYNONYMS[token];
      if (mapped) {
        keys.add(mapped);
        if (mapped === "수원") keys.add("경기");
        if (mapped === "서대문구") keys.add("서울");
      } else {
        const stripped = token.replace(/(특별자치시|특별자치도|광역시|특별시|시|군|구|도)$/, "");
        if (REGION_SYNONYMS[stripped]) {
          keys.add(REGION_SYNONYMS[stripped]);
        } else if (stripped.length >= 2) {
          keys.add(stripped);
        }
      }
    }
  }
  if (keys.size === 0) {
    if (campus === "서울") {
      keys.add("서울");
    } else if (campus === "수원") {
      keys.add("경기");
      keys.add("수원");
    }
  }
  return [...keys];
}

const COLLEGE_BOOST_PATTERN = /교육|주거|금융|복지|문화/;
const COLLEGE_KEYWORDS = /대학생|장학|학자금|월세|기숙사|등록금|취업|인턴|청년수당|교통비|자격증|어학/;

/** 정책을 받아 올 시·도. 사는 곳이 없으면 캠퍼스로 보고, 둘 다 모르면 null */
export function studentSido(region?: string, campus?: string): string | null {
  return extractStudentRegionKeys(region, campus).find(isSidoName) ?? null;
}

/** 온통청년 정책을 거르고, 신청할 수 있는 지역 → 지역·관심 분야·마감 임박 점수 순으로 정렬한다. */
/**
 * 온통청년 요건 코드 가운데 학생에게 맞는 것. 비어 있으면 그 칸은 보지 않는다.
 * 코드의 뜻은 2026-12-31에 정책 1,022건의 자격 글과 견주어 확인했다(석·박사 9건 중 9건, 대학 재학 34건 중 32건 등).
 * 공식 코드표는 온통청년 오픈API 안내의 "API코드정보.xlsx"다.
 */
export type YouthStudentCodes = { readonly schools: readonly string[]; readonly jobs: readonly string[]; readonly majors: readonly string[] };
export const YOUTH_CODES = {
  school: { highGraduating: "0049003", highGraduate: "0049004", college: "0049005", graduating: "0049006", other: "0049009", any: "0049010" },
  job: { jobless: "0013003", daily: "0013005", founder: "0013006", shortTerm: "0013007", other: "0013009", any: "0013010" },
  major: { humanities: "0011001", social: "0011002", business: "0011003", science: "0011004", engineering: "0011005", arts: "0011006", other: "0011008", any: "0011009" },
} as const;

/** 칸이 비었거나, "기타"·"제한없음"이거나, 내 코드가 하나라도 들어 있으면 맞는 것으로 본다 */
function fitsCodes(policy: YouthPolicy, { schools, jobs, majors }: YouthStudentCodes): boolean {
  const { school, job, major } = YOUTH_CODES;
  const fits = (value: string | null, mine: readonly string[], open: readonly string[]): boolean =>
    !value?.trim() || mine.length === 0 || value.split(",").some((code) => mine.includes(code.trim()) || open.includes(code.trim()));
  return fits(policy.schoolCd, schools, [school.other, school.any]) && fits(policy.jobCd, jobs, [job.other, job.any]) && fits(policy.majorCd, majors, [major.other, major.any]);
}

export function rankYouthPolicies(
  items: readonly YouthPolicy[],
  filter: YouthPolicyFilter,
): RankedYouthPolicy[] {
  const studentKeys = extractStudentRegionKeys(filter.region, filter.campus);
  const category = (filter.category ?? "").trim();
  const q = (filter.query ?? "").trim().toLowerCase();
  const ageRange =
    filter.ageRange &&
    Number.isFinite(filter.ageRange[0]) &&
    Number.isFinite(filter.ageRange[1])
      ? ([Math.min(filter.ageRange[0], filter.ageRange[1]), Math.max(filter.ageRange[0], filter.ageRange[1])] as const)
      : typeof filter.age === "number" && Number.isFinite(filter.age)
        ? ([filter.age, filter.age] as const)
        : null;

  const out: RankedYouthPolicy[] = [];
  for (const policy of items) {
    // 마감된 정책 제외
    if (policy.endDate !== null && policy.endDate < filter.today) continue;

    // 나이 조건 검증(출생연도 범위가 경계에 걸리면 제외하지 않고 '연령 확인' 표시)
    let ageBoundaryCheck = false;
    if (ageRange !== null) {
      const [minStudentAge, maxStudentAge] = ageRange;
      if (policy.minAge !== null && maxStudentAge < policy.minAge) continue;
      if (policy.maxAge !== null && minStudentAge > policy.maxAge) continue;
      if (
        (policy.minAge !== null && minStudentAge < policy.minAge) ||
        (policy.maxAge !== null && maxStudentAge > policy.maxAge)
      ) {
        ageBoundaryCheck = true;
      }
    }

    // 대분류 필터(실 온통청년 API의 '금융･복지･문화', '교육･직업훈련', '참여･기반' 모두 매칭)
    if (category && category !== "전체") {
      const matcher = CATEGORY_MATCHERS[category];
      if (matcher ? !matcher.test(policy.lclsfNm) : !policy.lclsfNm.includes(category)) {
        continue;
      }
    }

    // 검색어 필터
    if (q) {
      const hay = [
        policy.title,
        policy.lclsfNm,
        policy.mclsfNm,
        policy.summary,
        policy.support,
        policy.keywords.join(" "),
        policy.regions.join(" "),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) continue;
    }

    // 신청기간(apply) 종료일만 마감 D-day로 계산한다(사업기간 종료일은 마감 임박 오인 방지).
    const daysLeft =
      policy.dateSource === "apply" && policy.endDate
        ? daysBetweenYmd(filter.today, policy.endDate)
        : null;
    if (filter.onlyUrgent && (daysLeft === null || daysLeft > 14)) {
      continue;
    }

    // 지역 판정: 코드 기반만 사용(제목 부분 일치 제거). 시군구 전용 정책은 해당 시군구 학생에게만 '내 지역'.
    const scopeInfo = policyRegionScope(policy);
    let regionDirectHit = false;
    if (!policy.isNationwide && studentKeys.length > 0) {
      if (scopeInfo.scope === "sido") {
        regionDirectHit = scopeInfo.sidoNames.some((sido) => studentKeys.includes(sido));
      } else if (scopeInfo.scope === "sigungu") {
        regionDirectHit = scopeInfo.sigunguNames.some((sig) => studentKeys.includes(sig));
      }
    }
    const regionMatched = policy.isNationwide || regionDirectHit;
    const regionTier =
      regionMatched || studentKeys.length === 0 ? 0 : scopeInfo.sidoNames.some((sido) => studentKeys.includes(sido)) ? 1 : 2;

    if (filter.onlyMyRegion && studentKeys.length > 0 && !regionMatched) {
      continue;
    }
    if (filter.hideOtherRegions && regionTier === 2) {
      continue;
    }
    if (filter.codes && !fitsCodes(policy, filter.codes)) {
      continue;
    }

    let score = 0;
    const matchTags: string[] = [];

    if (regionDirectHit) {
      score += 45;
      matchTags.push("내 지역");
    } else if (policy.isNationwide) {
      score += 30;
      matchTags.push("전국");
    }
    if (regionTier === 1) {
      matchTags.push("사는 시·군 확인");
    }
    if (ageBoundaryCheck) {
      matchTags.push("연령 확인");
    }

    if (daysLeft !== null && daysLeft <= 7) {
      score += 35;
      matchTags.push(daysLeft === 0 ? "오늘 마감" : `D-${daysLeft}`);
    } else if (daysLeft !== null && daysLeft <= 14) {
      score += 22;
      matchTags.push(`D-${daysLeft}`);
    } else if (daysLeft !== null && daysLeft <= 30) {
      score += 12;
    }

    if (COLLEGE_BOOST_PATTERN.test(policy.lclsfNm)) {
      score += 15;
    } else if (/일자리/.test(policy.lclsfNm)) {
      score += 10;
    }

    if (COLLEGE_KEYWORDS.test(`${policy.title} ${policy.support} ${policy.keywords.join(" ")}`)) {
      score += 14;
      matchTags.push("관심 키워드");
    }

    if (policy.dateSource === "apply") {
      score += 6;
    }

    out.push({
      policy,
      score,
      daysLeft,
      regionMatched,
      regionTier,
      matchTags: matchTags.slice(0, 3),
    });
  }

  out.sort((a, b) => {
    // 사는 곳을 알면 신청할 수 있는 정책을 늘 먼저 둔다. 점수만 보면 마감이 가까운 다른 지역 정책이 앞섰다
    if (a.regionTier !== b.regionTier) return a.regionTier - b.regionTier;
    if (b.score !== a.score) return b.score - a.score;
    const aEnd = a.policy.endDate ?? "9999-12-31";
    const bEnd = b.policy.endDate ?? "9999-12-31";
    if (aEnd !== bEnd) return aEnd.localeCompare(bEnd);
    return a.policy.title.localeCompare(b.policy.title);
  });

  return out;
}
