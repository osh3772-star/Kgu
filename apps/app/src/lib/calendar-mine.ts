/**
 * 내 캘린더(직접 넣은 일정·메모)와 공공데이터 공고를 다루는 순수 함수.
 * - entriesOn: 그날에 걸친 내 일정·메모
 * - entryToExport / scheduleToExport: 구글 캘린더 링크·.ics 파일용 일정
 * - publicMatchesFor: "재단마다 달라요" 같은 일반 유형 장학금에 맞는, 지금 모집 중인 실제 공고(금액·기간 있음)
 */
import type { ExportEvent } from "@kgu/shared/ics";
import type { YouthPolicy } from "@kgu/shared";

import type { PublicScholarship } from "./live-data.ts";
import type { CalendarEntry, ManagerState } from "./manager-engine.ts";
import { activeEntries, CERTS_MAX, DEFAULT_CATEGORIES, LANG_SCORES_MAX, parseEntries, parseReceived } from "./manager-engine.ts";
import type { CalendarEvent } from "./month-grid.ts";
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
    (entry) => entry.deleted === true || entry.googleSync === "pending_upsert" || !entry.googleEventId,
  );
}

/** 계정 데이터와 로컬 데이터를 합친다(계정 값 우선 + 빈 칸 보완 + 목록 중복 제거 합집합). */
export function mergeManagerStates(remote: ManagerState, local: ManagerState): ManagerState {
  const profile = { ...remote.profile };
  const mutableProfile = profile as Record<string, unknown>;
  const localProfile = local.profile as Record<string, unknown>;
  for (const key of Object.keys(localProfile)) {
    const remoteVal = mutableProfile[key];
    const localVal = localProfile[key];
    if ((remoteVal === "" || remoteVal === undefined) && typeof localVal === "string" && localVal !== "") {
      mutableProfile[key] = localVal;
    } else if (remoteVal === false && localVal === true) {
      mutableProfile[key] = true;
    }
  }
  profile.plan = mergePlans(remote.profile.plan, local.profile.plan);
  profile.certs = [...new Set([...remote.profile.certs, ...local.profile.certs])].slice(0, CERTS_MAX);
  const existingTests = new Set(remote.profile.langScores.map((item) => item.test));
  profile.langScores = [
    ...remote.profile.langScores,
    ...local.profile.langScores.filter((item) => !existingTests.has(item.test)),
  ].slice(0, LANG_SCORES_MAX);

  const catIds = new Set(remote.cats.map((item) => item.id));
  const extraCats = local.cats.filter((item) => item.id.startsWith("u_") && !catIds.has(item.id));
  const cats = [...DEFAULT_CATEGORIES, ...remote.cats.filter((item) => item.id.startsWith("u_")), ...extraCats];

  const customIds = new Set(remote.custom.map((item) => item.id));
  const custom = [...remote.custom, ...local.custom.filter((item) => !customIds.has(item.id))];

  const preparedSids = new Set(remote.prepared.map((item) => item.sid));
  const prepared = [...remote.prepared, ...local.prepared.filter((item) => !preparedSids.has(item.sid))];

  const received = parseReceived([...remote.received, ...local.received]);

  const entryIds = new Set(remote.entries.map((item) => item.id));
  const entryRefs = new Set(
    activeEntries(remote.entries)
      .map((item) => item.ref)
      .filter((ref): ref is string => ref !== null),
  );
  const localToAdd = local.entries.filter((item) => {
    if (entryIds.has(item.id)) return false;
    if (item.deleted !== true && item.ref && entryRefs.has(item.ref)) return false;
    return true;
  });
  const entries = parseEntries([...remote.entries, ...localToAdd]);

  return { profile, cats, custom, prepared, received, entries };
}

/** 공식 일정(달력 칸)을 구글 캘린더용으로. 시작일이 없으면 마감일 하루짜리 */
export function scheduleToExport(event: CalendarEvent): ExportEvent | null {
  const first = event.start ?? event.end;
  if (!first) return null;
  return {
    uid: `${event.id}@jangak`,
    title: event.start ? event.title : `[마감] ${event.title}`,
    start: first,
    end: event.end,
    description: `${event.label} · 대학생zip에서 검수한 일정이에요. 신청 전에 원문을 확인하세요.`,
    url: event.href,
    ...(event.endTime ? { endTimeKst: event.endTime } : {}),
  };
}

/**
 * 휴대폰·구글 캘린더에 넣을 공식 일정: 시작하는 날과 마감하는 날을 하루짜리로 만든다(이미 지난 날은 뺀다).
 * 신청 기간 그대로 넣으면 몇 주짜리 막대가 매일 보여서 마감이 묻힌다.
 */
export function marksToExport(events: readonly CalendarEvent[], today: string): ExportEvent[] {
  return events.flatMap((event) => {
    const base = scheduleToExport(event);
    if (!base) return [];
    const name = plainNumerals(cellTitle(event.title));
    const period = event.start && event.end && event.start !== event.end ? `신청 기간: ${event.start} ~ ${event.end}` : "";
    const description = [event.title, period, base.description].filter(Boolean).join("\n");
    const marks: ExportEvent[] = [];
    if (event.start && event.start >= today && event.start !== event.end) {
      const { endTimeKst: _deadlineTime, ...rest } = base;
      marks.push({ ...rest, uid: `${event.id}-start@jangak`, title: `${name} 시작`, start: event.start, end: null, description, reminderDays: [0] });
    }
    if (event.end && event.end >= today) {
      marks.push({ ...base, title: `${name} 마감`, start: event.end, end: null, description });
    }
    return marks;
  });
}

// ── 공공데이터(한국장학재단 학자금지원정보) 맞추기 ─────────────────────────────

function haystack(item: PublicScholarship): string {
  return [item.name, item.support ?? "", item.income ?? "", item.grade ?? ""].join(" ");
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

/** 공공데이터 공고 중 이 장학금 유형에 맞는 것. 맞출 기준이 없는 유형이면 빈 목록 */
export function publicMatchesFor(
  scholarshipId: string,
  items: readonly PublicScholarship[],
  region: string,
  limit = 3,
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
        (tokens.length === 0 || tokens.some((token) => `${item.org ?? ""} ${item.name}`.includes(token))),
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
  return [...found].sort((a, b) => a.end.localeCompare(b.end)).slice(0, limit);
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
    title: `${item.name} 마감`,
    date: item.end,
    memo: [
      item.org ? `운영 기관: ${item.org}` : "",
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

/**
 * 달력 칸에 넣는 짧은 이름. 앞에 붙은 연도·학기와 맨 뒤 괄호·"신청/모집/선발/마감"을 뺀다.
 * 칸에는 "마감"이나 "시작"을 따로 적으므로 이름은 어느 장학금인지만 알려 주면 된다.
 */
export function cellTitle(title: string): string {
  const short = title
    .replace(/\s+마감$/, "")
    .replace(/\s*\([^()]*\)\s*$/, "")
    .replace(/^20\d\d(?:년도|학년도|년)?\s+(?:[12]학기\s+)?/, "")
    .replace(/\s+(?:신청|모집|선발|접수)$/, "")
    .trim();
  return short || title.trim();
}
