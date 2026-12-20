import type {
  JobCategory,
  JobDeadlineType,
  JobEmploymentType,
  JobPosting,
  JobRegion,
  JobStatus,
} from "@kgu/shared";
import { useCallback, useEffect, useState, type FormEvent } from "react";

import { Dropdown } from "@/components/site/dropdown";
import { ExternalLink } from "@/components/site/nav-link";
import {
  JOB_CATEGORY_LABELS,
  JOB_CATEGORY_OPTIONS,
  JOB_EMPLOYMENT_TYPE_LABELS,
  JOB_EMPLOYMENT_TYPE_OPTIONS,
  JOB_REGION_LABELS,
  JOB_REGION_OPTIONS,
} from "@/content/job-catalog";
import type { AdminRole } from "@/lib/admin-access";
import {
  createManualAdminJob,
  deleteAdminJob,
  extractAdminJob,
  fetchAdminJobs,
  partsToKstIso,
  setAdminJobStatus,
  type AdminJobCounts,
} from "@/lib/admin-api";
import { adminFailureMessage } from "@/lib/live-data";
import { getSupabase } from "@/lib/supabase";

const STATUS_BADGE: Readonly<Record<JobStatus, { readonly label: string; readonly cls: string }>> = {
  draft: { label: "검수 대기", cls: "warn" },
  verified: { label: "공개 중", cls: "ok" },
  hidden: { label: "숨김·반려", cls: "gray" },
};

/**
 * 관리자 콘솔의 '인턴·취업 공고' 탭 패널.
 * - 원문 붙여넣기(또는 허용 URL)로 AI 초안(draft)을 뽑거나 직접 등록한다.
 * - 검수 승인(verified)된 공고만 학생 /jobs 화면에 공개된다.
 */
export function AdminJobsPanel({
  apiBase,
  role,
  emergencyToken,
  onNotify,
}: {
  readonly apiBase: string | undefined;
  readonly role: AdminRole;
  readonly emergencyToken: string;
  readonly onNotify: (tone: "ok" | "err", text: string) => void;
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [filter, setFilter] = useState<JobStatus | "all">("all");
  const [jobs, setJobs] = useState<JobPosting[]>([]);
  const [counts, setCounts] = useState<AdminJobCounts>({
    all: 0,
    draft: 0,
    verified: 0,
    hidden: 0,
    expiredVerified: 0,
  });
  const [loading, setLoading] = useState(false);

  const [mode, setMode] = useState<"ai" | "manual">("ai");
  const [extractUrl, setExtractUrl] = useState("");
  const [extractTitle, setExtractTitle] = useState("");
  const [extractText, setExtractText] = useState("");
  const [extracting, setExtracting] = useState(false);

  const [company, setCompany] = useState("");
  const [title, setTitle] = useState("");
  const [employmentType, setEmploymentType] = useState<JobEmploymentType>("intern_exp");
  const [categories, setCategories] = useState<JobCategory[]>([]);
  const [regions, setRegions] = useState<JobRegion[]>([]);
  const [skillsText, setSkillsText] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [endDate, setEndDate] = useState("");
  const [deadlineType, setDeadlineType] = useState<JobDeadlineType>("fixed");
  const [compensation, setCompensation] = useState("");
  const [summary, setSummary] = useState("");
  const [publishImmediately, setPublishImmediately] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const getToken = useCallback(async (): Promise<string> => {
    const manual = emergencyToken.trim();
    if (manual) return manual;
    const client = getSupabase();
    if (!client) return "";
    const session = (await client.auth.getSession().catch(() => null))?.data.session ?? null;
    return session?.access_token?.trim() ?? "";
  }, [emergencyToken]);

  const loadJobs = useCallback(async () => {
    const token = await getToken();
    if (!token) return;
    setLoading(true);
    const result = await fetchAdminJobs(apiBase, token, filter);
    setLoading(false);
    if (!result.ok) {
      onNotify("err", adminFailureMessage(result.reason, result.message));
      return;
    }
    setJobs(result.value.jobs);
    setCounts(result.value.counts);
  }, [apiBase, filter, getToken, onNotify]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  const handleExtract = async (event: FormEvent) => {
    event.preventDefault();
    const token = await getToken();
    if (!token) {
      onNotify("err", "관리자 인증 토큰이 없어요.");
      return;
    }
    if (!extractUrl.trim()) {
      onNotify("err", "원문 공고 주소(https://)를 입력해 주세요.");
      return;
    }
    setExtracting(true);
    const result = await extractAdminJob(apiBase, token, {
      sourceUrl: extractUrl.trim(),
      ...(extractTitle.trim() ? { title: extractTitle.trim() } : {}),
      ...(extractText.trim() ? { rawText: extractText.trim() } : {}),
    });
    setExtracting(false);
    if (!result.ok) {
      onNotify("err", adminFailureMessage(result.reason, result.message));
      return;
    }
    onNotify(
      "ok",
      result.value.duplicate
        ? "이미 같은 원문 해시의 공고가 있어요."
        : "AI 초안(검수 대기)을 만들었어요. 내용을 확인하고 승인해 주세요.",
    );
    setExtractText("");
    setExtractTitle("");
    await loadJobs();
  };

  const handleCreateManual = async (event: FormEvent) => {
    event.preventDefault();
    const token = await getToken();
    if (!token) {
      onNotify("err", "관리자 인증 토큰이 없어요.");
      return;
    }
    setSubmitting(true);
    const preferredSkills = skillsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 25);
    const endsAt =
      deadlineType === "fixed" && endDate ? partsToKstIso(endDate, "18:00") : null;
    const result = await createManualAdminJob(apiBase, token, {
      company: company.trim(),
      title: title.trim(),
      employmentType,
      jobCategories: categories,
      majors: [],
      fields: [],
      regions,
      targetGrades: [],
      allowedStatuses: [],
      minGpa: null,
      requiredSpecs: [],
      preferredSkills,
      requiredCerts: [],
      requiredLang: null,
      startsAt: null,
      endsAt,
      deadlineType,
      compensation: compensation.trim() || null,
      summary: summary.trim(),
      requirements: [],
      preferred: [],
      evidenceQuote: summary.trim().slice(0, 300),
      sourceUrl: sourceUrl.trim(),
      publishImmediately,
    });
    setSubmitting(false);
    if (!result.ok) {
      onNotify("err", adminFailureMessage(result.reason, result.message));
      return;
    }
    onNotify("ok", publishImmediately ? "공고를 등록하고 바로 공개했어요." : "공고 초안을 등록했어요.");
    setCompany("");
    setTitle("");
    setSkillsText("");
    setSourceUrl("");
    setEndDate("");
    setCompensation("");
    setSummary("");
    setCategories([]);
    setRegions([]);
    await loadJobs();
  };

  const handleStatus = async (job: JobPosting, next: JobStatus) => {
    const token = await getToken();
    if (!token) return;
    const result = await setAdminJobStatus(apiBase, token, job.id, next);
    if (!result.ok) {
      onNotify("err", adminFailureMessage(result.reason, result.message));
      return;
    }
    onNotify("ok", next === "verified" ? "공고를 공개했어요." : next === "hidden" ? "공고를 숨겼어요." : "초안으로 되돌렸어요.");
    await loadJobs();
  };

  const handleDelete = async (job: JobPosting) => {
    const token = await getToken();
    if (!token) return;
    const result = await deleteAdminJob(apiBase, token, job.id);
    setConfirmDeleteId(null);
    if (!result.ok) {
      onNotify("err", adminFailureMessage(result.reason, result.message));
      return;
    }
    onNotify("ok", "공고를 삭제했어요.");
    await loadJobs();
  };

  return (
    <section className="card seg-panel" role="tabpanel" aria-label="인턴·취업 공고 관리">
      <div className="row" style={{ marginBottom: 14 }}>
        <button
          type="button"
          className="pill"
          aria-pressed={mode === "ai"}
          onClick={() => setMode("ai")}
        >
          AI로 공고 초안 뽑기
        </button>
        <button
          type="button"
          className="pill"
          aria-pressed={mode === "manual"}
          onClick={() => setMode("manual")}
        >
          직접 입력
        </button>
      </div>

      {mode === "ai" ? (
        <form onSubmit={(event) => void handleExtract(event)} className="grid" style={{ marginBottom: 20 }}>
          <label className="field">
            <span>원문 공고 주소 (필수)</span>
            <input
              type="url"
              required
              placeholder="https://job.kyonggi.ac.kr/ko/intro/notice"
              value={extractUrl}
              onChange={(event) => setExtractUrl(event.target.value)}
            />
          </label>
          <label className="field">
            <span>공고 제목 (선택)</span>
            <input
              type="text"
              placeholder="예: 2027 동계 체험형 인턴"
              value={extractTitle}
              onChange={(event) => setExtractTitle(event.target.value)}
            />
          </label>
          <label className="field" style={{ gridColumn: "1 / -1" }}>
            <span>공고 본문 붙여넣기 (경기대 사이트는 robots.txt 존중으로 직접 붙여넣기 필요)</span>
            <textarea
              rows={4}
              placeholder="채용 공고 원문을 붙여 넣어 주세요."
              value={extractText}
              onChange={(event) => setExtractText(event.target.value)}
            />
          </label>
          <div>
            <button type="submit" className="btn primary" disabled={extracting}>
              {extracting ? "추출하는 중…" : "AI 공고 초안 만들기"}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={(event) => void handleCreateManual(event)} className="grid" style={{ marginBottom: 20 }}>
          <label className="field">
            <span>기업·기관명 *</span>
            <input type="text" required value={company} onChange={(e) => setCompany(e.target.value)} />
          </label>
          <label className="field">
            <span>공고 제목 *</span>
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="field">
            <span>채용 유형</span>
            <Dropdown
              value={employmentType}
              onChange={(value) => setEmploymentType(value as JobEmploymentType)}
              options={JOB_EMPLOYMENT_TYPE_OPTIONS.map((opt) => ({
                value: opt.key,
                label: opt.label,
              }))}
            />
          </label>
          <label className="field">
            <span>원문 공고 주소 *</span>
            <input type="url" required value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://..." />
          </label>
          <label className="field">
            <span>마감 유형</span>
            <Dropdown
              value={deadlineType}
              onChange={(value) => setDeadlineType(value as JobDeadlineType)}
              options={[
                { value: "fixed", label: "마감일 고정" },
                { value: "rolling", label: "상시 채용" },
                { value: "until_filled", label: "채용 시 마감" },
              ]}
            />
          </label>
          {deadlineType === "fixed" ? (
            <label className="field">
              <span>마감일 (KST)</span>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </label>
          ) : null}
          <label className="field">
            <span>우대 기술 (쉼표 구분)</span>
            <input
              type="text"
              placeholder="예: React, TypeScript, SQL"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
            />
          </label>
          <label className="field">
            <span>급여·실습비 (선택)</span>
            <input type="text" value={compensation} onChange={(e) => setCompensation(e.target.value)} placeholder="예: 월 220만원" />
          </label>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <span>직무군</span>
            <div className="row">
              {JOB_CATEGORY_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className="pill"
                  aria-pressed={categories.includes(opt.key)}
                  onClick={() =>
                    setCategories((prev) =>
                      prev.includes(opt.key) ? prev.filter((k) => k !== opt.key) : [...prev, opt.key],
                    )
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <span>근무 지역</span>
            <div className="row">
              {JOB_REGION_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className="pill"
                  aria-pressed={regions.includes(opt.key)}
                  onClick={() =>
                    setRegions((prev) =>
                      prev.includes(opt.key) ? prev.filter((k) => k !== opt.key) : [...prev, opt.key],
                    )
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <label className="field" style={{ gridColumn: "1 / -1" }}>
            <span>요약</span>
            <textarea rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} />
          </label>
          <label className="chk" style={{ gridColumn: "1 / -1" }}>
            <input
              type="checkbox"
              checked={publishImmediately}
              onChange={(e) => setPublishImmediately(e.target.checked)}
            />
            등록과 동시에 학생에게 공개(verified)
          </label>
          <div>
            <button type="submit" className="btn primary" disabled={submitting}>
              {submitting ? "저장하는 중…" : "공고 등록하기"}
            </button>
          </div>
        </form>
      )}

      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <div className="row">
          {(["all", "draft", "verified", "hidden"] as const).map((statusKey) => (
            <button
              key={statusKey}
              type="button"
              className="pill"
              aria-pressed={filter === statusKey}
              onClick={() => setFilter(statusKey)}
            >
              {statusKey === "all"
                ? `전체 ${counts.all}`
                : `${STATUS_BADGE[statusKey].label} ${counts[statusKey]}`}
            </button>
          ))}
        </div>
        <button type="button" className="btn sm" onClick={() => void loadJobs()} disabled={loading}>
          {loading ? "불러오는 중…" : "새로고침"}
        </button>
      </div>

      {jobs.length === 0 ? (
        <p className="meta">아직 등록된 인턴·취업 공고가 없어요.</p>
      ) : (
        <ul className="list">
          {jobs.map((job) => {
            const badge = STATUS_BADGE[job.status];
            return (
              <li key={job.id} className="card" style={{ marginBottom: 10 }}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <div className="row">
                    <span className={`tag ${badge.cls}`}>{badge.label}</span>
                    <span className="tag gray">{JOB_EMPLOYMENT_TYPE_LABELS[job.employmentType]}</span>
                    {job.jobCategories.map((cat) => (
                      <span key={cat} className="tag gray">
                        {JOB_CATEGORY_LABELS[cat]}
                      </span>
                    ))}
                  </div>
                  <ExternalLink href={job.sourceUrl}>원문 보기</ExternalLink>
                </div>
                <h3 style={{ marginTop: 8 }}>{job.title}</h3>
                <p className="meta small">
                  {job.company}
                  {job.regions.length > 0
                    ? ` · ${job.regions.map((r) => JOB_REGION_LABELS[r]).join(", ")}`
                    : ""}
                  {job.endsAt ? ` · 마감 ${job.endsAt.slice(0, 10)}` : ` · ${job.deadlineType}`}
                </p>
                {job.summary ? <p style={{ marginTop: 6 }}>{job.summary}</p> : null}
                <div className="row" style={{ marginTop: 10 }}>
                  {job.status !== "verified" ? (
                    <button
                      type="button"
                      className="btn sm primary"
                      onClick={() => void handleStatus(job, "verified")}
                    >
                      승인(공개)
                    </button>
                  ) : null}
                  {job.status !== "hidden" ? (
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => void handleStatus(job, "hidden")}
                    >
                      숨기기
                    </button>
                  ) : null}
                  {role === "owner" ? (
                    confirmDeleteId === job.id ? (
                      <>
                        <button
                          type="button"
                          className="btn sm danger"
                          onClick={() => void handleDelete(job)}
                        >
                          삭제 확인
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          취소
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn sm danger"
                        onClick={() => setConfirmDeleteId(job.id)}
                      >
                        삭제
                      </button>
                    )
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
