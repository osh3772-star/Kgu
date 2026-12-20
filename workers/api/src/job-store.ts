import {
  jobPostingRowSchema,
  type AiJobExtractDraft,
  type JobPatchInput,
  type JobPosting,
  type JobPostingRow,
  type JobStatus,
  type ManualJobCreateInput,
} from "@kgu/shared";

import { readSupabaseRestConfig, REJECT_REASON_MAX, StoreError, toKstIso, type StoreEnv } from "./store.ts";

/**
 * 인턴·취업 공고 저장소.
 * - Supabase 주소와 서비스 키가 모두 있으면 DB(public.job_postings)를 쓴다.
 * - ALLOW_DEMO_STORE === "true"인 경우(로컬 개발·단위 테스트)에만 메모리 데모 저장소를 쓴다.
 * - 그 외 키 누락 환경에서는 null을 돌려 503으로 드러낸다.
 */

export interface JobStore {
  readonly kind: "demo" | "supabase";
  list(status: JobStatus | "all"): Promise<JobPosting[]>;
  getById(id: string): Promise<JobPosting | null>;
  findByExtractHash(extractHash: string): Promise<JobPosting | null>;
  addDraft(
    draft: AiJobExtractDraft,
    sourceUrl: string,
    extractHash: string,
    actorUserId?: string | null,
  ): Promise<JobPosting>;
  addManual(input: ManualJobCreateInput, actorUserId?: string | null): Promise<JobPosting>;
  update(id: string, patch: JobPatchInput, actorUserId?: string | null): Promise<JobPosting | null>;
  setStatus(
    id: string,
    status: JobStatus,
    actorUserId?: string | null,
    reason?: string,
  ): Promise<JobPosting | null>;
  remove(id: string): Promise<boolean>;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH_PATTERN = /^[0-9a-f]{64}$/;
const LIST_LIMIT = 200;
const REQUEST_TIMEOUT_MS = 8_000;

const COLUMNS = [
  "id",
  "source",
  "company",
  "title",
  "employment_type",
  "job_categories",
  "majors",
  "fields",
  "regions",
  "target_grades",
  "allowed_statuses",
  "min_gpa",
  "required_specs",
  "preferred_skills",
  "required_certs",
  "required_lang",
  "starts_at",
  "ends_at",
  "deadline_type",
  "compensation",
  "summary",
  "requirements",
  "preferred",
  "evidence_quote",
  "source_url",
  "extract_hash",
  "status",
  "reject_reason",
  "verified_by",
  "verified_at",
  "updated_by",
  "created_at",
  "updated_at",
].join(",");

function rowToJobPosting(row: JobPostingRow): JobPosting {
  return {
    id: row.id,
    source: row.source,
    company: row.company,
    title: row.title,
    employmentType: row.employment_type,
    jobCategories: row.job_categories as JobPosting["jobCategories"],
    majors: row.majors,
    fields: row.fields,
    regions: row.regions as JobPosting["regions"],
    targetGrades: row.target_grades,
    allowedStatuses: row.allowed_statuses as JobPosting["allowedStatuses"],
    minGpa: row.min_gpa,
    requiredSpecs: row.required_specs as JobPosting["requiredSpecs"],
    preferredSkills: row.preferred_skills,
    requiredCerts: row.required_certs,
    requiredLang: row.required_lang,
    startsAt: toKstIso(row.starts_at),
    endsAt: toKstIso(row.ends_at),
    deadlineType: row.deadline_type,
    compensation: row.compensation,
    summary: row.summary,
    requirements: row.requirements,
    preferred: row.preferred,
    evidenceQuote: row.evidence_quote,
    sourceUrl: row.source_url,
    status: row.status,
    verifiedAt: toKstIso(row.verified_at),
    updatedAt: toKstIso(row.updated_at),
    rejectReason: row.reject_reason,
  };
}

function actorUuid(userId: string | null | undefined): string | null {
  return typeof userId === "string" && UUID_PATTERN.test(userId) ? userId : null;
}

// ── 데모(메모리) 저장소 ──────────────────────────────────────────────────────

const demoJobs: JobPosting[] = [];
const demoJobHashes = new Map<string, string>();
let demoSeq = 1;

export function resetDemoJobStoreForTests(): void {
  demoJobs.splice(0, demoJobs.length);
  demoJobHashes.clear();
  demoSeq = 1;
}

const demoJobStore: JobStore = {
  kind: "demo",
  async list(status) {
    if (status === "all") return [...demoJobs];
    return demoJobs.filter((item) => item.status === status);
  },
  async getById(id) {
    return demoJobs.find((item) => item.id === id) ?? null;
  },
  async findByExtractHash(extractHash) {
    return (
      demoJobs.find(
        (item) => item.status !== "hidden" && demoJobHashes.get(item.id) === extractHash,
      ) ?? null
    );
  },
  async addDraft(draft, sourceUrl, extractHash) {
    const id = `demo-job-${demoSeq}`;
    demoSeq += 1;
    const nowIso = new Date().toISOString();
    const created: JobPosting = {
      id,
      source: "curated_db",
      ...draft,
      sourceUrl,
      status: "draft",
      verifiedAt: null,
      updatedAt: nowIso,
      rejectReason: null,
    };
    demoJobs.unshift(created);
    demoJobHashes.set(id, extractHash);
    return created;
  },
  async addManual(input) {
    const id = `demo-job-${demoSeq}`;
    demoSeq += 1;
    const nowIso = new Date().toISOString();
    const verified = input.publishImmediately === true;
    const created: JobPosting = {
      id,
      source: "curated_db",
      company: input.company,
      title: input.title,
      employmentType: input.employmentType,
      jobCategories: input.jobCategories,
      majors: input.majors,
      fields: input.fields,
      regions: input.regions,
      targetGrades: input.targetGrades,
      allowedStatuses: input.allowedStatuses,
      minGpa: input.minGpa ?? null,
      requiredSpecs: input.requiredSpecs,
      preferredSkills: input.preferredSkills,
      requiredCerts: input.requiredCerts,
      requiredLang: input.requiredLang ?? null,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
      deadlineType: input.deadlineType,
      compensation: input.compensation ?? null,
      summary: input.summary,
      requirements: input.requirements,
      preferred: input.preferred,
      evidenceQuote: input.evidenceQuote,
      sourceUrl: input.sourceUrl,
      status: verified ? "verified" : "draft",
      verifiedAt: verified ? nowIso : null,
      updatedAt: nowIso,
      rejectReason: null,
    };
    demoJobs.unshift(created);
    return created;
  },
  async update(id, patch) {
    const idx = demoJobs.findIndex((item) => item.id === id);
    if (idx < 0) return null;
    const prev = demoJobs[idx]!;
    const nextStarts = patch.startsAt !== undefined ? patch.startsAt : prev.startsAt;
    const nextEnds = patch.endsAt !== undefined ? patch.endsAt : prev.endsAt;
    if (nextStarts && nextEnds && Date.parse(nextEnds) < Date.parse(nextStarts)) {
      throw new StoreError("마감 시각이 시작 시각보다 빠릅니다.", true);
    }
    const next: JobPosting = {
      ...prev,
      ...(patch.company !== undefined ? { company: patch.company } : {}),
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.employmentType !== undefined ? { employmentType: patch.employmentType } : {}),
      ...(patch.jobCategories !== undefined ? { jobCategories: patch.jobCategories } : {}),
      ...(patch.majors !== undefined ? { majors: patch.majors } : {}),
      ...(patch.fields !== undefined ? { fields: patch.fields } : {}),
      ...(patch.regions !== undefined ? { regions: patch.regions } : {}),
      ...(patch.targetGrades !== undefined ? { targetGrades: patch.targetGrades } : {}),
      ...(patch.allowedStatuses !== undefined ? { allowedStatuses: patch.allowedStatuses } : {}),
      ...(patch.minGpa !== undefined ? { minGpa: patch.minGpa } : {}),
      ...(patch.requiredSpecs !== undefined ? { requiredSpecs: patch.requiredSpecs } : {}),
      ...(patch.preferredSkills !== undefined ? { preferredSkills: patch.preferredSkills } : {}),
      ...(patch.requiredCerts !== undefined ? { requiredCerts: patch.requiredCerts } : {}),
      ...(patch.requiredLang !== undefined ? { requiredLang: patch.requiredLang } : {}),
      ...(patch.startsAt !== undefined ? { startsAt: patch.startsAt } : {}),
      ...(patch.endsAt !== undefined ? { endsAt: patch.endsAt } : {}),
      ...(patch.deadlineType !== undefined ? { deadlineType: patch.deadlineType } : {}),
      ...(patch.compensation !== undefined ? { compensation: patch.compensation } : {}),
      ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
      ...(patch.requirements !== undefined ? { requirements: patch.requirements } : {}),
      ...(patch.preferred !== undefined ? { preferred: patch.preferred } : {}),
      ...(patch.evidenceQuote !== undefined ? { evidenceQuote: patch.evidenceQuote } : {}),
      ...(patch.sourceUrl !== undefined ? { sourceUrl: patch.sourceUrl } : {}),
      updatedAt: new Date().toISOString(),
    };
    demoJobs[idx] = next;
    return next;
  },
  async setStatus(id, status, _actorUserId, reason) {
    const idx = demoJobs.findIndex((item) => item.id === id);
    if (idx < 0) return null;
    const prev = demoJobs[idx]!;
    const nowIso = new Date().toISOString();
    const trimmedReason = reason?.trim() ? reason.trim().slice(0, REJECT_REASON_MAX) : null;
    const next: JobPosting = {
      ...prev,
      status,
      verifiedAt: status === "verified" ? nowIso : prev.verifiedAt,
      rejectReason: status === "hidden" ? trimmedReason : null,
      updatedAt: nowIso,
    };
    demoJobs[idx] = next;
    return next;
  },
  async remove(id) {
    const idx = demoJobs.findIndex((item) => item.id === id);
    if (idx < 0) return false;
    demoJobs.splice(idx, 1);
    demoJobHashes.delete(id);
    return true;
  },
};

// ── Supabase(PostgREST) 저장소 ───────────────────────────────────────────────

function parseRows(raw: unknown): JobPosting[] {
  if (!Array.isArray(raw)) {
    throw new StoreError("job_postings 응답이 배열이 아닙니다.");
  }
  const out: JobPosting[] = [];
  for (const item of raw) {
    const parsed = jobPostingRowSchema.safeParse(item);
    if (parsed.success) {
      out.push(rowToJobPosting(parsed.data));
    }
  }
  return out;
}

export function createJobStore(
  env: StoreEnv,
  fetchFn: typeof fetch = fetch,
): JobStore | null {
  const rest = readSupabaseRestConfig(env);
  if (!rest) {
    return env.ALLOW_DEMO_STORE === "true" ? demoJobStore : null;
  }

  const baseHeaders: Record<string, string> = {
    apikey: rest.serviceKey,
    authorization: `Bearer ${rest.serviceKey}`,
    accept: "application/json",
  };

  async function requestJson(
    path: string,
    init?: RequestInit,
  ): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchFn(`${rest!.baseUrl}${path}`, {
        ...init,
        headers: { ...baseHeaders, ...(init?.headers ?? {}) },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new StoreError("job_postings 저장소 연결 실패");
    }
    if (!response.ok) {
      const rejected = response.status === 400 || response.status === 409 || response.status === 422;
      throw new StoreError(`job_postings 요청 실패(HTTP ${response.status})`, rejected);
    }
    if (response.status === 204) return [];
    return response.json().catch(() => {
      throw new StoreError("job_postings JSON 파싱 실패");
    });
  }

  return {
    kind: "supabase",
    async list(status) {
      const filter = status === "all" ? "" : `&status=eq.${encodeURIComponent(status)}`;
      const activeOnly =
        status === "verified"
          ? `&or=(ends_at.is.null,ends_at.gte.${encodeURIComponent(new Date().toISOString())})`
          : "";
      const raw = await requestJson(
        `/rest/v1/job_postings?select=${COLUMNS}${filter}${activeOnly}&order=ends_at.asc.nullslast,created_at.desc&limit=${LIST_LIMIT}`,
      );
      return parseRows(raw);
    },
    async getById(id) {
      if (!UUID_PATTERN.test(id)) return null;
      const raw = await requestJson(
        `/rest/v1/job_postings?select=${COLUMNS}&id=eq.${encodeURIComponent(id)}&limit=1`,
      );
      return parseRows(raw)[0] ?? null;
    },
    async findByExtractHash(extractHash) {
      if (!HASH_PATTERN.test(extractHash)) return null;
      const raw = await requestJson(
        `/rest/v1/job_postings?select=${COLUMNS}&extract_hash=eq.${encodeURIComponent(extractHash)}&status=neq.hidden&limit=1`,
      );
      return parseRows(raw)[0] ?? null;
    },
    async addDraft(draft, sourceUrl, extractHash, actorUserId) {
      const body = {
        source: "curated_db",
        company: draft.company,
        title: draft.title,
        employment_type: draft.employmentType,
        job_categories: draft.jobCategories,
        majors: draft.majors,
        fields: draft.fields,
        regions: draft.regions,
        target_grades: draft.targetGrades,
        allowed_statuses: draft.allowedStatuses,
        min_gpa: draft.minGpa,
        required_specs: draft.requiredSpecs,
        preferred_skills: draft.preferredSkills,
        required_certs: draft.requiredCerts,
        required_lang: draft.requiredLang,
        starts_at: draft.startsAt,
        ends_at: draft.endsAt,
        deadline_type: draft.deadlineType,
        compensation: draft.compensation,
        summary: draft.summary,
        requirements: draft.requirements,
        preferred: draft.preferred,
        evidence_quote: draft.evidenceQuote,
        source_url: sourceUrl,
        extract_hash: HASH_PATTERN.test(extractHash) ? extractHash : null,
        status: "draft",
        updated_by: actorUuid(actorUserId),
      };
      const raw = await requestJson(`/rest/v1/job_postings?select=${COLUMNS}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          prefer: "return=representation",
        },
        body: JSON.stringify(body),
      });
      const created = parseRows(raw)[0];
      if (!created) throw new StoreError("job_postings 초안 저장 결과를 읽지 못했습니다.");
      return created;
    },
    async addManual(input, actorUserId) {
      const verified = input.publishImmediately === true;
      const actor = actorUuid(actorUserId);
      const body = {
        source: "curated_db",
        company: input.company,
        title: input.title,
        employment_type: input.employmentType,
        job_categories: input.jobCategories,
        majors: input.majors,
        fields: input.fields,
        regions: input.regions,
        target_grades: input.targetGrades,
        allowed_statuses: input.allowedStatuses,
        min_gpa: input.minGpa ?? null,
        required_specs: input.requiredSpecs,
        preferred_skills: input.preferredSkills,
        required_certs: input.requiredCerts,
        required_lang: input.requiredLang?.trim() || null,
        starts_at: input.startsAt ?? null,
        ends_at: input.endsAt ?? null,
        deadline_type: input.deadlineType,
        compensation: input.compensation?.trim() || null,
        summary: input.summary,
        requirements: input.requirements,
        preferred: input.preferred,
        evidence_quote: input.evidenceQuote,
        source_url: input.sourceUrl,
        status: verified ? "verified" : "draft",
        verified_by: verified ? actor : null,
        verified_at: verified ? new Date().toISOString() : null,
        updated_by: actor,
      };
      const raw = await requestJson(`/rest/v1/job_postings?select=${COLUMNS}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          prefer: "return=representation",
        },
        body: JSON.stringify(body),
      });
      const created = parseRows(raw)[0];
      if (!created) throw new StoreError("job_postings 등록 결과를 읽지 못했습니다.");
      return created;
    },
    async update(id, patch, actorUserId) {
      if (!UUID_PATTERN.test(id)) return null;
      const body: Record<string, unknown> = { updated_by: actorUuid(actorUserId) };
      if (patch.company !== undefined) body["company"] = patch.company;
      if (patch.title !== undefined) body["title"] = patch.title;
      if (patch.employmentType !== undefined) body["employment_type"] = patch.employmentType;
      if (patch.jobCategories !== undefined) body["job_categories"] = patch.jobCategories;
      if (patch.majors !== undefined) body["majors"] = patch.majors;
      if (patch.fields !== undefined) body["fields"] = patch.fields;
      if (patch.regions !== undefined) body["regions"] = patch.regions;
      if (patch.targetGrades !== undefined) body["target_grades"] = patch.targetGrades;
      if (patch.allowedStatuses !== undefined) body["allowed_statuses"] = patch.allowedStatuses;
      if (patch.minGpa !== undefined) body["min_gpa"] = patch.minGpa;
      if (patch.requiredSpecs !== undefined) body["required_specs"] = patch.requiredSpecs;
      if (patch.preferredSkills !== undefined) body["preferred_skills"] = patch.preferredSkills;
      if (patch.requiredCerts !== undefined) body["required_certs"] = patch.requiredCerts;
      if (patch.requiredLang !== undefined) {
        body["required_lang"] =
          typeof patch.requiredLang === "string" && patch.requiredLang.trim() === ""
            ? null
            : patch.requiredLang;
      }
      if (patch.startsAt !== undefined) body["starts_at"] = patch.startsAt;
      if (patch.endsAt !== undefined) body["ends_at"] = patch.endsAt;
      if (patch.deadlineType !== undefined) body["deadline_type"] = patch.deadlineType;
      if (patch.compensation !== undefined) {
        body["compensation"] =
          typeof patch.compensation === "string" && patch.compensation.trim() === ""
            ? null
            : patch.compensation;
      }
      if (patch.summary !== undefined) body["summary"] = patch.summary;
      if (patch.requirements !== undefined) body["requirements"] = patch.requirements;
      if (patch.preferred !== undefined) body["preferred"] = patch.preferred;
      if (patch.evidenceQuote !== undefined) body["evidence_quote"] = patch.evidenceQuote;
      if (patch.sourceUrl !== undefined) body["source_url"] = patch.sourceUrl;

      const raw = await requestJson(
        `/rest/v1/job_postings?id=eq.${encodeURIComponent(id)}&select=${COLUMNS}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            prefer: "return=representation",
          },
          body: JSON.stringify(body),
        },
      );
      return parseRows(raw)[0] ?? null;
    },
    async setStatus(id, status, actorUserId, reason) {
      if (!UUID_PATTERN.test(id)) return null;
      const actor = actorUuid(actorUserId);
      const body: Record<string, unknown> = { status, updated_by: actor };
      if (status === "verified") {
        body["verified_by"] = actor;
        body["verified_at"] = new Date().toISOString();
        body["reject_reason"] = null;
      } else if (status === "hidden") {
        body["reject_reason"] = reason?.trim() ? reason.trim().slice(0, REJECT_REASON_MAX) : null;
      } else {
        body["reject_reason"] = null;
      }
      const raw = await requestJson(
        `/rest/v1/job_postings?id=eq.${encodeURIComponent(id)}&select=${COLUMNS}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            prefer: "return=representation",
          },
          body: JSON.stringify(body),
        },
      );
      return parseRows(raw)[0] ?? null;
    },
    async remove(id) {
      if (!UUID_PATTERN.test(id)) return false;
      const raw = await requestJson(
        `/rest/v1/job_postings?id=eq.${encodeURIComponent(id)}&select=id`,
        {
          method: "DELETE",
          headers: { prefer: "return=representation" },
        },
      );
      return Array.isArray(raw) && raw.length > 0;
    },
  };
}
