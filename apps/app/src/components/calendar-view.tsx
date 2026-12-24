import { useRouter, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { PublicScholarshipsCard } from "@/components/public-scholarships-card";
import { EntryDialog, entryToDraft, type EntryDraft } from "@/components/site/entry-dialog";
import { MonthCalendar } from "@/components/site/month-calendar";
import {
  DEMO_NOW_ISO,
  formatKstPeriod,
  KIND_LABELS,
  requestNoticeExtraction,
  SAMPLE_NOTICE_PRESETS,
  sortSchedules,
  type CalendarScheduleItem,
  type ScheduleKind,
} from "@/lib/calendar-engine";
import { publicToEntryDraft } from "@/lib/calendar-mine";
import { fixedEvents, monthDay, scheduleVerdict, type ScheduleVerdict } from "@/lib/campus";
import {
  adminFailureMessage,
  approveServerDraft,
  fetchServerDrafts,
  lastCheckedDay,
  parseScheduleRow,
  rejectServerDraft,
  updateServerDraft,
} from "@/lib/live-data";
import {
  activeEntries,
  analyze,
  daysUntil,
  entryDraftFor,
  findEntryByRef,
  scheduleToScholarship,
  withoutReceived,
} from "@/lib/manager-engine";
import { kstDay, kstTime, type CalendarEvent } from "@/lib/month-grid";
import { openExternalUrl } from "@/lib/open-external-url";
import { withObject } from "@/lib/particle";
import { screenText } from "@/lib/sentences";
import { getSupabase } from "@/lib/supabase";
import { AI_CHECK_LOW, percent, type AiCheck } from "@kgu/shared/ai-check";
import { useAppStore } from "@/state/app-store";
import { useManager } from "@/state/manager-store";
import { colors, radii, spacing, touchTarget } from "@/theme/tokens";

export type ViewMode = "student" | "admin";

type CalendarViewProps = {
  compact: boolean;
  /** 학생 캘린더(/calendar) 또는 관리자 검수(/admin, 관리자 목록에 있는 사람만) */
  mode: ViewMode;
};
type FilterKey = "all" | "matched" | ScheduleKind;

const FILTERS: readonly { key: FilterKey; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "matched", label: "내 조건 맞춤" },
  { key: "national_scholarship", label: "국가장학금" },
  { key: "scholarship", label: "학교·재단 장학" },
  { key: "extracurricular", label: "비교과·KGU+" },
  { key: "tax", label: "근로장려금" },
];

/** 달력에 올릴 일정. 날짜가 없는 일정(매년 반복 안내 등)은 목록에만 나온다. */
function toCalendarEvent(item: CalendarScheduleItem): CalendarEvent {
  return {
    id: item.id,
    title: item.title,
    label: KIND_LABELS[item.kind],
    start: kstDay(item.startsAt),
    end: kstDay(item.endsAt),
    endTime: kstTime(item.endsAt),
    href: item.sourceUrl || null,
  };
}

/** 판정형 AI(Jev)가 초안을 공고문과 다시 대조한 결과. 원문과 다를 수 있는 값은 빨갛게 보여 준다. */
function AiCheckBox({ check }: { readonly check: AiCheck }) {
  return (
    <View style={[styles.aiCheckBox, check.flagged && styles.aiCheckFlagged]}>
      <Text style={[styles.detailLabel, check.flagged && styles.aiCheckFlagText]}>
        {check.flagged ? "판정 AI: 원문과 다를 수 있어요 · 먼저 확인하세요" : "판정 AI: 원문과 맞아 보여요"}
      </Text>
      <Text style={styles.metaSmall}>
        {[
          check.notice !== null ? `장학 공고일 확률 ${percent(check.notice)}` : null,
          check.scope ? `${check.scope.choice} (${percent(check.scope.confidence)})` : null,
          check.category ? `${check.category.choice} (${percent(check.category.confidence)})` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      {check.facts.map((fact) => {
        const low = fact.yes < AI_CHECK_LOW;
        return (
          <Text key={fact.key} style={[styles.aiCheckFact, low && styles.aiCheckFlagText]}>
            {low ? "✕" : "✓"} {fact.label}: {fact.claim} · 원문에 있을 확률 {percent(fact.yes)}
          </Text>
        );
      })}
      <Text style={styles.metaSmall}>
        {check.model} · Jev가 답한 확률이라 틀릴 수 있어요. 최종 판단은 원문 대조로 해요.
      </Text>
    </View>
  );
}

export function CalendarView({ compact, mode }: CalendarViewProps) {
  const router = useRouter();
  const {
    profile,
    scheduleSource,
    schedules,
    drafts,
    serverDraftIds,
    reloadSchedules,
    useDemoSchedules,
    addDraft,
    replaceServerDrafts,
    publishApproved,
    approveDraft,
    rejectDraft,
  } = useAppStore();
  const manager = useManager();

  const [filter, setFilter] = useState<FilterKey>("all");
  const [expandedId, setExpandedId] = useState<string | null>(
    schedules[0]?.id ?? null,
  );
  const [entryDraft, setEntryDraft] = useState<EntryDraft | null>(null);

  // 관리자 AI 추출 입력 상태
  const [noticeTitle, setNoticeTitle] = useState<string>(
    SAMPLE_NOTICE_PRESETS[0]?.title ?? "",
  );
  const [noticeUrl, setNoticeUrl] = useState<string>(
    SAMPLE_NOTICE_PRESETS[0]?.sourceUrl ?? "",
  );
  const [noticeText, setNoticeText] = useState<string>(
    SAMPLE_NOTICE_PRESETS[0]?.rawText ?? "",
  );
  const [extracting, setExtracting] = useState(false);
  // 비상용 수동 키(기본은 로그인한 Supabase JWT 자동 사용). 이 화면 메모리에만 둔다.
  const [adminToken, setAdminToken] = useState<string>("");
  const [showManualKey, setShowManualKey] = useState(false);
  const hasApiServer = Boolean(process.env.EXPO_PUBLIC_API_URL?.trim());
  const [extractNotice, setExtractNotice] = useState<string | null>(null);
  const [approvedBanner, setApprovedBanner] = useState<string | null>(null);
  // 서버에 승인을 보내는 동안 같은 버튼을 또 누르지 못하게 한다.
  const [approvingId, setApprovingId] = useState<string | null>(null);
  // 반려 사유(초안별). 서버 초안은 사유가 있어야 반려할 수 있다.
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  // 초안 인라인 수정 상태
  const [draftEdits, setDraftEdits] = useState<
    Record<string, { title: string; startsAt: string; endsAt: string; amount: string; summary: string }>
  >({});

  // 남은 날은 늘 실제 오늘로 센다. 내장 일정도 실제 날짜라서, 기준을 고정하면 다른 화면과 남은 날이 어긋난다.
  // 정적 HTML과 첫 그림만 같게 두려고 화면이 뜨기 전에는 고정 시각(DEMO_NOW_ISO)을 쓴다.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const nowIso = mounted ? new Date().toISOString() : DEMO_NOW_ISO;
  const nowMs = Date.parse(nowIso);
  // 장학금 목록·할 일과 같은 판정을 쓴다. 따로 판정하면 목록에서 제외된 공고에 "내 조건 일치"가 붙는다
  const evaluations = analyze(withoutReceived(manager.catalog, manager.state.received, nowMs), manager.state.profile, nowMs);
  const verdicts = new Map<string, ScheduleVerdict>(
    schedules.map((item) => [item.id, scheduleVerdict(item, manager.state.profile, evaluations, nowIso)]),
  );
  const evaluated = sortSchedules(schedules, profile, nowIso, (item) => {
    const { eligibility, reasons } = verdicts.get(item.id) ?? scheduleVerdict(item, manager.state.profile, evaluations, nowIso);
    return { eligibility, reasons };
  });
  // 공고가 하나도 없는 종류의 단추는 눌러도 빈 화면이라 보여 주지 않는다
  const filters = FILTERS.filter((f) => f.key === "all" || f.key === "matched" || schedules.some((item) => item.kind === f.key));
  const visibleItems = evaluated.filter(({ item, evaluation }) => {
    if (filter === "all") {
      return true;
    }
    if (filter === "matched") {
      return evaluation.eligibility !== "mismatch";
    }
    return item.kind === filter;
  });
  // 공고가 없는데 이것만 올리면 "다음 마감"이 틀린다. 공고를 받는 중이거나 못 받았을 때는 같이 비워 둔다
  const datesOnGrid =
    scheduleSource === "live" || scheduleSource === "demo"
      ? fixedEvents(manager.state.profile, evaluations).filter(
          (event) => filter === "all" || filter === "matched" || event.label === KIND_LABELS[filter],
        )
      : [];
  const checkedDay = lastCheckedDay(schedules);
  const existingRefs = new Set(
    activeEntries(manager.state.entries)
      .map((entry) => entry.ref)
      .filter((ref): ref is string => ref !== null),
  );
  const submittedSids = new Set(
    manager.state.prepared.filter((item) => item.status === "제출 완료").map((item) => item.sid),
  );
  const urgentSchedules = evaluated.filter(({ item, evaluation }) => {
    if (evaluation.eligibility === "mismatch") return false;
    if (submittedSids.has(verdicts.get(item.id)?.card?.id ?? "")) return false;
    const endDay = kstDay(item.endsAt);
    const days = daysUntil(endDay, nowMs);
    return days !== null && days >= 0 && days <= 7;
  });

  const profileSummaryParts: string[] = [];
  if (profile.grade !== null) {
    profileSummaryParts.push(`${profile.grade}학년`);
  }
  if (profile.semesterCount !== null) {
    profileSummaryParts.push(`${profile.semesterCount}학기`);
  }
  if (profile.field) {
    profileSummaryParts.push(profile.field);
  }
  if (profile.hasParttimeJob === true) {
    profileSummaryParts.push("아르바이트 중");
  }
  if (profile.incomeBand !== null) {
    profileSummaryParts.push(
      profile.incomeBand === 0
        ? "기초·차상위"
        : `소득 ${profile.incomeBand}구간`,
    );
  }

  const apiBase = process.env.EXPO_PUBLIC_API_URL?.trim();

  const resolveAdminToken = useCallback(async (): Promise<string> => {
    const manual = adminToken.trim();
    if (manual) return manual;
    const supabase = getSupabase();
    if (!supabase) return "";
    const session = (await supabase.auth.getSession().catch(() => null))?.data.session ?? null;
    return session?.access_token?.trim() ?? "";
  }, [adminToken]);

  const handleLoadDrafts = useCallback(async () => {
    setExtractNotice(null);
    const token = await resolveAdminToken();
    const result = await fetchServerDrafts(apiBase, token);
    if (!result.ok) {
      setExtractNotice(adminFailureMessage(result.reason));
      return;
    }
    replaceServerDrafts(result.value);
    setExtractNotice(
      result.value.length > 0
        ? `서버에 저장된 초안 ${result.value.length}건을 불러왔어요.`
        : "서버에 검수 대기 중인 초안이 없어요.",
    );
  }, [apiBase, replaceServerDrafts, resolveAdminToken]);

  useEffect(() => {
    if (mode !== "admin" || !hasApiServer) return;
    let cancelled = false;
    void resolveAdminToken().then((token) => {
      if (cancelled || !token) return;
      void fetchServerDrafts(apiBase, token).then((result) => {
        if (cancelled || !result.ok) return;
        replaceServerDrafts(result.value);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [mode, hasApiServer, apiBase, replaceServerDrafts, resolveAdminToken]);

  const handleExtract = async () => {
    if (!/^https?:\/\/[^\s]+$/i.test(noticeUrl.trim())) {
      setExtractNotice("공식 공지 원문 주소(https://...)를 먼저 입력해 주세요.");
      return;
    }
    if (noticeText.trim().length < 10) {
      setExtractNotice("공지 본문을 10자 이상 붙여 넣어 주세요.");
      return;
    }
    setExtracting(true);
    setExtractNotice(null);
    const token = await resolveAdminToken();
    const result = await requestNoticeExtraction(
      {
        title: noticeTitle,
        sourceUrl: noticeUrl,
        rawText: noticeText,
      },
      token,
    );
    // 서버가 저장한 초안 그대로를 보여 줘야 검수하는 내용과 공개될 내용이 같다.
    const serverDraft = result.stored
      ? parseScheduleRow(result.serverDraft, "draft")
      : null;
    addDraft(serverDraft ?? result.draft, { stored: result.stored });
    setExtracting(false);
    setExtractNotice(
      result.serverError === "unauthorized"
        ? "관리자 인증 정보가 없거나 맞지 않아 데모 추출 엔진으로 초안을 만들었어요. 서버에 저장되지 않아 공개할 수 없어요."
        : result.serverError === "forbidden"
          ? "관리자 권한이 없는 계정이에요. 서버에 저장되지 않아 공개할 수 없어요."
          : result.serverError === "not_configured"
            ? "서버에 관리자 인증이 설정되지 않아 데모 추출 엔진으로 초안을 만들었어요. 서버에 저장되지 않아 공개할 수 없어요."
            : result.engine === "duplicate"
              ? "같은 공고(주소·본문)로 만든 초안이 이미 있어 AI를 다시 부르지 않았어요. 아래 초안을 검수해 주세요."
              : result.engine === "gemini"
                ? "Gemini AI가 초안을 만들어 서버에 저장했어요. 아래에서 원문과 대조해 수정·승인해 주세요."
                : result.engine === "needs_review"
                  ? "AI 결과가 형식 검사를 통과하지 못했어요. 원문과 꼼꼼히 대조해 고쳐 쓸 초안이에요."
                  : result.stored
                    ? "Gemini를 쓰지 못해 규칙 기반으로 초안을 만들어 서버에 저장했어요. 원문과 대조해 주세요."
                    : "AI 초안을 생성했어요(데모 추출 엔진). 아래에서 원문과 대조해 승인해 주세요.",
    );
  };

  const getDraftEdit = (draft: CalendarScheduleItem) =>
    draftEdits[draft.id] ?? {
      title: draft.title,
      startsAt: draft.startsAt ?? "",
      endsAt: draft.endsAt ?? "",
      amount: draft.amount ?? "",
      summary: draft.summary,
    };

  const setDraftField = (
    draft: CalendarScheduleItem,
    key: "title" | "startsAt" | "endsAt" | "amount" | "summary",
    value: string,
  ) => {
    setDraftEdits((prev) => ({
      ...prev,
      [draft.id]: { ...getDraftEdit(draft), [key]: value },
    }));
  };

  const handleSaveDraftEdit = async (draft: CalendarScheduleItem) => {
    if (!serverDraftIds.has(draft.id)) {
      setExtractNotice("서버에 저장된 초안만 수정 저장할 수 있어요.");
      return;
    }
    const edit = getDraftEdit(draft);
    setApprovingId(draft.id);
    const token = await resolveAdminToken();
    const result = await updateServerDraft(apiBase, token, draft.id, {
      title: edit.title.trim(),
      startsAt: edit.startsAt.trim() || null,
      endsAt: edit.endsAt.trim() || null,
      amount: edit.amount.trim() || null,
      summary: edit.summary.trim(),
    });
    setApprovingId(null);
    if (!result.ok) {
      setExtractNotice(adminFailureMessage(result.reason));
      return;
    }
    addDraft(result.value, { stored: true });
    setExtractNotice(`"${result.value.title}" 초안 수정 내용을 저장했어요.`);
  };

  const showApproved = (itemId: string, message: string) => {
    setApprovedBanner(message);
    setFilter("all");
    setExpandedId(itemId);
  };

  const handleApprove = async (draft: CalendarScheduleItem) => {
    // 서버가 없는 데모 모드: 이 화면 안에서만 공개된 것처럼 보인다.
    if (!hasApiServer) {
      approveDraft(draft.id);
      showApproved(draft.id, `"${draft.title}" 일정이 학생 캘린더에 공개되었어요.`);
      return;
    }
    if (!serverDraftIds.has(draft.id)) {
      setExtractNotice(
        "서버에 저장되지 않은 초안은 공개할 수 없어요. 관리자 계정으로 로그인하거나 다시 추출해 주세요.",
      );
      return;
    }
    setApprovingId(draft.id);
    const token = await resolveAdminToken();
    const result = await approveServerDraft(apiBase, token, draft.id);
    setApprovingId(null);
    if (!result.ok) {
      setExtractNotice(adminFailureMessage(result.reason));
      return;
    }
    publishApproved(result.value);
    showApproved(
      result.value.id,
      `"${result.value.title}" 일정이 DB에 저장되고 학생 캘린더에 공개되었어요.`,
    );
  };

  const handleReject = async (draft: CalendarScheduleItem) => {
    if (!serverDraftIds.has(draft.id)) {
      rejectDraft(draft.id);
      return;
    }
    const reason = rejectReasons[draft.id]?.trim() ?? "";
    if (!reason) {
      setExtractNotice("반려 사유를 먼저 적어 주세요. 사유는 DB에 같이 남아요.");
      return;
    }
    setApprovingId(draft.id);
    const token = await resolveAdminToken();
    const result = await rejectServerDraft(apiBase, token, draft.id, reason);
    setApprovingId(null);
    if (!result.ok) {
      setExtractNotice(adminFailureMessage(result.reason));
      return;
    }
    rejectDraft(draft.id);
    setExtractNotice(`"${draft.title}" 초안을 반려했어요. 학생에게는 보이지 않아요.`);
  };

  return (
    <View style={styles.container}>
      {approvedBanner ? (
        <View style={styles.bannerCard}>
          <Text style={[styles.bannerText, compact && styles.bannerTextCompact]}>
            {approvedBanner}
          </Text>
          <Pressable
            role="link"
            onPress={() => router.push("/calendar" as Href)}
            style={styles.bannerClose}
          >
            <Text style={styles.bannerCloseText}>캘린더에서 보기</Text>
          </Pressable>
          <Pressable
            role="button"
            onPress={() => setApprovedBanner(null)}
            style={styles.bannerClose}
          >
            <Text style={styles.bannerCloseText}>닫기</Text>
          </Pressable>
        </View>
      ) : null}

      {mode === "student" ? (
        <View style={styles.sectionStack}>
          {/* 프로필 요약 바 */}
          <View style={styles.profileBar}>
            <View style={styles.profileBarCopy}>
              <Text style={styles.profileBarLabel}>맞춤 정렬 기준</Text>
              <Text style={styles.profileBarValue}>
                {profileSummaryParts.length > 0
                  ? screenText(profileSummaryParts.join(" · "))
                  : "조건 미설정 (전체 일정 표시)"}
              </Text>
            </View>
            <Pressable
              role="button"
              onPress={() => router.push("/info" as Href)}
              style={styles.profileEditButton}
            >
              <Text style={styles.profileEditText}>내 조건 바꾸기</Text>
            </Pressable>
          </View>

          {/* 필터 칩 */}
          <View style={styles.filterRow}>
            {filters.map((f) => {
              const active = filter === f.key;
              return (
                <Pressable
                  key={f.key}
                  role="button"
                  aria-pressed={active}
                  onPress={() => setFilter(f.key)}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      active && styles.filterChipTextActive,
                    ]}
                  >
                    {f.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {scheduleSource === "error" ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorTitle}>일정을 불러오지 못했어요.</Text>
              <Text style={styles.detailSummary}>
                인터넷 연결을 확인하고 다시 불러오거나, 예시 일정을 열어 볼 수 있어요.
              </Text>
              <View style={styles.cardActions}>
                <Pressable role="button" onPress={reloadSchedules} style={styles.primaryAction}>
                  <Text style={styles.primaryActionText}>다시 불러오기</Text>
                </Pressable>
                <Pressable role="button" onPress={useDemoSchedules} style={styles.secondaryAction}>
                  <Text style={styles.secondaryActionText}>예시 일정으로 보기</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Text style={styles.metaSmall}>
              {scheduleSource === "live"
                ? `사람이 ${checkedDay ? `${monthDay(checkedDay)}까지 ` : ""}확인한 일정이에요. 모든 일정에 공식 원문 링크가 있어요.`
                : scheduleSource === "loading"
                  ? "일정을 불러오는 중이에요..."
                  : "예시 일정을 보여 드리고 있어요. 실제 공고는 원문 링크에서 꼭 확인해 주세요."}
            </Text>
          )}

          {urgentSchedules.length > 0 ? (
            <View style={styles.urgentStrip}>
              <Text style={styles.urgentStripTitle}>
                마감 임박 (7일 안) · {urgentSchedules.length}건
              </Text>
              <Text style={styles.urgentStripText}>
                {urgentSchedules
                  .slice(0, 3)
                  .map(({ item, evaluation }) => `${screenText(item.title)}${evaluation.dDayLabel ? ` (${evaluation.dDayLabel})` : ""}`)
                  .join(" · ")}
              </Text>
            </View>
          ) : null}

          {/* 달력: 날짜를 누르면 그날 시작하거나 마감하는 일정 (위 필터를 따른다) */}
          <MonthCalendar events={[...visibleItems.map(({ item }) => toCalendarEvent(item)), ...datesOnGrid]} />

          {/* 검수 완료 일정 목록 */}
          <View style={styles.scheduleList}>
            {scheduleSource !== "loading" && scheduleSource !== "error" && visibleItems.length === 0 ? (
              <View style={styles.emptyDraftBox}>
                <Text style={styles.detailSummary}>
                  {filter === "all"
                    ? "아직 검수 완료된 일정이 없어요."
                    : "이 조건에 맞는 검수 완료 일정이 없어요."}
                </Text>
                <View style={styles.cardActions}>
                  <Pressable role="button" onPress={() => setFilter("all")} style={styles.secondaryAction}>
                    <Text style={styles.secondaryActionText}>전체 일정 보기</Text>
                  </Pressable>
                  <Pressable
                    role="button"
                    onPress={() => router.push("/info" as Href)}
                    style={styles.primaryAction}
                  >
                    <Text style={styles.primaryActionText}>내 조건 바꾸기</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
            {visibleItems.map(({ item, evaluation }) => {
              const isExpanded = expandedId === item.id;
              const matchLabel =
                evaluation.eligibility === "match"
                  ? "내 조건 일치"
                  : evaluation.eligibility === "check"
                    ? "조건 확인 필요"
                    : "대상 조건 다름";
              // 장학금 목록의 그 카드로 담고 넣는다. 캘린더만의 id를 쓰면 준비함에서 찾지 못하고, 캘린더에는 두 번 들어간다
              const card = verdicts.get(item.id)?.card ?? null;
              const oldRef = `sched:${item.id}`.slice(0, 86);
              const existingEntry =
                findEntryByRef(manager.state.entries, card ? `sch:${card.id}` : oldRef) ?? findEntryByRef(manager.state.entries, oldRef);
              const inPrepared = card !== null && manager.state.prepared.some((p) => p.sid === card.id);

              return (
                <View
                  key={item.id}
                  style={[
                    styles.scheduleCard,
                    compact && styles.scheduleCardCompact,
                  ]}
                >
                  <View style={styles.tagRow}>
                    <View
                      style={[
                        styles.phasePill,
                        evaluation.phase === "open"
                          ? styles.phaseOpen
                          : evaluation.phase === "closed"
                            ? styles.phaseClosed
                            : styles.phaseUpcoming,
                      ]}
                    >
                      <Text
                        style={[
                          styles.phasePillText,
                          evaluation.phase === "open" && styles.phaseOpenText,
                        ]}
                      >
                        {evaluation.phaseLabel}
                        {evaluation.dDayLabel && evaluation.phase !== "closed"
                          ? ` · ${evaluation.dDayLabel}`
                          : ""}
                      </Text>
                    </View>

                    <View style={styles.kindPill}>
                      <Text style={styles.kindPillText}>
                        {KIND_LABELS[item.kind]}
                      </Text>
                    </View>

                    <View style={styles.matchPill}>
                      <Text style={styles.matchPillText}>{matchLabel}</Text>
                    </View>
                  </View>

                  <Text
                    role="heading"
                    aria-level={2}
                    style={styles.scheduleTitle}
                  >
                    {screenText(item.title)}
                  </Text>

                  <Text style={styles.schedulePeriod}>
                    기간:{" "}
                    {formatKstPeriod(
                      item.startsAt,
                      item.endsAt,
                      item.recurringLabel,
                    )}
                  </Text>

                  {item.amount ? (
                    <Text style={styles.scheduleAmount}>
                      지원: {item.amount}
                    </Text>
                  ) : null}

                  <Text style={styles.reasonText}>
                    {evaluation.eligibility === "match" ? "맞는 조건" : evaluation.eligibility === "check" ? "확인할 것" : "안 맞는 조건"}:{" "}
                    {screenText(evaluation.reasons.join(" · "))}
                  </Text>

                  {isExpanded ? (
                    <View style={styles.detailBox}>
                      <Text style={styles.detailLabel}>쉬운 말 설명</Text>
                      <Text style={styles.detailSummary}>{item.summary}</Text>
                    </View>
                  ) : null}

                  <View style={styles.cardActions}>
                    <Pressable
                      role="button"
                      onPress={() => {
                        if (existingEntry) {
                          setEntryDraft(entryToDraft(existingEntry));
                          return;
                        }
                        setEntryDraft(card ? entryDraftFor(card, nowMs) : { ...entryDraftFor(scheduleToScholarship(item), nowMs), ref: oldRef });
                      }}
                      style={[styles.secondaryAction, compact && styles.actionCompact]}
                    >
                      <Text style={styles.secondaryActionText}>
                        {existingEntry ? "캘린더에서 수정" : "내 캘린더에 넣기"}
                      </Text>
                    </Pressable>

                    {card ? (
                      <Pressable
                        role="button"
                        onPress={() => {
                          if (inPrepared) {
                            router.push("/prepare" as Href);
                            return;
                          }
                          if (manager.addPrepared(card)) {
                            manager.notify(`${withObject(card.name)} 준비함에 담았어요`);
                          }
                        }}
                        style={[styles.secondaryAction, compact && styles.actionCompact]}
                      >
                        <Text style={styles.secondaryActionText}>
                          {inPrepared ? "준비함에 있어요" : "준비함에 담기"}
                        </Text>
                      </Pressable>
                    ) : null}

                    <Pressable
                      role="button"
                      onPress={() =>
                        setExpandedId(isExpanded ? null : item.id)
                      }
                      style={[styles.secondaryAction, compact && styles.actionCompact]}
                    >
                      <Text style={styles.secondaryActionText}>
                        {isExpanded ? "설명 접기" : "쉬운 설명 보기"}
                      </Text>
                    </Pressable>

                    <Pressable
                      role="link"
                      onPress={() => void openExternalUrl(item.sourceUrl)}
                      style={[styles.primaryAction, compact && styles.actionCompact]}
                    >
                      <Text style={styles.primaryActionText}>
                        공식 공지 원문 열기
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>

          {/* 한국장학재단 공공데이터: 조건 판정이 안 되는 참고 자료라 검수 완료 일정과 따로 둔다 */}
          <PublicScholarshipsCard
            compact={compact}
            existingRefs={existingRefs}
            onAddToCalendar={(pubItem) => {
              const draft = publicToEntryDraft(pubItem);
              const existing = findEntryByRef(manager.state.entries, draft.ref);
              setEntryDraft(existing ? entryToDraft(existing) : draft);
            }}
          />
          <EntryDialog draft={entryDraft} onClose={() => setEntryDraft(null)} />
        </View>
      ) : (
        /* 관리자 · AI 공지 검수 화면 */
        <View style={styles.sectionStack}>
          <View style={[styles.adminCard, compact && styles.scheduleCardCompact]}>
            <Text role="heading" aria-level={2} style={styles.scheduleTitle}>
              AI 공지 초안 추출 · 원문 대조 검수
            </Text>
            <Text style={styles.detailSummary}>
              경기대 공지처럼 자동 수집이 막힌 공지나 학생 제보 본문을 넣으면
              AI가 10초 만에 구조화 초안을 만들어요. 사람이 원문과 비교해
              승인해야만 학생 캘린더에 공개돼요.
            </Text>

            <View style={styles.presetRow}>
              {SAMPLE_NOTICE_PRESETS.map((preset) => (
                <Pressable
                  key={preset.id}
                  role="button"
                  onPress={() => {
                    setNoticeTitle(preset.title);
                    setNoticeUrl(preset.sourceUrl);
                    setNoticeText(preset.rawText);
                    setExtractNotice(null);
                  }}
                  style={styles.presetButton}
                >
                  <Text style={styles.presetButtonText}>{preset.label}</Text>
                </Pressable>
              ))}
            </View>

            {hasApiServer ? (
              <View style={styles.inputGroup}>
                <Text style={styles.metaSmall}>
                  로그인한 관리자 계정 세션(Supabase JWT)으로 자동 인증해요.
                </Text>
                <View style={styles.cardActions}>
                  <Pressable
                    role="button"
                    onPress={() => void handleLoadDrafts()}
                    style={styles.secondaryAction}
                  >
                    <Text style={styles.secondaryActionText}>
                      서버에 저장된 초안 불러오기
                    </Text>
                  </Pressable>
                  <Pressable
                    role="button"
                    onPress={() => setShowManualKey((prev) => !prev)}
                    style={styles.secondaryAction}
                  >
                    <Text style={styles.secondaryActionText}>
                      {showManualKey ? "비상용 키 닫기" : "비상용 키 입력"}
                    </Text>
                  </Pressable>
                </View>
                {showManualKey ? (
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>비상용 관리자 키 (서버 추출용)</Text>
                    <TextInput
                      value={adminToken}
                      onChangeText={setAdminToken}
                      placeholder="서버에 설정한 관리자 키"
                      placeholderTextColor={colors.muted}
                      style={styles.input}
                      secureTextEntry
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  </View>
                ) : null}
              </View>
            ) : null}

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>공지 제목 (선택)</Text>
              <TextInput
                value={noticeTitle}
                onChangeText={setNoticeTitle}
                placeholder="비워 두면 공지 첫 줄에서 추출해요"
                placeholderTextColor={colors.muted}
                style={styles.input}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>공식 공지 원문 링크 (필수)</Text>
              <TextInput
                value={noticeUrl}
                onChangeText={setNoticeUrl}
                placeholder="https://www.kyonggi.ac.kr/..."
                placeholderTextColor={colors.muted}
                style={styles.input}
                autoCapitalize="none"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>공지 원문 텍스트</Text>
              <TextInput
                value={noticeText}
                onChangeText={setNoticeText}
                multiline
                numberOfLines={5}
                placeholder="공지 본문을 붙여 넣으세요"
                placeholderTextColor={colors.muted}
                style={[styles.input, styles.textArea]}
              />
            </View>

            {extractNotice ? (
              <Text style={styles.extractNoticeText}>{extractNotice}</Text>
            ) : null}

            <Pressable
              role="button"
              disabled={extracting}
              onPress={() => void handleExtract()}
              style={({ pressed }) => [
                styles.primaryAction,
                pressed && styles.primaryActionPressed,
              ]}
            >
              <Text style={styles.primaryActionText}>
                {extracting ? "AI가 초안을 만드는 중..." : "AI로 초안 추출하기"}
              </Text>
            </Pressable>
          </View>

          {/* 검수 대기 초안 카드 목록 (원문 vs AI 초안 나란히 비교) */}
          {drafts.length > 0 ? (
            <View style={styles.scheduleList}>
              {drafts.map((draft) => (
                <View
                  key={draft.id}
                  style={[
                    styles.scheduleCard,
                    compact && styles.scheduleCardCompact,
                  ]}
                >
                  <View style={styles.tagRow}>
                    <View style={styles.phaseUpcoming}>
                      <Text style={styles.phasePillText}>
                        검수 대기 (draft · 학생 비공개)
                        {serverDraftIds.has(draft.id)
                          ? " · 서버에 저장됨"
                          : hasApiServer
                            ? " · 이 화면에만 있음"
                            : ""}
                      </Text>
                    </View>
                    <View style={styles.kindPill}>
                      <Text style={styles.kindPillText}>
                        {KIND_LABELS[draft.kind]}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.scheduleTitle}>{draft.title}</Text>

                  <View
                    style={[
                      styles.compareGrid,
                      compact && styles.compareGridCompact,
                    ]}
                  >
                    <View style={styles.compareBox}>
                      <Text style={styles.detailLabel}>공지 원문</Text>
                      <Text style={styles.metaSmall}>{draft.sourceUrl}</Text>
                      <Pressable
                        role="link"
                        onPress={() => void openExternalUrl(draft.sourceUrl)}
                        style={styles.secondaryAction}
                      >
                        <Text style={styles.secondaryActionText}>원문 열어 대조하기</Text>
                      </Pressable>
                    </View>

                    <View style={styles.compareBox}>
                      <Text style={styles.detailLabel}>AI 추출 초안</Text>
                      <Text style={styles.schedulePeriod}>
                        기간: {formatKstPeriod(draft.startsAt, draft.endsAt)}
                      </Text>
                      <Text style={styles.scheduleAmount}>
                        금액: {draft.amount ?? "원문 표기 없음 (추측 안 함)"}
                      </Text>
                      <Text style={styles.detailSummary}>{draft.summary}</Text>
                      {draft.confidenceNote ? (
                        <Text style={styles.metaSmall}>
                          {draft.confidenceNote}
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  {draft.aiCheck ? <AiCheckBox check={draft.aiCheck} /> : null}

                  {serverDraftIds.has(draft.id) ? (
                    <View style={styles.detailBox}>
                      <Text style={styles.detailLabel}>승인 전 초안 수정</Text>
                      <View style={styles.inputGroup}>
                        <Text style={styles.inputLabel}>제목</Text>
                        <TextInput
                          value={getDraftEdit(draft).title}
                          onChangeText={(value) => setDraftField(draft, "title", value)}
                          style={styles.input}
                        />
                      </View>
                      <View style={styles.inputGroup}>
                        <Text style={styles.inputLabel}>시작 시각 (ISO, 비우면 null)</Text>
                        <TextInput
                          value={getDraftEdit(draft).startsAt}
                          onChangeText={(value) => setDraftField(draft, "startsAt", value)}
                          placeholder="예: 2026-12-22T09:00:00+09:00"
                          placeholderTextColor={colors.muted}
                          style={styles.input}
                          autoCapitalize="none"
                        />
                      </View>
                      <View style={styles.inputGroup}>
                        <Text style={styles.inputLabel}>마감 시각 (ISO, 비우면 null)</Text>
                        <TextInput
                          value={getDraftEdit(draft).endsAt}
                          onChangeText={(value) => setDraftField(draft, "endsAt", value)}
                          placeholder="예: 2027-01-07T18:00:00+09:00"
                          placeholderTextColor={colors.muted}
                          style={styles.input}
                          autoCapitalize="none"
                        />
                      </View>
                      <View style={styles.inputGroup}>
                        <Text style={styles.inputLabel}>지원 금액</Text>
                        <TextInput
                          value={getDraftEdit(draft).amount}
                          onChangeText={(value) => setDraftField(draft, "amount", value)}
                          placeholder="원문 표기 없으면 비움"
                          placeholderTextColor={colors.muted}
                          style={styles.input}
                        />
                      </View>
                      <View style={styles.inputGroup}>
                        <Text style={styles.inputLabel}>쉬운 설명</Text>
                        <TextInput
                          value={getDraftEdit(draft).summary}
                          onChangeText={(value) => setDraftField(draft, "summary", value)}
                          multiline
                          numberOfLines={3}
                          style={[styles.input, styles.textArea]}
                        />
                      </View>
                      <Pressable
                        role="button"
                        disabled={approvingId !== null}
                        onPress={() => void handleSaveDraftEdit(draft)}
                        style={styles.secondaryAction}
                      >
                        <Text style={styles.secondaryActionText}>
                          {approvingId === draft.id ? "저장 중..." : "수정 저장"}
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {serverDraftIds.has(draft.id) ? (
                    <TextInput
                      value={rejectReasons[draft.id] ?? ""}
                      onChangeText={(value) =>
                        setRejectReasons((prev) => ({ ...prev, [draft.id]: value }))
                      }
                      placeholder="반려할 때 사유(필수) 예: 마감일이 원문과 달라요"
                      accessibilityLabel={`${draft.title} 반려 사유`}
                      maxLength={500}
                      style={styles.input}
                    />
                  ) : null}

                  <View style={styles.cardActions}>
                    <Pressable
                      role="button"
                      disabled={approvingId !== null}
                      onPress={() => void handleApprove(draft)}
                      style={styles.primaryAction}
                    >
                      <Text style={styles.primaryActionText}>
                        {approvingId === draft.id
                          ? "승인하는 중..."
                          : hasApiServer
                            ? "검수 승인 · DB에 저장하고 공개"
                            : "검수 승인 · 학생 캘린더에 공개"}
                      </Text>
                    </Pressable>

                    <Pressable
                      role="button"
                      disabled={approvingId !== null}
                      onPress={() => void handleReject(draft)}
                      style={styles.secondaryAction}
                    >
                      <Text style={styles.secondaryActionText}>
                        {serverDraftIds.has(draft.id)
                          ? "반려 · 사유 남기기"
                          : "초안 폐기"}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.emptyDraftBox}>
              <Text style={styles.detailSummary}>
                아직 검수 대기 중인 AI 초안이 없어요. 위에서 샘플 버튼을 누르고
                “AI로 초안 추출하기”를 실행해 보세요.
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: spacing.lg,
    gap: spacing.lg,
  },
  containerCompact: {
    marginTop: spacing.md,
    gap: spacing.lg,
  },
  bannerCard: {
    padding: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  bannerText: {
    flex: 1,
    minWidth: 0,
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
  bannerTextCompact: {
    flexBasis: "100%",
  },
  bannerClose: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
    justifyContent: "center",
  },
  bannerCloseText: {
    color: colors.primary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
  },
  sectionStack: {
    gap: spacing.lg,
  },
  profileBar: {
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  profileBarCompact: {
    flexDirection: "column",
    alignItems: "flex-start",
  },
  profileBarCopy: {
    gap: 2,
    minWidth: 0,
    flexShrink: 1,
    flexGrow: 1,
    flexBasis: 220,
  },
  profileBarCopyCompact: {
    width: "100%",
  },
  profileBarLabel: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "700",
  },
  profileBarValue: {
    color: colors.ink,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "800",
  },
  profileEditButton: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    backgroundColor: colors.primarySoft,
    justifyContent: "center",
    alignItems: "center",
  },
  profileEditButtonCompact: {
    alignSelf: "stretch",
  },
  profileEditText: {
    color: colors.primary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  filterChip: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    justifyContent: "center",
  },
  filterChipCompact: {
    paddingHorizontal: spacing.md,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipText: {
    color: colors.ink,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
  filterChipTextActive: {
    color: colors.inverse,
  },
  scheduleList: {
    gap: spacing.lg,
  },
  scheduleCard: {
    padding: spacing.xl,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    gap: spacing.sm,
  },
  scheduleCardCompact: {
    padding: spacing.lg,
    borderRadius: radii.lg,
  },
  tagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  phasePill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  phaseOpen: {
    backgroundColor: colors.primary,
  },
  phaseUpcoming: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  phaseClosed: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  },
  phasePillText: {
    color: colors.accentInk,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "800",
  },
  phaseOpenText: {
    color: colors.inverse,
  },
  kindPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.primarySoft,
  },
  kindPillText: {
    color: colors.primary,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "800",
  },
  matchPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.line,
  },
  matchPillText: {
    color: colors.inkSoft,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "700",
  },
  scheduleTitle: {
    marginTop: spacing.xs,
    color: colors.ink,
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  schedulePeriod: {
    color: colors.ink,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "700",
  },
  scheduleAmount: {
    color: colors.inkSoft,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
  },
  reasonText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
  },
  detailBox: {
    marginTop: spacing.sm,
    padding: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.line,
    gap: spacing.sm,
  },
  detailLabel: {
    color: colors.ink,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
  },
  detailSummary: {
    color: colors.inkSoft,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  cardActions: {
    marginTop: spacing.md,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  primaryAction: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  primaryActionPressed: {
    backgroundColor: colors.primaryPressed,
  },
  primaryActionText: {
    color: colors.inverse,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
  },
  secondaryAction: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    justifyContent: "center",
    alignItems: "center",
  },
  secondaryActionText: {
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
  actionCompact: {
    flexGrow: 1,
  },
  adminCard: {
    padding: spacing.xl,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    gap: spacing.md,
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  presetButton: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    justifyContent: "center",
  },
  presetButtonText: {
    color: colors.accentInk,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
  },
  inputGroup: {
    gap: spacing.xs,
  },
  inputLabel: {
    color: colors.ink,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
  },
  input: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    color: colors.ink,
    fontSize: 16,
    lineHeight: 22,
  },
  textArea: {
    minHeight: 120,
    textAlignVertical: "top",
  },
  extractNoticeText: {
    color: colors.primary,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
  compareGrid: {
    marginTop: spacing.sm,
    flexDirection: "row",
    gap: spacing.md,
  },
  compareGridCompact: {
    flexDirection: "column",
  },
  compareBox: {
    flex: 1,
    minWidth: 0,
    padding: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.line,
    gap: spacing.xs,
  },
  aiCheckBox: {
    padding: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.okSoft,
    borderWidth: 1,
    borderColor: colors.ok,
    gap: 4,
  },
  aiCheckFlagged: {
    backgroundColor: colors.noSoft,
    borderColor: colors.no,
    borderWidth: 2,
  },
  aiCheckFlagText: {
    color: colors.no,
  },
  aiCheckFact: {
    color: colors.ink,
    fontSize: 13,
    lineHeight: 19,
  },
  metaSmall: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  emptyDraftBox: {
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    gap: spacing.sm,
  },
  errorCard: {
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.noSoft,
    borderWidth: 1,
    borderColor: colors.no,
    gap: spacing.xs,
  },
  errorTitle: {
    color: colors.no,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "800",
  },
  urgentStrip: {
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    gap: 4,
  },
  urgentStripTitle: {
    color: colors.accentInk,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
  },
  urgentStripText: {
    color: colors.ink,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "600",
  },
});
