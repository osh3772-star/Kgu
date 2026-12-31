/**
 * 내 캘린더(직접 넣은 일정·메모)와 공공데이터 공고를 다루는 순수 함수.
 * - entriesOn: 그날에 걸친 내 일정·메모
 * - entryToExport / marksToExport: 구글 캘린더·휴대폰에 넣을 일정
 * - publicMatchesFor: "재단마다 달라요" 같은 일반 유형 장학금에 맞는, 지금 모집 중인 실제 공고(금액·기간 있음)
 */
import { cellTitle, scheduleMarks, type ExportEvent } from "@kgu/shared/ics";
import { judgeKosaf, kosafTitle, type KosafStudent } from "@kgu/shared/kosaf-match";
import type { YouthPolicy } from "@kgu/shared";

import type { PublicScholarship } from "./live-data.ts";
import type { CalendarEntry, ManagerProfile, ManagerState } from "./manager-engine.ts";
import {
  activeEntries,
  CERTS_MAX,
  DEFAULT_CATEGORIES,
  DEFAULT_PROFILE,
  entryRound,
  LANG_SCORES_MAX,
  parseEntries,
  parseReceived,
} from "./manager-engine.ts";
import type { CalendarEvent } from "./month-grid.ts";
import { settleProfile } from "./profile-rules.ts";
import { mergePlans } from "./student-plan.ts";
import { plainNumerals } from "./sentences.ts";

/** 그날(YYYY-MM-DD)에 걸친 내 일정·메모. 날짜순, 같으면 제목순 */
export function entriesOn(entries: readonly CalendarEntry[], date: string): CalendarEntry[] {
  return activeEntries(entries)
    // 기간으로 넣은 일정도 시작하는 날과 끝나는 날에만 보여 준다
    .filter((entry) => entry.date === date || entry.end === date)
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

/** 그 달(year, month)에 시작하는 내 일정·메모 수 */
export function entriesInMonth(entries: readonly CalendarEntry[], year: number, month: number): number {
  const prefix = `${year}-${String(month).padStart(2, "0")}-`;
  return activeEntries(entries).filter((entry) => entry.date.startsWith(prefix)).length;
}

export function entryTitle(entry: CalendarEntry): string {
  return entry.title || entry.memo.split("\n")[0]?.slice(0, 30) || "메모";
}

export function entryToExport(entry: CalendarEntry): ExportEvent {
  return {
    uid: `${entry.id}@jangak-mine`,
    title: entryTitle(entry),
    start: entry.date,
    end: entry.end,
    description: entry.memo,
    url: entry.url,
    ...(entry.reminderDays !== undefined ? { reminderDays: entry.reminderDays } : {}),
  };
}

/** 구글 캘린더에 아직 맞추지 않은 내 일정(새로 담음·고침·지움 대기) */
export function entriesToSync(entries: readonly CalendarEntry[]): CalendarEntry[] {
  return entries.filter(
    (entry) => entry.deleted === true || entry.googleSync === "pending_upsert" || (!entry.googleEventId && entry.googleSync !== "off"),
  );
}

type ProfileKey = keyof ManagerProfile;

/**
 * 한 덩어리로 뜻이 통하는 칸들. with는 앞 칸(keys)을 따라다니는 값이다.
 * 칸마다 따로 채우면 "5구간인데 기초생활수급자", "4.3 만점 평점을 4.5 만점으로"처럼 앞뒤가 안 맞는 정보가 생긴다.
 */
const LINKED_FIELDS: readonly { readonly keys: readonly ProfileKey[]; readonly with: readonly ProfileKey[] }[] = [
  { keys: ["bracket", "basic", "nearPoor"], with: [] },
  { keys: ["major"], with: ["college", "field", "campus", "langGroup"] },
  { keys: ["major2"], with: ["doubleMajor"] },
  { keys: ["gpa", "credits", "firstSem"], with: ["gpaMax", "gradesTerm"] },
  { keys: ["year", "semesters"], with: ["status", "standingTerm"] },
];

function mergeProfiles(remote: ManagerProfile, local: ManagerProfile): ManagerProfile {
  const out: Record<string, unknown> = { ...remote };
  const isSet = (side: ManagerProfile, key: ProfileKey): boolean => side[key] !== DEFAULT_PROFILE[key];
  const linked = new Set<string>();
  for (const { keys, with: others } of LINKED_FIELDS) {
    for (const key of [...keys, ...others]) linked.add(key);
    // 서로 다르게 적힌 칸이 있으면 이 덩어리는 계정 것만 쓴다
    if (keys.some((key) => isSet(remote, key) && isSet(local, key) && remote[key] !== local[key])) continue;
    const mine = keys.some((key) => isSet(remote, key));
    for (const key of keys) if (!isSet(remote, key)) out[key] = local[key];
    for (const key of others) if (!mine || remote[key] === "") out[key] = local[key];
  }
  // 나머지 칸은 계정이 비었을 때만 이 브라우저 값으로 채운다
  for (const [key, value] of Object.entries(local)) {
    if (linked.has(key)) continue;
    if ((out[key] === "" && typeof value === "string") || (out[key] === false && value === true)) out[key] = value;
  }
  const existingTests = new Set(remote.langScores.map((item) => item.test));
  return settleProfile({
    ...(out as ManagerProfile),
    plan: mergePlans(remote.plan, local.plan),
    certs: [...new Set([...remote.certs, ...local.certs])].slice(0, CERTS_MAX),
    type1Used: [...new Set([...remote.type1Used, ...local.type1Used])].slice(0, CERTS_MAX + LANG_SCORES_MAX),
    langScores: [...remote.langScores, ...local.langScores.filter((item) => !existingTests.has(item.test))].slice(0, LANG_SCORES_MAX),
  });
}

/** 계정 데이터와 로그인 전 데이터를 합친다(계정 값 우선 + 빈 칸 보완 + 목록 중복 제거 합집합). */
export function mergeManagerStates(remote: ManagerState, local: ManagerState): ManagerState {
  const profile = mergeProfiles(settleProfile(remote.profile), settleProfile(local.profile));

  const catIds = new Set(remote.cats.map((item) => item.id));
  const extraCats = local.cats.filter((item) => item.id.startsWith("u_") && !catIds.has(item.id));
  const cats = [...DEFAULT_CATEGORIES, ...remote.cats.filter((item) => item.id.startsWith("u_")), ...extraCats];

  const customIds = new Set(remote.custom.map((item) => item.id));
  const custom = [...remote.custom, ...local.custom.filter((item) => !customIds.has(item.id))];

  const preparedSids = new Set(remote.prepared.map((item) => item.sid));
  const prepared = [...remote.prepared, ...local.prepared.filter((item) => !preparedSids.has(item.sid))];

  const received = parseReceived([...remote.received, ...local.received]);

  const entryIds = new Set(remote.entries.map((item) => item.id));
  const rounds = new Set(activeEntries(remote.entries).filter((item) => item.ref !== null).map(entryRound));
  const localToAdd = local.entries.filter((item) => {
    if (entryIds.has(item.id)) return false;
    if (item.deleted !== true && item.ref && rounds.has(entryRound(item))) return false;
    return true;
  });
  const entries = parseEntries([...remote.entries, ...localToAdd]);

  return { profile, cats, custom, prepared, received, entries };
}

/** 달력 칸에 적는 이름. 공고는 어느 장학금인지만 남기고, 학사일정은 그대로 둔다("전과 신청"이 "전과"가 된다) */
export function eventName(event: CalendarEvent): string {
  return event.fixed ? event.title : cellTitle(event.title);
}

/** 휴대폰·구글 캘린더에 넣을 공식 일정. 시작하는 날과 마감하는 날만, 이미 지난 날은 뺀다 */
export function marksToExport(events: readonly CalendarEvent[], today: string): ExportEvent[] {
  return events
    .flatMap((event) =>
      scheduleMarks({
        id: event.id,
        title: plainNumerals(event.title),
        start: event.start,
        end: event.end,
        endTimeKst: event.endTime ?? null,
        fixed: event.fixed !== undefined,
        note: event.fixed
          ? `${event.label} · 날짜가 바뀔 수 있어요. 원문을 확인하세요.`
          : `${event.label} · 대학생zip에서 검수한 일정이에요. 신청 전에 원문을 확인하세요.`,
        url: event.href,
      }),
    )
    .filter((mark) => mark.start >= today);
}

// ── 공공데이터(한국장학재단 학자금지원정보) 맞추기 ─────────────────────────────

function haystack(item: PublicScholarship): string {
  return [item.name, item.support, item.income, item.grade, item.need].filter(Boolean).join(" ");
}

function isLocalGov(item: PublicScholarship): boolean {
  return /지자체|지방자치|시청|군청|구청|도청/.test(`${item.orgType ?? ""} ${item.org ?? ""}`);
}

/** 거주지("경기 수원시" 등)에서 비교할 낱말(2글자 이상, 시·군·구·도 뗀 것) */
export function regionTokens(region: string): string[] {
  return region
    .split(/[\s,·/]+/)
    .map((part) => part.trim().replace(/(특별자치시|특별자치도|광역시|특별시|시|군|구|도)$/, ""))
    .filter((part) => part.length >= 2);
}

const KEYWORDS: Readonly<Record<string, RegExp>> = {
  lowinc: /기초생활|기초수급|차상위|저소득|취약계층|소득\s*[1-3]\s*구간/,
  dis: /장애/,
  single: /한부모/,
  vet: /보훈|유공자/,
};

/**
 * 공공데이터 공고 중 이 장학금 유형에 맞는 것. 맞출 기준이 없는 유형이면 빈 목록.
 * student를 주면 대학·학년·계열이 안 맞는 것은 빼고, 맞는 것을 먼저 둔다.
 */
export function publicMatchesFor(
  scholarshipId: string,
  items: readonly PublicScholarship[],
  region: string,
  limit = 3,
  student: KosafStudent | null = null,
): PublicScholarship[] {
  const keyword = KEYWORDS[scholarshipId];
  let found: PublicScholarship[];
  if (keyword) {
    found = items.filter((item) => keyword.test(haystack(item)));
  } else if (scholarshipId === "local") {
    const tokens = regionTokens(region);
    found = items.filter(
      (item) =>
        isLocalGov(item) &&
        (tokens.length === 0 || tokens.some((token) => `${item.org ?? ""} ${item.name} ${item.region ?? ""}`.includes(token))),
    );
  } else if (scholarshipId === "corp") {
    // 민간 기업·재단: 지자체·정부·한국장학재단 자체 사업은 빼고, 이름이나 기관에 '장학'이 들어간 것만
    found = items.filter(
      (item) =>
        !isLocalGov(item) &&
        !/한국장학재단|정부/.test(`${item.orgType ?? ""} ${item.org ?? ""}`) &&
        /장학/.test(`${item.name} ${item.org ?? ""}`),
    );
  } else {
    return [];
  }
  // 대출(학자금) 상품은 장학금 카드에 붙이지 않는다
  found = found.filter((item) => !item.kind || /장학/.test(item.kind));
  const groupOf = (item: PublicScholarship) => (student ? judgeKosaf(item, student).group : "mine");
  return found
    .map((item) => ({ item, group: groupOf(item) }))
    .filter(({ group }) => group !== "no")
    .sort((a, b) => Number(a.group !== "mine") - Number(b.group !== "mine") || a.item.end.localeCompare(b.item.end))
    .slice(0, limit)
    .map(({ item }) => item);
}

/** 이 장학금 유형에 공공데이터 공고를 붙여 보여 주나 */
export function hasPublicMatching(scholarshipId: string): boolean {
  return scholarshipId in KEYWORDS || scholarshipId === "local" || scholarshipId === "corp";
}

/** 공공데이터 공고를 캘린더에 넣을 때 기본값(마감일) */
export function publicToEntryDraft(item: PublicScholarship): {
  readonly title: string;
  readonly date: string;
  readonly memo: string;
  readonly url: string | null;
  readonly ref: string;
} {
  const key = `${item.name}|${item.org ?? ""}|${item.end}`;
  let hash = 0;
  for (const char of key) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return {
    title: `${kosafTitle(item)} 마감`,
    date: item.end,
    memo: [
      item.org ? `운영 기관: ${item.org}` : "",
      item.need ? `대상: ${item.need}` : "",
      item.start ? `모집 기간: ${item.start} ~ ${item.end}` : `마감: ${item.end}`,
      item.support ? `지원 내용: ${item.support}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    url: item.link,
    ref: `pub:${hash.toString(36)}`,
  };
}

/** 온통청년 청년정책을 내 캘린더에 넣을 때 기본값(마감일 또는 오늘) */
export function youthPolicyToEntryDraft(
  policy: YouthPolicy,
  today: string,
): {
  readonly title: string;
  readonly date: string;
  readonly memo: string;
  readonly url: string;
  readonly ref: string;
} {
  const date = policy.endDate ?? policy.startDate ?? today;
  const isApplyDeadline = policy.dateSource === "apply" && policy.endDate !== null;
  const isBusinessPeriod = policy.dateSource === "business" && policy.endDate !== null;
  const periodLine =
    policy.startDate && policy.endDate
      ? `${policy.dateSource === "business" ? "사업기간" : "신청기간"}: ${policy.startDate} ~ ${policy.endDate}`
      : policy.endDate
        ? `${policy.dateSource === "business" ? "사업기간 종료" : "신청 마감"}: ${policy.endDate}`
        : policy.applyPeriodRaw
          ? `신청기간: ${policy.applyPeriodRaw}`
          : "";
  const ageLine =
    policy.minAge !== null || policy.maxAge !== null
      ? `연령: 만 ${policy.minAge ?? ""}~${policy.maxAge ?? ""}세`
      : "";
  const title = isApplyDeadline
    ? `${policy.title} 마감`
    : isBusinessPeriod
      ? `${policy.title} (사업기간 참고)`
      : `${policy.title} (신청 확인)`;
  return {
    title,
    date,
    memo: [
      policy.lclsfNm ? `분야: ${policy.lclsfNm}${policy.mclsfNm ? ` · ${policy.mclsfNm}` : ""}` : "",
      policy.regions.length > 0 ? `지역: ${policy.regions.slice(0, 4).join(", ")}` : "",
      periodLine,
      ageLine,
      policy.support ? `지원 내용: ${policy.support.slice(0, 220)}` : "",
      policy.documents ? `제출 서류: ${policy.documents.slice(0, 160)}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    url: policy.sourceUrl,
    ref: `yp:${policy.plcyNo}`,
  };
}
