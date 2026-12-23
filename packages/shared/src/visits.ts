import { z } from "zod";

/**
 * 방문 통계(Google Analytics 4). Workers가 구글 응답을 합계로 줄여 개발자 화면(/dev)에 준다.
 * 방문자를 구분하는 번호나 방문 하나하나의 기록은 달라고 하지 않는다. 합계만 받는다.
 * 항목 이름: https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema
 */

const periodSchema = z.object({ people: z.number(), newPeople: z.number(), views: z.number() });
export type VisitPeriod = z.infer<typeof periodSchema>;

const shareSchema = z.object({ name: z.string(), people: z.number() });
export type VisitShare = z.infer<typeof shareSchema>;

export const visitStatsSchema = z.object({
  /** 지난 30분 사이에 사이트를 연 사람 수 */
  now: z.number(),
  today: periodSchema,
  week: periodSchema,
  month: periodSchema,
  /** 최근 14일, 오래된 날부터. 방문이 없는 날은 0 */
  days: z.array(z.object({ date: z.string(), people: z.number() })),
  /** 아래는 모두 최근 28일. seconds는 한 사람이 그 화면에 머문 평균 시간(초) */
  pages: z.array(z.object({ path: z.string(), people: z.number(), views: z.number(), seconds: z.number() })),
  sources: z.array(shareSchema),
  devices: z.array(shareSchema),
  regions: z.array(shareSchema),
  /** 구글 신호를 켜야 모인다. 꺼져 있으면 비어 있다 */
  genders: z.array(shareSchema),
  ages: z.array(shareSchema),
});
export type VisitStats = z.infer<typeof visitStatsSchema>;

/** GET /api/owner/visits 응답. 키를 아직 넣지 않았으면 stats가 null */
export const visitResponseSchema = z.object({ stats: visitStatsSchema.nullable() });

export const VISIT_DAYS = 14;

// ── 구글에 보낼 요청 ─────────────────────────────────────────────────────────

const PEOPLE = { name: "activeUsers" } as const;
const VIEWS = { name: "screenPageViews" } as const;
const MONTH = [{ startDate: "27daysAgo", endDate: "today" }] as const;
const MOST_PEOPLE_FIRST = [{ metric: { metricName: "activeUsers" }, desc: true }] as const;

const peopleBy = (dimension: string, limit: number) => ({
  dimensions: [{ name: dimension }],
  metrics: [PEOPLE],
  dateRanges: MONTH,
  orderBys: MOST_PEOPLE_FIRST,
  limit,
});

/** batchRunReports 한 번에 보고서를 5개까지만 부를 수 있어 둘로 나눈다. 순서는 readVisitStats와 같아야 한다. */
export const GA_REPORT_BATCHES = [
  [
    {
      metrics: [PEOPLE, { name: "newUsers" }, VIEWS],
      dateRanges: [
        { name: "today", startDate: "today", endDate: "today" },
        { name: "week", startDate: "6daysAgo", endDate: "today" },
        { name: "month", ...MONTH[0] },
      ],
    },
    {
      dimensions: [{ name: "date" }],
      metrics: [PEOPLE],
      dateRanges: [{ startDate: `${VISIT_DAYS - 1}daysAgo`, endDate: "today" }],
      limit: VISIT_DAYS,
    },
    {
      dimensions: [{ name: "pagePath" }],
      metrics: [PEOPLE, VIEWS, { name: "userEngagementDuration" }],
      dateRanges: MONTH,
      orderBys: MOST_PEOPLE_FIRST,
      limit: 20,
    },
    peopleBy("sessionSource", 8),
    peopleBy("deviceCategory", 5),
  ],
  [peopleBy("region", 8), peopleBy("userGender", 5), peopleBy("userAgeBracket", 8)],
] as const;

export const GA_REALTIME_REPORT = { metrics: [PEOPLE] } as const;

// ── 구글이 준 답 ─────────────────────────────────────────────────────────────

const cellSchema = z.object({ value: z.string().default("") });

/** 방문이 하나도 없으면 구글이 rows를 아예 빼고 준다 */
export const gaReportSchema = z.object({
  rows: z
    .array(z.object({ dimensionValues: z.array(cellSchema).default([]), metricValues: z.array(cellSchema).default([]) }))
    .default([]),
});
type GaReport = z.infer<typeof gaReportSchema>;
export const gaBatchSchema = z.object({ reports: z.array(gaReportSchema) });

type Row = { readonly name: string; readonly values: readonly number[] };

function rowsOf(report: GaReport | undefined): Row[] {
  return (report?.rows ?? []).map((row) => ({
    name: row.dimensionValues[0]?.value ?? "",
    values: row.metricValues.map((cell) => Number(cell.value) || 0),
  }));
}

/** 구글이 알아내지 못한 몫은 뺀다. 성별·나이는 구글 신호를 켜지 않으면 전부 이 값이다. */
const UNKNOWN: ReadonlySet<string> = new Set(["", "(not set)", "unknown"]);

function sharesOf(report: GaReport | undefined): VisitShare[] {
  return rowsOf(report).flatMap(({ name, values }) => (UNKNOWN.has(name) ? [] : [{ name, people: values[0] ?? 0 }]));
}

/**
 * 구글 응답을 화면이 쓸 모양으로 바꾼다. dates는 최근 14일(YYYY-MM-DD, 오래된 날부터).
 * 보고서 수가 부른 것과 다르면 무엇이 빠졌는지 알 수 없어 null을 돌려준다.
 */
export function readVisitStats(batches: readonly unknown[], realtime: unknown, dates: readonly string[]): VisitStats | null {
  const live = gaReportSchema.safeParse(realtime);
  const reports: GaReport[] = [];
  for (const [index, requests] of GA_REPORT_BATCHES.entries()) {
    const parsed = gaBatchSchema.safeParse(batches[index]);
    if (!parsed.success || parsed.data.reports.length !== requests.length) return null;
    reports.push(...parsed.data.reports);
  }
  if (!live.success) return null;
  const [totals, daily, pages, sources, devices, regions, genders, ages] = reports;

  const periods = new Map(rowsOf(totals).map((row) => [row.name, row.values]));
  const period = (name: string): VisitPeriod => {
    const [people = 0, newPeople = 0, views = 0] = periods.get(name) ?? [];
    return { people, newPeople, views };
  };
  const byDate = new Map(rowsOf(daily).map((row) => [row.name, row.values[0] ?? 0]));

  return {
    now: rowsOf(live.data)[0]?.values[0] ?? 0,
    today: period("today"),
    week: period("week"),
    month: period("month"),
    // 구글은 날짜를 20261223처럼 붙여 준다
    days: dates.map((date) => ({ date, people: byDate.get(date.replaceAll("-", "")) ?? 0 })),
    pages: rowsOf(pages).map(({ name, values: [people = 0, views = 0, seconds = 0] }) => ({
      path: name,
      people,
      views,
      seconds: people > 0 ? Math.round(seconds / people) : 0,
    })),
    sources: sharesOf(sources),
    devices: sharesOf(devices),
    regions: sharesOf(regions),
    genders: sharesOf(genders),
    ages: sharesOf(ages),
  };
}

/** 구글 클라우드에서 받은 서비스 계정 키(JSON) 중 쓰는 칸 */
export const gaServiceAccountSchema = z.object({
  client_email: z.string().min(3),
  private_key: z.string().includes("PRIVATE KEY"),
});

export const gaTokenSchema = z.object({ access_token: z.string().min(1) });
