import { parseManagerState, type ManagerState } from "./manager-engine.ts";

/**
 * 아직 계정에 저장하지 못한 수정을 이 브라우저에 잠깐 두는 곳.
 * 누구의 것인지(userId)를 열쇠에 적는다. 적지 않으면 같은 PC에서 다음에 로그인한 사람의 계정에 앞사람 정보가 섞인다.
 */

const PREFIX = "kgu-manager-pending-v2:";
/** 예전 앱이 쓰던 사본. 누구의 것인지 적혀 있지 않아 저절로 합치지 않고 학생에게 묻는다 */
export const OWNERLESS_COPY_KEY = "kgu-manager-dirty-v1";

/** base: 계정과 마지막으로 같았던 상태 · mine: 그 뒤로 고친 상태 */
export type PendingCopy = { readonly base: ManagerState; readonly mine: ManagerState };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function readPending(store: Store, userId: string): PendingCopy | null {
  try {
    const raw: unknown = JSON.parse(store.getItem(PREFIX + userId) ?? "null");
    if (typeof raw !== "object" || raw === null) return null;
    const { base, mine } = raw as Record<string, unknown>;
    return base && mine ? { base: parseManagerState(base), mine: parseManagerState(mine) } : null;
  } catch {
    return null;
  }
}

/** 저장 공간이 모자라면 두지 못한다. 화면의 상태는 그대로이고 저장도 계속 시도한다 */
export function writePending(store: Store, userId: string, copy: PendingCopy | null): void {
  try {
    if (copy) store.setItem(PREFIX + userId, JSON.stringify(copy));
    else store.removeItem(PREFIX + userId);
  } catch {
    // 위 설명과 같다
  }
}
