import {
  authUsersListSchema,
  idRowsSchema,
  ownerAdminRowsSchema,
  ownerSourceRowsSchema,
  reportPublicRowsSchema,
  type AdminRole,
  type CreateReportRequestInput,
  type OwnerSourceCreateInput,
  type OwnerSourcePatchInput,
  type ReportKind,
  type ReportPublicRow,
  type ReportReason,
  type ReportStatus,
  type SourceKind,
} from "@kgu/shared";

import { isRobotsBlockedHost, isSafePublicHttpUrl } from "./guard.ts";
import type { ScheduleStore, StoreEnv } from "./store.ts";

/**
 * 익명 학생 제보함(schedule_reports)과 웹 총괄 관리자 전용(owner) API 저장소 계층.
 *
 * 보안 원칙:
 * - REPORT_PUBLIC_COLUMNS에는 reporter_user_id를 절대 포함하지 않는다(장학팀 익명 보장).
 * - 학생 개인 DB(profiles, manager_states, vault_files, graduation_checks)는 절대 조회하지 않는다.
 * - ALLOW_DEMO_STORE === "true"일 때만 인메모리 저장소를 쓴다.
 */

const REQUEST_TIMEOUT_MS = 8_000;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAILY_REPORT_LIMIT = 5;

export const REPORT_PUBLIC_COLUMNS =
  "id,kind,schedule_id,catalog_key,target_title,reason_code,source_url,message,status,resolved_note,converted_schedule_id,created_at,updated_at";

export type AnonymousReport = {
  readonly id: string;
  readonly kind: ReportKind;
  readonly scheduleId: string | null;
  readonly catalogKey: string | null;
  readonly targetTitle: string | null;
  readonly reasonCode: ReportReason;
  readonly sourceUrl: string | null;
  readonly message: string;
  readonly status: ReportStatus;
  readonly resolvedNote: string | null;
  readonly convertedScheduleId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type AdminSummary = {
  readonly userId: string;
  readonly role: AdminRole;
  readonly label: string | null;
  readonly createdAt: string | null;
};

export type CrawlSourceSummary = {
  readonly id: string;
  readonly school: string;
  readonly name: string;
  readonly listUrl: string | null;
  readonly kind: SourceKind;
  readonly crawlEnabled: boolean;
  readonly lastCheckedAt: string | null;
};

export type AuditEntry = {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly updatedAt: string | null;
  readonly verifiedAt: string | null;
  readonly verifiedBy: string | null;
  readonly updatedBy: string | null;
};

export type OwnerOverview = {
  readonly counts: {
    readonly draft: number;
    readonly verified: number;
    readonly hidden: number;
    readonly expiredVerified: number;
    readonly pendingReports: number;
  };
  readonly kosafConfigured: boolean;
  readonly firecrawlConfigured: boolean;
  readonly aiConfigured: boolean;
  readonly admins: AdminSummary[];
  readonly sources: CrawlSourceSummary[];
  readonly recentAudit: AuditEntry[];
};

export type OpsResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly status: 400 | 403 | 404 | 409 | 429 | 502 | 503;
      readonly error: string;
      readonly message: string;
    };

export type AdminOpsEnv = StoreEnv & {
  DATA_GO_KR_KEY?: string;
  FIRECRAWL_API_KEY?: string;
  AI_API_KEY?: string;
};

function toAnonymousReport(raw: ReportPublicRow): AnonymousReport {
  return {
    id: raw.id,
    kind: raw.kind,
    scheduleId: raw.schedule_id,
    catalogKey: raw.catalog_key,
    targetTitle: raw.target_title,
    reasonCode: raw.reason_code,
    sourceUrl: raw.source_url,
    message: raw.message,
    status: raw.status,
    resolvedNote: raw.resolved_note,
    convertedScheduleId: raw.converted_schedule_id,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
  };
}

function toSourceSummary(
  row: {
    readonly id: string;
    readonly school: string;
    readonly name: string;
    readonly list_url: string | null;
    readonly kind: SourceKind;
    readonly crawl_enabled: boolean;
    readonly last_checked_at: string | null;
  },
): CrawlSourceSummary {
  return {
    id: row.id,
    school: row.school,
    name: row.name,
    listUrl: row.list_url,
    kind: row.kind,
    crawlEnabled: row.crawl_enabled,
    lastCheckedAt: row.last_checked_at,
  };
}

function restConfig(
  env: StoreEnv,
): { readonly mode: "supabase"; readonly baseUrl: string; readonly serviceKey: string } | { readonly mode: "demo" } | null {
  const rawBase = env.SUPABASE_URL?.trim();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (rawBase && serviceKey) {
    try {
      const url = new URL(rawBase);
      const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
      if (url.protocol === "https:" || (local && url.protocol === "http:")) {
        return { mode: "supabase", baseUrl: url.origin, serviceKey };
      }
    } catch {
      return null;
    }
  }
  if (env.ALLOW_DEMO_STORE === "true") {
    return { mode: "demo" };
  }
  return null;
}

function notConfigured<T>(): OpsResult<T> {
  return {
    ok: false,
    status: 503,
    error: "store_not_configured",
    message: "저장소(Supabase)가 설정되지 않았어요.",
  };
}

function unavailable<T>(message = "데이터베이스에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요."): OpsResult<T> {
  return { ok: false, status: 502, error: "store_unavailable", message };
}

// ── 인메모리 데모 저장소(테스트·로컬 개발 전용) ───────────────────────────────

type DemoReportRecord = AnonymousReport & { readonly reporterUserId: string };
const demoReports: DemoReportRecord[] = [];
const demoAdmins: AdminSummary[] = [
  {
    userId: "11111111-1111-4111-8111-111111111111",
    role: "owner",
    label: "웹 총괄(데모)",
    createdAt: "2026-12-20T00:00:00+09:00",
  },
];
const demoSources: CrawlSourceSummary[] = [];
const demoEmailDirectory = new Map<string, string>();

export function resetAdminOpsDemoForTests(): void {
  demoReports.splice(0, demoReports.length);
  demoAdmins.splice(0, demoAdmins.length, {
    userId: "11111111-1111-4111-8111-111111111111",
    role: "owner",
    label: "웹 총괄(데모)",
    createdAt: "2026-12-20T00:00:00+09:00",
  });
  demoSources.splice(0, demoSources.length);
  demoEmailDirectory.clear();
}

export function registerDemoAuthUserForTests(email: string, userId: string): void {
  demoEmailDirectory.set(email.trim().toLowerCase(), userId);
}

function stripReporter(record: DemoReportRecord): AnonymousReport {
  const { reporterUserId: _hidden, ...anon } = record;
  return anon;
}

// ── 학생 익명 제보함 (schedule_reports) ──────────────────────────────────────

export async function createStudentReport(
  env: StoreEnv,
  reporterUserId: string,
  input: CreateReportRequestInput,
  fetchFn: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<OpsResult<{ readonly id: string }>> {
  if (input.sourceUrl && !isSafePublicHttpUrl(input.sourceUrl)) {
    return {
      ok: false,
      status: 400,
      error: "invalid_source_url",
      message: "외부 공개 http/https 주소만 넣을 수 있어요.",
    };
  }
  const cfg = restConfig(env);
  if (!cfg) return notConfigured();

  const sinceIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  if (cfg.mode === "demo") {
    const recentCount = demoReports.filter(
      (item) => item.reporterUserId === reporterUserId && Date.parse(item.createdAt) >= Date.parse(sinceIso),
    ).length;
    if (recentCount >= DAILY_REPORT_LIMIT) {
      return {
        ok: false,
        status: 429,
        error: "daily_report_limit",
        message: `하루에 최대 ${DAILY_REPORT_LIMIT}건까지 제보할 수 있어요.`,
      };
    }
    const id = crypto.randomUUID();
    const nowIso = new Date(nowMs).toISOString();
    demoReports.unshift({
      id,
      kind: input.kind,
      scheduleId: input.scheduleId ?? null,
      catalogKey: input.catalogKey ?? null,
      targetTitle: input.targetTitle ?? null,
      reasonCode: input.reasonCode,
      sourceUrl: input.sourceUrl ?? null,
      message: input.message,
      status: "pending",
      resolvedNote: null,
      convertedScheduleId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      reporterUserId,
    });
    return { ok: true, value: { id } };
  }

  try {
    const countRes = await fetchFn(
      `${cfg.baseUrl}/rest/v1/schedule_reports?select=id&reporter_user_id=eq.${encodeURIComponent(reporterUserId)}&created_at=gte.${encodeURIComponent(sinceIso)}`,
      {
        headers: {
          apikey: cfg.serviceKey,
          authorization: `Bearer ${cfg.serviceKey}`,
          accept: "application/json",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!countRes.ok) return unavailable();
    const recentRows: unknown = await countRes.json().catch(() => null);
    if (!Array.isArray(recentRows)) return unavailable();
    if (recentRows.length >= DAILY_REPORT_LIMIT) {
      return {
        ok: false,
        status: 429,
        error: "daily_report_limit",
        message: `하루에 최대 ${DAILY_REPORT_LIMIT}건까지 제보할 수 있어요.`,
      };
    }

    const insertRes = await fetchFn(`${cfg.baseUrl}/rest/v1/schedule_reports?select=id`, {
      method: "POST",
      headers: {
        apikey: cfg.serviceKey,
        authorization: `Bearer ${cfg.serviceKey}`,
        "content-type": "application/json",
        prefer: "return=representation",
      },
      body: JSON.stringify({
        kind: input.kind,
        schedule_id: input.scheduleId ?? null,
        catalog_key: input.catalogKey ?? null,
        target_title: input.targetTitle ?? null,
        reason_code: input.reasonCode,
        source_url: input.sourceUrl ?? null,
        message: input.message,
        reporter_user_id: reporterUserId,
        status: "pending",
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!insertRes.ok) {
      return {
        ok: false,
        status: insertRes.status === 400 || insertRes.status === 409 ? 400 : 502,
        error: insertRes.status === 400 || insertRes.status === 409 ? "invalid_report" : "store_unavailable",
        message:
          insertRes.status === 400 || insertRes.status === 409
            ? "제보 형식을 확인해 주세요."
            : "제보를 저장하지 못했어요. 잠시 뒤 다시 해 주세요.",
      };
    }
    const createdParsed = idRowsSchema.safeParse(await insertRes.json().catch(() => null));
    const createdId = createdParsed.success ? createdParsed.data[0]?.id : undefined;
    if (!createdId) return unavailable();
    return { ok: true, value: { id: createdId } };
  } catch {
    return unavailable();
  }
}

export async function listAnonymousReports(
  env: StoreEnv,
  statusFilter: "pending" | "all",
  fetchFn: typeof fetch = fetch,
): Promise<OpsResult<AnonymousReport[]>> {
  const cfg = restConfig(env);
  if (!cfg) return notConfigured();

  if (cfg.mode === "demo") {
    const rows =
      statusFilter === "pending"
        ? demoReports.filter((item) => item.status === "pending")
        : demoReports;
    return { ok: true, value: rows.slice(0, 100).map(stripReporter) };
  }

  try {
    const filter = statusFilter === "pending" ? "&status=eq.pending" : "";
    const res = await fetchFn(
      `${cfg.baseUrl}/rest/v1/schedule_reports?select=${REPORT_PUBLIC_COLUMNS}${filter}&order=created_at.desc&limit=100`,
      {
        headers: {
          apikey: cfg.serviceKey,
          authorization: `Bearer ${cfg.serviceKey}`,
          accept: "application/json",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!res.ok) return unavailable();
    const parsed = reportPublicRowsSchema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) return unavailable();
    return { ok: true, value: parsed.data.map(toAnonymousReport) };
  } catch {
    return unavailable();
  }
}

export async function getAnonymousReportById(
  env: StoreEnv,
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<OpsResult<AnonymousReport>> {
  const cfg = restConfig(env);
  if (!cfg) return notConfigured();
  if (cfg.mode === "demo") {
    const found = demoReports.find((item) => item.id === id);
    if (!found) {
      return { ok: false, status: 404, error: "not_found", message: "제보를 찾지 못했어요." };
    }
    return { ok: true, value: stripReporter(found) };
  }
  if (!UUID_PATTERN.test(id)) {
    return { ok: false, status: 404, error: "not_found", message: "제보를 찾지 못했어요." };
  }
  try {
    const res = await fetchFn(
      `${cfg.baseUrl}/rest/v1/schedule_reports?select=${REPORT_PUBLIC_COLUMNS}&id=eq.${id}&limit=1`,
      {
        headers: {
          apikey: cfg.serviceKey,
          authorization: `Bearer ${cfg.serviceKey}`,
          accept: "application/json",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!res.ok) return unavailable();
    const parsed = reportPublicRowsSchema.safeParse(await res.json().catch(() => null));
    const row = parsed.success ? parsed.data[0] : undefined;
    if (!row) {
      return { ok: false, status: 404, error: "not_found", message: "제보를 찾지 못했어요." };
    }
    return { ok: true, value: toAnonymousReport(row) };
  } catch {
    return unavailable();
  }
}

export async function markReportConverted(
  env: StoreEnv,
  id: string,
  scheduleId: string,
  actorUserId: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<OpsResult<AnonymousReport>> {
  const cfg = restConfig(env);
  if (!cfg) return notConfigured();
  if (cfg.mode === "demo") {
    const index = demoReports.findIndex((item) => item.id === id);
    if (index < 0) {
      return { ok: false, status: 404, error: "not_found", message: "제보를 찾지 못했어요." };
    }
    const current = demoReports[index]!;
    const updated: DemoReportRecord = {
      ...current,
      status: "converted",
      convertedScheduleId: scheduleId,
      resolvedNote: "AI 초안으로 넘김",
      updatedAt: new Date().toISOString(),
    };
    demoReports[index] = updated;
    return { ok: true, value: stripReporter(updated) };
  }
  if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(scheduleId)) {
    return { ok: false, status: 404, error: "not_found", message: "제보를 찾지 못했어요." };
  }
  const actorUuid = actorUserId && UUID_PATTERN.test(actorUserId) ? actorUserId : null;
  try {
    const res = await fetchFn(
      `${cfg.baseUrl}/rest/v1/schedule_reports?id=eq.${id}&select=${REPORT_PUBLIC_COLUMNS}`,
      {
        method: "PATCH",
        headers: {
          apikey: cfg.serviceKey,
          authorization: `Bearer ${cfg.serviceKey}`,
          "content-type": "application/json",
          prefer: "return=representation",
        },
        body: JSON.stringify({
          status: "converted",
          converted_schedule_id: scheduleId,
          resolved_note: "AI 초안으로 넘김",
          ...(actorUuid ? { resolved_by: actorUuid } : {}),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!res.ok) return unavailable();
    const parsed = reportPublicRowsSchema.safeParse(await res.json().catch(() => null));
    const row = parsed.success ? parsed.data[0] : undefined;
    if (!row) {
      return { ok: false, status: 404, error: "not_found", message: "제보를 찾지 못했어요." };
    }
    return { ok: true, value: toAnonymousReport(row) };
  } catch {
    return unavailable();
  }
}

export async function resolveReport(
  env: StoreEnv,
  id: string,
  status: "resolved" | "dismissed",
  note: string | undefined,
  actorUserId: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<OpsResult<AnonymousReport>> {
  const cfg = restConfig(env);
  if (!cfg) return notConfigured();
  const cleanNote = note?.trim() ? note.trim().slice(0, 500) : null;
  if (cfg.mode === "demo") {
    const index = demoReports.findIndex((item) => item.id === id);
    if (index < 0) {
      return { ok: false, status: 404, error: "not_found", message: "제보를 찾지 못했어요." };
    }
    const current = demoReports[index]!;
    const updated: DemoReportRecord = {
      ...current,
      status,
      resolvedNote: cleanNote,
      updatedAt: new Date().toISOString(),
    };
    demoReports[index] = updated;
    return { ok: true, value: stripReporter(updated) };
  }
  if (!UUID_PATTERN.test(id)) {
    return { ok: false, status: 404, error: "not_found", message: "제보를 찾지 못했어요." };
  }
  const actorUuid = actorUserId && UUID_PATTERN.test(actorUserId) ? actorUserId : null;
  try {
    const res = await fetchFn(
      `${cfg.baseUrl}/rest/v1/schedule_reports?id=eq.${id}&select=${REPORT_PUBLIC_COLUMNS}`,
      {
        method: "PATCH",
        headers: {
          apikey: cfg.serviceKey,
          authorization: `Bearer ${cfg.serviceKey}`,
          "content-type": "application/json",
          prefer: "return=representation",
        },
        body: JSON.stringify({
          status,
          resolved_note: cleanNote,
          ...(actorUuid ? { resolved_by: actorUuid } : {}),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!res.ok) return unavailable();
    const parsed = reportPublicRowsSchema.safeParse(await res.json().catch(() => null));
    const row = parsed.success ? parsed.data[0] : undefined;
    if (!row) {
      return { ok: false, status: 404, error: "not_found", message: "제보를 찾지 못했어요." };
    }
    return { ok: true, value: toAnonymousReport(row) };
  } catch {
    return unavailable();
  }
}

// ── 웹 총괄 관리자 전용 (owner) ─────────────────────────────────────────────

export async function getOwnerOverview(
  env: AdminOpsEnv,
  store: ScheduleStore,
  fetchFn: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<OpsResult<OwnerOverview>> {
  const cfg = restConfig(env);
  if (!cfg) return notConfigured();

  let allSchedules;
  try {
    allSchedules = await store.list("all");
  } catch {
    return unavailable();
  }

  let draft = 0;
  let verified = 0;
  let hidden = 0;
  let expiredVerified = 0;
  for (const item of allSchedules) {
    if (item.status === "draft") draft += 1;
    else if (item.status === "hidden") hidden += 1;
    else {
      verified += 1;
      if (item.endsAt && Date.parse(item.endsAt) < nowMs) expiredVerified += 1;
    }
  }

  const recentAudit: AuditEntry[] = [...allSchedules]
    .sort((a, b) => {
      const ta = Date.parse(a.updatedAt ?? a.verifiedAt ?? "") || 0;
      const tb = Date.parse(b.updatedAt ?? b.verifiedAt ?? "") || 0;
      return tb - ta;
    })
    .slice(0, 20)
    .map((item) => ({
      id: item.id,
      title: item.title,
      status: item.status,
      updatedAt: item.updatedAt ?? null,
      verifiedAt: item.verifiedAt,
      verifiedBy: item.verifiedBy ?? null,
      updatedBy: item.updatedBy ?? null,
    }));

  const pendingResult = await listAnonymousReports(env, "pending", fetchFn);
  const pendingReports = pendingResult.ok ? pendingResult.value.length : 0;

  let admins: AdminSummary[] = [];
  let sources: CrawlSourceSummary[] = [];
  if (cfg.mode === "demo") {
    admins = [...demoAdmins];
    sources = [...demoSources];
  } else {
    try {
      const [adminsRes, sourcesRes] = await Promise.all([
        fetchFn(`${cfg.baseUrl}/rest/v1/admins?select=user_id,role,label,created_at&order=created_at.asc`, {
          headers: {
            apikey: cfg.serviceKey,
            authorization: `Bearer ${cfg.serviceKey}`,
            accept: "application/json",
          },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }),
        fetchFn(
          `${cfg.baseUrl}/rest/v1/sources?select=id,school,name,list_url,kind,crawl_enabled,last_checked_at&order=created_at.asc`,
          {
            headers: {
              apikey: cfg.serviceKey,
              authorization: `Bearer ${cfg.serviceKey}`,
              accept: "application/json",
            },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          },
        ),
      ]);
      if (!adminsRes.ok || !sourcesRes.ok) return unavailable();
      const parsedAdmins = ownerAdminRowsSchema.safeParse(await adminsRes.json().catch(() => null));
      const parsedSources = ownerSourceRowsSchema.safeParse(await sourcesRes.json().catch(() => null));
      if (!parsedAdmins.success || !parsedSources.success) return unavailable();
      admins = parsedAdmins.data.map((row) => ({
        userId: row.user_id,
        role: row.role,
        label: row.label,
        createdAt: row.created_at ?? null,
      }));
      sources = parsedSources.data.map(toSourceSummary);
    } catch {
      return unavailable();
    }
  }

  return {
    ok: true,
    value: {
      counts: { draft, verified, hidden, expiredVerified, pendingReports },
      kosafConfigured: Boolean(env.DATA_GO_KR_KEY?.trim()),
      firecrawlConfigured: Boolean(env.FIRECRAWL_API_KEY?.trim()),
      aiConfigured: Boolean(env.AI_API_KEY?.trim()),
      admins,
      sources,
      recentAudit,
    },
  };
}

export async function addStaffAdminByEmail(
  env: StoreEnv,
  email: string,
  label: string | undefined,
  fetchFn: typeof fetch = fetch,
): Promise<OpsResult<AdminSummary>> {
  const cfg = restConfig(env);
  if (!cfg) return notConfigured();
  const normalizedEmail = email.trim().toLowerCase();
  const cleanLabel = label?.trim() ? label.trim().slice(0, 80) : "장학팀";

  if (cfg.mode === "demo") {
    const userId = demoEmailDirectory.get(normalizedEmail);
    if (!userId) {
      return {
        ok: false,
        status: 404,
        error: "user_not_found",
        message: "먼저 해당 이메일로 웹에 한 번 로그인한 계정이 필요해요.",
      };
    }
    const existing = demoAdmins.find((item) => item.userId === userId);
    if (existing?.role === "owner") {
      return {
        ok: false,
        status: 409,
        error: "already_owner",
        message: "이미 웹 총괄(owner) 권한이 있는 계정이에요.",
      };
    }
    const next: AdminSummary = {
      userId,
      role: "staff",
      label: cleanLabel,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    const idx = demoAdmins.findIndex((item) => item.userId === userId);
    if (idx >= 0) demoAdmins[idx] = next;
    else demoAdmins.push(next);
    return { ok: true, value: next };
  }

  try {
    const usersRes = await fetchFn(
      `${cfg.baseUrl}/auth/v1/admin/users?filter=${encodeURIComponent(normalizedEmail)}&per_page=20`,
      {
        headers: {
          apikey: cfg.serviceKey,
          authorization: `Bearer ${cfg.serviceKey}`,
          accept: "application/json",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!usersRes.ok) return unavailable("사용자 목록을 확인하지 못했어요.");
    const parsedUsers = authUsersListSchema.safeParse(await usersRes.json().catch(() => null));
    if (!parsedUsers.success) return unavailable("사용자 목록 응답 형식이 올바르지 않아요.");
    const matched = parsedUsers.data.users.find(
      (user) => user.email?.trim().toLowerCase() === normalizedEmail,
    );
    if (!matched) {
      return {
        ok: false,
        status: 404,
        error: "user_not_found",
        message: "해당 이메일로 가입(로그인)된 계정을 찾지 못했어요. 먼저 웹에 한 번 로그인하도록 안내해 주세요.",
      };
    }

    const existingRes = await fetchFn(
      `${cfg.baseUrl}/rest/v1/admins?select=user_id,role,label,created_at&user_id=eq.${encodeURIComponent(matched.id)}&limit=1`,
      {
        headers: {
          apikey: cfg.serviceKey,
          authorization: `Bearer ${cfg.serviceKey}`,
          accept: "application/json",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!existingRes.ok) return unavailable();
    const existingParsed = ownerAdminRowsSchema.safeParse(await existingRes.json().catch(() => null));
    if (existingParsed.success && existingParsed.data[0]?.role === "owner") {
      return {
        ok: false,
        status: 409,
        error: "already_owner",
        message: "이미 웹 총괄(owner) 권한이 있는 계정이에요.",
      };
    }

    const upsertRes = await fetchFn(
      `${cfg.baseUrl}/rest/v1/admins?on_conflict=user_id&select=user_id,role,label,created_at`,
      {
        method: "POST",
        headers: {
          apikey: cfg.serviceKey,
          authorization: `Bearer ${cfg.serviceKey}`,
          "content-type": "application/json",
          prefer: "resolution=merge-duplicates,return=representation",
        },
        body: JSON.stringify({
          user_id: matched.id,
          role: "staff",
          label: cleanLabel,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!upsertRes.ok) return unavailable("장학팀 권한을 저장하지 못했어요.");
    const saved = ownerAdminRowsSchema.safeParse(await upsertRes.json().catch(() => null));
    const row = saved.success ? saved.data[0] : undefined;
    if (!row) return unavailable();
    return {
      ok: true,
      value: {
        userId: row.user_id,
        role: row.role,
        label: row.label,
        createdAt: row.created_at ?? null,
      },
    };
  } catch {
    return unavailable();
  }
}

export async function removeStaffAdmin(
  env: StoreEnv,
  targetUserId: string,
  actorUserId: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<OpsResult<true>> {
  const cfg = restConfig(env);
  if (!cfg) return notConfigured();
  if (!UUID_PATTERN.test(targetUserId)) {
    return { ok: false, status: 400, error: "invalid_user_id", message: "올바른 계정 ID가 아니에요." };
  }
  if (actorUserId && targetUserId === actorUserId) {
    return {
      ok: false,
      status: 400,
      error: "cannot_remove_self",
      message: "본인 총괄 계정은 웹에서 삭제할 수 없어요.",
    };
  }
  if (cfg.mode === "demo") {
    const found = demoAdmins.find((item) => item.userId === targetUserId);
    if (!found) {
      return { ok: false, status: 404, error: "not_found", message: "해당 계정을 찾지 못했어요." };
    }
    if (found.role === "owner") {
      return {
        ok: false,
        status: 403,
        error: "cannot_remove_owner",
        message: "웹 총괄(owner) 계정은 여기서 회수할 수 없어요.",
      };
    }
    const idx = demoAdmins.findIndex((item) => item.userId === targetUserId);
    if (idx >= 0) demoAdmins.splice(idx, 1);
    return { ok: true, value: true };
  }

  try {
    const res = await fetchFn(
      `${cfg.baseUrl}/rest/v1/admins?user_id=eq.${encodeURIComponent(targetUserId)}&role=eq.staff&select=user_id`,
      {
        method: "DELETE",
        headers: {
          apikey: cfg.serviceKey,
          authorization: `Bearer ${cfg.serviceKey}`,
          prefer: "return=representation",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!res.ok) return unavailable("권한을 회수하지 못했어요.");
    const deleted: unknown = await res.json().catch(() => null);
    if (!Array.isArray(deleted) || deleted.length === 0) {
      return {
        ok: false,
        status: 404,
        error: "not_found",
        message: "회수할 장학팀(staff) 계정을 찾지 못했어요. 총괄(owner) 계정은 여기서 삭제할 수 없어요.",
      };
    }
    return { ok: true, value: true };
  } catch {
    return unavailable();
  }
}

export async function createCrawlSource(
  env: StoreEnv,
  input: OwnerSourceCreateInput,
  fetchFn: typeof fetch = fetch,
): Promise<OpsResult<CrawlSourceSummary>> {
  if (input.listUrl) {
    if (isRobotsBlockedHost(input.listUrl)) {
      return {
        ok: false,
        status: 400,
        error: "robots_blocked",
        message: "경기대 사이트(kyonggi.ac.kr)는 robots.txt 정책으로 자동 수집 출처에 넣을 수 없어요.",
      };
    }
    if (!isSafePublicHttpUrl(input.listUrl)) {
      return {
        ok: false,
        status: 400,
        error: "invalid_source_url",
        message: "내부 주소나 허용되지 않은 URL은 등록할 수 없어요.",
      };
    }
  }
  const cfg = restConfig(env);
  if (!cfg) return notConfigured();
  if (cfg.mode === "demo") {
    const created: CrawlSourceSummary = {
      id: crypto.randomUUID(),
      school: input.school,
      name: input.name,
      listUrl: input.listUrl ?? null,
      kind: input.kind,
      crawlEnabled: input.crawlEnabled,
      lastCheckedAt: null,
    };
    demoSources.push(created);
    return { ok: true, value: created };
  }
  try {
    const res = await fetchFn(
      `${cfg.baseUrl}/rest/v1/sources?select=id,school,name,list_url,kind,crawl_enabled,last_checked_at`,
      {
        method: "POST",
        headers: {
          apikey: cfg.serviceKey,
          authorization: `Bearer ${cfg.serviceKey}`,
          "content-type": "application/json",
          prefer: "return=representation",
        },
        body: JSON.stringify({
          school: input.school,
          name: input.name,
          list_url: input.listUrl ?? null,
          kind: input.kind,
          crawl_enabled: input.crawlEnabled,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!res.ok) return unavailable("수집 출처를 저장하지 못했어요.");
    const parsed = ownerSourceRowsSchema.safeParse(await res.json().catch(() => null));
    const row = parsed.success ? parsed.data[0] : undefined;
    if (!row) return unavailable();
    return { ok: true, value: toSourceSummary(row) };
  } catch {
    return unavailable();
  }
}

export async function updateCrawlSource(
  env: StoreEnv,
  id: string,
  patch: OwnerSourcePatchInput,
  fetchFn: typeof fetch = fetch,
): Promise<OpsResult<CrawlSourceSummary>> {
  if (patch.listUrl) {
    if (isRobotsBlockedHost(patch.listUrl)) {
      return {
        ok: false,
        status: 400,
        error: "robots_blocked",
        message: "경기대 사이트(kyonggi.ac.kr)는 자동 수집 출처로 설정할 수 없어요.",
      };
    }
    if (!isSafePublicHttpUrl(patch.listUrl)) {
      return {
        ok: false,
        status: 400,
        error: "invalid_source_url",
        message: "내부 주소나 허용되지 않은 URL은 사용할 수 없어요.",
      };
    }
  }
  const cfg = restConfig(env);
  if (!cfg) return notConfigured();
  if (cfg.mode === "demo") {
    const idx = demoSources.findIndex((item) => item.id === id);
    if (idx < 0) {
      return { ok: false, status: 404, error: "not_found", message: "출처를 찾지 못했어요." };
    }
    const current = demoSources[idx]!;
    const updated: CrawlSourceSummary = {
      ...current,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.listUrl !== undefined ? { listUrl: patch.listUrl } : {}),
      ...(patch.crawlEnabled !== undefined ? { crawlEnabled: patch.crawlEnabled } : {}),
    };
    demoSources[idx] = updated;
    return { ok: true, value: updated };
  }
  if (!UUID_PATTERN.test(id)) {
    return { ok: false, status: 404, error: "not_found", message: "출처를 찾지 못했어요." };
  }
  try {
    const body: Record<string, unknown> = {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.listUrl !== undefined ? { list_url: patch.listUrl } : {}),
      ...(patch.crawlEnabled !== undefined ? { crawl_enabled: patch.crawlEnabled } : {}),
    };
    const res = await fetchFn(
      `${cfg.baseUrl}/rest/v1/sources?id=eq.${id}&select=id,school,name,list_url,kind,crawl_enabled,last_checked_at`,
      {
        method: "PATCH",
        headers: {
          apikey: cfg.serviceKey,
          authorization: `Bearer ${cfg.serviceKey}`,
          "content-type": "application/json",
          prefer: "return=representation",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!res.ok) return unavailable("수집 출처를 수정하지 못했어요.");
    const parsed = ownerSourceRowsSchema.safeParse(await res.json().catch(() => null));
    const row = parsed.success ? parsed.data[0] : undefined;
    if (!row) {
      return { ok: false, status: 404, error: "not_found", message: "출처를 찾지 못했어요." };
    }
    return { ok: true, value: toSourceSummary(row) };
  } catch {
    return unavailable();
  }
}

export async function deleteCrawlSource(
  env: StoreEnv,
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<OpsResult<true>> {
  const cfg = restConfig(env);
  if (!cfg) return notConfigured();
  if (cfg.mode === "demo") {
    const idx = demoSources.findIndex((item) => item.id === id);
    if (idx < 0) {
      return { ok: false, status: 404, error: "not_found", message: "출처를 찾지 못했어요." };
    }
    demoSources.splice(idx, 1);
    return { ok: true, value: true };
  }
  if (!UUID_PATTERN.test(id)) {
    return { ok: false, status: 404, error: "not_found", message: "출처를 찾지 못했어요." };
  }
  try {
    const res = await fetchFn(
      `${cfg.baseUrl}/rest/v1/sources?id=eq.${id}&select=id`,
      {
        method: "DELETE",
        headers: {
          apikey: cfg.serviceKey,
          authorization: `Bearer ${cfg.serviceKey}`,
          prefer: "return=representation",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (res.status === 409) {
      return {
        ok: false,
        status: 409,
        error: "source_in_use",
        message: "수집된 공지 기록이 연결된 출처는 삭제할 수 없어요. 대신 자동 수집을 꺼 주세요.",
      };
    }
    if (!res.ok) return unavailable("수집 출처를 삭제하지 못했어요.");
    const deleted: unknown = await res.json().catch(() => null);
    if (!Array.isArray(deleted) || deleted.length === 0) {
      return { ok: false, status: 404, error: "not_found", message: "출처를 찾지 못했어요." };
    }
    return { ok: true, value: true };
  } catch {
    return unavailable();
  }
}
