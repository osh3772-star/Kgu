import { parseAiCheck, type ManualScheduleCreateInput } from "@kgu/shared";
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
  readonly requiredDocuments?: readonly string[];
  readonly eligibility?: readonly string[];
  readonly howToApply?: string | null;
  readonly catalogKey?: string | null;
};

export interface ScheduleStore {
  readonly kind: "demo" | "supabase";
  list(status: ScheduleStatus | "all"): Promise<StoredSchedule[]>;
  /** extractHash: 추출 원문 sha256(같은 공고 재추출 방지용). */
  addDraft(
    draft: ExtractedDraft,
    extractHash?: string,
    noticeId?: string | null,
    catalogKey?: string | null,
  ): Promise<StoredSchedule>;
  /** AI 없이 직접 공고를 등록한다(초안 또는 즉시 공개). */
  addManual(input: ManualScheduleCreateInput, actorUserId?: string | null): Promise<StoredSchedule>;
  /** 초안만 수정한다(status = draft만). 없는 id이거나 초안이 아니면 null. */
  updateDraft(id: string, patch: DraftUpdatePatch, actorUserId?: string | null): Promise<StoredSchedule | null>;
  /** 모든 상태의 일정을 수정한다(draft·verified·hidden). */
  updateSchedule(
    id: string,
    patch: DraftUpdatePatch,
    actorUserId?: string | null,
    options?: { readonly draftOnly?: boolean },
  ): Promise<StoredSchedule | null>;
  /** 일정 상태를 전환한다(verified·hidden·draft). */
  setStatus(
    id: string,
    status: ScheduleStatus,
    actorUserId?: string | null,
    reason?: string,
  ): Promise<StoredSchedule | null>;
  /** 없는 id면 null. verifiedBy가 uuid면 verified_by에 기록한다. */
  approve(id: string, verifiedBy?: string | null): Promise<StoredSchedule | null>;
  /** 초안을 반려한다(status = hidden, 사유 저장). 없는 id이거나 초안이 아니면 null. */
  reject(id: string, reason: string, actorUserId?: string | null): Promise<StoredSchedule | null>;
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
    if (status === "all") return [...demoSchedules];
    return demoSchedules.filter((item) => item.status === status);
  },
  async addDraft(draft, extractHash, _noticeId, catalogKey) {
    const nowIso = new Date().toISOString();
    const created: StoredSchedule = {
      ...draft,
      id: `draft-${crypto.randomUUID().slice(0, 8)}`,
      sourceLabel: "AI 추출 초안",
      status: "draft",
      verifiedAt: null,
      catalogKey: catalogKey ?? null,
      updatedAt: nowIso,
      verifiedBy: null,
      updatedBy: null,
      rejectReason: null,
      rejectedAt: null,
    };
    demoSchedules.unshift(created);
    if (extractHash) demoHashes.set(created.id, extractHash);
    return created;
  },
  async addManual(input, actorUserId) {
    if (input.startsAt && input.endsAt && Date.parse(input.endsAt) < Date.parse(input.startsAt)) {
      throw new StoreError("invalid_date_range", true);
    }
    const nowIso = new Date().toISOString();
    const status: ScheduleStatus = input.publishImmediately ? "verified" : "draft";
    const created: StoredSchedule = {
      id: `manual-${crypto.randomUUID().slice(0, 8)}`,
      kind: input.kind,
      title: input.title,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      amount: input.amount ?? null,
      summary: input.summary,
      evidenceQuote: input.evidenceQuote,
      sourceUrl: input.sourceUrl,
      sourceLabel: status === "verified" ? "관리자 검수 완료" : "관리자 등록 초안",
      status,
      target: input.target,
      ...(cleanTextList(input.requiredDocuments).length > 0
        ? { requiredDocuments: cleanTextList(input.requiredDocuments) }
        : {}),
      ...(cleanTextList(input.eligibility).length > 0
        ? { eligibility: cleanTextList(input.eligibility) }
        : {}),
      ...(input.howToApply?.trim() ? { howToApply: input.howToApply.trim() } : {}),
      confidenceNote: "관리자 직접 등록",
      verifiedAt: status === "verified" ? nowIso : null,
      catalogKey: input.catalogKey ?? null,
      updatedAt: nowIso,
      verifiedBy: status === "verified" ? (actorUserId ?? null) : null,
      updatedBy: actorUserId ?? null,
      rejectReason: null,
      rejectedAt: null,
    };
    demoSchedules.unshift(created);
    return created;
  },
  async updateDraft(id, patch, actorUserId) {
    return demoStore.updateSchedule(id, patch, actorUserId, { draftOnly: true });
  },
  async updateSchedule(id, patch, actorUserId, options) {
    const item = demoSchedules.find(
      (entry) => entry.id === id && (!options?.draftOnly || entry.status === "draft"),
    );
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
    if (patch.target !== undefined) item.target = { ...patch.target };
    if (patch.requiredDocuments !== undefined) {
      const cleaned = cleanTextList(patch.requiredDocuments);
      if (cleaned.length > 0) item.requiredDocuments = cleaned;
      else delete item.requiredDocuments;
    }
    if (patch.eligibility !== undefined) {
      const cleaned = cleanTextList(patch.eligibility);
      if (cleaned.length > 0) item.eligibility = cleaned;
      else delete item.eligibility;
    }
    if (patch.howToApply !== undefined) {
      const trimmed = patch.howToApply?.trim() ?? "";
      item.howToApply = trimmed ? trimmed : null;
    }
    if (patch.catalogKey !== undefined) item.catalogKey = patch.catalogKey;
    item.updatedAt = new Date().toISOString();
    item.updatedBy = actorUserId ?? null;
    return item;
  },
  async setStatus(id, status, actorUserId, reason) {
    const item = demoSchedules.find((entry) => entry.id === id);
    if (!item) return null;
    const nowIso = new Date().toISOString();
    item.status = status;
    item.updatedAt = nowIso;
    item.updatedBy = actorUserId ?? null;
    if (status === "verified") {
      item.verifiedAt = nowIso;
      item.verifiedBy = actorUserId ?? null;
      item.rejectReason = null;
      item.rejectedAt = null;
      item.sourceLabel = "관리자 검수 완료";
    } else if (status === "hidden") {
      const text = reason?.trim() ?? "";
      item.rejectReason = text ? text.slice(0, REJECT_REASON_MAX) : null;
      item.rejectedAt = nowIso;
      item.sourceLabel = "숨김·반려";
      if (text) item.confidenceNote = `반려 사유: ${text}`;
    } else {
      item.sourceLabel = "AI 추출 초안";
    }
    return item;
  },
  async reject(id, reason, actorUserId) {
    const item = demoSchedules.find((entry) => entry.id === id && entry.status === "draft");
    if (!item || !reason.trim()) {
      return null;
    }
    return demoStore.setStatus(id, "hidden", actorUserId, reason);
  },
  async findByExtractHash(extractHash) {
    return (
      demoSchedules.find(
        (entry) => entry.status !== "hidden" && demoHashes.get(entry.id) === extractHash,
      ) ?? null
    );
  },
  async approve(id, verifiedBy) {
    return demoStore.setStatus(id, "verified", verifiedBy);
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
  "id,kind,title,starts_at,ends_at,target,source_url,status,verified_at,verified_by,updated_by,updated_at,catalog_key,reject_reason,rejected_at";
const LIST_LIMIT = 200;
/** 끝난 공고를 목록에 남겨 두는 기간. 다음 회차를 준비하는 학생이 지난 회차의 조건을 본다 */
const ENDED_KEEP_MS = 200 * 24 * 60 * 60 * 1000;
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

function cleanTextList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/**
 * schedules에는 요약·금액·근거 문구·신뢰도·제출 서류 칸이 없어서 target.review에 같이 보관한다.
 * TODO(확인 필요): 칸을 따로 만들 거면 마이그레이션으로 옮긴다.
 */
function buildTarget(draft: ExtractedDraft): Record<string, unknown> {
  const requiredDocuments = cleanTextList(draft.requiredDocuments);
  const eligibility = cleanTextList(draft.eligibility);
  const howToApply = draft.howToApply?.trim() ?? "";
  return {
    ...draft.target,
    review: {
      amount: draft.amount,
      summary: draft.summary,
      evidenceQuote: draft.evidenceQuote,
      confidenceNote: draft.confidenceNote,
      ...(requiredDocuments.length > 0 ? { requiredDocuments } : {}),
      ...(eligibility.length > 0 ? { eligibility } : {}),
      ...(howToApply ? { howToApply } : {}),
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
  const requiredDocuments = cleanTextList(reviewFields["requiredDocuments"]);
  const eligibility = cleanTextList(reviewFields["eligibility"]);
  const rawHowToApply = reviewFields["howToApply"];
  const howToApply =
    typeof rawHowToApply === "string" && rawHowToApply.trim().length > 0
      ? rawHowToApply.trim()
      : null;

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
    sourceLabel:
      status === "verified"
        ? "관리자 검수 완료"
        : status === "hidden"
          ? "숨김·반려"
          : "AI 추출 초안",
    status: status as ScheduleStatus,
    target: rest as ScheduleTarget,
    ...(requiredDocuments.length > 0 ? { requiredDocuments } : {}),
    ...(eligibility.length > 0 ? { eligibility } : {}),
    ...(howToApply ? { howToApply } : {}),
    confidenceNote: readText(reviewFields, "confidenceNote"),
    aiCheck: parseAiCheck(reviewFields["aiCheck"]),
    verifiedAt: toKstIso(row.verified_at),
    ...(typeof row.catalog_key === "string" || row.catalog_key === null
      ? { catalogKey: row.catalog_key }
      : {}),
    ...(typeof row.reject_reason === "string" || row.reject_reason === null
      ? { rejectReason: row.reject_reason }
      : {}),
    ...(row.rejected_at !== undefined ? { rejectedAt: toKstIso(row.rejected_at) } : {}),
    ...(row.updated_at !== undefined ? { updatedAt: toKstIso(row.updated_at) } : {}),
    ...(typeof row.verified_by === "string" || row.verified_by === null
      ? { verifiedBy: row.verified_by }
      : {}),
    ...(typeof row.updated_by === "string" || row.updated_by === null
      ? { updatedBy: row.updated_by }
      : {}),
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
      if (status === "all") {
        const rows = await call(
          "GET",
          `select=${COLUMNS}&order=updated_at.desc,created_at.desc&limit=${LIST_LIMIT}`,
        );
        return toSchedules(rows);
      }
      if (status !== "verified") {
        return toSchedules(await call("GET", `select=${COLUMNS}&status=eq.${status}&order=created_at.desc&limit=${LIST_LIMIT}`));
      }
      // 시작이 이른 것부터 받으면 공고가 200건을 넘을 때 새 공고가 잘린다. 늦게 끝나는 것부터 받고, 지난 학기보다 오래된 것은 뺀다
      const since = new Date(Date.now() - ENDED_KEEP_MS).toISOString().slice(0, 10);
      const rows = await call(
        "GET",
        `select=${COLUMNS}&status=eq.verified&or=(ends_at.is.null,ends_at.gte.${since})&order=ends_at.desc.nullsfirst&limit=${LIST_LIMIT}`,
      );
      return toSchedules(rows).sort((a, b) => (a.startsAt ?? "9999").localeCompare(b.startsAt ?? "9999"));
    },
    async addDraft(draft, extractHash, noticeId, catalogKey) {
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
        ...(catalogKey !== undefined ? { catalog_key: catalogKey } : {}),
      });
      const [created] = toSchedules(rows);
      if (!created) {
        throw new StoreError("supabase_bad_response");
      }
      return created;
    },
    async addManual(input, actorUserId) {
      if (input.startsAt && input.endsAt && Date.parse(input.endsAt) < Date.parse(input.startsAt)) {
        throw new StoreError("invalid_date_range", true);
      }
      const status: ScheduleStatus = input.publishImmediately ? "verified" : "draft";
      const nowIso = new Date().toISOString();
      const draft: ExtractedDraft = {
        kind: input.kind,
        title: input.title,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        amount: input.amount ?? null,
        summary: input.summary,
        evidenceQuote: input.evidenceQuote,
        sourceUrl: input.sourceUrl,
        target: input.target,
        ...(input.requiredDocuments ? { requiredDocuments: cleanTextList(input.requiredDocuments) } : {}),
        ...(input.eligibility ? { eligibility: cleanTextList(input.eligibility) } : {}),
        ...(input.howToApply !== undefined ? { howToApply: input.howToApply?.trim() || null } : {}),
        confidenceNote: "관리자 직접 등록",
      };
      const actorUuid = actorUserId && UUID_PATTERN.test(actorUserId) ? actorUserId : null;
      const rows = await call("POST", `select=${COLUMNS}`, {
        kind: draft.kind,
        title: draft.title,
        starts_at: draft.startsAt,
        ends_at: draft.endsAt,
        target: buildTarget(draft),
        source_url: draft.sourceUrl,
        status,
        ...(input.catalogKey ? { catalog_key: input.catalogKey } : {}),
        ...(status === "verified" ? { verified_at: nowIso } : {}),
        ...(status === "verified" && actorUuid ? { verified_by: actorUuid } : {}),
        ...(actorUuid ? { updated_by: actorUuid } : {}),
      });
      const [created] = toSchedules(rows);
      if (!created) {
        throw new StoreError("supabase_bad_response");
      }
      return created;
    },
    async updateDraft(id, patch, actorUserId) {
      return this.updateSchedule(id, patch, actorUserId, { draftOnly: true });
    },
    async updateSchedule(id, patch, actorUserId, options) {
      if (!UUID_PATTERN.test(id)) {
        return null;
      }
      const statusFilter = options?.draftOnly ? "&status=eq.draft" : "";
      const currentRows = await call(
        "GET",
        `select=${COLUMNS}&id=eq.${id}${statusFilter}&limit=1`,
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
      if (patch.requiredDocuments !== undefined) {
        const cleaned = cleanTextList(patch.requiredDocuments);
        if (cleaned.length > 0) nextReview["requiredDocuments"] = cleaned;
        else delete nextReview["requiredDocuments"];
      }
      if (patch.eligibility !== undefined) {
        const cleaned = cleanTextList(patch.eligibility);
        if (cleaned.length > 0) nextReview["eligibility"] = cleaned;
        else delete nextReview["eligibility"];
      }
      if (patch.howToApply !== undefined) {
        const trimmed = patch.howToApply?.trim() ?? "";
        if (trimmed) nextReview["howToApply"] = trimmed;
        else delete nextReview["howToApply"];
      }
      const nextTarget: Record<string, unknown> =
        patch.target !== undefined
          ? { ...patch.target, review: nextReview }
          : { ...existingTarget, review: nextReview };
      const actorUuid = actorUserId && UUID_PATTERN.test(actorUserId) ? actorUserId : null;
      const updateBody: Record<string, unknown> = {
        ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        starts_at: nextStart,
        ends_at: nextEnd,
        ...(patch.sourceUrl !== undefined ? { source_url: patch.sourceUrl } : {}),
        ...(patch.catalogKey !== undefined ? { catalog_key: patch.catalogKey } : {}),
        ...(actorUuid ? { updated_by: actorUuid } : {}),
        target: nextTarget,
      };
      const rows = await call(
        "PATCH",
        `id=eq.${id}${statusFilter}&select=${COLUMNS}`,
        updateBody,
      );
      return toSchedules(rows)[0] ?? null;
    },
    async setStatus(id, status, actorUserId, reason) {
      if (!UUID_PATTERN.test(id)) {
        return null;
      }
      const actorUuid = actorUserId && UUID_PATTERN.test(actorUserId) ? actorUserId : null;
      const nowIso = new Date().toISOString();
      const body: Record<string, unknown> = {
        status,
        ...(actorUuid ? { updated_by: actorUuid } : {}),
      };
      if (status === "verified") {
        body["verified_at"] = nowIso;
        body["reject_reason"] = null;
        body["rejected_at"] = null;
        if (actorUuid) body["verified_by"] = actorUuid;
      } else if (status === "hidden") {
        const text = reason?.trim() ?? "";
        body["reject_reason"] = text ? text.slice(0, REJECT_REASON_MAX) : null;
        body["rejected_at"] = nowIso;
      }
      const rows = await call("PATCH", `id=eq.${id}&select=${COLUMNS}`, body);
      return toSchedules(rows)[0] ?? null;
    },
    async approve(id, verifiedBy) {
      return this.setStatus(id, "verified", verifiedBy);
    },
    async reject(id, reason, actorUserId) {
      const text = reason.trim();
      if (!UUID_PATTERN.test(id) || !text || text.length > REJECT_REASON_MAX) {
        return null;
      }
      const actorUuid = actorUserId && UUID_PATTERN.test(actorUserId) ? actorUserId : null;
      // 초안만 반려한다(이미 공개된 일정은 여기서 숨기지 않는다).
      const rows = await call(
        "PATCH",
        `id=eq.${id}&status=eq.draft&select=${COLUMNS}`,
        {
          status: "hidden",
          reject_reason: text,
          rejected_at: new Date().toISOString(),
          ...(actorUuid ? { updated_by: actorUuid } : {}),
        },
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
