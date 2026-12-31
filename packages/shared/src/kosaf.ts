import { z } from "zod";

/**
 * 한국장학재단 공공데이터(공공데이터포털 15028252, 대학생 학자금지원정보)를 화면용으로 줄이는 순수 함수들.
 * Workers(kgu-api)의 GET /api/kosaf가 쓴다. 외부 응답은 zod로 검사하고, 맞지 않으면 null을 돌려 저장·표시하지 않는다.
 * 예전 team03-app 중계와 같은 응답 모양({ items, dataDate, truncated })을 유지해 웹 쪽 코드는 그대로 쓴다.
 */

export const KOSAF_SPEC_URL = "https://infuser.odcloud.kr/oas/docs?namespace=15028252/v1";
export const KOSAF_API_BASE = "https://api.odcloud.kr/api";
/** 학기 초에는 모집이 몰린다. 넘치면 파일에 적힌 순서대로 잘려 무엇이 빠졌는지 알 수 없으므로 넉넉히 받는다 */
export const KOSAF_PER_PAGE = 1000;

const KOSAF_PATH = /^\/15028252\/v1\/uddi:[0-9a-f-]+$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const specOperationSchema = z.object({ summary: z.string().optional() }).loose();
export const kosafSpecSchema = z
  .object({
    paths: z.record(
      z.string(),
      z.object({ get: specOperationSchema.optional(), post: specOperationSchema.optional() }).loose(),
    ),
  })
  .loose();

const cell = z.unknown().optional();
export const kosafDataSchema = z
  .object({
    data: z.array(z.record(z.string(), cell)),
    matchCount: z.union([z.number(), z.string()]).optional(),
  })
  .loose();

export type KosafItem = {
  readonly name: string;
  readonly org: string | null;
  readonly orgType: string | null;
  readonly kind: string | null;
  readonly start: string | null;
  readonly end: string;
  readonly support: string | null;
  readonly income: string | null;
  readonly grade: string | null;
  readonly link: string | null;
  /** 아래는 누가 받을 수 있는지. 원문 칸을 그대로 옮긴다 */
  readonly schools: string | null;
  readonly years: string | null;
  readonly majors: string | null;
  readonly region: string | null;
  readonly need: string | null;
  readonly recommend: string | null;
};

export type KosafList = {
  readonly items: readonly KosafItem[];
  readonly dataDate: string;
  readonly truncated: boolean;
  readonly stale?: boolean;
};

/** 자료는 매달 새 경로로 올라온다. 명세서에서 가장 최근 '대학생' 자료 경로와 날짜(YYYYMMDD)를 찾는다. */
export function findLatestKosafPath(spec: unknown): { readonly path: string; readonly date: string } | null {
  const parsed = kosafSpecSchema.safeParse(spec);
  if (!parsed.success) return null;
  let best: { path: string; date: string } | null = null;
  for (const [path, item] of Object.entries(parsed.data.paths)) {
    const summary = item.get?.summary ?? item.post?.summary;
    const match = typeof summary === "string" ? summary.match(/대학생\)_(\d{8})/) : null;
    const date = match?.[1];
    if (date && KOSAF_PATH.test(path) && (!best || date > best.date)) best = { path, date };
  }
  return best;
}

/** 오늘(한국 시간) 이후 마감인 모집만 서버 조건으로 받는 주소. 키는 부르는 쪽이 넣는다. */
export function kosafDataUrl(path: string, serviceKey: string, today: string): string {
  const query = [
    "page=1",
    `perPage=${KOSAF_PER_PAGE}`,
    "returnType=JSON",
    `serviceKey=${encodeURIComponent(serviceKey)}`,
    `${encodeURIComponent("cond[모집종료일::GTE]")}=${today}`,
  ].join("&");
  return `${KOSAF_API_BASE}${path}?${query}`;
}

/** 긴 안내문을 화면용으로 줄인다. 내용이 없거나 '해당없음'·'기관 확인 필요'면 null. */
export function clipKosafText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value
    // 칸마다 붙는 말이라 뺀다. 화면이 "홈페이지에서 확인해요"라고 한 번 말한다
    .replace(/※?\s*자세한\s*사항은\s*(?:첨부파일\s*또는\s*)?홈페이지\s*참고/g, " ")
    .replace(/\s*○\s*/g, " · ")
    .replace(/^\s*·\s*/, "")
    .replace(/\s*※/g, " ※")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || /^해당\s*없음$/.test(text) || /^※?\s*기관\s*확인\s*필요$/.test(text)) return null;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function dateCell(value: unknown): string | null {
  return typeof value === "string" && DATE.test(value.trim()) ? value.trim() : null;
}

/** 공공데이터 응답을 화면용 목록으로 바꾼다. 형식이 다르면 null. */
export function toKosafList(raw: unknown, dataDate: string): KosafList | null {
  const parsed = kosafDataSchema.safeParse(raw);
  if (!parsed.success || !/^\d{8}$/.test(dataDate)) return null;
  const items: KosafItem[] = [];
  for (const row of parsed.data.data) {
    const nameCell = row["상품명"];
    const name = typeof nameCell === "string" ? nameCell.trim() : "";
    const end = dateCell(row["모집종료일"]);
    if (!name || !end) continue;
    const homeCell = row["홈페이지 주소"];
    const home = typeof homeCell === "string" ? homeCell.trim() : "";
    items.push({
      name,
      org: clipKosafText(row["운영기관명"], 40),
      orgType: clipKosafText(row["운영기관구분"], 30),
      kind: clipKosafText(row["상품구분"], 20),
      start: dateCell(row["모집시작일"]),
      end,
      support: clipKosafText(row["지원내역 상세내용"], 140),
      income: clipKosafText(row["소득기준 상세내용"], 110),
      grade: clipKosafText(row["성적기준 상세내용"], 110),
      link: /^https?:\/\/\S+$/i.test(home) ? home : null,
      schools: clipKosafText(row["대학구분"], 120),
      years: clipKosafText(row["학년구분"], 160),
      majors: clipKosafText(row["학과구분"], 120),
      region: clipKosafText(row["지역거주여부 상세내용"], 200),
      need: clipKosafText(row["특정자격 상세내용"], 300),
      recommend: clipKosafText(row["추천필요여부 상세내용"], 120),
    });
  }
  items.sort((a, b) => a.end.localeCompare(b.end) || a.name.localeCompare(b.name));
  const matchCount = Number(parsed.data.matchCount);
  return {
    items,
    dataDate: `${dataDate.slice(0, 4)}.${dataDate.slice(4, 6)}.${dataDate.slice(6, 8)}`,
    truncated: Number.isFinite(matchCount) && matchCount > parsed.data.data.length,
  };
}
