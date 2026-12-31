import { isTicked, todoIdsOf } from "@/lib/campus.ts";
import { createPrepared, ENTRY_MAX, fileMatchesDoc, parseEntries, type CalendarEntry, type ManagerState, type Scholarship, type VaultFileMeta } from "@/lib/manager-engine.ts";
import { withPrepStatus } from "@/lib/received-state.ts";
import { formOf } from "~/lib/cards.ts";

/** 앱 화면과 알림 단추가 같이 쓰는 고치기. 웹의 할 일·준비함과 같은 곳에 적어, 한쪽에서 끝내면 다른 쪽에서도 끝난다 */

function withDone(state: ManagerState, change: (done: readonly string[]) => readonly string[]): ManagerState {
  const { profile } = state;
  return { ...state, profile: { ...profile, plan: { ...profile.plan, done: change(profile.plan.done) } } };
}

/** 할 일 하나를 끝내거나 되돌린다 */
export function tick(state: ManagerState, todoId: string, done: boolean): ManagerState {
  return withDone(state, (now) => (done ? [...new Set([...now, todoId])] : now.filter((id) => id !== todoId)));
}

/** "신청했어요": 할 일을 끝내고, 준비함에 담아 두었으면 제출 완료로 바꾼다. 알림도 같은 값을 보고 멈춘다 */
export function markApplied(state: ManagerState, card: Scholarship, applied: boolean, nowMs: number, sameForm: readonly string[] = [card.id]): ManagerState {
  const ids = todoIdsOf(card);
  const next = withDone(state, (done) => (applied ? [...new Set([...done, ...ids])] : done.filter((id) => !ids.includes(id))));
  return {
    ...next,
    prepared: next.prepared.map((item) => (sameForm.includes(item.sid) ? withPrepStatus(item, applied ? "제출 완료" : "준비중", nowMs) : item)),
  };
}

export function hasApplied(state: ManagerState, card: Scholarship): boolean {
  return isTicked(card, state.profile.plan);
}

/** 준비함에 담거나 뺀다. 담을 때 서류함에 있는 맞는 파일을 붙여 둔다 */
export function togglePrepared(state: ManagerState, card: Scholarship, makeId: () => string, files: readonly VaultFileMeta[] = []): ManagerState {
  return state.prepared.some((item) => item.sid === card.id)
    ? { ...state, prepared: state.prepared.filter((item) => item.sid !== card.id) }
    : { ...state, prepared: [createPrepared(card, files, makeId), ...state.prepared] };
}

/** 할 일을 끝낸다. 장학금 신청이면 준비함까지 같이 바꾼다 */
export function finishTodo(state: ManagerState, catalog: readonly Scholarship[], todoId: string, done: boolean, nowMs: number): ManagerState {
  const card = catalog.find((item) => todoIdsOf(item).includes(todoId));
  if (!card) return tick(state, todoId, done);
  const { main, ids } = formOf(card, catalog);
  return markApplied(state, main, done, nowMs, ids);
}

const withDocs = (state: ManagerState, change: (fileId: string, doc: { readonly name: string; readonly cats: readonly string[] }) => string): ManagerState => ({
  ...state,
  prepared: state.prepared.map((item) => ({ ...item, docs: item.docs.map((doc) => ({ ...doc, fileId: change(doc.fileId, doc) })) })),
});

/** 새 서류를 준비함의 빈자리에 붙인다. 로그인했으면 PC의 준비함에도 붙어 있다 */
export const attachFile = (state: ManagerState, file: VaultFileMeta): ManagerState => withDocs(state, (now, doc) => (now === "" && fileMatchesDoc(file, doc) ? file.id : now));
export const detachFile = (state: ManagerState, fileId: string): ManagerState => withDocs(state, (now) => (now === fileId ? "" : now));

export type EntryDraft = Pick<CalendarEntry, "date" | "title" | "memo"> & { readonly id?: string | undefined; readonly reminderDays: readonly number[] };

/** 내 일정을 넣거나 고친다. 구글 캘린더에도 있던 것은 웹이 다음에 맞추도록 표시한다. 더 넣을 수 없으면 그대로 돌려준다 */
export function putEntry(state: ManagerState, draft: EntryDraft, makeId: () => string): ManagerState {
  const before = state.entries.find(({ id }) => id === draft.id);
  if (!before && state.entries.length >= ENTRY_MAX) return state;
  const entry: CalendarEntry = {
    ...(before ?? { end: null, url: null, ref: null }),
    ...draft,
    id: draft.id ?? makeId(),
    ...(before?.end && before.end <= draft.date ? { end: null } : {}),
    ...(before?.googleEventId ? { googleSync: "pending_upsert" } : {}),
  };
  return { ...state, entries: parseEntries([...state.entries.filter(({ id }) => id !== entry.id), entry]) };
}

export function removeEntry(state: ManagerState, id: string): ManagerState {
  return {
    ...state,
    entries: state.entries.flatMap((entry) => (entry.id !== id ? [entry] : entry.googleEventId ? [{ ...entry, deleted: true, googleSync: "pending_delete" as const }] : [])),
  };
}
