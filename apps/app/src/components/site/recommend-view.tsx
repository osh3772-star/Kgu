import { useState, type FormEvent } from "react";

import { PublicScholarshipsCard } from "@/components/public-scholarships-card";
import { Dialog } from "@/components/site/dialog";
import { Dropdown } from "@/components/site/dropdown";
import { EntryDialog, entryToDraft, type EntryDraft } from "@/components/site/entry-dialog";
import { ExternalLink, NavLink, Shape } from "@/components/site/nav-link";
import { usePublicScholarships } from "@/hooks/use-public-scholarships";
import { useViewportWidth } from "@/hooks/use-viewport-width";
import { requestExplanation, toExplainRequest, type AiExplanation } from "@/lib/ai-explain";
import { hasPublicMatching, publicMatchesFor, publicToEntryDraft } from "@/lib/calendar-mine";
import { findCertificate } from "@/lib/certificates";
import { kstDate, publicScholarshipPhase, type PublicScholarship } from "@/lib/live-data";
import { getSupabase } from "@/lib/supabase";
import {
  activeEntries,
  analyze,
  buildReport,
  daysUntil,
  ddayLabel,
  doc,
  entryDraftFor,
  fileMatchesDoc,
  findEntryByRef,
  isReceivedActive,
  missingFields,
  summarize,
  urgentDeadlines,
  type Check,
  type Evaluation,
  type Fit,
  type Scholarship,
  type ScholarshipKind,
  type VaultFileMeta,
  withoutReceived,
} from "@/lib/manager-engine";
import { makeId, useManager } from "@/state/manager-store";
import { layout } from "@/theme/tokens";

type KindFilter = "전체" | ScholarshipKind;
type StatusFilter = "eligible" | "preparable" | "urgent" | "all";

const TONE_SHAPE = { pass: "c", need: "t", fail: "s", info: "c" } as const;
const TONE_LABEL = { pass: "충족", need: "확인 필요", fail: "미충족", info: "참고" } as const;

function CheckList({ checks }: { readonly checks: readonly Check[] }) {
  return (
    <ul className="checks-list">
      {checks.map((check, index) => (
        <li key={`${check.tone}-${index}`}>
          <span className={check.tone}>
            <Shape kind={TONE_SHAPE[check.tone]} />
            <span className="sr-only">{TONE_LABEL[check.tone]}: </span>
          </span>
          <span>
            {check.text}
            {check.link ? (
              <>
                {" · "}
                <ExternalLink href={check.link.href} label={`${check.link.label} (새 탭)`}>
                  {check.link.label}
                </ExternalLink>
              </>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

function fitTag(evaluation: Evaluation) {
  if (evaluation.fit) {
    const tone: Record<Fit, string> = { 상: "ok", 중: "warn", 하: "warn" };
    return <span className={`tag ${tone[evaluation.fit]}`}>적합도 {evaluation.fit}</span>;
  }
  if (evaluation.preparable) {
    return <span className="tag prep">준비하면 가능</span>;
  }
  return <span className="tag no">제외</span>;
}

function CertificateHint({ files }: { readonly files: readonly VaultFileMeta[] }) {
  const hits = files
    .filter((file) => file.cat === "cert" && file.certName)
    .map((file) => findCertificate(file.certName))
    .filter((hit): hit is NonNullable<typeof hit> => hit !== null);
  if (hits.length === 0) {
    return null;
  }
  const best = hits.reduce((top, hit) => (hit.amount > top.amount ? hit : top));
  return (
    <p className="cert-hit">
      서류함 자격증 {best.name}: 미래잡끼 목록표 {best.grade}등급 · {best.amount / 10_000}만원
      {best.needsCheck ? " (목록표 원문 확인 필요)" : ""}
    </p>
  );
}

/** 한 번 받은 설명은 이 탭이 열려 있는 동안 다시 부르지 않는다. */
const explanationCache = new Map<string, AiExplanation>();

type ExplainState =
  | { readonly kind: "idle" }
  | { readonly kind: "loading" }
  | { readonly kind: "login" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "ok"; readonly explanation: AiExplanation };

function AiExplainPanel({ evaluation }: { readonly evaluation: Evaluation }) {
  const [view, setView] = useState<ExplainState>({ kind: "idle" });
  const cacheKey = JSON.stringify(toExplainRequest(evaluation));
  const cached = explanationCache.get(cacheKey);
  const shown: ExplainState = cached ? { kind: "ok", explanation: cached } : view;
  const panelId = `ai-${evaluation.scholarship.id}`;

  const ask = async () => {
    setView({ kind: "loading" });
    const supabase = getSupabase();
    const session = supabase ? (await supabase.auth.getSession().catch(() => null))?.data.session ?? null : null;
    const outcome = await requestExplanation(evaluation, {
      apiBase: process.env.EXPO_PUBLIC_API_URL,
      accessToken: session?.access_token ?? null,
    });
    if (outcome.status === "ok") {
      explanationCache.set(cacheKey, outcome.explanation);
      setView({ kind: "ok", explanation: outcome.explanation });
    } else if (outcome.status === "login") {
      setView({ kind: "login" });
    } else {
      setView({ kind: "error", message: outcome.message });
    }
  };

  return (
    <div className="ai-box" id={panelId} aria-live="polite">
      {shown.kind === "ok" ? (
        <>
          <p className="ai-title">
            <Shape kind="c" /> AI로 쉽게 풀어 봤어요
          </p>
          <p>{shown.explanation.summary}</p>
          <ol className="ai-steps">
            {shown.explanation.steps.map((step, index) => (
              <li key={`${index}-${step}`}>{step}</li>
            ))}
          </ol>
          {shown.explanation.caution ? <p className="ai-caution">{shown.explanation.caution}</p> : null}
          <p className="meta small">
            Gemini가 쓴 설명이라 틀릴 수 있어요. 최종 자격과 일정은 공고 원문에서 확인하세요.
          </p>
        </>
      ) : shown.kind === "loading" ? (
        <p className="meta">AI가 설명을 쓰는 중이에요…</p>
      ) : shown.kind === "login" ? (
        <p className="meta">
          <NavLink href="/login">로그인</NavLink>하면 AI 설명을 볼 수 있어요.
        </p>
      ) : (
        <>
          {shown.kind === "error" ? <p className="ai-caution">{shown.message}</p> : null}
          <button type="button" className="btn sm" onClick={() => void ask()}>
            AI로 쉽게 설명 듣기
          </button>
          <span className="meta small ai-privacy">
            장학금 정보와 위 조건 확인 결과만 Google Gemini로 보내요. 이름·학번은 보내지 않아요.
          </span>
        </>
      )}
    </div>
  );
}

/** 일반 유형 장학금 아래에, 공공데이터에서 지금 모집 중인 실제 공고(금액·기간 있음)를 붙인다. */
function PublicMatches({
  scholarshipId,
  onCalendar,
}: {
  readonly scholarshipId: string;
  readonly onCalendar: (draft: EntryDraft) => void;
}) {
  const { state } = useManager();
  const data = usePublicScholarships();
  if (!hasPublicMatching(scholarshipId) || data.status === "off") return null;
  if (data.status !== "ready") {
    return (
      <p className="meta small pub-wait">
        {data.status === "loading" ? "지금 모집 중인 공고를 찾는 중이에요…" : "공공데이터를 불러오지 못했어요."}
      </p>
    );
  }
  const today = kstDate(new Date());
  const matches = publicMatchesFor(scholarshipId, data.list.items, state.profile.region);
  return (
    <div className="pub-matches">
      <h4>지금 모집 중인 실제 공고 {matches.length}개</h4>
      {matches.length === 0 ? (
        <p className="meta small">
          한국장학재단 공공데이터{data.list.dataDate ? `(기준일 ${data.list.dataDate})` : ""}에 지금 모집 중인 맞는 공고가 없어요.
          아래 전체 목록이나 운영 기관 공고를 확인하세요.
        </p>
      ) : (
        <ul>
          {matches.map((item: PublicScholarship) => {
            const phase = publicScholarshipPhase(item, today);
            return (
              <li key={`${item.name}|${item.org ?? ""}|${item.end}`}>
                <p className="t">
                  <b>{item.name}</b>
                  {item.org ? <span className="meta small"> · {item.org}</span> : null}
                </p>
                <p className="sch-amount">
                  <span>금액</span>
                  {item.support ?? "운영 기관 공고 확인"}
                </p>
                <p className="meta small">
                  모집 {(item.start ?? "미정").replaceAll("-", ".")} ~ {item.end.replaceAll("-", ".")} · {phase.label}
                </p>
                <div className="row actions">
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      const draft = publicToEntryDraft(item);
                      const existing = findEntryByRef(state.entries, draft.ref);
                      onCalendar(existing ? entryToDraft(existing) : draft);
                    }}
                  >
                    {findEntryByRef(state.entries, publicToEntryDraft(item).ref) ? "일정 수정" : "캘린더에 넣기"}
                  </button>
                  {item.link ? (
                    <ExternalLink href={item.link} className="btn sm" label={`${item.name} 홈페이지 (새 탭)`}>
                      홈페이지
                    </ExternalLink>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function topSummaryLine(evaluation: Evaluation): string {
  const firstGap = evaluation.gaps[0];
  if (firstGap) return firstGap.text;
  const firstPass = evaluation.checks.find((check) => check.tone === "pass");
  if (firstPass) return firstPass.text;
  return evaluation.scholarship.desc || "상세 보기에서 조건과 서류를 확인해요.";
}

function ScholarshipCard({
  evaluation,
  nowMs,
  onDetail,
  onCalendar,
}: {
  readonly evaluation: Evaluation;
  readonly nowMs: number;
  readonly onDetail: (ev: Evaluation) => void;
  readonly onCalendar: (draft: EntryDraft) => void;
}) {
  const { state, addPrepared, notify } = useManager();
  const item = evaluation.scholarship;
  const dday = ddayLabel(item.deadline, nowMs);
  const preparedItem = state.prepared.find((prepared) => prepared.sid === item.id);
  const inPrepared = Boolean(preparedItem);
  const isSubmitted = preparedItem?.status === "제출 완료";
  const existingEntry = findEntryByRef(state.entries, `sch:${item.id}`);
  const titleId = `sch-${item.id}`;

  return (
    <article
      className={`sch${evaluation.eligible ? "" : evaluation.preparable ? " preparable" : " excluded"}`}
      aria-labelledby={titleId}
    >
      <div className="sch-head">
        <span className="tag">{item.kind}</span>
        {fitTag(evaluation)}
        {dday ? (
          <span className={`tag ${dday === "마감 지남" ? "gray" : "warn"}`}>
            {dday}
            {item.deadlineTime && dday !== "마감 지남" ? ` · ${item.deadlineTime}` : ""}
          </span>
        ) : null}
        {isSubmitted ? <span className="tag ok">제출 완료</span> : null}
        {item.verifiedNotice ? <span className="tag ok">검수 공고</span> : null}
        {item.generic ? <span className="tag gray">일반 유형</span> : null}
        {item.custom ? <span className="tag gray">직접 추가</span> : null}
      </div>
      <h3 id={titleId}>{item.name}</h3>
      <p className="meta">
        {item.org} · {item.period || "기간 공고 확인"}
      </p>
      {item.amount ? (
        <p className="sch-amount">
          <span>금액</span>
          {item.amount}
        </p>
      ) : null}
      <p className="sch-summary-line">{topSummaryLine(evaluation)}</p>

      <div className="row actions">
        <button type="button" className="btn sm primary" onClick={() => onDetail(evaluation)}>
          상세 보기
        </button>
        <button
          type="button"
          className="btn sm"
          onClick={() => onCalendar(existingEntry ? entryToDraft(existingEntry) : entryDraftFor(item))}
          aria-label={`${item.name} ${existingEntry ? "일정 수정" : "일정 등록"}`}
        >
          {existingEntry ? "일정 수정" : "일정 등록"}
        </button>
        {inPrepared ? (
          <NavLink href="/prepare" className="btn sm">
            {isSubmitted ? "제출 완료" : "준비함"}
          </NavLink>
        ) : (
          <button
            type="button"
            className="btn sm"
            onClick={() => {
              if (addPrepared(item)) {
                notify(`${item.name}을(를) 준비함에 담았어요`);
              }
            }}
          >
            준비함에 담기
          </button>
        )}
      </div>
    </article>
  );
}

function ScholarshipDetailDialog({
  evaluation,
  files,
  nowMs,
  onClose,
  onCalendar,
}: {
  readonly evaluation: Evaluation | null;
  readonly files: readonly VaultFileMeta[];
  readonly nowMs: number;
  readonly onClose: () => void;
  readonly onCalendar: (draft: EntryDraft) => void;
}) {
  const { state, addPrepared, removeCustom, setReceived, notify } = useManager();
  if (!evaluation) {
    return (
      <Dialog open={false} title="장학금 상세" onClose={onClose} wide>
        <div />
      </Dialog>
    );
  }
  const item = evaluation.scholarship;
  const dday = ddayLabel(item.deadline, nowMs);
  const preparedItem = state.prepared.find((prepared) => prepared.sid === item.id);
  const existingEntry = findEntryByRef(state.entries, `sch:${item.id}`);
  const passes = evaluation.checks.filter((check) => check.tone === "pass" || check.tone === "info");

  return (
    <Dialog open={evaluation !== null} title={item.name} onClose={onClose} wide>
      <div className="sch-head" style={{ marginBottom: 10 }}>
        <span className="tag">{item.kind}</span>
        {fitTag(evaluation)}
        {dday ? (
          <span className={`tag ${dday === "마감 지남" ? "gray" : "warn"}`}>
            {dday}
            {item.deadlineTime && dday !== "마감 지남" ? ` · ${item.deadlineTime}` : ""}
          </span>
        ) : null}
        {preparedItem?.status === "제출 완료" ? <span className="tag ok">제출 완료</span> : null}
        {item.verifiedNotice ? <span className="tag ok">검수 공고</span> : null}
        {item.generic ? <span className="tag gray">일반 유형</span> : null}
      </div>
      <p className="meta">
        {item.org} · {item.period || "기간 공고 확인"}
      </p>
      {item.amount ? (
        <p className="sch-amount">
          <span>금액</span>
          {item.amount}
        </p>
      ) : null}
      {item.desc ? <p className="desc" style={{ marginTop: 8 }}>{item.desc}</p> : null}
      {item.id === "mj1" ? <CertificateHint files={files} /> : null}
      <PublicMatches scholarshipId={item.id} onCalendar={(draft) => onCalendar(draft)} />

      {evaluation.gaps.length > 0 ? (
        <div style={{ marginTop: 14 }}>
          <h3 style={{ fontSize: 16, marginBottom: 6 }}>확인·보완할 점</h3>
          <CheckList checks={evaluation.gaps} />
        </div>
      ) : null}
      {passes.length > 0 ? (
        <details style={{ marginTop: 12 }} open={evaluation.gaps.length === 0}>
          <summary style={{ cursor: "pointer", minHeight: 32 }}>충족·참고 조건 {passes.length}개</summary>
          <CheckList checks={passes} />
        </details>
      ) : null}

      {item.docs.length > 0 ? (
        <div style={{ marginTop: 14 }}>
          <h3 style={{ fontSize: 16, marginBottom: 6 }}>필요한 서류</h3>
          <ul className="docs" aria-label="필요한 서류">
            {item.docs.map((required) => {
              const have = files.some((file) => fileMatchesDoc(file, required));
              return (
                <li key={required.name} className={`dchip ${have ? "have" : "miss"}`}>
                  <Shape kind={have ? "c" : "s"} />
                  {required.name}
                  <span className="sr-only">{have ? " (서류함에 있음)" : " (서류함에 없음)"}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className="row actions" style={{ marginTop: 16 }}>
        <button
          type="button"
          className="btn sm primary"
          onClick={() => onCalendar(existingEntry ? entryToDraft(existingEntry) : entryDraftFor(item))}
        >
          {existingEntry ? "일정 수정" : "일정 등록"}
        </button>
        {preparedItem ? (
          <NavLink href="/prepare" className="btn sm" onClick={onClose}>
            준비함 열기
          </NavLink>
        ) : (
          <button
            type="button"
            className="btn sm"
            onClick={() => {
              if (addPrepared(item)) notify(`${item.name}을(를) 준비함에 담았어요`);
            }}
          >
            준비함에 담기
          </button>
        )}
        {item.sourceUrl ? (
          <ExternalLink href={item.sourceUrl} className="btn sm" label={`${item.sourceLabel} 공고 원문 보기 (새 탭)`}>
            공고 원문 보기
          </ExternalLink>
        ) : (
          <span className="meta small">{item.sourceLabel}</span>
        )}
        <button
          type="button"
          className="btn sm"
          onClick={() => {
            setReceived(item.id, true, item);
            notify(`${item.name}을(를) 받은 장학금으로 옮겼어요. 목록 위 "이미 받은 장학금"에서 되돌릴 수 있어요.`);
            onClose();
          }}
        >
          이미 받았어요
        </button>
        {item.custom ? (
          <button
            type="button"
            className="btn sm danger"
            onClick={() => {
              removeCustom(item.id);
              notify("직접 추가한 장학금을 지웠어요");
              onClose();
            }}
          >
            지우기
          </button>
        ) : null}
      </div>

      <AiExplainPanel evaluation={evaluation} />

      <div className="modal-actions">
        <button type="button" className="btn" onClick={onClose}>
          닫기
        </button>
      </div>
    </Dialog>
  );
}

function numberOrUndefined(value: FormDataEntryValue | null): number | undefined {
  if (typeof value !== "string" || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function CustomScholarshipDialog({ open, onClose }: { readonly open: boolean; readonly onClose: () => void }) {
  const { addCustom, notify } = useManager();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const read = (key: string): string => {
      const value = data.get(key);
      return typeof value === "string" ? value.trim() : "";
    };
    const name = read("name");
    if (!name) return;
    const deadline = read("deadline");
    const url = read("url");
    const scholarship: Scholarship = {
      id: makeId("c_"),
      kind: read("kind") === "교외" ? "교외" : "교내",
      org: read("org") || "-",
      name,
      amount: read("amount"),
      period: deadline ? `${deadline}까지` : "",
      deadline: /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null,
      desc: read("desc"),
      sourceUrl: /^https?:\/\/\S+$/i.test(url) ? url : null,
      sourceLabel: "직접 추가한 장학금",
      generic: false,
      custom: true,
      rules: {
        status: ["재학"],
        minGpa: numberOrUndefined(data.get("minGpa")),
        maxBracket: numberOrUndefined(data.get("maxBracket")),
        minCredits: numberOrUndefined(data.get("minCredits")),
      },
      docs: read("docs")
        .split(/[,\n]/)
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => doc(part)),
    };
    addCustom(scholarship);
    notify(`${name}을(를) 추가했어요`);
    onClose();
  };

  return (
    <Dialog open={open} title="장학금 직접 추가" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="meta" style={{ marginBottom: 14 }}>
          학과·동문회·지역 장학금처럼 목록에 없는 공고를 넣어 두면 같은 규칙으로 판단하고 준비함에 담을 수 있어요.
        </p>
        <div className="grid">
          <label className="field">
            <span>
              이름 <span className="req" aria-hidden="true">*</span>
            </span>
            <input type="text" name="name" required />
          </label>
          <label className="field">
            <span>구분</span>
            <Dropdown
              name="kind"
              defaultValue="교내"
              options={[
                { value: "교내", label: "교내" },
                { value: "교외", label: "교외" },
              ]}
            />
          </label>
          <label className="field">
            <span>주는 곳</span>
            <input type="text" name="org" placeholder="예: OO학과 동문회" />
          </label>
          <label className="field">
            <span>금액</span>
            <input type="text" name="amount" placeholder="예: 100만원" />
          </label>
          <label className="field">
            <span>마감일</span>
            <input type="date" name="deadline" />
          </label>
          <label className="field">
            <span>공고 링크</span>
            <input type="url" name="url" placeholder="https://" />
          </label>
          <label className="field">
            <span>최소 평점</span>
            <input type="number" name="minGpa" step="0.01" min={0} max={4.5} />
          </label>
          <label className="field">
            <span>소득분위 몇 구간 이하</span>
            <input type="number" name="maxBracket" min={0} max={10} />
          </label>
          <label className="field">
            <span>직전학기 최소 이수학점</span>
            <input type="number" name="minCredits" min={0} max={30} />
          </label>
        </div>
        <label className="field" style={{ marginTop: 14 }}>
          <span>필요한 서류(쉼표로 나눠 쓰기)</span>
          <input type="text" name="docs" placeholder="예: 성적증명서, 자기소개서, 추천서" />
        </label>
        <label className="field" style={{ marginTop: 14 }}>
          <span>메모·설명</span>
          <textarea name="desc" />
        </label>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button type="submit" className="btn primary">
            추가하기
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ReceivedSummary({ catalog, nowMs }: { readonly catalog: readonly Scholarship[]; readonly nowMs: number }) {
  const { state, setReceived, notify } = useManager();
  const items = catalog.filter((item) => isReceivedActive(item, state.received, nowMs));
  if (items.length === 0) return null;
  return (
    <details className="card recv-summary">
      <summary>
        이미 받은 장학금 {items.length}개는 빼고 보여 드려요
      </summary>
      <ul className="recv-list">
        {items.map((item) => (
          <li key={item.id}>
            <span>
              {item.name}
              <span className="meta small"> · {item.org}</span>
            </span>
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                setReceived(item.id, false, item);
                notify(`${item.name}을(를) 다시 추천에 넣었어요`);
              }}
            >
              되돌리기
            </button>
          </li>
        ))}
      </ul>
      <NavLink href="/info?tab=received" className="btn sm" style={{ marginTop: 10 }}>
        내 정보에서 고치기
      </NavLink>
    </details>
  );
}

export function RecommendView() {
  const { ready, state, catalog, files } = useManager();
  const width = useViewportWidth();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<KindFilter>("전체");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("eligible");
  const [adding, setAdding] = useState(false);
  const [detailEval, setDetailEval] = useState<Evaluation | null>(null);
  const [entryDraft, setEntryDraft] = useState<EntryDraft | null>(null);

  if (!ready) {
    return <p className="meta">저장된 정보를 불러오는 중이에요…</p>;
  }

  const missing = missingFields(state.profile);
  const nowMs = Date.now();
  const evaluations = analyze(withoutReceived(catalog, state.received, nowMs), state.profile, nowMs);
  const summary = summarize(evaluations);
  const report = buildReport(evaluations, state.profile, files);
  const urgent = urgentDeadlines({
    evaluations,
    prepared: state.prepared,
    entries: state.entries,
    nowMs,
    withinDays: 7,
  });
  const needle = query.trim().toLowerCase();
  const existingRefs = new Set(
    activeEntries(state.entries)
      .map((entry) => entry.ref)
      .filter((ref): ref is string => ref !== null),
  );

  const visible = evaluations.filter((evaluation) => {
    const item = evaluation.scholarship;
    if (kind !== "전체" && item.kind !== kind) return false;
    if (needle) {
      const hay = `${item.name} ${item.org} ${item.desc} ${item.amount}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    if (statusFilter === "eligible") return evaluation.eligible;
    if (statusFilter === "preparable") return evaluation.preparable;
    if (statusFilter === "urgent") {
      const days = daysUntil(item.deadline, nowMs);
      return evaluation.eligible && days !== null && days >= 0 && days <= 7;
    }
    return true;
  });

  const resetFilters = () => {
    setQuery("");
    setKind("전체");
    setStatusFilter("eligible");
  };

  return (
    <>
      {missing.length > 0 ? (
        <div className="warnbar" role="note">
          아직 비어 있는 항목: {missing.join(", ")}. 지금 정보로 먼저 보여 드리고, 채우면 더 정확해져요.{" "}
          <NavLink href="/info">내 정보 채우기</NavLink>
        </div>
      ) : null}

      <div className="stats" role="list" aria-label="적합도별 장학금 수">
        {(["상", "중", "하", "준비", "제외"] as const).map((key) => (
          <div key={key} role="listitem" className={`stat fit-${key}`}>
            <b>{summary[key]}</b>
            <span>
              {key === "제외" ? "조건 미달" : key === "준비" ? "준비하면 가능" : `적합도 ${key}`}
            </span>
          </div>
        ))}
      </div>

      {urgent.length > 0 ? (
        <section className="card urgent-hub" aria-labelledby="urgent-title">
          <h2 id="urgent-title">마감 임박 (D-7 이내) · {urgent.length}건</h2>
          <ul className="urgent-list">
            {urgent.map((item) => {
              const existingEntry = item.scholarship
                ? findEntryByRef(state.entries, `sch:${item.scholarship.id}`)
                : item.entry ?? null;
              const matchedEval = item.scholarship
                ? evaluations.find((ev) => ev.scholarship.id === item.scholarship?.id) ?? null
                : null;
              return (
                <li key={item.key}>
                  <span className="tag no">{item.label}</span>
                  <span className="t">
                    <b>{item.title}</b>
                    <span className="meta small">
                      {" "}
                      · {item.deadline}
                      {item.deadlineTime ? ` ${item.deadlineTime}` : ""}
                    </span>
                  </span>
                  <div className="row" style={{ gap: 6 }}>
                    {matchedEval ? (
                      <button type="button" className="btn sm" onClick={() => setDetailEval(matchedEval)}>
                        상세 보기
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn sm primary"
                      onClick={() => {
                        if (existingEntry) {
                          setEntryDraft(entryToDraft(existingEntry));
                        } else if (item.scholarship) {
                          setEntryDraft(entryDraftFor(item.scholarship));
                        }
                      }}
                    >
                      {existingEntry ? "일정 수정" : "일정 등록"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <details className="card report" open={width >= layout.compactBreakpoint}>
        <summary>
          한눈에 보기 · 추천 {report.picks.length}건 · 부족 서류 {report.missingDocs.length}건
        </summary>
        <p className="card-sub" style={{ marginTop: 8 }}>
          입력한 조건과 서류함을 규칙으로 맞춰 본 결과예요. 최종 자격은 공고에서 확인하세요.
        </p>
        <div className="report-grid">
          <div>
            <h3>먼저 볼 장학금</h3>
            {report.picks.length > 0 ? (
              <ul>
                {report.picks.map((pick) => (
                  <li key={pick.scholarship.id}>
                    {pick.scholarship.name} · {pick.fit}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="meta">적합도 상·중인 장학금이 아직 없어요.</p>
            )}
          </div>
          <div>
            <h3>더 채우면 정확해져요</h3>
            {report.missingInfo.length > 0 ? (
              <ul>
                {report.missingInfo.map((info) => (
                  <li key={info}>{info}</li>
                ))}
              </ul>
            ) : (
              <p className="meta">빠진 정보가 없어요.</p>
            )}
          </div>
          <div>
            <h3>서류함에 없는 서류</h3>
            {report.missingDocs.length > 0 ? (
              <ul>
                {report.missingDocs.slice(0, 5).map((missingDoc) => (
                  <li key={missingDoc.name}>
                    {missingDoc.name} · 장학금 {missingDoc.count}개에 필요
                  </li>
                ))}
              </ul>
            ) : (
              <p className="meta">필요한 서류가 다 있어요.</p>
            )}
            <NavLink href="/vault" className="btn sm" style={{ marginTop: 10 }}>
              서류함 열기
            </NavLink>
          </div>
        </div>
      </details>

      <ReceivedSummary catalog={catalog} nowMs={nowMs} />

      <div className="search-row">
        <label className="sr-only" htmlFor="sch-search">
          장학금 검색
        </label>
        <input
          id="sch-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="장학금 이름·기관·키워드 검색"
        />
        <button type="button" className="btn sm" onClick={() => setAdding(true)}>
          장학금 직접 추가
        </button>
      </div>

      <div className="filters">
        {(["전체", "교내", "교외"] as const).map((option) => (
          <button
            key={option}
            type="button"
            className="pill"
            aria-pressed={kind === option}
            onClick={() => setKind(option)}
          >
            {option}
          </button>
        ))}
        <span className="grow" />
        {(
          [
            { key: "eligible", label: "신청 가능" },
            { key: "preparable", label: `준비하면 가능 (${summary.준비})` },
            { key: "urgent", label: "마감 임박 (D-7)" },
            { key: "all", label: "조건 미달 포함" },
          ] as const
        ).map((option) => (
          <button
            key={option.key}
            type="button"
            className="pill"
            aria-pressed={statusFilter === option.key}
            onClick={() => setStatusFilter(option.key)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <p className="sr-only" aria-live="polite">
        장학금 {visible.length}개를 보여 주고 있어요.
      </p>
      {visible.length === 0 ? (
        <div className="empty-box">
          <p className="meta">이 조건에 맞는 장학금이 없어요. 필터를 넓히거나 검색어를 지워 보세요.</p>
          <div className="row" style={{ justifyContent: "center" }}>
            <button type="button" className="btn sm" onClick={resetFilters}>
              필터 초기화
            </button>
            <button type="button" className="btn sm primary" onClick={() => setStatusFilter("all")}>
              준비형·조건 미달 포함 보기
            </button>
            {missing.length > 0 ? (
              <NavLink href="/info" className="btn sm">
                내 정보 채우기
              </NavLink>
            ) : null}
          </div>
        </div>
      ) : (
        visible.map((evaluation) => (
          <ScholarshipCard
            key={evaluation.scholarship.id}
            evaluation={evaluation}
            nowMs={nowMs}
            onDetail={setDetailEval}
            onCalendar={setEntryDraft}
          />
        ))
      )}

      <section aria-label="한국장학재단 공고" style={{ marginTop: 28 }}>
        <PublicScholarshipsCard
          compact={width < layout.compactBreakpoint}
          existingRefs={existingRefs}
          onAddToCalendar={(item) => {
            const draft = publicToEntryDraft(item);
            const existing = findEntryByRef(state.entries, draft.ref);
            setEntryDraft(existing ? entryToDraft(existing) : draft);
          }}
        />
      </section>

      <ScholarshipDetailDialog
        evaluation={detailEval}
        files={files}
        nowMs={nowMs}
        onClose={() => setDetailEval(null)}
        onCalendar={setEntryDraft}
      />
      <CustomScholarshipDialog open={adding} onClose={() => setAdding(false)} />
      <EntryDialog draft={entryDraft} onClose={() => setEntryDraft(null)} />
    </>
  );
}
