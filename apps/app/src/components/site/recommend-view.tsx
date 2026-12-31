import { kosafTitle } from "@kgu/shared/kosaf-match";
import { useLocalSearchParams } from "expo-router";
import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";

import { PublicScholarshipsCard } from "@/components/public-scholarships-card";
import { AiExplainPanel, ExplainBody } from "@/components/site/ai-explain-panel";
import { Dialog } from "@/components/site/dialog";
import { Dropdown } from "@/components/site/dropdown";
import { EntryDialog, entryToDraft, type EntryDraft } from "@/components/site/entry-dialog";
import { MiraeType1Panel } from "@/components/site/mirae-type1-panel";
import { MiraeType2Panel } from "@/components/site/mirae-type2-panel";
import { ExternalLink, NavLink, Shape } from "@/components/site/nav-link";
import { Sentences, Units } from "@/components/site/readable-text";
import { ReportDialog, type ReportDialogTarget } from "@/components/site/report-dialog";
import { YouthPoliciesSection } from "@/components/site/youth-policies-section";
import { usePublicScholarships } from "@/hooks/use-public-scholarships";
import { useViewportWidth } from "@/hooks/use-viewport-width";
import { easyExplanationFor } from "@/content/easy-explanations";
import {
  hasPublicMatching,
  publicMatchesFor,
  publicToEntryDraft,
  youthPolicyToEntryDraft,
} from "@/lib/calendar-mine";
import { infoHref, myAmount } from "@/lib/campus";
import { fieldFor } from "@/lib/info-fields";
import { kosafStudentOf, myFoundations } from "@/lib/kosaf-student";
import {
  buildExplainRequestFromEvaluation,
  buildExplainRequestFromPublic,
} from "@/lib/explain-client";
import { kstDate, publicScholarshipPhase, type PublicScholarship } from "@/lib/live-data";
import {
  activeEntries,
  analyze,
  buildReport,
  daysUntil,
  ddayLabel,
  doc,
  entryDraftFor,
  evaluateScholarship,
  evidenceOf,
  fileMatchesDoc,
  findLinkedEntry,
  isReceivedActive,
  isSubmitted,
  missingFields,
  needsInfo,
  nextCycleGuidance,
  placeOf,
  summarize,
  urgentDeadlines,
  type Check,
  type Evaluation,
  type Fit,
  type ManagerProfile,
  type Place,
  type Scholarship,
  type ScholarshipKind,
  type VaultFileMeta,
  withoutReceived,
} from "@/lib/manager-engine";
import { withObject } from "@/lib/particle";
import { periodText, screenText } from "@/lib/sentences";
import { shareLinkOf, type ShareLink } from "@/lib/share-link";
import { sourceLinkText } from "@/lib/source-link";
import { useAppStore } from "@/state/app-store";
import { makeId, useManager } from "@/state/manager-store";
import { layout } from "@/theme/tokens";

type KindFilter = "전체" | ScholarshipKind;
type StatusFilter = "eligible" | "preparable" | "urgent" | "all";

/** 목록을 나누는 자리. 지금 신청할 수 있는 것을 맨 위에 둔다 */
const PLACE_SECTIONS: readonly { readonly place: Place; readonly title: string; readonly note: string }[] = [
  { place: "now", title: "지금 신청할 수 있어요", note: "마감이 정해져 있어요. 공식 기준을 다 맞춘 것만 적합도 상이에요." },
  { place: "notice", title: "공고가 나오면 신청해요", note: "신청 날짜를 아직 몰라요. 공고에서 기간과 올해 기준을 확인하세요." },
  {
    place: "type",
    title: "이런 유형도 찾아보세요",
    note: "재단·지역마다 조건과 금액이 달라서 적합도를 매기지 않아요. 상세 보기에 지금 모집 중인 공고가 있어요.",
  },
  { place: "next", title: "다음 신청을 준비해요", note: "이번 신청이 끝났거나 아직 채울 조건이 있어요." },
  { place: "no", title: "조건이 맞지 않아요", note: "내 정보가 바뀌면 다시 판정해요." },
];
/** 아직 남은 조건을 부르는 말 */
const LEFT_LABEL: Readonly<Record<Place, string>> = {
  now: "확인할 것",
  notice: "확인할 것",
  type: "확인할 것",
  next: "준비할 것",
  no: "안 맞는 조건",
};

const TONE_SHAPE = { pass: "c", need: "t", fail: "s", info: "c" } as const;
const TONE_LABEL = { pass: "충족", need: "확인 필요", fail: "미충족", info: "참고" } as const;

/** 내 정보가 비어 모르는 조건에는 그 칸으로 바로 가는 "넣기"를 붙인다. onFill은 떠나기 직전에 부른다 */
function CheckList({ checks, onFill }: { readonly checks: readonly Check[]; readonly onFill?: () => void }) {
  return (
    <ul className="checks-list">
      {checks.map((check, index) => {
        const field = check.tone === "need" ? fieldFor(check.text) : null;
        return (
          <li key={`${check.tone}-${index}`}>
            <span className={check.tone}>
              <Shape kind={TONE_SHAPE[check.tone]} />
              <span className="sr-only">{TONE_LABEL[check.tone]}: </span>
            </span>
            <span>
              {check.text}
              {field ? (
                <>
                  {" "}
                  <NavLink href={infoHref(field)} aria-label={`${check.text}. 지금 넣기`} onClick={onFill}>
                    넣기
                  </NavLink>
                </>
              ) : null}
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
        );
      })}
    </ul>
  );
}

function fitTag(evaluation: Evaluation, nowMs: number) {
  const place = placeOf(evaluation, nowMs);
  if (place === "type") {
    return <span className="tag gray">공고마다 달라요</span>;
  }
  // 이미 마감된 것에 "적합도 상"을 붙이면 지금 신청할 수 있는 것처럼 보인다
  if (place === "next" && evaluation.eligible) {
    const open = evaluation.gaps.some((gap) => gap.tone === "need");
    return <span className="tag gray">{open ? "확인할 조건이 있어요" : "조건은 맞아요"}</span>;
  }
  if (needsInfo(evaluation)) {
    return <span className="tag warn">내 정보 더 필요</span>;
  }
  if (evaluation.fit) {
    const tone: Record<Fit, string> = { 상: "ok", 중: "warn", 하: "warn" };
    return <span className={`tag ${tone[evaluation.fit]}`}>적합도 {evaluation.fit}</span>;
  }
  if (evaluation.preparable) {
    return <span className="tag prep">준비하면 가능</span>;
  }
  return <span className="tag no">제외</span>;
}

/**
 * 고정 카탈로그 18종은 0원 정적 설명(easy-explanations.ts)을 보여 주고,
 * 정적 설명이 없는 신규 DB 공고·직접 추가 장학금은 온디맨드 AI(Gemini+Jev) 패널을 띄운다.
 */
function ScholarshipExplainSection({
  evaluation,
  onCloseDialog,
}: {
  readonly evaluation: Evaluation;
  readonly onCloseDialog: () => void;
}) {
  const easy = easyExplanationFor(evaluation.scholarship.id);
  if (easy) {
    return (
      <details className="ai-box">
        <summary className="ai-title">
          <Shape kind="c" /> 쉽게 보기
        </summary>
        <div className="ai-body">
          <ExplainBody explanation={easy} />
          <p className="meta small">공고 내용을 쉬운 말로 옮긴 설명이에요. 최종 자격과 일정은 공고 원문에서 확인하세요.</p>
        </div>
      </details>
    );
  }
  return (
    <AiExplainPanel
      cacheKey={`sch:${evaluation.scholarship.id}`}
      payload={buildExplainRequestFromEvaluation(evaluation, true)}
      noticeOnlyPayload={buildExplainRequestFromEvaluation(evaluation, false)}
      onCloseDialog={onCloseDialog}
    />
  );
}

/** 일반 유형 장학금 아래에, 공공데이터에서 지금 모집 중인 실제 공고(금액·기간 있음)를 붙인다. */
function PublicMatches({
  scholarshipId,
  onCalendar,
  onExplain,
}: {
  readonly scholarshipId: string;
  readonly onCalendar: (draft: EntryDraft) => void;
  readonly onExplain: (item: PublicScholarship) => void;
}) {
  const { state, catalog, isDemoPreset } = useManager();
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
  const matches = publicMatchesFor(scholarshipId, data.list.items, state.profile.region, 3, kosafStudentOf(state.profile, Date.now()));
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
                  <b>{screenText(item.name)}</b>
                  {item.org ? <span className="meta small"> · {item.org}</span> : null}
                </p>
                {item.need ? <p className="small">대상: {item.need}</p> : null}
                <Amount text={item.support ?? "운영 기관 공고 확인"} />
                <p className="meta small">
                  <Units
                    text={`모집 ${(item.start ?? "미정").replaceAll("-", ".")} ~ ${item.end.replaceAll("-", ".")} · ${phase.label}`}
                  />
                </p>
                <div className="row actions">
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      const draft = publicToEntryDraft(item);
                      const existing = findLinkedEntry(state.entries, draft.ref, catalog);
                      onCalendar(existing ? entryToDraft(existing) : draft);
                    }}
                  >
                    {findLinkedEntry(state.entries, publicToEntryDraft(item).ref, catalog) ? "일정 수정" : "캘린더에 넣기"}
                  </button>
                  {isDemoPreset ? null : (
                    <button type="button" className="btn sm" onClick={() => onExplain(item)}>
                      AI 쉽게 보기
                    </button>
                  )}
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

function Amount({ text, note }: { readonly text: string; readonly note?: string | undefined }) {
  return (
    <p className={note ? "sch-amount mine" : "sch-amount"}>
      <span className="label">금액</span>
      <Units text={text} />
      {note ? <span className="sch-band"> {note}</span> : null}
    </p>
  );
}

/** 왜 이렇게 판정했는지: 맞은 조건과 남은 조건을 한 줄에 하나씩 보여 준다 */
function Evidence({ evaluation, place }: { readonly evaluation: Evaluation; readonly place: Place }) {
  if (place === "type") {
    return <Sentences className="sch-evidence" text={evaluation.scholarship.desc} />;
  }
  const { met, left } = evidenceOf(evaluation);
  const rows = [
    { key: "met", label: "맞는 조건", items: place === "no" ? [] : met },
    { key: "left", label: LEFT_LABEL[place], items: left },
  ];
  return rows.map(({ key, label, items }) =>
    items.length > 0 ? (
      <div key={key} className={`sch-evidence ${key}`}>
        <b>{label}</b>
        <ul>
          {items.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </div>
    ) : null,
  );
}

/** 재단·기업 장학금(공공데이터)은 화면 맨 아래에 있어 못 보고 지나친다. 맞는 것이 있으면 목록 위에서 한 줄로 알려 준다 */
function PublicJump({ profile, nowMs }: { readonly profile: ManagerProfile; readonly nowMs: number }) {
  const data = usePublicScholarships();
  const count = data.status === "ready" ? myFoundations(data.list.items, profile, nowMs).length : 0;
  return count > 0 ? (
    <p className="meta" style={{ margin: "4px 0 12px" }}>
      지금 모집 중인 재단·기업 장학금도 {count}건이 내 학년과 계열에 맞아요. <a href="#public">바로 보기</a>
    </p>
  ) : null;
}

/** 이미 끝난 신청은 지난 마감일이 아니라 다음 공고를 확인할 날을 넣는다(entryDraftFor) */
function calendarLabel(saved: boolean, dday: string | null): string {
  return saved ? "일정 수정" : dday === "마감 지남" ? "다음 공고 알림 넣기" : "일정 등록";
}

function ScholarshipCard({
  evaluation,
  nowMs,
  onDetail,
  onExplain,
  onCalendar,
}: {
  readonly evaluation: Evaluation;
  readonly nowMs: number;
  readonly onDetail: (ev: Evaluation) => void;
  /** 상세 보기를 AI 설명 자리에서 연다 */
  readonly onExplain: (ev: Evaluation) => void;
  readonly onCalendar: (draft: EntryDraft) => void;
}) {
  const { state, catalog, addPrepared, notify } = useManager();
  const item = evaluation.scholarship;
  // 구간·자격증·포인트마다 다른 금액은 내 것만 보여 준다. 전체 금액표는 상세 보기에 있다
  const mine = myAmount(item.id, state.profile);
  const dday = ddayLabel(item.deadline, nowMs, item.deadlineTime);
  const nextCycle = nextCycleGuidance(item, nowMs);
  const preparedItem = state.prepared.find((prepared) => prepared.sid === item.id);
  const inPrepared = Boolean(preparedItem);
  const submitted = isSubmitted(preparedItem, item);
  const existingEntry = findLinkedEntry(state.entries, `sch:${item.id}`, catalog);
  const titleId = `sch-${item.id}`;
  /** 함께 받을 수 없는데 나에게는 둘 다 맞는 장학금 */
  const rival = evaluation.eligible
    ? item.exclusiveWith?.find(({ id }) => {
        const other = catalog.find((card) => card.id === id);
        return other !== undefined && evaluateScholarship(other, state.profile).eligible;
      })
    : undefined;

  return (
    <article
      className={`sch${evaluation.eligible ? "" : evaluation.preparable ? " preparable" : " excluded"}`}
      aria-labelledby={titleId}
    >
      <div className="sch-head">
        <span className="tag">{item.kind}</span>
        {fitTag(evaluation, nowMs)}
        {dday ? (
          <span className={`tag ${dday === "마감 지남" ? "gray" : "warn"}`}>
            {dday}
            {item.deadlineTime && dday !== "마감 지남" ? ` · ${item.deadlineTime}` : ""}
          </span>
        ) : null}
        {nextCycle ? <span className="tag prep">{nextCycle.badge}</span> : null}
        {submitted ? <span className="tag ok">제출 완료</span> : null}
        {item.verifiedNotice ? <span className="tag ok">검수 공고</span> : null}
        {item.custom ? <span className="tag gray">직접 추가</span> : null}
      </div>
      <h3 id={titleId}>{screenText(item.name)}</h3>
      <p className="meta">
        <Units text={`${item.org} · ${periodText(item.period) || "기간 공고 확인"}`} />
      </p>
      {mine ? (
        <Amount text={mine.amount} note={mine.note} />
      ) : item.amount ? (
        <Amount text={item.amount} />
      ) : null}
      <Evidence evaluation={evaluation} place={placeOf(evaluation, nowMs)} />
      {rival ? <p className="next-cycle-note">{screenText(rival.note)}</p> : null}
      {nextCycle ? <p className="next-cycle-note">{nextCycle.summary}</p> : null}

      <div className="row actions">
        <button type="button" className="btn sm primary" onClick={() => onDetail(evaluation)}>
          상세 보기
        </button>
        {/* 미리 써 둔 설명이 있는 대표 장학금은 상세 보기 안의 "쉽게 보기"를 쓴다 */}
        {easyExplanationFor(item.id) === null ? (
          <button type="button" className="btn sm" onClick={() => onExplain(evaluation)}>
            AI 쉽게 보기
          </button>
        ) : null}
        <button
          type="button"
          className="btn sm"
          onClick={() => onCalendar(existingEntry ? entryToDraft(existingEntry) : entryDraftFor(item))}
          aria-label={`${item.name} ${calendarLabel(existingEntry !== null, dday)}`}
        >
          {calendarLabel(existingEntry !== null, dday)}
        </button>
        {inPrepared ? (
          <NavLink href="/prepare" className="btn sm">
            {submitted ? "제출 완료" : "준비함"}
          </NavLink>
        ) : (
          <button
            type="button"
            className="btn sm"
            onClick={() => {
              if (addPrepared(item)) {
                notify(`${withObject(item.name)} 준비함에 담았어요`);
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
  aiFirst,
  files,
  nowMs,
  onClose,
  onCalendar,
  onReport,
  onExplainPublic,
}: {
  readonly evaluation: Evaluation | null;
  /** 열자마자 AI 설명 자리로 내려간다 */
  readonly aiFirst: boolean;
  readonly files: readonly VaultFileMeta[];
  readonly nowMs: number;
  readonly onClose: () => void;
  readonly onCalendar: (draft: EntryDraft) => void;
  readonly onReport: (target: ReportDialogTarget) => void;
  readonly onExplainPublic: (item: PublicScholarship) => void;
}) {
  const { state, catalog, addPrepared, removeCustom, setReceived, notify } = useManager();
  const openId = evaluation?.scholarship.id ?? null;
  useEffect(() => {
    if (aiFirst && openId !== null) document.querySelector("dialog[open] .ai-box")?.scrollIntoView({ block: "start" });
  }, [aiFirst, openId]);
  if (!evaluation) {
    return (
      <Dialog open={false} title="장학금 상세" onClose={onClose} wide>
        <div />
      </Dialog>
    );
  }
  const item = evaluation.scholarship;
  const link = shareLinkOf(item, nowMs);
  /** 휴대폰에서는 카카오톡 같은 앱을 고르는 창을 열고, 컴퓨터에서는 링크를 복사한다 */
  const sendLink = async (share: ShareLink): Promise<void> => {
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      await navigator.share(share).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(`${share.text}\n${share.url}`).then(
      () => notify("링크를 복사했어요. 친구에게 붙여 넣어 보내 주세요"),
      () => notify(`복사하지 못했어요. 이 주소를 보내 주세요: ${share.url}`),
    );
  };
  const dday = ddayLabel(item.deadline, nowMs, item.deadlineTime);
  const nextCycle = nextCycleGuidance(item, nowMs);
  const preparedItem = state.prepared.find((prepared) => prepared.sid === item.id);
  const existingEntry = findLinkedEntry(state.entries, `sch:${item.id}`, catalog);
  const passes = evaluation.checks.filter((check) => check.tone === "pass" || check.tone === "info");

  return (
    <Dialog open={evaluation !== null} title={screenText(item.name)} onClose={onClose} wide>
      <div className="sch-head" style={{ marginBottom: 10 }}>
        <span className="tag">{item.kind}</span>
        {fitTag(evaluation, nowMs)}
        {dday ? (
          <span className={`tag ${dday === "마감 지남" ? "gray" : "warn"}`}>
            {dday}
            {item.deadlineTime && dday !== "마감 지남" ? ` · ${item.deadlineTime}` : ""}
          </span>
        ) : null}
        {nextCycle ? <span className="tag prep">{nextCycle.badge}</span> : null}
        {isSubmitted(preparedItem, item) ? <span className="tag ok">제출 완료</span> : null}
        {item.verifiedNotice ? <span className="tag ok">검수 공고</span> : null}
      </div>
      <p className="meta">
        <Units text={`${item.org} · ${periodText(item.period) || "기간 공고 확인"}`} />
      </p>
      {item.amount ? <Amount text={item.amount} /> : null}
      {item.desc ? <Sentences className="desc" text={item.desc} /> : null}
      {nextCycle ? (
        <div className="next-cycle-box" role="note">
          <strong>{nextCycle.badge} 안내</strong>
          <p>{nextCycle.summary}</p>
          <p className="meta small">미리 준비: {nextCycle.prepTip}</p>
          <p className="meta small">정확한 신청 기간은 원문 공지에서 확인해 주세요.</p>
        </div>
      ) : null}
      {item.id === "mj1" ? <MiraeType1Panel profile={state.profile} files={files} nowMs={nowMs} /> : null}
      {item.id === "mj2" ? <MiraeType2Panel profile={state.profile} nowMs={nowMs} /> : null}
      <PublicMatches
        scholarshipId={item.id}
        onCalendar={(draft) => onCalendar(draft)}
        onExplain={(pub) => {
          onClose();
          onExplainPublic(pub);
        }}
      />

      {evaluation.gaps.length > 0 ? (
        <div style={{ marginTop: 14 }}>
          <h3 style={{ fontSize: 16, marginBottom: 6 }}>확인·보완할 점</h3>
          <CheckList checks={evaluation.gaps} onFill={() => window.history.replaceState(window.history.state, "", `${window.location.pathname}?open=${item.id}`)} />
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

      {item.eligibilityLines && item.eligibilityLines.length > 0 ? (
        <div style={{ marginTop: 14 }}>
          <h3 style={{ fontSize: 16, marginBottom: 6 }}>공고 자격 요약</h3>
          <ul className="checks-list">
            {item.eligibilityLines.map((line) => (
              <li key={line}>
                <span className="info">
                  <Shape kind="c" />
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {item.howToApply ? (
        <p className="meta small" style={{ marginTop: 10 }}>
          <b>신청 방법:</b> {item.howToApply}
        </p>
      ) : null}

      <div className="row actions" style={{ marginTop: 16 }}>
        <button
          type="button"
          className="btn sm primary"
          onClick={() => onCalendar(existingEntry ? entryToDraft(existingEntry) : entryDraftFor(item))}
        >
          {calendarLabel(existingEntry !== null, dday)}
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
              if (addPrepared(item)) notify(`${withObject(item.name)} 준비함에 담았어요`);
            }}
          >
            준비함에 담기
          </button>
        )}
        {item.sourceUrl ? (
          <ExternalLink href={item.sourceUrl} className="btn sm" label={`${item.sourceLabel} ${sourceLinkText(item.sourceUrl, "공고 원문 보기")} (새 탭)`}>
            {sourceLinkText(item.sourceUrl, "공고 원문 보기")}
          </ExternalLink>
        ) : (
          <span className="meta small">{item.sourceLabel}</span>
        )}
        {link ? (
          <button type="button" className="btn sm" onClick={() => void sendLink(link)}>
            친구에게 보내기
          </button>
        ) : null}
        {/* 유형Ⅱ는 등급마다 한 번씩 받으므로 통째로 "받았어요" 하지 않고, 위에서 받은 등급을 고른다 */}
        {item.id === "mj2" ? null : (
        <button
          type="button"
          className="btn sm"
          onClick={() => {
            setReceived(item, true);
            notify(`${withObject(item.name)} 받은 장학금으로 옮겼어요. 목록 위 "이미 받은 장학금"에서 되돌릴 수 있어요.`);
            onClose();
          }}
        >
          이미 받았어요
        </button>
        )}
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
      <ScholarshipExplainSection evaluation={evaluation} onCloseDialog={onClose} />

      <div className="modal-actions">
        {!item.custom ? (
          <button
            type="button"
            className="btn sm"
            onClick={() => {
              const isDbSchedule = item.id.startsWith("sched_");
              onReport({
                kind: "error_report",
                scheduleId: isDbSchedule ? item.id.slice(6) : null,
                catalogKey: isDbSchedule ? null : item.id,
                targetTitle: item.name,
                initialUrl: item.sourceUrl ?? null,
              });
            }}
          >
            정보 오류 신고
          </button>
        ) : null}
        <span className="grow" />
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
    notify(`${withObject(name)} 추가했어요`);
    onClose();
  };

  return (
    <Dialog open={open} title="장학금 직접 추가" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="meta" style={{ marginBottom: 14 }}>
          학과·동문회·지역 장학금처럼 목록에 없는 공고를 넣어 두면 같은 기준으로 판단하고 준비함에 담을 수 있어요.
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
  const gone = new Set(items.flatMap((item) => (item.exclusiveWith ?? []).map(({ id }) => id)));
  const alsoHidden = catalog.filter((item) => gone.has(item.id) && !items.includes(item));
  return (
    <details className="card recv-summary">
      <summary>
        이미 받은 장학금 {items.length}개는 빼고 보여 드려요
      </summary>
      <ul className="recv-list">
        {items.map((item) => (
          <li key={item.id}>
            <span>
              {screenText(item.name)}
              <span className="meta small"> · {item.org}</span>
            </span>
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                setReceived(item, false);
                notify(`${withObject(item.name)} 다시 추천에 넣었어요`);
              }}
            >
              되돌리기
            </button>
          </li>
        ))}
      </ul>
      {alsoHidden.length > 0 ? (
        <p className="meta small" style={{ marginTop: 8 }}>
          함께 받을 수 없는 {alsoHidden.map((item) => screenText(item.name)).join(", ")}도 뺐어요.
        </p>
      ) : null}
      <NavLink href="/info?tab=received" className="btn sm" style={{ marginTop: 10 }}>
        내 정보에서 고치기
      </NavLink>
    </details>
  );
}

export function RecommendView() {
  const { ready, state, catalog, files, notify, isDemoPreset } = useManager();
  const { scheduleSource } = useAppStore();
  const width = useViewportWidth();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<KindFilter>("전체");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("eligible");
  const [adding, setAdding] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [entryDraft, setEntryDraft] = useState<EntryDraft | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportDialogTarget | null>(null);
  const [explainPublic, setExplainPublic] = useState<PublicScholarship | null>(null);
  const [aiFirst, setAiFirst] = useState(false);

  // 저장된 정보를 불러오기 전에도 처음 온 사람의 화면을 그대로 그린다(정적 HTML과 첫 그림이 같아 화면이 밀리지 않는다).
  // 불러오기 전에는 누르지 못하게만 막는다.
  const missing = missingFields(state.profile);
  const firstBlank = missing[0] ? fieldFor(`${missing[0]} 입력`) : null;
  const nowMs = Date.now();
  const evaluations = analyze(withoutReceived(catalog, state.received, nowMs), state.profile, nowMs);
  const summary = summarize(evaluations, nowMs);
  const report = buildReport(evaluations, state.profile, files, nowMs);
  const urgent = urgentDeadlines({
    evaluations,
    prepared: state.prepared,
    entries: state.entries,
    nowMs,
    catalog,
  });
  // id로 들고 있어야 상세 창 안에서 자격증을 더했을 때 판정도 같이 바뀐다
  // 이미 받았다고 표시한 장학금은 목록에서 빠지지만, 링크로 왔으면 받는 법을 볼 수 있게 창은 연다
  const received = detailId ? catalog.find((item) => item.id === detailId) : undefined;
  const detailEval =
    evaluations.find((evaluation) => evaluation.scholarship.id === detailId) ?? (received ? evaluateScholarship(received, state.profile) : null);

  // 다른 화면의 "미래잡끼 30만원 →" 같은 링크는 그 장학금의 상세 창을 바로 연다. 새로고침할 때 또 열리지 않게 주소에서 지운다
  const { open } = useLocalSearchParams<{ open?: string }>();
  useEffect(() => {
    if (!ready || !open) return;
    setDetailId(open);
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [ready, open]);

  // "내 대학생활"의 재단 장학금에서 왔으면 그 목록부터 보여 준다. 위의 목록이 다 그려진 뒤에 가야 자리가 맞는다
  const foundations = usePublicScholarships().status;
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || window.location.hash !== "#public" || !ready || scheduleSource === "loading" || foundations === "loading") return;
    arrived.current = true;
    document.getElementById("public")?.scrollIntoView({ block: "start" });
  }, [foundations, ready, scheduleSource]);

  // 친구가 보낸 링크의 장학금이 그사이 내려갔을 수 있다. 공고를 다 받기 전에는 아직 모른다
  const lost = ready && detailId !== null && !detailEval && scheduleSource !== "loading";
  useEffect(() => {
    if (!lost) return;
    setDetailId(null);
    notify("그 장학금은 지금 목록에 없어요");
  }, [lost, notify]);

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
      const hay = `${item.name} ${screenText(item.name)} ${item.org} ${item.desc} ${item.amount}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    const place = placeOf(evaluation, nowMs);
    // 조건은 맞는데 이번 신청만 끝난 것도 보여 준다. 숨기면 자격증을 넣은 학생에게 미래잡끼가 아예 안 보인다
    if (statusFilter === "eligible") return place !== "no" && (place !== "next" || evaluation.eligible);
    if (statusFilter === "preparable") return place === "next";
    if (statusFilter === "urgent") {
      const days = daysUntil(item.deadline, nowMs, item.deadlineTime);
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
    <div style={{ display: "contents" }} inert={!ready} aria-busy={!ready}>
      {missing.length > 0 ? (
        <div className="warnbar" role="note">
          아직 비어 있는 항목: {missing.join(", ")}. 지금 정보로 먼저 보여 드리고, 채우면 더 정확해져요.{" "}
          <NavLink href={firstBlank ? infoHref(firstBlank) : "/info"}>내 정보 채우기</NavLink>
        </div>
      ) : null}

      <div className="stats" role="list" aria-label="적합도별 장학금 수">
        {(["상", "중", "하", ...(summary.정보 > 0 ? (["정보"] as const) : []), "준비", "제외"] as const).map((key) => (
          <div key={key} role="listitem" className={`stat fit-${key}`}>
            <b>{summary[key]}</b>
            <span>
              {key === "제외" ? "조건 미달" : key === "준비" ? "준비하면 가능" : key === "정보" ? "내 정보 더 필요" : `적합도 ${key}`}
            </span>
          </div>
        ))}
      </div>

      {urgent.length > 0 ? (
        <section className="card urgent-hub" aria-labelledby="urgent-title">
          <h2 id="urgent-title">마감 임박 (7일 안) · {urgent.length}건</h2>
          <ul className="urgent-list">
            {urgent.map((item) => {
              const existingEntry = item.scholarship
                ? findLinkedEntry(state.entries, `sch:${item.scholarship.id}`, catalog)
                : item.entry ?? null;
              const matchedEval = item.scholarship
                ? evaluations.find((ev) => ev.scholarship.id === item.scholarship?.id) ?? null
                : null;
              return (
                <li key={item.key}>
                  <span className="tag no">{item.label}</span>
                  <span className="t">
                    <b>{screenText(item.title)}</b>
                    <span className="meta small">
                      {" "}
                      · {item.deadline}
                      {item.deadlineTime ? ` ${item.deadlineTime}` : ""}
                    </span>
                  </span>
                  <div className="row" style={{ gap: 6 }}>
                    {matchedEval ? (
                      <button type="button" className="btn sm" onClick={() => setDetailId(matchedEval.scholarship.id)}>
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
          {screenText(`한눈에 보기 · 추천 ${report.picks.length}건 · 부족\u00a0서류\u00a0${report.missingDocs.length}건`)}
        </summary>
        <p className="card-sub" style={{ marginTop: 8 }}>
          입력한 조건과 서류함을 하나씩 맞춰 본 결과예요. 최종 자격은 공고에서 확인하세요.
        </p>
        <div className="report-grid">
          <div>
            <h3>먼저 볼 장학금</h3>
            {report.picks.length > 0 ? (
              <ul>
                {report.picks.map((pick) => (
                  <li key={pick.scholarship.id}>
                    {screenText(pick.scholarship.name)} · {pick.fit}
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
        <button
          type="button"
          className="btn sm"
          onClick={() => setReportTarget({ kind: "missing_notice" })}
        >
          빠진 공고 제보
        </button>
        <button type="button" className="btn sm" onClick={() => setAdding(true)}>
          장학금 직접 추가
        </button>
      </div>

      <PublicJump profile={state.profile} nowMs={nowMs} />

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
            { key: "urgent", label: "마감 임박 (7일 안)" },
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
        PLACE_SECTIONS.map(({ place, title, note }) => {
          const items = visible.filter((evaluation) => placeOf(evaluation, nowMs) === place);
          if (items.length === 0) return null;
          return (
            <Fragment key={place}>
              <div className="sch-group">
                <h2>
                  {title} <span>{items.length}</span>
                </h2>
                <p className="meta">{screenText(note)}</p>
              </div>
              {items.map((evaluation) => (
                <ScholarshipCard
                  key={evaluation.scholarship.id}
                  evaluation={evaluation}
                  nowMs={nowMs}
                  onDetail={(evaluation) => {
                    setAiFirst(false);
                    setDetailId(evaluation.scholarship.id);
                  }}
                  onExplain={(evaluation) => {
                    setAiFirst(true);
                    setDetailId(evaluation.scholarship.id);
                  }}
                  onCalendar={setEntryDraft}
                />
              ))}
            </Fragment>
          );
        })
      )}

      <section id="public" aria-label="한국장학재단 공고" style={{ marginTop: 28, scrollMarginTop: 16 }}>
        <PublicScholarshipsCard
          compact={width < layout.compactBreakpoint}
          existingRefs={existingRefs}
          onAddToCalendar={(item) => {
            const draft = publicToEntryDraft(item);
            const existing = findLinkedEntry(state.entries, draft.ref, catalog);
            setEntryDraft(existing ? entryToDraft(existing) : draft);
          }}
          // 데모에는 받아 둔 결과가 없어 눌러도 로그인 안내만 나온다. 검수 공고의 상세 보기에서 AI 설명을 볼 수 있다
          {...(isDemoPreset ? {} : { onExplain: setExplainPublic })}
        />
      </section>

      <div style={{ marginTop: 28 }}>
        <YouthPoliciesSection
          ready={ready}
          profile={state.profile}
          existingRefs={existingRefs}
          onAddToCalendar={(policy, today) => {
            const draft = youthPolicyToEntryDraft(policy, today);
            const existing = findLinkedEntry(state.entries, draft.ref, catalog);
            setEntryDraft(existing ? entryToDraft(existing) : draft);
          }}
        />
      </div>

      <ScholarshipDetailDialog
        evaluation={detailEval}
        aiFirst={aiFirst}
        files={files}
        nowMs={nowMs}
        onClose={() => setDetailId(null)}
        onCalendar={setEntryDraft}
        onReport={(next) => {
          setDetailId(null);
          setReportTarget(next);
        }}
        onExplainPublic={setExplainPublic}
      />
      <Dialog
        open={explainPublic !== null}
        title={explainPublic ? kosafTitle(explainPublic) : "공고 AI 쉽게 보기"}
        onClose={() => setExplainPublic(null)}
        wide
      >
        {explainPublic ? (
          <div>
            <p className="meta">
              {explainPublic.org ?? "운영 기관 확인"} · 모집{" "}
              {(explainPublic.start ?? "미정").replaceAll("-", ".")} ~{" "}
              {explainPublic.end.replaceAll("-", ".")}
            </p>
            {explainPublic.support ? <Amount text={explainPublic.support} /> : null}
            {explainPublic.income ? (
              <p className="meta small">소득 기준: {explainPublic.income}</p>
            ) : null}
            {explainPublic.grade ? (
              <p className="meta small">성적 기준: {explainPublic.grade}</p>
            ) : null}
            <AiExplainPanel
              cacheKey={`pub:${explainPublic.name}|${explainPublic.org ?? ""}|${explainPublic.end}`}
              payload={buildExplainRequestFromPublic(explainPublic, state.profile)}
              noticeOnlyPayload={buildExplainRequestFromPublic(explainPublic)}
              onCloseDialog={() => setExplainPublic(null)}
            />
            <div className="modal-actions">
              {explainPublic.link ? (
                <ExternalLink
                  href={explainPublic.link}
                  className="btn sm"
                  label={`${explainPublic.name} 홈페이지 (새 탭)`}
                >
                  홈페이지 열기
                </ExternalLink>
              ) : null}
              <span className="grow" />
              <button type="button" className="btn" onClick={() => setExplainPublic(null)}>
                닫기
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>
      <ReportDialog
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onSubmitted={(msg) => notify(msg)}
      />
      <CustomScholarshipDialog open={adding} onClose={() => setAdding(false)} />
      <EntryDialog draft={entryDraft} onClose={() => setEntryDraft(null)} />
    </div>
  );
}
