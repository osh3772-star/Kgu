import type {
  ExtractedDraft,
  ScheduleKind,
  ScheduleStatus,
  ScheduleTarget,
  StoredSchedule,
} from "./extract.ts";

/**
 * 일정 저장소. Supabase 주소와 서비스 키가 모두 있으면 DB(public.schedules)를 쓰고,
 * 하나라도 없으면 메모리 데모 저장소를 쓴다(키를 넣기 전에도 배포가 깨지지 않게).
 */
export interface ScheduleStore {
  readonly kind: "demo" | "supabase";
  list(status: ScheduleStatus): Promise<StoredSchedule[]>;
  addDraft(draft: ExtractedDraft): Promise<StoredSchedule>;
  /** 없는 id면 null. */
  approve(id: string): Promise<StoredSchedule | null>;
}

/** 저장소 호출이 실패했다. rejected면 DB가 값을 받아들이지 않은 것(날짜 순서 등)이다. */
export class StoreError extends Error {
  readonly rejected: boolean;

  constructor(message: string, rejected = false) {
    super(message);
    this.name = "StoreError";
    this.rejected = rejected;
  }
}

export type StoreEnv = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
};

// ── 데모(메모리) 저장소 ──────────────────────────────────────────────────────

const INITIAL_VERIFIED_SCHEDULES: readonly StoredSchedule[] = [
  {
    id: "kosaf-national-2027-1",
    kind: "national_scholarship",
    title: "국가장학금 1차 신청 (2027년 1학기)",
    startsAt: "2026-11-24T09:00:00+09:00",
    endsAt: "2027-01-07T18:00:00+09:00",
    amount: "소득구간별 등록금 지원 (기초·차상위~9구간)",
    summary:
      "재학생은 원칙적으로 1차 신청이 필수예요. 1차를 놓치면 재학 중 구제신청을 최대 2회까지만 쓸 수 있어요.",
    evidenceQuote:
      "2027년 1학기 국가장학금 1차 신청기간: 2026. 11. 24.(화) 09:00 ~ 2027. 1. 7.(목) 18:00",
    sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
    sourceLabel: "한국장학재단 공지",
    status: "verified",
    target: { maxIncomeBand: 9, note: "기초·차상위~9구간 재학생" },
    confidenceNote: "공식 공지 확인 완료",
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
  {
    id: "nts-eitc-half-2027",
    kind: "tax",
    title: "근로장려금 반기신청 (2026년 하반기 소득)",
    startsAt: "2027-03-01T09:00:00+09:00",
    endsAt: "2027-03-15T23:59:00+09:00",
    amount: "단독가구 기준 소득 구간별 차등 지급",
    summary:
      "아르바이트 등 근로소득이 있는 학생도 단독가구 요건을 충족하면 홈택스에서 신청할 수 있어요.",
    evidenceQuote: "하반기분 근로장려금 반기신청 기간: 매년 3월 1일 ~ 3월 15일",
    sourceUrl:
      "https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=40397&cntntsId=238977",
    sourceLabel: "국세청 근로·자녀장려금",
    status: "verified",
    target: { requiresParttimeJob: true, note: "근로소득이 있는 학생 대상" },
    confidenceNote: "공식 공지 확인 완료",
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
];

const demoSchedules: StoredSchedule[] = [...INITIAL_VERIFIED_SCHEDULES];

export function resetDemoStoreForTests(): void {
  demoSchedules.splice(0, demoSchedules.length, ...INITIAL_VERIFIED_SCHEDULES);
}

const demoStore: ScheduleStore = {
  kind: "demo",
  async list(status) {
    return demoSchedules.filter((item) => item.status === status);
  },
  async addDraft(draft) {
    const created: StoredSchedule = {
      ...draft,
      id: `draft-${crypto.randomUUID().slice(0, 8)}`,
      sourceLabel: "AI 추출 초안",
      status: "draft",
      verifiedAt: null,
    };
    demoSchedules.unshift(created);
    return created;
  },
  async approve(id) {
    const item = demoSchedules.find((entry) => entry.id === id);
    if (!item) {
      return null;
    }
    item.status = "verified";
    item.verifiedAt = new Date().toISOString();
    item.sourceLabel = "관리자 검수 완료";
    return item;
  },
};

// ── Supabase(PostgREST) 저장소 ───────────────────────────────────────────────

const VALID_KINDS: ReadonlySet<string> = new Set([
  "scholarship",
  "extracurricular",
  "national_scholarship",
  "tax",
]);
const VALID_STATUSES: ReadonlySet<string> = new Set([
  "draft",
  "verified",
  "hidden",
]);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUMNS =
  "id,kind,title,starts_at,ends_at,target,source_url,status,verified_at";
const LIST_LIMIT = 200;
const REQUEST_TIMEOUT_MS = 8000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** DB의 UTC 시각을 한국 시간(+09:00) ISO 문자열로 바꾼다. 읽을 수 없으면 null. */
export function toKstIso(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) {
    return null;
  }
  return `${new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 19)}+09:00`;
}

/**
 * schedules에는 요약·금액·근거 문구·신뢰도 칸이 없어서 target.review에 같이 보관한다.
 * TODO(확인 필요): 칸을 따로 만들 거면 마이그레이션으로 옮긴다.
 */
function buildTarget(draft: ExtractedDraft): Record<string, unknown> {
  return {
    ...draft.target,
    review: {
      amount: draft.amount,
      summary: draft.summary,
      evidenceQuote: draft.evidenceQuote,
      confidenceNote: draft.confidenceNote,
    },
  };
}

function readText(source: Record<string, unknown>, key: string): string {
  const value = source[key];
  return typeof value === "string" ? value : "";
}

/** DB 행 하나를 일정으로 바꾼다. 모양이 틀리면 null(저장소가 전체를 실패로 처리한다). */
export function rowToSchedule(row: unknown): StoredSchedule | null {
  if (!isRecord(row)) {
    return null;
  }
  const { id, kind, title, source_url: sourceUrl, status } = row;
  if (
    typeof id !== "string" ||
    typeof kind !== "string" ||
    !VALID_KINDS.has(kind) ||
    typeof title !== "string" ||
    typeof sourceUrl !== "string" ||
    typeof status !== "string" ||
    !VALID_STATUSES.has(status) ||
    !isRecord(row.target)
  ) {
    return null;
  }

  const { review, ...rest } = row.target;
  const reviewFields = isRecord(review) ? review : {};
  const amount = reviewFields["amount"];

  return {
    id,
    kind: kind as ScheduleKind,
    title,
    startsAt: toKstIso(row.starts_at),
    endsAt: toKstIso(row.ends_at),
    amount: typeof amount === "string" ? amount : null,
    summary: readText(reviewFields, "summary"),
    evidenceQuote: readText(reviewFields, "evidenceQuote"),
    sourceUrl,
    sourceLabel: status === "verified" ? "관리자 검수 완료" : "AI 추출 초안",
    status: status as ScheduleStatus,
    target: rest as ScheduleTarget,
    confidenceNote: readText(reviewFields, "confidenceNote"),
    verifiedAt: toKstIso(row.verified_at),
  };
}

function normalizeBaseUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const url = new URL(trimmed);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

function createSupabaseStore(baseUrl: string, serviceKey: string): ScheduleStore {
  const endpoint = `${baseUrl}/rest/v1/schedules`;

  async function call(
    method: "GET" | "POST" | "PATCH",
    query: string,
    body?: unknown,
  ): Promise<unknown[]> {
    let response: Response;
    try {
      response = await fetch(`${endpoint}?${query}`, {
        method,
        headers: {
          apikey: serviceKey,
          authorization: `Bearer ${serviceKey}`,
          "content-type": "application/json",
          accept: "application/json",
          prefer: "return=representation",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new StoreError("supabase_unreachable");
    }
    if (!response.ok) {
      // 응답 본문에는 DB 내부 정보가 있을 수 있어 상태 코드만 남긴다.
      throw new StoreError(
        `supabase_http_${response.status}`,
        response.status === 400 || response.status === 409,
      );
    }
    const payload: unknown = await response.json().catch(() => null);
    if (!Array.isArray(payload)) {
      throw new StoreError("supabase_bad_response");
    }
    return payload;
  }

  function toSchedules(rows: unknown[]): StoredSchedule[] {
    const schedules: StoredSchedule[] = [];
    for (const row of rows) {
      const schedule = rowToSchedule(row);
      if (!schedule) {
        throw new StoreError("supabase_bad_row");
      }
      schedules.push(schedule);
    }
    return schedules;
  }

  return {
    kind: "supabase",
    async list(status) {
      // 서비스 키는 RLS를 우회하므로 status를 반드시 직접 거른다.
      const order =
        status === "verified"
          ? "starts_at.asc.nullslast"
          : "created_at.desc";
      const rows = await call(
        "GET",
        `select=${COLUMNS}&status=eq.${status}&order=${order}&limit=${LIST_LIMIT}`,
      );
      return toSchedules(rows);
    },
    async addDraft(draft) {
      const rows = await call("POST", `select=${COLUMNS}`, {
        kind: draft.kind,
        title: draft.title,
        starts_at: draft.startsAt,
        ends_at: draft.endsAt,
        target: buildTarget(draft),
        source_url: draft.sourceUrl,
        status: "draft",
      });
      const [created] = toSchedules(rows);
      if (!created) {
        throw new StoreError("supabase_bad_response");
      }
      return created;
    },
    async approve(id) {
      if (!UUID_PATTERN.test(id)) {
        return null;
      }
      const rows = await call(
        "PATCH",
        `id=eq.${id}&select=${COLUMNS}`,
        { status: "verified", verified_at: new Date().toISOString() },
      );
      return toSchedules(rows)[0] ?? null;
    },
  };
}

/** 환경 설정에 맞는 저장소를 고른다. */
export function createScheduleStore(env: StoreEnv): ScheduleStore {
  const baseUrl = normalizeBaseUrl(env.SUPABASE_URL);
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (baseUrl && serviceKey) {
    return createSupabaseStore(baseUrl, serviceKey);
  }
  return demoStore;
}
