import type {
  ScheduleKind,
  ScheduleStatus,
  SourceKind,
  TargetGpaScale,
  TargetNeedKey,
} from "@kgu/shared";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

import { AdminJobsPanel } from "@/components/site/admin-jobs-panel";
import { Dropdown } from "@/components/site/dropdown";
import { ExternalLink } from "@/components/site/nav-link";
import { CATALOG_LINK_OPTIONS } from "@/content/scholarship-catalog";
import type { AdminRole } from "@/lib/admin-access";
import {
  addOwnerStaffAdmin,
  convertAdminReport,
  createManualSchedule,
  createOwnerSource,
  deleteOwnerSource,
  fetchAdminReports,
  fetchAdminSchedules,
  fetchOwnerOverview,
  formatKstShort,
  kstIsoToParts,
  partsToKstIso,
  removeOwnerStaffAdmin,
  REPORT_REASON_LABELS,
  REPORT_STATUS_LABELS,
  resolveAdminReport,
  SCHEDULE_KIND_OPTIONS,
  setAdminScheduleStatus,
  SOURCE_KIND_LABELS,
  updateAdminSchedule,
  updateOwnerSource,
  type AdminScheduleCounts,
  type AnonymousReportItem,
  type OwnerOverviewData,
} from "@/lib/admin-api";
import {
  formatKstPeriod,
  KIND_LABELS,
  requestNoticeExtraction,
  SAMPLE_NOTICE_PRESETS,
  type CalendarScheduleItem,
  type ScheduleTarget,
} from "@/lib/calendar-engine";
import { adminFailureMessage, parseScheduleRow } from "@/lib/live-data";
import { getSupabase } from "@/lib/supabase";
import { useAppStore } from "@/state/app-store";

type AdminTab = "create" | "drafts" | "published" | "reports" | "jobs" | "owner";
type PublishedFilter = "verified" | "expired" | "hidden" | "all";

type ScheduleFormDraft = {
  kind: ScheduleKind;
  title: string;
  catalogKey: string;
  sourceUrl: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  amount: string;
  summary: string;
  evidenceQuote: string;
  grades: number[];
  minSemester: string;
  maxSemester: string;
  maxIncomeBand: string;
  minGpa: string;
  gpaScale: "" | TargetGpaScale;
  minCredits: string;
  regionsText: string;
  needAny: TargetNeedKey[];
  majorsText: string;
  fieldsText: string;
  requiresParttimeJob: boolean;
  requiredDocumentsText: string;
  eligibilityText: string;
  howToApply: string;
  targetNote: string;
};

const NEED_KEY_OPTIONS: readonly { readonly key: TargetNeedKey; readonly label: string }[] = [
  { key: "basic", label: "기초생활수급" },
  { key: "nearPoor", label: "차상위계층" },
  { key: "disabled", label: "장애인 등록" },
  { key: "veteran", label: "국가보훈" },
  { key: "singleParent", label: "한부모 가정" },
  { key: "sibling", label: "형제·자매 재학" },
];

const EMPTY_FORM: ScheduleFormDraft = {
  kind: "scholarship",
  title: "",
  catalogKey: "",
  sourceUrl: "",
  startDate: "",
  startTime: "09:00",
  endDate: "",
  endTime: "18:00",
  amount: "",
  summary: "",
  evidenceQuote: "",
  grades: [],
  minSemester: "",
  maxSemester: "",
  maxIncomeBand: "",
  minGpa: "",
  gpaScale: "",
  minCredits: "",
  regionsText: "",
  needAny: [],
  majorsText: "",
  fieldsText: "",
  requiresParttimeJob: false,
  requiredDocumentsText: "",
  eligibilityText: "",
  howToApply: "",
  targetNote: "",
};

const STATUS_BADGE_MAP: Readonly<Record<ScheduleStatus, { readonly label: string; readonly cls: string }>> = {
  draft: { label: "검수 대기", cls: "warn" },
  verified: { label: "공개 중", cls: "ok" },
  hidden: { label: "숨김·반려", cls: "gray" },
};

const SOURCE_KIND_OPTIONS: readonly { readonly value: SourceKind; readonly label: string }[] = [
  { value: "notice_board", label: "공지 게시판" },
  { value: "public_data", label: "공공데이터" },
  { value: "tax_authority", label: "국세청" },
  { value: "instagram", label: "인스타그램 (비활성)" },
];

function scheduleToForm(item: CalendarScheduleItem): ScheduleFormDraft {
  const start = kstIsoToParts(item.startsAt);
  const end = kstIsoToParts(item.endsAt);
  return {
    kind: item.kind,
    title: item.title,
    catalogKey: item.catalogKey ?? "",
    sourceUrl: item.sourceUrl,
    startDate: start.date,
    startTime: start.time || "09:00",
    endDate: end.date,
    endTime: end.time || "18:00",
    amount: item.amount ?? "",
    summary: item.summary,
    evidenceQuote: item.evidenceQuote === "원문 발췌 없음" ? "" : item.evidenceQuote,
    grades: [...(item.target.grades ?? [])],
    minSemester: item.target.minSemester !== undefined ? String(item.target.minSemester) : "",
    maxSemester: item.target.maxSemester !== undefined ? String(item.target.maxSemester) : "",
    maxIncomeBand: item.target.maxIncomeBand !== undefined ? String(item.target.maxIncomeBand) : "",
    minGpa: item.target.minGpa !== undefined ? String(item.target.minGpa) : "",
    gpaScale: item.target.gpaScale ?? "",
    minCredits: item.target.minCredits !== undefined ? String(item.target.minCredits) : "",
    regionsText: (item.target.regions ?? []).join(", "),
    needAny: [...(item.target.needAny ?? [])],
    majorsText: (item.target.majors ?? []).join(", "),
    fieldsText: (item.target.fields ?? []).join(", "),
    requiresParttimeJob: item.target.requiresParttimeJob === true,
    requiredDocumentsText: (item.requiredDocuments ?? []).join("\n"),
    eligibilityText: (item.eligibility ?? []).join("\n"),
    howToApply: item.howToApply ?? "",
    targetNote: item.target.note ?? "",
  };
}

function parseIntOpt(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  return Number.isInteger(num) ? num : undefined;
}

function parseFloatOpt(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : undefined;
}

function splitList(raw: string): string[] {
  return raw
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function splitLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function formToTarget(form: ScheduleFormDraft): ScheduleTarget {
  const target: ScheduleTarget = {};
  if (form.grades.length > 0) target.grades = [...form.grades].sort((a, b) => a - b);
  const minSemester = parseIntOpt(form.minSemester);
  if (minSemester !== undefined) target.minSemester = minSemester;
  const maxSemester = parseIntOpt(form.maxSemester);
  if (maxSemester !== undefined) target.maxSemester = maxSemester;
  const maxIncomeBand = parseIntOpt(form.maxIncomeBand);
  if (maxIncomeBand !== undefined) target.maxIncomeBand = maxIncomeBand;
  const minGpa = parseFloatOpt(form.minGpa);
  if (minGpa !== undefined && minGpa >= 0 && minGpa <= 4.5) {
    target.minGpa = minGpa;
    if (form.gpaScale) target.gpaScale = form.gpaScale;
  }
  const minCredits = parseIntOpt(form.minCredits);
  if (minCredits !== undefined && minCredits >= 0 && minCredits <= 30) {
    target.minCredits = minCredits;
  }
  const regions = splitList(form.regionsText);
  if (regions.length > 0) target.regions = regions;
  if (form.needAny.length > 0) target.needAny = [...form.needAny];
  const majors = splitList(form.majorsText);
  if (majors.length > 0) target.majors = majors;
  const fields = splitList(form.fieldsText);
  if (fields.length > 0) target.fields = fields;
  if (form.requiresParttimeJob) target.requiresParttimeJob = true;
  if (form.targetNote.trim()) target.note = form.targetNote.trim();
  return target;
}

function buildSchedulePayload(form: ScheduleFormDraft):
  | {
      readonly ok: true;
      readonly startsAt: string | null;
      readonly endsAt: string | null;
      readonly target: ScheduleTarget;
    }
  | { readonly ok: false; readonly message: string } {
  if (!form.title.trim()) {
    return { ok: false, message: "일정 제목을 입력해 주세요." };
  }
  if (!/^https?:\/\/\S+$/i.test(form.sourceUrl.trim())) {
    return { ok: false, message: "공식 공지 원문 주소(https://...)를 입력해 주세요." };
  }
  const startsAt = form.startDate ? partsToKstIso(form.startDate, form.startTime, "09:00") : null;
  if (form.startDate && !startsAt) {
    return { ok: false, message: "시작 날짜·시각 형식을 확인해 주세요." };
  }
  const endsAt = form.endDate ? partsToKstIso(form.endDate, form.endTime, "18:00") : null;
  if (form.endDate && !endsAt) {
    return { ok: false, message: "마감 날짜·시각 형식을 확인해 주세요." };
  }
  if (startsAt && endsAt && Date.parse(endsAt) < Date.parse(startsAt)) {
    return { ok: false, message: "마감 시각은 시작 시각보다 빠를 수 없어요." };
  }
  const minGpa = parseFloatOpt(form.minGpa);
  if (form.minGpa.trim() && (minGpa === undefined || minGpa < 0 || minGpa > 4.5)) {
    return { ok: false, message: "최소 평점은 0~4.5 사이 숫자로 입력해 주세요." };
  }
  const minCredits = parseIntOpt(form.minCredits);
  if (form.minCredits.trim() && (minCredits === undefined || minCredits < 0 || minCredits > 30)) {
    return { ok: false, message: "최소 이수학점은 0~30 사이 정수로 입력해 주세요." };
  }
  return { ok: true, startsAt, endsAt, target: formToTarget(form) };
}

function targetSummaryText(target: ScheduleTarget): string {
  const parts: string[] = [];
  if (target.grades?.length) parts.push(`${target.grades.join(",")}학년`);
  if (target.minSemester !== undefined || target.maxSemester !== undefined) {
    parts.push(`${target.minSemester ?? 0}~${target.maxSemester ?? "제한없음"}학기`);
  }
  if (target.maxIncomeBand !== undefined) parts.push(`소득 ${target.maxIncomeBand}구간 이하`);
  if (target.minGpa !== undefined) {
    parts.push(`평점 ${target.minGpa}${target.gpaScale ? `/${target.gpaScale}` : ""} 이상`);
  }
  if (target.minCredits !== undefined) parts.push(`${target.minCredits}학점 이상`);
  if (target.regions?.length) parts.push(`지역: ${target.regions.join("/")}`);
  if (target.needAny?.length) {
    const labels = target.needAny.map(
      (key) => NEED_KEY_OPTIONS.find((opt) => opt.key === key)?.label ?? key,
    );
    parts.push(`자격: ${labels.join("/")}`);
  }
  if (target.majors?.length) parts.push(`학과: ${target.majors.join("/")}`);
  if (target.fields?.length) parts.push(`계열: ${target.fields.join("/")}`);
  if (target.requiresParttimeJob) parts.push("근로소득 필요");
  if (target.note) parts.push(target.note);
  return parts.length > 0 ? parts.join(" · ") : "제한 없음 / 공고 원문 확인";
}

function ScheduleFormFields({
  form,
  onChange,
  idPrefix,
}: {
  readonly form: ScheduleFormDraft;
  readonly onChange: (next: ScheduleFormDraft) => void;
  readonly idPrefix: string;
}) {
  const set = <K extends keyof ScheduleFormDraft>(key: K, value: ScheduleFormDraft[K]) => {
    onChange({ ...form, [key]: value });
  };
  const toggleGrade = (grade: number) => {
    const exists = form.grades.includes(grade);
    set(
      "grades",
      exists ? form.grades.filter((g) => g !== grade) : [...form.grades, grade].sort((a, b) => a - b),
    );
  };
  const toggleNeedKey = (key: TargetNeedKey) => {
    const exists = form.needAny.includes(key);
    set("needAny", exists ? form.needAny.filter((k) => k !== key) : [...form.needAny, key]);
  };

  return (
    <div className="admin-form-stack">
      <div className="grid">
        <label className="field" htmlFor={`${idPrefix}-kind`}>
          <span>구분</span>
          <Dropdown
            id={`${idPrefix}-kind`}
            value={form.kind}
            onChange={(value) => set("kind", value as ScheduleKind)}
            options={SCHEDULE_KIND_OPTIONS}
          />
        </label>
        <label className="field" htmlFor={`${idPrefix}-catalog`}>
          <span>대표 카탈로그 연결 (중복 카드 방지)</span>
          <Dropdown
            id={`${idPrefix}-catalog`}
            value={form.catalogKey}
            onChange={(value) => set("catalogKey", value)}
            options={CATALOG_LINK_OPTIONS}
          />
        </label>
        <label className="field admin-span-2" htmlFor={`${idPrefix}-title`}>
          <span>
            공고 제목 <span className="req" aria-hidden="true">*</span>
          </span>
          <input
            id={`${idPrefix}-title`}
            type="text"
            value={form.title}
            onChange={(e) => set("title", e.target.value)}
            placeholder="예: 2027학년도 1학기 미래잡끼 장학금 유형Ⅰ"
            required
          />
        </label>
        <label className="field admin-span-2" htmlFor={`${idPrefix}-url`}>
          <span>
            공식 공지 원문 주소 <span className="req" aria-hidden="true">*</span>
          </span>
          <input
            id={`${idPrefix}-url`}
            type="url"
            value={form.sourceUrl}
            onChange={(e) => set("sourceUrl", e.target.value)}
            placeholder="https://www.kyonggi.ac.kr/..."
            required
          />
        </label>
        <label className="field" htmlFor={`${idPrefix}-sdate`}>
          <span>신청 시작일 (KST)</span>
          <input
            id={`${idPrefix}-sdate`}
            type="date"
            value={form.startDate}
            onChange={(e) => set("startDate", e.target.value)}
          />
        </label>
        <label className="field" htmlFor={`${idPrefix}-stime`}>
          <span>시작 시각</span>
          <input
            id={`${idPrefix}-stime`}
            type="time"
            value={form.startTime}
            onChange={(e) => set("startTime", e.target.value)}
          />
        </label>
        <label className="field" htmlFor={`${idPrefix}-edate`}>
          <span>신청 마감일 (KST)</span>
          <input
            id={`${idPrefix}-edate`}
            type="date"
            value={form.endDate}
            onChange={(e) => set("endDate", e.target.value)}
          />
        </label>
        <label className="field" htmlFor={`${idPrefix}-etime`}>
          <span>마감 시각</span>
          <input
            id={`${idPrefix}-etime`}
            type="time"
            value={form.endTime}
            onChange={(e) => set("endTime", e.target.value)}
          />
        </label>
        <label className="field admin-span-2" htmlFor={`${idPrefix}-amount`}>
          <span>지원 금액 (원문 표기 없으면 비움)</span>
          <input
            id={`${idPrefix}-amount`}
            type="text"
            value={form.amount}
            onChange={(e) => set("amount", e.target.value)}
            placeholder="예: 최대 60만 원 (등록금 범위 내)"
          />
        </label>
      </div>

      <label className="field" htmlFor={`${idPrefix}-summary`}>
        <span>학생에게 보일 쉬운 설명</span>
        <textarea
          id={`${idPrefix}-summary`}
          rows={3}
          value={form.summary}
          onChange={(e) => set("summary", e.target.value)}
          placeholder="핵심 대상·주의사항을 쉬운 말로 적어 주세요."
        />
      </label>

      <label className="field" htmlFor={`${idPrefix}-quote`}>
        <span>원문 발췌 문구 (검수 참고용)</span>
        <textarea
          id={`${idPrefix}-quote`}
          rows={2}
          value={form.evidenceQuote}
          onChange={(e) => set("evidenceQuote", e.target.value)}
          placeholder="공고 원문에서 기간·금액이 적힌 문장을 그대로 복사해 두면 좋아요."
        />
      </label>

      <details className="admin-sub-details">
        <summary>지원 대상 조건 편집 (선택 — 학년·소득분위·전공·학기)</summary>
        <div className="admin-form-stack" style={{ marginTop: 10 }}>
          <div className="admin-target-checks">
            <span className="meta small">대상 학년</span>
            {[1, 2, 3, 4].map((grade) => (
              <label key={grade} className="admin-check">
                <input
                  type="checkbox"
                  checked={form.grades.includes(grade)}
                  onChange={() => toggleGrade(grade)}
                />
                <span>{grade}학년</span>
              </label>
            ))}
          </div>
          <div className="grid">
            <label className="field" htmlFor={`${idPrefix}-minsem`}>
              <span>최소 이수학기</span>
              <input
                id={`${idPrefix}-minsem`}
                type="number"
                min={0}
                max={20}
                value={form.minSemester}
                onChange={(e) => set("minSemester", e.target.value)}
              />
            </label>
            <label className="field" htmlFor={`${idPrefix}-maxsem`}>
              <span>최대 이수학기</span>
              <input
                id={`${idPrefix}-maxsem`}
                type="number"
                min={0}
                max={20}
                value={form.maxSemester}
                onChange={(e) => set("maxSemester", e.target.value)}
              />
            </label>
            <label className="field" htmlFor={`${idPrefix}-income`}>
              <span>소득분위 이하 (0=기초·차상위)</span>
              <input
                id={`${idPrefix}-income`}
                type="number"
                min={0}
                max={10}
                value={form.maxIncomeBand}
                onChange={(e) => set("maxIncomeBand", e.target.value)}
              />
            </label>
            <label className="field" htmlFor={`${idPrefix}-note`}>
              <span>대상 한 줄 메모</span>
              <input
                id={`${idPrefix}-note`}
                type="text"
                value={form.targetNote}
                onChange={(e) => set("targetNote", e.target.value)}
                placeholder="예: 2026-2 재학생"
              />
            </label>
            <label className="field" htmlFor={`${idPrefix}-majors`}>
              <span>학과 키워드 (쉼표 구분)</span>
              <input
                id={`${idPrefix}-majors`}
                type="text"
                value={form.majorsText}
                onChange={(e) => set("majorsText", e.target.value)}
                placeholder="예: 컴퓨터, 소프트웨어"
              />
            </label>
            <label className="field" htmlFor={`${idPrefix}-fields`}>
              <span>계열 키워드 (쉼표 구분)</span>
              <input
                id={`${idPrefix}-fields`}
                type="text"
                value={form.fieldsText}
                onChange={(e) => set("fieldsText", e.target.value)}
                placeholder="예: 이공·자연, 인문·사회"
              />
            </label>
            <label className="field" htmlFor={`${idPrefix}-mingpa`}>
              <span>최소 평점 (0~4.5)</span>
              <input
                id={`${idPrefix}-mingpa`}
                type="number"
                step="0.01"
                min={0}
                max={4.5}
                value={form.minGpa}
                onChange={(e) => set("minGpa", e.target.value)}
                placeholder="예: 3.5"
              />
            </label>
            <label className="field" htmlFor={`${idPrefix}-gpascale`}>
              <span>평점 만점 기준</span>
              <Dropdown
                id={`${idPrefix}-gpascale`}
                value={form.gpaScale}
                onChange={(value) =>
                  set("gpaScale", value === "4.5" || value === "4.3" || value === "4.0" ? value : "")
                }
                options={[
                  { value: "", label: "표기 없음" },
                  { value: "4.5", label: "4.5 만점" },
                  { value: "4.3", label: "4.3 만점" },
                  { value: "4.0", label: "4.0 만점" },
                ]}
              />
            </label>
            <label className="field" htmlFor={`${idPrefix}-mincredits`}>
              <span>최소 이수학점 (0~30)</span>
              <input
                id={`${idPrefix}-mincredits`}
                type="number"
                min={0}
                max={30}
                value={form.minCredits}
                onChange={(e) => set("minCredits", e.target.value)}
                placeholder="예: 12"
              />
            </label>
            <label className="field" htmlFor={`${idPrefix}-regions`}>
              <span>거주지 제한 지역 (쉼표 구분)</span>
              <input
                id={`${idPrefix}-regions`}
                type="text"
                value={form.regionsText}
                onChange={(e) => set("regionsText", e.target.value)}
                placeholder="예: 경기, 수원"
              />
            </label>
          </div>
          <div className="admin-target-checks">
            <span className="meta small">필수 자격 (중 하나)</span>
            {NEED_KEY_OPTIONS.map((opt) => (
              <label key={opt.key} className="admin-check">
                <input
                  type="checkbox"
                  checked={form.needAny.includes(opt.key)}
                  onChange={() => toggleNeedKey(opt.key)}
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
          <label className="admin-check">
            <input
              type="checkbox"
              checked={form.requiresParttimeJob}
              onChange={(e) => set("requiresParttimeJob", e.target.checked)}
            />
            <span>근로소득(아르바이트 등) 필요 항목</span>
          </label>
          <label className="field" htmlFor={`${idPrefix}-docs`}>
            <span>제출 서류 (한 줄 또는 쉼표로 구분 — 준비함 자동 연결)</span>
            <textarea
              id={`${idPrefix}-docs`}
              rows={3}
              value={form.requiredDocumentsText}
              onChange={(e) => set("requiredDocumentsText", e.target.value)}
              placeholder={"예:\n재학증명서\n성적증명서\n자기소개서"}
            />
          </label>
          <label className="field" htmlFor={`${idPrefix}-elig`}>
            <span>자격 조건 원문 요약 (한 줄씩)</span>
            <textarea
              id={`${idPrefix}-elig`}
              rows={3}
              value={form.eligibilityText}
              onChange={(e) => set("eligibilityText", e.target.value)}
              placeholder="공고의 자격 문장을 한 줄씩 적어 두면 상세 화면에 보여요."
            />
          </label>
          <label className="field" htmlFor={`${idPrefix}-howto`}>
            <span>신청 방법 (선택)</span>
            <input
              id={`${idPrefix}-howto`}
              type="text"
              value={form.howToApply}
              onChange={(e) => set("howToApply", e.target.value)}
              placeholder="예: KUTIS 신청 후 이메일 제출"
            />
          </label>
        </div>
      </details>
    </div>
  );
}

export function AdminConsole({ role }: { readonly role: AdminRole }) {
  const apiBase = process.env.EXPO_PUBLIC_API_URL?.trim();
  const { reloadSchedules } = useAppStore();

  const [tab, setTab] = useState<AdminTab>("drafts");
  const [emergencyToken, setEmergencyToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [globalMsg, setGlobalMsg] = useState<{ readonly tone: "ok" | "err"; readonly text: string } | null>(null);

  const [allSchedules, setAllSchedules] = useState<CalendarScheduleItem[]>([]);
  const [counts, setCounts] = useState<AdminScheduleCounts>({
    all: 0,
    draft: 0,
    verified: 0,
    hidden: 0,
    expiredVerified: 0,
  });
  const [reports, setReports] = useState<AnonymousReportItem[]>([]);
  const [reportFilter, setReportFilter] = useState<"pending" | "all">("pending");
  const [ownerOverview, setOwnerOverview] = useState<OwnerOverviewData | null>(null);

  // 탭 1: 새 공고 등록
  const [createMode, setCreateMode] = useState<"ai" | "manual">("ai");
  const [aiTitle, setAiTitle] = useState("");
  const [aiUrl, setAiUrl] = useState("");
  const [aiCatalogKey, setAiCatalogKey] = useState("");
  const [aiRawText, setAiRawText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [manualForm, setManualForm] = useState<ScheduleFormDraft>(EMPTY_FORM);
  const [manualPublishNow, setManualPublishNow] = useState(false);
  const [manualBusy, setManualBusy] = useState(false);

  // 탭 2·3: 인라인 편집 · 카드별 알림 · 반려 사유
  const [edits, setEdits] = useState<Record<string, ScheduleFormDraft>>({});
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(() => new Set());
  const [cardBusyId, setCardBusyId] = useState<string | null>(null);
  const [cardMsg, setCardMsg] = useState<Record<string, { readonly tone: "ok" | "err"; readonly text: string }>>({});
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [pubFilter, setPubFilter] = useState<PublishedFilter>("verified");
  const [pubQuery, setPubQuery] = useState("");
  const [editingPubId, setEditingPubId] = useState<string | null>(null);

  // 탭 4: 학생 제보함
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const [reportBusyId, setReportBusyId] = useState<string | null>(null);
  const [reportMsg, setReportMsg] = useState<Record<string, { readonly tone: "ok" | "err"; readonly text: string }>>({});

  // 탭 5: 총괄 관리(owner)
  const [staffEmail, setStaffEmail] = useState("");
  const [staffLabel, setStaffLabel] = useState("경기대 장학팀");
  const [srcName, setSrcName] = useState("");
  const [srcUrl, setSrcUrl] = useState("");
  const [srcKind, setSrcKind] = useState<SourceKind>("notice_board");
  const [ownerBusy, setOwnerBusy] = useState(false);
  const [ownerMsg, setOwnerMsg] = useState<{ readonly tone: "ok" | "err"; readonly text: string } | null>(null);

  const resolveToken = useCallback(async (): Promise<string> => {
    const manual = emergencyToken.trim();
    if (manual) return manual;
    const supabase = getSupabase();
    if (!supabase) return "";
    const session = (await supabase.auth.getSession().catch(() => null))?.data.session ?? null;
    return session?.access_token?.trim() ?? "";
  }, [emergencyToken]);

  const loadAll = useCallback(async () => {
    if (!apiBase) return;
    setLoading(true);
    const token = await resolveToken();
    const [schedRes, repRes] = await Promise.all([
      fetchAdminSchedules(apiBase, token, "all"),
      fetchAdminReports(apiBase, token, reportFilter),
    ]);
    if (schedRes.ok) {
      setAllSchedules(schedRes.value.schedules);
      setCounts(schedRes.value.counts);
    } else {
      setGlobalMsg({ tone: "err", text: adminFailureMessage(schedRes.reason, schedRes.message) });
    }
    if (repRes.ok) {
      setReports(repRes.value);
    }
    if (role === "owner") {
      const ov = await fetchOwnerOverview(apiBase, token);
      if (ov.ok) setOwnerOverview(ov.value);
    }
    setLoading(false);
  }, [apiBase, reportFilter, resolveToken, role]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const drafts = useMemo(
    () =>
      allSchedules
        .filter((item) => item.status === "draft")
        .sort((a, b) => Number(b.aiCheck?.flagged === true) - Number(a.aiCheck?.flagged === true)),
    [allSchedules],
  );

  const nowMs = Date.now();
  const filteredPublished = useMemo(() => {
    const q = pubQuery.trim().toLowerCase();
    return allSchedules.filter((item) => {
      if (pubFilter === "verified") {
        if (item.status !== "verified") return false;
      } else if (pubFilter === "expired") {
        if (item.status !== "verified" || !item.endsAt || Date.parse(item.endsAt) >= nowMs) return false;
      } else if (pubFilter === "hidden") {
        if (item.status !== "hidden") return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        (item.catalogKey ?? "").toLowerCase().includes(q)
      );
    });
  }, [allSchedules, nowMs, pubFilter, pubQuery]);

  const pendingReportCount = ownerOverview?.counts.pendingReports ?? reports.filter((r) => r.status === "pending").length;

  const getForm = (item: CalendarScheduleItem): ScheduleFormDraft =>
    edits[item.id] ?? scheduleToForm(item);

  const updateForm = (item: CalendarScheduleItem, next: ScheduleFormDraft) => {
    setEdits((prev) => ({ ...prev, [item.id]: next }));
    setDirtyIds((prev) => {
      const copy = new Set(prev);
      copy.add(item.id);
      return copy;
    });
  };

  const clearDirty = (id: string) => {
    setDirtyIds((prev) => {
      const copy = new Set(prev);
      copy.delete(id);
      return copy;
    });
  };

  const saveEdit = async (item: CalendarScheduleItem): Promise<boolean> => {
    const form = getForm(item);
    const built = buildSchedulePayload(form);
    if (!built.ok) {
      setCardMsg((prev) => ({ ...prev, [item.id]: { tone: "err", text: built.message } }));
      return false;
    }
    setCardBusyId(item.id);
    const token = await resolveToken();
    const res = await updateAdminSchedule(apiBase, token, item.id, {
      kind: form.kind,
      title: form.title.trim(),
      sourceUrl: form.sourceUrl.trim(),
      startsAt: built.startsAt,
      endsAt: built.endsAt,
      amount: form.amount.trim() || null,
      summary: form.summary.trim(),
      evidenceQuote: form.evidenceQuote.trim(),
      catalogKey: form.catalogKey.trim() || null,
      target: built.target,
      requiredDocuments: splitList(form.requiredDocumentsText),
      eligibility: splitLines(form.eligibilityText),
      howToApply: form.howToApply.trim() || null,
    });
    setCardBusyId(null);
    if (!res.ok) {
      setCardMsg((prev) => ({
        ...prev,
        [item.id]: { tone: "err", text: adminFailureMessage(res.reason, res.message) },
      }));
      return false;
    }
    setAllSchedules((prev) => prev.map((entry) => (entry.id === res.value.id ? res.value : entry)));
    setEdits((prev) => ({ ...prev, [res.value.id]: scheduleToForm(res.value) }));
    clearDirty(item.id);
    setCardMsg((prev) => ({ ...prev, [item.id]: { tone: "ok", text: "수정 내용을 저장했어요." } }));
    if (res.value.status === "verified") reloadSchedules();
    return true;
  };

  const handleApprove = async (item: CalendarScheduleItem) => {
    // 미저장 수정이 있으면 승인 전에 먼저 자동 저장한다(수정 유실 방지).
    if (dirtyIds.has(item.id)) {
      const savedOk = await saveEdit(item);
      if (!savedOk) return;
    }
    setCardBusyId(item.id);
    const token = await resolveToken();
    const res = await setAdminScheduleStatus(apiBase, token, item.id, "verified");
    setCardBusyId(null);
    if (!res.ok) {
      setCardMsg((prev) => ({
        ...prev,
        [item.id]: { tone: "err", text: adminFailureMessage(res.reason, res.message) },
      }));
      return;
    }
    clearDirty(item.id);
    setGlobalMsg({ tone: "ok", text: `"${res.value.title}" 일정을 검수 승인해 학생에게 공개했어요.` });
    await loadAll();
    reloadSchedules();
  };

  const handleReject = async (item: CalendarScheduleItem) => {
    const reason = rejectReasons[item.id]?.trim() ?? "";
    if (!reason) {
      setCardMsg((prev) => ({
        ...prev,
        [item.id]: { tone: "err", text: "반려할 때는 사유를 꼭 적어 주세요." },
      }));
      return;
    }
    setCardBusyId(item.id);
    const token = await resolveToken();
    const res = await setAdminScheduleStatus(apiBase, token, item.id, "hidden", reason);
    setCardBusyId(null);
    if (!res.ok) {
      setCardMsg((prev) => ({
        ...prev,
        [item.id]: { tone: "err", text: adminFailureMessage(res.reason, res.message) },
      }));
      return;
    }
    setGlobalMsg({ tone: "ok", text: `"${res.value.title}" 초안을 반려(숨김)했어요.` });
    await loadAll();
    reloadSchedules();
  };

  const handleChangeStatus = async (item: CalendarScheduleItem, status: ScheduleStatus, reason?: string) => {
    setCardBusyId(item.id);
    const token = await resolveToken();
    const res = await setAdminScheduleStatus(apiBase, token, item.id, status, reason);
    setCardBusyId(null);
    if (!res.ok) {
      setCardMsg((prev) => ({
        ...prev,
        [item.id]: { tone: "err", text: adminFailureMessage(res.reason, res.message) },
      }));
      return;
    }
    const statusLabel = status === "verified" ? "공개 중" : status === "hidden" ? "숨김" : "초안";
    setCardMsg((prev) => ({ ...prev, [item.id]: { tone: "ok", text: `${statusLabel} 상태로 바꿨어요.` } }));
    await loadAll();
    reloadSchedules();
  };

  const handleAiExtract = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^https?:\/\/\S+$/i.test(aiUrl.trim())) {
      setGlobalMsg({ tone: "err", text: "공식 공지 원문 주소(https://...)를 먼저 입력해 주세요." });
      return;
    }
    if (aiRawText.trim().length < 10) {
      setGlobalMsg({ tone: "err", text: "공지 본문을 10자 이상 붙여 넣어 주세요." });
      return;
    }
    setAiBusy(true);
    setGlobalMsg(null);
    const token = await resolveToken();
    const result = await requestNoticeExtraction(
      {
        title: aiTitle.trim(),
        sourceUrl: aiUrl.trim(),
        rawText: aiRawText.trim(),
        catalogKey: aiCatalogKey || null,
      },
      token,
    );
    setAiBusy(false);
    if (!result.stored) {
      setGlobalMsg({
        tone: "err",
        text:
          result.serverError === "unauthorized"
            ? "관리자 로그인이 만료되었거나 인증이 맞지 않아 서버에 저장하지 못했어요."
            : result.serverError === "forbidden"
              ? "관리자 권한이 없는 계정이에요."
              : "서버 저장에 실패했어요. 잠시 뒤 다시 시도해 주세요.",
      });
      return;
    }
    const parsed = parseScheduleRow(result.serverDraft, "draft");
    setAiTitle("");
    setAiUrl("");
    setAiCatalogKey("");
    setAiRawText("");
    setGlobalMsg({
      tone: "ok",
      text:
        result.engine === "duplicate"
          ? "같은 원문으로 이미 만든 초안이 있어 AI를 다시 부르지 않았어요. 검수 대기 탭에서 확인하세요."
          : parsed
            ? `"${parsed.title}" 초안을 만들었어요. 검수 대기 탭에서 원문과 대조해 승인해 주세요.`
            : "초안을 서버에 저장했어요. 검수 대기 탭에서 확인해 주세요.",
    });
    await loadAll();
    setTab("drafts");
  };

  const handleManualCreate = async (event: FormEvent) => {
    event.preventDefault();
    const built = buildSchedulePayload(manualForm);
    if (!built.ok) {
      setGlobalMsg({ tone: "err", text: built.message });
      return;
    }
    setManualBusy(true);
    setGlobalMsg(null);
    const token = await resolveToken();
    const res = await createManualSchedule(apiBase, token, {
      kind: manualForm.kind,
      title: manualForm.title.trim(),
      sourceUrl: manualForm.sourceUrl.trim(),
      startsAt: built.startsAt,
      endsAt: built.endsAt,
      amount: manualForm.amount.trim() || null,
      summary: manualForm.summary.trim(),
      evidenceQuote: manualForm.evidenceQuote.trim(),
      catalogKey: manualForm.catalogKey.trim() || null,
      target: built.target,
      requiredDocuments: splitList(manualForm.requiredDocumentsText),
      eligibility: splitLines(manualForm.eligibilityText),
      howToApply: manualForm.howToApply.trim() || null,
      publishImmediately: manualPublishNow,
    });
    setManualBusy(false);
    if (!res.ok) {
      setGlobalMsg({ tone: "err", text: adminFailureMessage(res.reason, res.message) });
      return;
    }
    setManualForm(EMPTY_FORM);
    setManualPublishNow(false);
    setGlobalMsg({
      tone: "ok",
      text: manualPublishNow
        ? `"${res.value.title}" 일정을 즉시 공개했어요.`
        : `"${res.value.title}" 일정을 초안으로 저장했어요.`,
    });
    await loadAll();
    if (manualPublishNow) reloadSchedules();
    setTab(manualPublishNow ? "published" : "drafts");
  };

  const handleConvertReport = async (report: AnonymousReportItem) => {
    setReportBusyId(report.id);
    const token = await resolveToken();
    const res = await convertAdminReport(apiBase, token, report.id);
    setReportBusyId(null);
    if (!res.ok) {
      setReportMsg((prev) => ({
        ...prev,
        [report.id]: { tone: "err", text: adminFailureMessage(res.reason, res.message) },
      }));
      return;
    }
    setGlobalMsg({
      tone: "ok",
      text: `제보를 "${res.value.draft.title}" 초안으로 넘겼어요. 검수 대기 탭에서 확인해 주세요.`,
    });
    await loadAll();
    setTab("drafts");
  };

  const handleResolveReport = async (report: AnonymousReportItem, status: "resolved" | "dismissed") => {
    setReportBusyId(report.id);
    const token = await resolveToken();
    const res = await resolveAdminReport(apiBase, token, report.id, status, reportNotes[report.id]);
    setReportBusyId(null);
    if (!res.ok) {
      setReportMsg((prev) => ({
        ...prev,
        [report.id]: { tone: "err", text: adminFailureMessage(res.reason, res.message) },
      }));
      return;
    }
    setReportMsg((prev) => ({
      ...prev,
      [report.id]: { tone: "ok", text: status === "resolved" ? "반영 완료로 처리했어요." : "종결 처리했어요." },
    }));
    await loadAll();
  };

  const handleAddStaff = async (event: FormEvent) => {
    event.preventDefault();
    if (!staffEmail.trim()) return;
    setOwnerBusy(true);
    setOwnerMsg(null);
    const token = await resolveToken();
    const res = await addOwnerStaffAdmin(apiBase, token, staffEmail, staffLabel);
    setOwnerBusy(false);
    if (!res.ok) {
      setOwnerMsg({ tone: "err", text: adminFailureMessage(res.reason, res.message) });
      return;
    }
    setStaffEmail("");
    setOwnerMsg({ tone: "ok", text: `${res.value.label ?? "장학팀"} 계정에 staff 권한을 부여했어요.` });
    await loadAll();
  };

  const handleRemoveStaff = async (userId: string) => {
    setOwnerBusy(true);
    setOwnerMsg(null);
    const token = await resolveToken();
    const res = await removeOwnerStaffAdmin(apiBase, token, userId);
    setOwnerBusy(false);
    if (!res.ok) {
      setOwnerMsg({ tone: "err", text: adminFailureMessage(res.reason, res.message) });
      return;
    }
    setOwnerMsg({ tone: "ok", text: "장학팀(staff) 권한을 회수했어요." });
    await loadAll();
  };

  const handleCreateSource = async (event: FormEvent) => {
    event.preventDefault();
    if (!srcName.trim()) return;
    setOwnerBusy(true);
    setOwnerMsg(null);
    const token = await resolveToken();
    const res = await createOwnerSource(apiBase, token, {
      school: "경기대학교",
      name: srcName.trim(),
      kind: srcKind,
      listUrl: srcKind === "instagram" ? null : srcUrl.trim() || null,
      crawlEnabled: srcKind !== "instagram",
    });
    setOwnerBusy(false);
    if (!res.ok) {
      setOwnerMsg({ tone: "err", text: adminFailureMessage(res.reason, res.message) });
      return;
    }
    setSrcName("");
    setSrcUrl("");
    setOwnerMsg({ tone: "ok", text: `"${res.value.name}" 수집 출처를 추가했어요.` });
    await loadAll();
  };

  const handleToggleSource = async (id: string, nextEnabled: boolean) => {
    setOwnerBusy(true);
    const token = await resolveToken();
    const res = await updateOwnerSource(apiBase, token, id, { crawlEnabled: nextEnabled });
    setOwnerBusy(false);
    if (!res.ok) {
      setOwnerMsg({ tone: "err", text: adminFailureMessage(res.reason, res.message) });
      return;
    }
    await loadAll();
  };

  const handleDeleteSource = async (id: string) => {
    setOwnerBusy(true);
    const token = await resolveToken();
    const res = await deleteOwnerSource(apiBase, token, id);
    setOwnerBusy(false);
    if (!res.ok) {
      setOwnerMsg({ tone: "err", text: adminFailureMessage(res.reason, res.message) });
      return;
    }
    setOwnerMsg({ tone: "ok", text: "수집 출처를 삭제했어요." });
    await loadAll();
  };

  return (
    <div className="admin-wrap">
      <div className="card admin-role-bar">
        <div>
          <span className={`tag ${role === "owner" ? "ok" : "warn"}`}>
            {role === "owner" ? "웹 총괄 (owner)" : "학교 장학팀 (staff)"}
          </span>
          <p className="meta" style={{ marginTop: 6 }}>
            {role === "owner"
              ? "전체 공고·익명 제보·장학팀 계정·수집 출처를 총괄 관리해요. 학생 개인 서류·프로필은 Supabase에서만 관리해요."
              : "장학금 공고 등록·수정·승인·숨김과 익명 학생 제보만 처리해요. 학생 개인 DB와 시스템 설정에는 접근할 수 없어요."}
          </p>
        </div>
        <button type="button" className="btn sm" disabled={loading} onClick={() => void loadAll()}>
          {loading ? "불러오는 중…" : "새로고침"}
        </button>
      </div>

      {!apiBase ? (
        <div className="card admin-msg err" role="alert">
          API 서버 주소(`EXPO_PUBLIC_API_URL`)가 설정되지 않아 관리자 기능을 쓸 수 없어요.
        </div>
      ) : null}

      {globalMsg ? (
        <div className={`card admin-msg ${globalMsg.tone}`} role={globalMsg.tone === "err" ? "alert" : "status"}>
          <span>{globalMsg.text}</span>
          <button type="button" className="btn sm" onClick={() => setGlobalMsg(null)}>
            닫기
          </button>
        </div>
      ) : null}

      <div className="seg" role="tablist" aria-label="관리자 메뉴">
        <button type="button" role="tab" aria-selected={tab === "create"} onClick={() => setTab("create")}>
          새 공고 등록
        </button>
        <button type="button" role="tab" aria-selected={tab === "drafts"} onClick={() => setTab("drafts")}>
          검수 대기 <span className="badge">{drafts.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === "published"} onClick={() => setTab("published")}>
          공개·숨김 <span className="badge done">{counts.verified}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === "reports"} onClick={() => setTab("reports")}>
          학생 제보함 <span className="badge">{pendingReportCount}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === "jobs"} onClick={() => setTab("jobs")}>
          인턴·취업 공고
        </button>
        {role === "owner" ? (
          <button type="button" role="tab" aria-selected={tab === "owner"} onClick={() => setTab("owner")}>
            총괄 관리
          </button>
        ) : null}
      </div>

      {/* ── 탭 1: 새 공고 등록 ─────────────────────────────────────────────── */}
      {tab === "create" ? (
        <section className="card seg-panel" role="tabpanel" aria-label="새 공고 등록">
          <div className="row" style={{ marginBottom: 14 }}>
            <button
              type="button"
              className="pill"
              aria-pressed={createMode === "ai"}
              onClick={() => setCreateMode("ai")}
            >
              AI로 본문 추출
            </button>
            <button
              type="button"
              className="pill"
              aria-pressed={createMode === "manual"}
              onClick={() => setCreateMode("manual")}
            >
              직접 입력 등록
            </button>
          </div>

          {createMode === "ai" ? (
            <form onSubmit={(e) => void handleAiExtract(e)} className="admin-form-stack">
              <p className="meta">
                경기대 공지처럼 자동 수집이 막힌 공지 본문을 붙여 넣으면 AI가 구조화 초안을 만들어요.
                추출 뒤 검수 대기 탭에서 확인하고 승인해야 학생에게 보여요.
              </p>
              <div className="grid">
                <label className="field" htmlFor="ai-title">
                  <span>공지 제목 (선택)</span>
                  <input
                    id="ai-title"
                    type="text"
                    value={aiTitle}
                    onChange={(e) => setAiTitle(e.target.value)}
                    placeholder="비워 두면 본문 첫 줄에서 읽어요"
                  />
                </label>
                <label className="field" htmlFor="ai-catalog">
                  <span>대표 카탈로그 연결 (선택)</span>
                  <Dropdown
                    id="ai-catalog"
                    value={aiCatalogKey}
                    onChange={setAiCatalogKey}
                    options={CATALOG_LINK_OPTIONS}
                  />
                </label>
              </div>
              <label className="field" htmlFor="ai-url">
                <span>
                  공식 공지 원문 주소 <span className="req" aria-hidden="true">*</span>
                </span>
                <input
                  id="ai-url"
                  type="url"
                  value={aiUrl}
                  onChange={(e) => setAiUrl(e.target.value)}
                  placeholder="https://www.kyonggi.ac.kr/..."
                  required
                />
              </label>
              <label className="field" htmlFor="ai-text">
                <span>
                  공지 원문 본문 <span className="req" aria-hidden="true">*</span>
                </span>
                <textarea
                  id="ai-text"
                  rows={6}
                  value={aiRawText}
                  onChange={(e) => setAiRawText(e.target.value)}
                  placeholder="공지 본문을 붙여 넣어 주세요 (최소 10자)"
                  required
                />
              </label>
              <details className="admin-sub-details">
                <summary>테스트용 예시 공지 채우기</summary>
                <div className="row" style={{ marginTop: 8 }}>
                  {SAMPLE_NOTICE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className="btn sm"
                      onClick={() => {
                        setAiTitle(preset.title);
                        setAiUrl(preset.sourceUrl);
                        setAiRawText(preset.rawText);
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </details>
              <div className="row">
                <button type="submit" className="btn primary" disabled={aiBusy}>
                  {aiBusy ? "초안 만드는 중…" : "AI로 초안 만들기"}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={(e) => void handleManualCreate(e)} className="admin-form-stack">
              <p className="meta">
                장학팀이 직접 작성·확정한 공고를 바로 입력해요. 날짜와 시간은 한국 시간(KST) 기준이에요.
              </p>
              <ScheduleFormFields form={manualForm} onChange={setManualForm} idPrefix="manual" />
              <label className="admin-check">
                <input
                  type="checkbox"
                  checked={manualPublishNow}
                  onChange={(e) => setManualPublishNow(e.target.checked)}
                />
                <span>검수 완료 상태로 학생 캘린더에 즉시 공개</span>
              </label>
              <div className="row">
                <button type="submit" className="btn primary" disabled={manualBusy}>
                  {manualBusy
                    ? "저장하는 중…"
                    : manualPublishNow
                      ? "등록하고 즉시 공개"
                      : "초안으로 저장"}
                </button>
              </div>
            </form>
          )}
        </section>
      ) : null}

      {/* ── 탭 2: 검수 대기 (draft) ─────────────────────────────────────────── */}
      {tab === "drafts" ? (
        <section className="seg-panel admin-list" role="tabpanel" aria-label="검수 대기 초안">
          {drafts.length === 0 ? (
            <div className="card empty-box">
              <p className="meta">검수 대기 중인 초안이 없어요.</p>
              <button type="button" className="btn sm primary" onClick={() => setTab("create")}>
                새 공고 등록하기
              </button>
            </div>
          ) : (
            drafts.map((item) => {
              const form = getForm(item);
              const isDirty = dirtyIds.has(item.id);
              const busy = cardBusyId === item.id;
              const msg = cardMsg[item.id];
              return (
                <article
                  key={item.id}
                  className={`card admin-card${item.aiCheck?.flagged ? " flagged" : ""}`}
                >
                  <div className="sch-head">
                    <span className="tag warn">검수 대기</span>
                    <span className="tag">{KIND_LABELS[item.kind]}</span>
                    {item.aiCheck?.flagged ? <span className="tag no">AI 재확인 필요</span> : null}
                    {isDirty ? <span className="tag prep">저장되지 않은 수정 있음</span> : null}
                  </div>
                  <h3>{item.title}</h3>

                  <div className="admin-compare">
                    <div className="admin-compare-box">
                      <h4>공지 원문 · 발췌 근거</h4>
                      <p className="meta small" style={{ wordBreak: "break-all" }}>
                        {item.sourceUrl}
                      </p>
                      <blockquote className="admin-quote">
                        {item.evidenceQuote || "원문 발췌 없음"}
                      </blockquote>
                      {item.confidenceNote ? <p className="meta small">{item.confidenceNote}</p> : null}
                      <ExternalLink href={item.sourceUrl} className="btn sm" label="공지 원문 열어 대조 (새 탭)">
                        원문 열어 대조하기
                      </ExternalLink>
                    </div>
                    <div className="admin-compare-box">
                      <h4>현재 저장된 요약</h4>
                      <p>
                        <b>기간:</b> {formatKstPeriod(item.startsAt, item.endsAt)}
                      </p>
                      <p>
                        <b>금액:</b> {item.amount ?? "표기 없음"}
                      </p>
                      <p>
                        <b>대상:</b> {targetSummaryText(item.target)}
                      </p>
                      {item.requiredDocuments?.length ? (
                        <p>
                          <b>제출 서류:</b> {item.requiredDocuments.join(", ")}
                        </p>
                      ) : null}
                      {item.howToApply ? (
                        <p>
                          <b>신청 방법:</b> {item.howToApply}
                        </p>
                      ) : null}
                      {item.catalogKey ? (
                        <p>
                          <b>카탈로그 연결:</b> <code>{item.catalogKey}</code>
                        </p>
                      ) : null}
                      {item.aiCheck?.flagged && item.aiCheck.reasons.length > 0 ? (
                        <ul className="admin-reasons">
                          {item.aiCheck.reasons.map((reason) => (
                            <li key={reason}>{reason}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </div>

                  <details className="admin-sub-details" open={isDirty || item.aiCheck?.flagged === true}>
                    <summary>승인 전 내용 수정 (구분·날짜·금액·대상 조건 전체)</summary>
                    <div style={{ marginTop: 12 }}>
                      <ScheduleFormFields
                        form={form}
                        onChange={(next) => updateForm(item, next)}
                        idPrefix={`draft-${item.id}`}
                      />
                    </div>
                  </details>

                  <label className="field" htmlFor={`reject-${item.id}`}>
                    <span>반려 사유 (반려할 때 필수)</span>
                    <input
                      id={`reject-${item.id}`}
                      type="text"
                      maxLength={500}
                      value={rejectReasons[item.id] ?? ""}
                      onChange={(e) =>
                        setRejectReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="예: 마감일이 원문과 달라요"
                    />
                  </label>

                  {msg ? (
                    <div className={`admin-msg ${msg.tone}`} role={msg.tone === "err" ? "alert" : "status"}>
                      {msg.text}
                    </div>
                  ) : null}

                  <div className="row actions">
                    <button
                      type="button"
                      className="btn sm"
                      disabled={busy}
                      onClick={() => void saveEdit(item)}
                    >
                      {busy ? "처리 중…" : "수정 저장"}
                    </button>
                    <button
                      type="button"
                      className="btn sm primary"
                      disabled={busy}
                      onClick={() => void handleApprove(item)}
                    >
                      {isDirty ? "수정 저장 후 승인·공개" : "검수 승인·공개"}
                    </button>
                    <button
                      type="button"
                      className="btn sm danger"
                      disabled={busy}
                      onClick={() => void handleReject(item)}
                    >
                      반려·숨김
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </section>
      ) : null}

      {/* ── 탭 3: 공개·숨김 일정 ───────────────────────────────────────────── */}
      {tab === "published" ? (
        <section className="seg-panel admin-list" role="tabpanel" aria-label="공개·숨김 일정 관리">
          <div className="card admin-filter-card">
            <div className="filters">
              {(
                [
                  { key: "verified", label: `공개 중 (${counts.verified})` },
                  { key: "expired", label: `마감 지남 (${counts.expiredVerified})` },
                  { key: "hidden", label: `숨김·반려 (${counts.hidden})` },
                  { key: "all", label: `전체 (${counts.all})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className="pill"
                  aria-pressed={pubFilter === opt.key}
                  onClick={() => setPubFilter(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={pubQuery}
              onChange={(e) => setPubQuery(e.target.value)}
              placeholder="일정 제목·카탈로그 ID 검색"
              aria-label="일정 검색"
            />
          </div>

          {filteredPublished.length === 0 ? (
            <div className="card empty-box">
              <p className="meta">이 조건에 맞는 일정이 없어요.</p>
            </div>
          ) : (
            filteredPublished.map((item) => {
              const badge = STATUS_BADGE_MAP[item.status];
              const expired =
                item.status === "verified" && item.endsAt !== null && Date.parse(item.endsAt) < nowMs;
              const isEditing = editingPubId === item.id;
              const busy = cardBusyId === item.id;
              const msg = cardMsg[item.id];
              return (
                <article key={item.id} className="card admin-card">
                  <div className="sch-head">
                    <span className={`tag ${badge.cls}`}>{badge.label}</span>
                    <span className="tag">{KIND_LABELS[item.kind]}</span>
                    {expired ? <span className="tag gray">마감 지남</span> : null}
                    {item.catalogKey ? <span className="tag ok">연결: {item.catalogKey}</span> : null}
                  </div>
                  <h3>{item.title}</h3>
                  <p className="meta">
                    기간: {formatKstPeriod(item.startsAt, item.endsAt)} · 금액: {item.amount ?? "표기 없음"}
                  </p>
                  <p className="meta small">대상: {targetSummaryText(item.target)}</p>
                  {item.rejectReason ? (
                    <p className="meta small">숨김·반려 사유: {item.rejectReason}</p>
                  ) : null}

                  {isEditing ? (
                    <div style={{ marginTop: 12 }}>
                      <ScheduleFormFields
                        form={getForm(item)}
                        onChange={(next) => updateForm(item, next)}
                        idPrefix={`pub-${item.id}`}
                      />
                    </div>
                  ) : null}

                  {msg ? (
                    <div className={`admin-msg ${msg.tone}`} role={msg.tone === "err" ? "alert" : "status"}>
                      {msg.text}
                    </div>
                  ) : null}

                  <div className="row actions">
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => setEditingPubId(isEditing ? null : item.id)}
                    >
                      {isEditing ? "수정 닫기" : "내용 수정"}
                    </button>
                    {isEditing ? (
                      <button
                        type="button"
                        className="btn sm primary"
                        disabled={busy}
                        onClick={() => void saveEdit(item)}
                      >
                        {busy ? "저장 중…" : "변경 사항 저장"}
                      </button>
                    ) : null}
                    {item.status !== "verified" ? (
                      <button
                        type="button"
                        className="btn sm primary"
                        disabled={busy}
                        onClick={() => void handleChangeStatus(item, "verified")}
                      >
                        다시 공개
                      </button>
                    ) : null}
                    {item.status === "verified" ? (
                      <button
                        type="button"
                        className="btn sm danger"
                        disabled={busy}
                        onClick={() => void handleChangeStatus(item, "hidden", "관리자 숨김 처리")}
                      >
                        숨기기
                      </button>
                    ) : null}
                    {item.status !== "draft" ? (
                      <button
                        type="button"
                        className="btn sm"
                        disabled={busy}
                        onClick={() => void handleChangeStatus(item, "draft")}
                      >
                        초안으로 되돌리기
                      </button>
                    ) : null}
                    <ExternalLink href={item.sourceUrl} className="btn sm" label="원문 보기 (새 탭)">
                      원문 보기
                    </ExternalLink>
                  </div>
                </article>
              );
            })
          )}
        </section>
      ) : null}

      {/* ── 탭 4: 학생 제보함 (C안 · 익명) ──────────────────────────────────── */}
      {tab === "reports" ? (
        <section className="seg-panel admin-list" role="tabpanel" aria-label="익명 학생 제보함">
          <div className="card admin-filter-card">
            <p className="meta small">
              제보자 계정·이름·학번은 저장·조회 응답에서 제외되어 익명으로만 표시돼요.
            </p>
            <div className="filters">
              <button
                type="button"
                className="pill"
                aria-pressed={reportFilter === "pending"}
                onClick={() => setReportFilter("pending")}
              >
                처리 대기
              </button>
              <button
                type="button"
                className="pill"
                aria-pressed={reportFilter === "all"}
                onClick={() => setReportFilter("all")}
              >
                전체 기록
              </button>
            </div>
          </div>

          {reports.length === 0 ? (
            <div className="card empty-box">
              <p className="meta">
                {reportFilter === "pending" ? "처리 대기 중인 학생 제보가 없어요." : "접수된 제보가 없어요."}
              </p>
            </div>
          ) : (
            reports.map((rep) => {
              const busy = reportBusyId === rep.id;
              const msg = reportMsg[rep.id];
              return (
                <article key={rep.id} className="card admin-card">
                  <div className="sch-head">
                    <span className={`tag ${rep.status === "pending" ? "warn" : rep.status === "resolved" || rep.status === "converted" ? "ok" : "gray"}`}>
                      {REPORT_STATUS_LABELS[rep.status]}
                    </span>
                    <span className="tag">{rep.kind === "error_report" ? "정보 오류 신고" : "빠진 공고 제보"}</span>
                    <span className="tag gray">{REPORT_REASON_LABELS[rep.reasonCode]}</span>
                    {rep.catalogKey ? <span className="tag">카탈로그: {rep.catalogKey}</span> : null}
                  </div>
                  <h3>{rep.targetTitle ?? "대상 공고 미지정"}</h3>
                  <p style={{ whiteSpace: "pre-wrap" }}>{rep.message}</p>
                  <p className="meta small">접수: {formatKstShort(rep.createdAt)}</p>
                  {rep.sourceUrl ? (
                    <ExternalLink href={rep.sourceUrl} className="btn sm" label="제보 링크 열기 (새 탭)">
                      제보 링크 확인하기
                    </ExternalLink>
                  ) : null}
                  {rep.resolvedNote ? (
                    <p className="meta small">처리 메모: {rep.resolvedNote}</p>
                  ) : null}

                  {rep.status === "pending" ? (
                    <>
                      <label className="field" htmlFor={`rep-note-${rep.id}`}>
                        <span>처리 메모 (선택)</span>
                        <input
                          id={`rep-note-${rep.id}`}
                          type="text"
                          maxLength={500}
                          value={reportNotes[rep.id] ?? ""}
                          onChange={(e) =>
                            setReportNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                          }
                          placeholder="예: 마감일 수정 반영 완료"
                        />
                      </label>
                      {msg ? (
                        <div className={`admin-msg ${msg.tone}`} role={msg.tone === "err" ? "alert" : "status"}>
                          {msg.text}
                        </div>
                      ) : null}
                      <div className="row actions">
                        <button
                          type="button"
                          className="btn sm primary"
                          disabled={busy || !rep.sourceUrl}
                          onClick={() => void handleConvertReport(rep)}
                        >
                          {busy ? "처리 중…" : "AI 초안으로 넘기기"}
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          disabled={busy}
                          onClick={() => void handleResolveReport(rep, "resolved")}
                        >
                          반영 완료
                        </button>
                        <button
                          type="button"
                          className="btn sm danger"
                          disabled={busy}
                          onClick={() => void handleResolveReport(rep, "dismissed")}
                        >
                          무시·종결
                        </button>
                      </div>
                    </>
                  ) : null}
                </article>
              );
            })
          )}
        </section>
      ) : null}

      {/* ── 탭: 인턴·취업 공고 ───────────────────────────────────────────── */}
      {tab === "jobs" ? (
        <AdminJobsPanel
          apiBase={apiBase}
          role={role}
          emergencyToken={emergencyToken}
          onNotify={(tone, text) => setGlobalMsg({ tone, text })}
        />
      ) : null}

      {/* ── 탭 5: 웹 총괄 관리 (owner 전용) ────────────────────────────────── */}
      {tab === "owner" && role === "owner" ? (
        <section className="seg-panel admin-list" role="tabpanel" aria-label="웹 총괄 관리">
          {ownerMsg ? (
            <div className={`card admin-msg ${ownerMsg.tone}`} role={ownerMsg.tone === "err" ? "alert" : "status"}>
              <span>{ownerMsg.text}</span>
              <button type="button" className="btn sm" onClick={() => setOwnerMsg(null)}>
                닫기
              </button>
            </div>
          ) : null}

          <div className="card">
            <h3>운영 현황 (학생 개인정보 미포함)</h3>
            <div className="admin-stats">
              <div>
                <strong>{ownerOverview?.counts.verified ?? counts.verified}</strong>
                <span>공개 중 일정</span>
              </div>
              <div>
                <strong>{ownerOverview?.counts.expiredVerified ?? counts.expiredVerified}</strong>
                <span>마감 지남</span>
              </div>
              <div>
                <strong>{ownerOverview?.counts.draft ?? counts.draft}</strong>
                <span>검수 대기</span>
              </div>
              <div>
                <strong>{ownerOverview?.counts.hidden ?? counts.hidden}</strong>
                <span>숨김·반려</span>
              </div>
              <div>
                <strong>{ownerOverview?.counts.pendingReports ?? pendingReportCount}</strong>
                <span>미처리 제보</span>
              </div>
              <div>
                <strong>{ownerOverview?.kosafConfigured ? "연결됨" : "미설정"}</strong>
                <span>한국장학재단 API</span>
              </div>
            </div>
            <p className="meta small" style={{ marginTop: 10 }}>
              AI 추출 키: {ownerOverview?.aiConfigured ? "설정됨" : "미설정"} · Firecrawl:{" "}
              {ownerOverview?.firecrawlConfigured ? "설정됨" : "미설정"}
            </p>
          </div>

          <div className="card">
            <h3>장학팀 권한 관리 (staff 추가·회수)</h3>
            <p className="meta small">
              담당자가 먼저 웹에 구글·카카오로 한 번 로그인한 뒤 이메일을 등록하면 장학팀(staff) 권한이 부여돼요.
            </p>
            <form onSubmit={(e) => void handleAddStaff(e)} className="admin-inline-form">
              <label className="field" htmlFor="staff-email">
                <span>담당자 이메일</span>
                <input
                  id="staff-email"
                  type="email"
                  required
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="scholar@kyonggi.ac.kr"
                />
              </label>
              <label className="field" htmlFor="staff-label">
                <span>표시 이름</span>
                <input
                  id="staff-label"
                  type="text"
                  maxLength={80}
                  value={staffLabel}
                  onChange={(e) => setStaffLabel(e.target.value)}
                  placeholder="경기대 장학팀"
                />
              </label>
              <button type="submit" className="btn sm primary" disabled={ownerBusy}>
                권한 부여
              </button>
            </form>
            <ul className="admin-simple-list">
              {(ownerOverview?.admins ?? []).map((admin) => (
                <li key={admin.userId}>
                  <div>
                    <span className={`tag ${admin.role === "owner" ? "ok" : "warn"}`}>
                      {admin.role === "owner" ? "총괄" : "장학팀"}
                    </span>{" "}
                    <b>{admin.label ?? "이름 없음"}</b>
                    <span className="meta small"> · ID {admin.userId.slice(0, 8)}…</span>
                  </div>
                  {admin.role === "staff" ? (
                    <button
                      type="button"
                      className="btn sm danger"
                      disabled={ownerBusy}
                      onClick={() => void handleRemoveStaff(admin.userId)}
                    >
                      권한 회수
                    </button>
                  ) : (
                    <span className="meta small">회수 불가</span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="card">
            <h3>자동 수집 출처 관리 (sources)</h3>
            <p className="meta small">
              경기대 사이트(kyonggi.ac.kr)는 robots.txt 정책으로 자동 수집 출처에 등록할 수 없어요.
            </p>
            <form onSubmit={(e) => void handleCreateSource(e)} className="admin-inline-form">
              <label className="field" htmlFor="src-name">
                <span>출처 이름</span>
                <input
                  id="src-name"
                  type="text"
                  required
                  value={srcName}
                  onChange={(e) => setSrcName(e.target.value)}
                  placeholder="예: 한국장학재단 공지"
                />
              </label>
              <label className="field" htmlFor="src-kind">
                <span>종류</span>
                <Dropdown
                  id="src-kind"
                  value={srcKind}
                  onChange={(value) => setSrcKind(value as SourceKind)}
                  options={SOURCE_KIND_OPTIONS}
                />
              </label>
              {srcKind !== "instagram" ? (
                <label className="field" htmlFor="src-url">
                  <span>목록 주소</span>
                  <input
                    id="src-url"
                    type="url"
                    required
                    value={srcUrl}
                    onChange={(e) => setSrcUrl(e.target.value)}
                    placeholder="https://www.kosaf.go.kr/ko/notice.do"
                  />
                </label>
              ) : null}
              <button type="submit" className="btn sm primary" disabled={ownerBusy}>
                출처 추가
              </button>
            </form>
            {(ownerOverview?.sources ?? []).length === 0 ? (
              <p className="meta small" style={{ marginTop: 10 }}>
                등록된 자동 수집 출처가 없어요.
              </p>
            ) : (
              <ul className="admin-simple-list">
                {(ownerOverview?.sources ?? []).map((src) => (
                  <li key={src.id}>
                    <div>
                      <span className={`tag ${src.crawlEnabled ? "ok" : "gray"}`}>
                        {src.crawlEnabled ? "수집 ON" : "OFF"}
                      </span>{" "}
                      <b>{src.name}</b>{" "}
                      <span className="meta small">({SOURCE_KIND_LABELS[src.kind]})</span>
                      <div className="meta small" style={{ wordBreak: "break-all" }}>
                        {src.listUrl ?? "URL 없음"} · 최근 확인: {formatKstShort(src.lastCheckedAt)}
                      </div>
                    </div>
                    <div className="row">
                      <button
                        type="button"
                        className="btn sm"
                        disabled={ownerBusy}
                        onClick={() => void handleToggleSource(src.id, !src.crawlEnabled)}
                      >
                        {src.crawlEnabled ? "끄기" : "켜기"}
                      </button>
                      <button
                        type="button"
                        className="btn sm danger"
                        disabled={ownerBusy}
                        onClick={() => void handleDeleteSource(src.id)}
                      >
                        삭제
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card">
            <h3>최근 변경·검수 이력</h3>
            <ul className="admin-simple-list">
              {(ownerOverview?.recentAudit ?? []).map((entry) => (
                <li key={entry.id}>
                  <div>
                    <span className="tag gray">{entry.status}</span> <b>{entry.title}</b>
                  </div>
                  <span className="meta small">
                    {formatKstShort(entry.updatedAt ?? entry.verifiedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <details className="card admin-sub-details">
            <summary>비상용 API 키 입력 (총괄 전용)</summary>
            <label className="field" htmlFor="emergency-token" style={{ marginTop: 10 }}>
              <span>ADMIN_API_TOKEN (메모리에만 유지, 장학팀 공유 금지)</span>
              <input
                id="emergency-token"
                type="password"
                value={emergencyToken}
                onChange={(e) => setEmergencyToken(e.target.value)}
                autoComplete="off"
              />
            </label>
          </details>
        </section>
      ) : null}
    </div>
  );
}
