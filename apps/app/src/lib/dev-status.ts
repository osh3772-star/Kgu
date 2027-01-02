import { SERVER_KEYS, type BackupDay, type CrawlSummary, type FeedId, type FeedStatus, type OwnerOverview, type ServerKey } from "@kgu/shared";

import { FIXED_DATES } from "../content/zip.ts";
import { kstIsoToParts } from "./admin-api.ts";
import { dayGap } from "./campus.ts";
import { todayKst } from "./month-grid.ts";
import { monthDay } from "./visit-labels.ts";

/** 개발자 화면(/dev)의 문구와 "지금 확인할 것"을 고르는 규칙. 화면 없이 시험할 수 있게 순수 함수로 둔다. */

export const FEED_NAMES: Readonly<Record<FeedId, string>> = {
  youth: "청년정책 (온통청년)",
  alio: "공공기관 채용 (잡알리오)",
  kosaf: "학자금 지원정보 (한국장학재단)",
  saramin: "민간 채용 (사람인)",
  notices: "공지 자동 수집",
};

export const FEED_STATES: Readonly<Record<FeedStatus["state"], { readonly label: string; readonly cls: string }>> = {
  ok: { label: "정상", cls: "ok" },
  late: { label: "늦음", cls: "warn" },
  failed: { label: "안 됨", cls: "no" },
  off: { label: "안 씀", cls: "gray" },
};

/** 2026-12-22T22:00:00Z → 12월 23일 07:00 (한국 시간) */
export function moment(iso: string): string {
  const { date, time } = kstIsoToParts(iso);
  return `${monthDay(date)} ${time}`;
}

/** 자료 한 줄 설명: 몇 건이고 언제 받았는지 */
export function feedLine(feed: FeedStatus): string {
  const notices = feed.id === "notices";
  if (feed.state === "off") return notices ? "등록한 출처가 없어요" : "키가 없어서 쓰지 않아요";
  if (feed.state === "failed") return notices ? "출처 목록을 읽지 못했어요" : "보여 줄 자료가 없어요";
  if (notices) {
    const never = feed.state === "ok" ? "첫 수집을 기다리는 출처가 있음" : "한 번도 읽지 못한 출처가 있음";
    return `출처 ${feed.count}곳 · ${feed.updatedAt ? `${moment(feed.updatedAt)}에 읽음` : never}`;
  }
  if (!feed.updatedAt) return `${feed.count}건`;
  // 한국장학재단은 받은 시각이 아니라 자료 기준일을 준다
  const when = feed.id === "kosaf" ? `${monthDay(feed.updatedAt)} 기준 자료` : `${moment(feed.updatedAt)}에 받음`;
  return `${feed.count}건 · ${when}`;
}

/** 서버 키마다 쓰는 곳과, 없을 때 생기는 일. 없어도 되는 키는 missing이 null이다. */
export const KEY_INFO: Readonly<
  Record<ServerKey, { readonly use: string; readonly missing: Pick<DevTodo, "tone" | "detail"> | null }>
> = {
  AI_API_KEY: { use: "장학금 설명 · 인턴 추천 · 공지 초안", missing: { tone: "no", detail: "학생이 AI 설명과 추천을 쓸 수 없어요." } },
  DECISION_API_KEY: { use: "챗봇 · 공지 초안 확인 · 채용 직무 나누기", missing: { tone: "warn", detail: "챗봇이 긴 안내 글을 그대로 보여 주고, 공지 초안을 원문과 한 번 더 맞춰 보지 못해요." } },
  TIMETABLE_AI_API_KEY: { use: "시간표 캡처 읽기", missing: { tone: "no", detail: "학생이 시간표 캡처를 올려도 읽지 못해요." } },
  DATA_GO_KR_KEY: {
    use: "공공기관 채용 · 학자금 지원정보",
    missing: { tone: "no", detail: "공공기관 채용과 학자금 지원정보가 학생 화면에 나오지 않아요." },
  },
  YOUTH_POLICY_API_KEY: { use: "청년정책", missing: { tone: "warn", detail: "청년정책을 새로 받지 못해요." } },
  RESEND_API_KEY: {
    use: "문의·오류가 있으면 메일로 알림",
    missing: { tone: "warn", detail: "문의가 오거나 오류가 나도 메일이 오지 않아요. 이 화면에서 직접 확인해 주세요." },
  },
  VAPID_PRIVATE_KEY: { use: "마감 알림 보내기", missing: { tone: "warn", detail: "학생이 마감 알림을 켤 수 없고, 켜 둔 학생에게도 알림이 가지 않아요." } },
  GA4_SERVICE_ACCOUNT_KEY: { use: "방문 통계 읽기", missing: null },
  FIRECRAWL_API_KEY: { use: "공지 자동 수집", missing: null },
  SARAMIN_API_KEY: { use: "민간 채용 (사람인)", missing: null },
};

export type DevTodo = {
  readonly id: string;
  /** no: 학생이 지금 못 쓰는 것 · warn: 사람이 확인할 것 */
  readonly tone: "no" | "warn";
  readonly title: string;
  readonly detail: string;
  /** 처리하러 갈 곳 */
  readonly go?: "inquiries" | "chat" | "admin";
};

/** 하루 AI 한도의 이만큼을 쓰면 미리 알린다. */
const AI_WARN_RATIO = 0.8;

function feedTodos(feeds: readonly FeedStatus[]): DevTodo[] {
  return feeds.flatMap((feed): DevTodo[] => {
    if (feed.state === "ok" || feed.state === "off") return [];
    if (feed.id === "notices") {
      return [{ id: feed.id, tone: "warn", title: "읽지 못하고 있는 공지 출처가 있어요", detail: feedLine(feed) }];
    }
    const name = FEED_NAMES[feed.id];
    return feed.state === "failed"
      ? [{ id: feed.id, tone: "no", title: `불러오지 못하는 자료: ${name}`, detail: "학생 화면에도 나오지 않아요. 잠시 뒤 새로고침해 보세요." }]
      : [{ id: feed.id, tone: "warn", title: `새로 받지 못하는 자료: ${name}`, detail: `학생에게는 지난 자료가 보여요. ${feedLine(feed)}` }];
  });
}

function overviewTodos(overview: OwnerOverview): DevTodo[] {
  const todos: DevTodo[] = [];
  const { counts, newInquiries, newChatFlags, jobs, aiUsage, configuredKeys } = overview;

  const unread = [newInquiries === null && "문의함", newChatFlags === null && "챗봇 표시", aiUsage === null && "AI 사용량", jobs === null && "인턴·취업 공고"].filter(Boolean);
  if (unread.length > 0) {
    todos.push({ id: "db", tone: "no", title: "데이터베이스 일부를 읽지 못했어요", detail: `읽지 못한 것: ${unread.join(", ")}. 잠시 뒤 새로고침해 보세요.` });
  }
  if (aiUsage && aiUsage.today >= aiUsage.limit) {
    todos.push({ id: "ai", tone: "no", title: `오늘 AI 한도 ${aiUsage.limit}번을 다 썼어요`, detail: "밤 12시까지 학생이 AI 설명·추천·시간표 읽기를 쓸 수 없어요." });
  } else if (aiUsage && aiUsage.today >= aiUsage.limit * AI_WARN_RATIO) {
    todos.push({ id: "ai", tone: "warn", title: `오늘 AI를 ${aiUsage.today}번 썼어요`, detail: `하루 한도 ${aiUsage.limit}번을 넘으면 밤 12시까지 AI 기능이 멈춰요.` });
  }
  if (newInquiries) {
    todos.push({ id: "inquiries", tone: "warn", title: `답하지 않은 문의 ${newInquiries}건`, detail: "학생이 문의하기로 보낸 글이에요.", go: "inquiries" });
  }
  if (newChatFlags) {
    todos.push({ id: "chat-flags", tone: "warn", title: `챗봇 답이 틀렸다는 표시 ${newChatFlags}번`, detail: "원문과 맞춰 보고, 틀린 글은 학생에게 숨겨 주세요.", go: "chat" });
  }
  if (counts.pendingReports > 0) {
    todos.push({ id: "reports", tone: "warn", title: `처리하지 않은 제보 ${counts.pendingReports}건`, detail: "학생이 틀린 정보나 빠진 공고를 알려 줬어요.", go: "admin" });
  }
  if (counts.draft > 0) {
    todos.push({ id: "drafts", tone: "warn", title: `검수를 기다리는 장학금 초안 ${counts.draft}건`, detail: "원문과 날짜·금액이 맞는지 보고 공개하거나 반려해 주세요.", go: "admin" });
  }
  if (jobs && jobs.draft > 0) {
    todos.push({ id: "jobs", tone: "warn", title: `검수를 기다리는 인턴·취업 초안 ${jobs.draft}건`, detail: "원문과 맞는지 보고 공개하거나 숨겨 주세요.", go: "admin" });
  }
  // 공지 수집 키는 글 목록을 읽을 출처를 켜 두었을 때만 꼭 필요하다
  const readsPages = overview.sources.some(
    (source) => source.crawlEnabled && (source.kind === "notice_board" || source.kind === "tax_authority"),
  );
  for (const name of SERVER_KEYS) {
    if (configuredKeys.includes(name)) continue;
    const missing =
      name === "FIRECRAWL_API_KEY" && readsPages
        ? ({ tone: "warn", detail: "등록한 공지 출처를 읽지 못해요." } as const)
        : KEY_INFO[name].missing;
    if (missing) todos.push({ id: name, title: `${name} 키가 없어요`, ...missing });
  }
  return todos;
}

/** 백업 한 줄 설명. 되살릴 때 가장 궁금한 학생 수를 앞에 둔다 */
export function backupLine({ rows }: BackupDay): string {
  const all = Object.values(rows).reduce((sum, count) => sum + count, 0);
  return `학생 ${rows["manager_states"] ?? 0}명 · 모두 ${all}줄`;
}

/** 매일 새벽에 도니 두 시간 늦는 것까지는 괜찮다 */
const BACKUP_LATE_MS = 26 * 3_600_000;

function backupTodos(backups: readonly BackupDay[], nowMs: number): DevTodo[] {
  const [last] = backups;
  if (last && nowMs - Date.parse(last.at) < BACKUP_LATE_MS) return [];
  return [
    {
      id: "backup",
      tone: "no",
      title: last ? "백업이 멈췄어요" : "아직 백업이 없어요",
      detail: `${last ? `마지막 백업은 ${moment(last.at)}이에요. ` : ""}시스템 탭에서 "지금 백업하기"를 눌러 보세요.`,
    },
  ];
}

/** 학사일정이 끝나기 이만큼 전부터 알린다 */
const ACADEMIC_NOTICE_DAYS = 30;

/** 손으로 적어 둔 날짜가 곧 다 지나간다. 놓치면 학생 화면에서 수강신청·등록 안내가 말없이 사라진다 */
function dateTodos(nowMs: number): DevTodo[] {
  const last = FIXED_DATES.flatMap((item) => (item.kind === "academic" ? [item.to] : [])).sort().at(-1);
  if (!last || dayGap(todayKst(nowMs), last) > ACADEMIC_NOTICE_DAYS) return [];
  return [
    {
      id: "academic",
      tone: "warn",
      title: "다음 학기 학사일정을 넣을 때예요",
      detail: `지금은 ${monthDay(last)}까지만 들어 있어요. 학교 학사일정을 보고 docs/sources.md 5절과 content/zip.ts의 FIXED_DATES에 넣어 주세요.`,
    },
  ];
}

/** 지금 확인할 것. 학생이 못 쓰는 것을 먼저 보여 준다. 아직 불러오지 않은 쪽은 null로 준다. */
export function buildDevTodos(
  overview: OwnerOverview | null,
  feeds: readonly FeedStatus[] | null,
  nowMs: number = Date.now(),
  backups: readonly BackupDay[] | null = null,
): DevTodo[] {
  const todos = [
    ...(backups ? backupTodos(backups, nowMs) : []),
    ...(feeds ? feedTodos(feeds) : []),
    ...(overview ? overviewTodos(overview) : []),
    ...dateTodos(nowMs),
  ];
  return [...todos.filter((todo) => todo.tone === "no"), ...todos.filter((todo) => todo.tone === "warn")];
}

/** "지금 수집하기" 결과를 한 문장으로 */
export function crawlSummaryText({ checked, draftsCreated, skipped, failed }: CrawlSummary): string {
  return [
    `출처 ${checked}곳을 읽어 초안 ${draftsCreated}건을 만들었어요.`,
    skipped > 0 ? `${skipped}곳은 키나 주소가 없어 건너뛰었어요.` : "",
    failed > 0 ? `${failed}번은 실패했어요.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
