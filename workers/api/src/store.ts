import { parseAiCheck } from "@kgu/shared";
import type {
  ExtractedDraft,
  ScheduleKind,
  ScheduleStatus,
  ScheduleTarget,
  StoredSchedule,
} from "./extract.ts";

/**
 * 일정 저장소.
 * - Supabase 주소와 서비스 키가 모두 있으면 DB(public.schedules)를 쓴다.
 * - ALLOW_DEMO_STORE === "true"인 경우(로컬 개발·단위 테스트)에만 메모리 데모 저장소를 쓴다.
 * - 그 외(프로덕션에서 키 누락 등)에는 조용히 폴백하지 않고 null을 돌려 503으로 드러낸다.
 */
export type DraftUpdatePatch = {
  readonly kind?: ScheduleKind;
  readonly title?: string;
  readonly startsAt?: string | null;
  readonly endsAt?: string | null;
  readonly amount?: string | null;
  readonly summary?: string;
  readonly evidenceQuote?: string;
  readonly sourceUrl?: string;
  readonly target?: ScheduleTarget;
};

export interface ScheduleStore {
  readonly kind: "demo" | "supabase";
  list(status: ScheduleStatus): Promise<StoredSchedule[]>;
  /** extractHash: 추출 원문 sha256(같은 공고 재추출 방지용). */
  addDraft(draft: ExtractedDraft, extractHash?: string, noticeId?: string | null): Promise<StoredSchedule>;
  /** 초안을 수정한다(status = draft만). 없는 id이거나 초안이 아니면 null. */
  updateDraft(id: string, patch: DraftUpdatePatch): Promise<StoredSchedule | null>;
  /** 없는 id면 null. verifiedBy가 uuid면 verified_by에 기록한다. */
  approve(id: string, verifiedBy?: string | null): Promise<StoredSchedule | null>;
  /** 초안을 반려한다(status = hidden, 사유 저장). 없는 id이거나 초안이 아니면 null. */
  reject(id: string, reason: string): Promise<StoredSchedule | null>;
  /** 같은 원문 해시로 만든 초안·공개 일정. 없으면 null(반려된 것은 다시 추출할 수 있게 뺀다). */
  findByExtractHash(extractHash: string): Promise<StoredSchedule | null>;
}

/** 추출 원문(주소 + 공백 정리한 본문)의 sha256 16진수. */
export async function extractHashOf(sourceUrl: string, rawText: string): Promise<string> {
  const normalized = `${sourceUrl.trim()}\n${rawText.replace(/\s+/g, " ").trim()}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const REJECT_REASON_MAX = 500;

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
  /** "true"일 때만 메모리 데모 저장소를 허용한다(테스트·로컬 데모 전용). */
  ALLOW_DEMO_STORE?: string;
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
const demoHashes = new Map<string, string>();

export function resetDemoStoreForTests(): void {
  demoSchedules.splice(0, demoSchedules.length, ...INITIAL_VERIFIED_SCHEDULES);
  demoHashes.clear();
}

const demoStore: ScheduleStore = {
  kind: "demo",
  async list(status) {
    return demoSchedules.filter((item) => item.status === status);
  },
  async addDraft(draft, extractHash) {
    const created: StoredSchedule = {
      ...draft,
      id: `draft-${crypto.randomUUID().slice(0, 8)}`,
      sourceLabel: "AI 추출 초안",
      status: "draft",
      verifiedAt: null,
    };
    demoSchedules.unshift(created);
    if (extractHash) demoHashes.set(created.id, extractHash);
    return created;
  },
  async updateDraft(id, patch) {
    const item = demoSchedules.find((entry) => entry.id === id && entry.status === "draft");
    if (!item) {
      return null;
    }
    const nextStart = patch.startsAt === undefined ? item.startsAt : patch.startsAt;
    const nextEnd = patch.endsAt === undefined ? item.endsAt : patch.endsAt;
    if (nextStart && nextEnd && Date.parse(nextEnd) < Date.parse(nextStart)) {
      throw new StoreError("invalid_date_range", true);
    }
    if (patch.kind !== undefined) item.kind = patch.kind;
    if (patch.title !== undefined) item.title = patch.title;
    item.startsAt = nextStart;
    item.endsAt = nextEnd;
    if (patch.amount !== undefined) item.amount = patch.amount;
    if (patch.summary !== undefined) item.summary = patch.summary;
    if (patch.evidenceQuote !== undefined) item.evidenceQuote = patch.evidenceQuote;
    if (patch.sourceUrl !== undefined) item.sourceUrl = patch.sourceUrl;
    if (patch.target !== undefined) item.target = { ...item.target, ...patch.target };
    return item;
  },
  async reject(id, reason) {
    const item = demoSchedules.find((entry) => entry.id === id && entry.status === "draft");
    if (!item || !reason.trim()) {
      return null;
    }
    item.status = "hidden";
    item.sourceLabel = "관리자 반려";
    item.confidenceNote = `반려 사유: ${reason.trim()}`;
    return item;
  },
  async findByExtractHash(extractHash) {
    return (
      demoSchedules.find(
        (entry) => entry.status !== "hidden" && demoHashes.get(entry.id) === extractHash,
      ) ?? null
    );
  },
  async approve(id, _verifiedBy) {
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
const HASH_PATTERN = /^[0-9a-f]{64}$/;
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
      ...(draft.aiCheck ? { aiCheck: draft.aiCheck } : {}),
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
    aiCheck: parseAiCheck(reviewFields["aiCheck"]),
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

function createSupabaseStore(
  baseUrl: string,
  serviceKey: string,
  fetchFn: typeof fetch = fetch,
): ScheduleStore {
  const endpoint = `${baseUrl}/rest/v1/schedules`;

  async function call(
    method: "GET" | "POST" | "PATCH",
    query: string,
    body?: unknown,
  ): Promise<unknown[]> {
    let response: Response;
    try {
      response = await fetchFn(`${endpoint}?${query}`, {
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
    async addDraft(draft, extractHash, noticeId) {
      const rows = await call("POST", `select=${COLUMNS}`, {
        kind: draft.kind,
        title: draft.title,
        starts_at: draft.startsAt,
        ends_at: draft.endsAt,
        target: buildTarget(draft),
        source_url: draft.sourceUrl,
        status: "draft",
        ...(noticeId && UUID_PATTERN.test(noticeId) ? { notice_id: noticeId } : {}),
        ...(extractHash && HASH_PATTERN.test(extractHash) ? { extract_hash: extractHash } : {}),
      });
      const [created] = toSchedules(rows);
      if (!created) {
        throw new StoreError("supabase_bad_response");
      }
      return created;
    },
    async updateDraft(id, patch) {
      if (!UUID_PATTERN.test(id)) {
        return null;
      }
      const currentRows = await call(
        "GET",
        `select=${COLUMNS}&id=eq.${id}&status=eq.draft&limit=1`,
      );
      const currentRaw = currentRows[0];
      const current = currentRaw ? rowToSchedule(currentRaw) : null;
      if (!current || !isRecord(currentRaw)) {
        return null;
      }
      const nextStart = patch.startsAt === undefined ? current.startsAt : patch.startsAt;
      const nextEnd = patch.endsAt === undefined ? current.endsAt : patch.endsAt;
      if (nextStart && nextEnd && Date.parse(nextEnd) < Date.parse(nextStart)) {
        throw new StoreError("invalid_date_range", true);
      }
      const existingTarget = isRecord(currentRaw["target"]) ? currentRaw["target"] : {};
      const existingReview = isRecord(existingTarget["review"]) ? existingTarget["review"] : {};
      const nextReview: Record<string, unknown> = {
        ...existingReview,
        ...(patch.amount !== undefined ? { amount: patch.amount } : {}),
        ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
        ...(patch.evidenceQuote !== undefined ? { evidenceQuote: patch.evidenceQuote } : {}),
      };
      const nextTarget: Record<string, unknown> = {
        ...existingTarget,
        ...(patch.target ?? {}),
        review: nextReview,
      };
      const updateBody: Record<string, unknown> = {
        ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        starts_at: nextStart,
        ends_at: nextEnd,
        ...(patch.sourceUrl !== undefined ? { source_url: patch.sourceUrl } : {}),
        target: nextTarget,
      };
      const rows = await call(
        "PATCH",
        `id=eq.${id}&status=eq.draft&select=${COLUMNS}`,
        updateBody,
      );
      return toSchedules(rows)[0] ?? null;
    },
    async approve(id, verifiedBy) {
      if (!UUID_PATTERN.test(id)) {
        return null;
      }
      const rows = await call(
        "PATCH",
        `id=eq.${id}&select=${COLUMNS}`,
        {
          status: "verified",
          verified_at: new Date().toISOString(),
          ...(verifiedBy && UUID_PATTERN.test(verifiedBy) ? { verified_by: verifiedBy } : {}),
        },
      );
      return toSchedules(rows)[0] ?? null;
    },
    async reject(id, reason) {
      const text = reason.trim();
      if (!UUID_PATTERN.test(id) || !text || text.length > REJECT_REASON_MAX) {
        return null;
      }
      // 초안만 반려한다(이미 공개된 일정은 여기서 숨기지 않는다).
      const rows = await call(
        "PATCH",
        `id=eq.${id}&status=eq.draft&select=${COLUMNS}`,
        { status: "hidden", reject_reason: text, rejected_at: new Date().toISOString() },
      );
      return toSchedules(rows)[0] ?? null;
    },
    async findByExtractHash(extractHash) {
      if (!HASH_PATTERN.test(extractHash)) {
        return null;
      }
      const rows = await call(
        "GET",
        `select=${COLUMNS}&extract_hash=eq.${extractHash}&status=in.(draft,verified)&order=created_at.desc&limit=1`,
      );
      return toSchedules(rows)[0] ?? null;
    },
  };
}

/** 환경 설정에 맞는 저장소를 고른다. 프로덕션 키 누락 시 조용히 데모로 폴백하지 않고 null. */
export function createScheduleStore(
  env: StoreEnv,
  fetchFn: typeof fetch = fetch,
): ScheduleStore | null {
  const baseUrl = normalizeBaseUrl(env.SUPABASE_URL);
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (baseUrl && serviceKey) {
    return createSupabaseStore(baseUrl, serviceKey, fetchFn);
  }
  if (env.ALLOW_DEMO_STORE === "true") {
    return demoStore;
  }
  return null;
}

/** Supabase 설정이 있는지 확인하고 REST 주소를 돌려준다(크론 수집용). */
export function readSupabaseRestConfig(
  env: StoreEnv,
): { readonly baseUrl: string; readonly serviceKey: string } | null {
  const baseUrl = normalizeBaseUrl(env.SUPABASE_URL);
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return baseUrl && serviceKey ? { baseUrl, serviceKey } : null;
}
