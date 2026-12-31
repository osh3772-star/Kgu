import { dayGap, fitGroups, HOT_DAYS, monthDay, myAmount, shortTitle, todoIdsOf, untilText, withDate, type Todo } from "@/lib/campus.ts";
import {
  activeEntries,
  daysUntil,
  ddayLabel,
  DOC_SUGGESTIONS,
  evidenceOf,
  fileMatchesDoc,
  isSubmitted,
  placeOf,
  type Evaluation,
  type ManagerState,
  type Place,
  type Scholarship,
  type VaultFileMeta,
} from "@/lib/manager-engine.ts";
import { todayKst } from "@/lib/month-grid.ts";
import { sourceLinkText } from "@/lib/source-link.ts";
import type { Overview } from "~/lib/build-overview.ts";

/** 장학금 한 줄에 보일 것 */
export type Card = {
  readonly id: string;
  readonly item: Scholarship;
  readonly place: Place;
  readonly name: string;
  /** "교외 · 한국장학재단" */
  readonly from: string;
  readonly amount: string;
  /** 내 정보로 정해진 금액이면 그 까닭("내 5구간 금액이에요") */
  readonly amountNote: string | null;
  readonly dday: string | null;
  readonly hot: boolean;
  readonly met: readonly string[];
  readonly left: readonly string[];
};

export const PLACES: readonly { readonly place: Place; readonly title: string }[] = [
  { place: "now", title: "지금 신청할 수 있어요" },
  { place: "notice", title: "공고가 나오면 신청해요" },
  { place: "next", title: "다음 신청을 준비해요" },
  { place: "type", title: "이런 유형도 찾아보세요" },
];

/** 받을 수 없는 것을 뺀 장학금. 순서는 웹의 추천 순서 그대로다 */
export function cardsOf({ evaluations, state, nowMs }: Pick<Overview, "evaluations" | "state" | "nowMs">): Card[] {
  const shown = new Map(Object.values(fitGroups(evaluations, state.profile, nowMs)).flat().map((item) => [item.id, item]));
  return evaluations.flatMap((evaluation) => {
    const found = shown.get(evaluation.scholarship.id);
    return found ? [cardOf(evaluation, state, nowMs, found)] : [];
  });
}

export function cardOf(evaluation: Evaluation, { profile }: ManagerState, nowMs: number, short?: { readonly name: string; readonly amount: string }): Card {
  const item = evaluation.scholarship;
  const mine = myAmount(item.id, profile);
  const days = daysUntil(item.deadline, nowMs, item.deadlineTime);
  return {
    id: item.id,
    item,
    place: placeOf(evaluation, nowMs),
    name: short?.name ?? item.name,
    // 등록한 공고에는 기관이 따로 없고 누가 검수했는지만 적혀 있다
    from: `${item.kind} · ${item.verifiedNotice && item.org === item.sourceLabel ? "사람이 확인한 공고" : item.org}`,
    // 웹의 좁은 칸은 긴 금액을 "조건마다 달라요"로 줄인다. 앱에는 자리가 있으니 공고에 적힌 대로 보여 준다
    amount: mine?.amount ?? (short && !/달라요/.test(short.amount) ? short.amount : item.amount || "금액은 공고에서"),
    amountNote: mine?.note ?? null,
    dday: days !== null && days >= 0 ? ddayLabel(item.deadline, nowMs, item.deadlineTime) : null,
    hot: days !== null && days >= 0 && days <= HOT_DAYS,
    ...evidenceOf(evaluation),
  };
}

/** 신청서 하나로 같이 신청하는 장학금들. 다자녀 장학금은 국가장학금 신청서로 함께 신청하니, 하나를 내면 둘 다 낸 것이다 */
export function formOf(item: Scholarship, catalog: readonly Scholarship[]): { readonly main: Scholarship; readonly ids: readonly string[] } {
  const main = catalog.find(({ id }) => id === item.appliedWith) ?? item;
  return { main, ids: [main.id, ...catalog.filter(({ appliedWith }) => appliedWith === main.id).map(({ id }) => id)] };
}

/** "신청하러 가기"가 여는 곳. 할 일에 있는 것이면 거기와 같은 단추를 쓴다 */
export function applyLink(item: Scholarship, todos: Overview["todos"]): { readonly label: string; readonly href: string } | null {
  const ids = todoIdsOf(item);
  const action = Object.values(todos).flat().find((todo: Todo) => ids.includes(todo.id))?.action;
  if (action?.external) return action;
  return item.sourceUrl ? { label: sourceLinkText(item.sourceUrl, "공고 보러 가기"), href: item.sourceUrl } : null;
}

/** 담아 둔 장학금에 필요한데 서류함에 없는 서류와, 그것이 필요한 장학금 이름 */
export function missingDocs(state: ManagerState, catalog: readonly Scholarship[], files: readonly VaultFileMeta[]): { readonly name: string; readonly wantedBy: readonly string[] }[] {
  const wanted = new Map<string, string[]>();
  for (const box of state.prepared) {
    const item = catalog.find(({ id }) => id === box.sid);
    if (!item || isSubmitted(box, item)) continue;
    for (const doc of item.docs) {
      if (!files.some((file) => fileMatchesDoc(file, doc))) wanted.set(doc.name, [...(wanted.get(doc.name) ?? []), shortTitle(item.name)]);
    }
  }
  return [...wanted].map(([name, wantedBy]) => ({ name, wantedBy })).sort((a, b) => b.wantedBy.length - a.wantedBy.length);
}

/** 찍을 서류를 고르는 줄. 내가 담은 장학금에 모자란 것, 장학금들이 많이 찾는 것 순서 */
export function docChoices(state: ManagerState, catalog: readonly Scholarship[], files: readonly VaultFileMeta[]): string[] {
  const times = new Map<string, number>();
  for (const { name } of catalog.flatMap(({ docs }) => docs)) times.set(name, (times.get(name) ?? 0) + 1);
  const common = [...times].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  return [...new Set([...missingDocs(state, catalog, files).map(({ name }) => name), ...common, ...Object.values(DOC_SUGGESTIONS).flat()])];
}

/** 달력에 놓을 하나. 기간이 길어도 시작하는 날과 끝나는 날에만 보인다 */
export type DayItem = {
  readonly id: string;
  readonly title: string;
  readonly from: string;
  readonly to: string;
  readonly when: string;
  readonly kind: "deadline" | "academic" | "mine";
  readonly sid: string | null;
  readonly url: string | null;
  /** 끝나는 시각까지 정해진 마감이면 그때. 지나면 그날이라도 "다가오는 날"에서 뺀다 */
  readonly closes?: number;
};

const closing = (iso: string | null | undefined): { readonly closes?: number } => (iso ? { closes: Date.parse(iso) } : {});

export function dayItems({ dates, evaluations, catalog, state, nowMs }: Overview): DayItem[] {
  const ownerOf = (id: string): Scholarship | undefined => catalog.find((item) => item.scheduleIds?.includes(id) || item.id === `sched_${id}`);
  const listed = dates.map((date): DayItem => ({
    id: date.id,
    title: date.title,
    from: date.from,
    to: date.to,
    when: date.kind === "deadline" ? withDate(date.to, date.until) : date.from === date.to ? monthDay(date.from) : `${monthDay(date.from)}부터 ${monthDay(date.to)}까지`,
    kind: date.kind,
    sid: ownerOf(date.id)?.id ?? null,
    url: date.sourceUrl,
    ...closing(date.endsAt),
  }));
  // 공고로 따로 올라오지 않은 장학금의 마감도 빠뜨리지 않는다(국가근로, 직접 더한 장학금)
  const covered = new Set(listed.map(({ sid }) => sid));
  const others = evaluations.flatMap((evaluation): DayItem[] => {
    const { id, name, deadline, deadlineTime, sourceUrl, appliedWith } = evaluation.scholarship;
    if (!deadline || placeOf(evaluation, nowMs) !== "now" || covered.has(id) || (appliedWith && covered.has(appliedWith))) return [];
    const endsAt = deadlineTime ? `${deadline}T${deadlineTime}:00+09:00` : null;
    return [{ id: `card:${id}`, title: `${name} 마감`, from: deadline, to: deadline, when: withDate(deadline, untilText(endsAt)), kind: "deadline", sid: id, url: sourceUrl, ...closing(endsAt) }];
  });
  const mine = activeEntries(state.entries).map((entry): DayItem => ({
    id: entry.id,
    title: entry.title || entry.memo,
    from: entry.date,
    to: entry.end ?? entry.date,
    when: entry.end ? `${monthDay(entry.date)}부터 ${monthDay(entry.end)}까지` : monthDay(entry.date),
    kind: "mine",
    sid: entry.ref?.startsWith("sch:") ? entry.ref.slice("sch:".length) : null,
    url: entry.url,
  }));
  return [...listed, ...others, ...mine].sort((a, b) => a.to.localeCompare(b.to));
}

export const itemsOn = (items: readonly DayItem[], day: string): DayItem[] => items.filter((item) => item.to === day || item.from === day);

/** 앞으로 끝나는 것. "7일 남음"을 붙여 준다 */
export function upcoming(items: readonly DayItem[], nowMs: number, count: number): { readonly item: DayItem; readonly days: number }[] {
  const today = todayKst(nowMs);
  return items
    .filter((item) => item.to >= today && !(item.closes !== undefined && item.closes < nowMs))
    .slice(0, count)
    .map((item) => ({ item, days: dayGap(today, item.to) }));
}
