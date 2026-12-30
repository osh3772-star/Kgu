import { type ManagerState } from "./manager-engine.ts";
import type { PendingCopy } from "./pending-copy.ts";
import { rebaseState, same } from "./state-rebase.ts";

/**
 * 이 화면의 상태와 계정을 맞춘다. 다른 기기가 먼저 저장했으면 덮어쓰지 않고, 그 위에 이 화면에서 고친 것만 올린다.
 * 화면(React)과 Supabase를 모르는 순수한 흐름이라 node --test로 두 기기를 흉내 내 검사한다.
 */

/** version이 null이면 계정에 저장된 줄이 아직 없다 */
export type Synced = { readonly state: ManagerState; readonly version: string | null };

export type AccountSyncDeps = {
  readonly load: () => Promise<Synced | null>;
  /** 저장하고 새 version을 준다. 그사이 다른 기기가 저장했으면 null */
  readonly save: (state: ManagerState, version: string | null) => Promise<string | null>;
  /** 이 화면의 지금 상태 */
  readonly read: () => ManagerState;
  /** 다른 기기의 수정을 합친 상태로 화면을 바꾼다 */
  readonly replace: (next: ManagerState) => void;
  /** 아직 저장하지 못한 수정을 이 브라우저에 둔다. 다 저장했으면 null */
  readonly keep: (copy: PendingCopy | null) => void;
};

export type AccountSync = {
  readonly dirty: () => boolean;
  readonly stash: () => void;
  readonly push: () => Promise<void>;
  readonly pull: () => Promise<void>;
  /** 로그아웃하거나 다른 계정으로 바뀌었다. 늦게 도착한 답이 화면을 건드리지 않게 한다 */
  readonly stop: () => void;
};

/** 두 기기가 번갈아 저장해도 이 횟수 안에는 끝난다 */
const PUSH_TRIES = 6;

export function createAccountSync(initial: Synced, deps: AccountSyncDeps): AccountSync {
  let synced = initial;
  let stopped = false;
  // 저장과 불러오기가 겹치면 늦게 온 옛 상태가 새 수정을 되돌린다. 하나씩 차례로 한다
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = (task: () => Promise<void>): Promise<void> => {
    const run = queue.then(() => (stopped ? undefined : task()));
    queue = run.catch(() => undefined);
    return run;
  };

  const dirty = (): boolean => !same(deps.read(), synced.state);
  const stash = (): void => {
    if (!stopped) deps.keep(dirty() ? { base: synced.state, mine: deps.read() } : null);
  };
  const adopt = (theirs: Synced): void => {
    const next = rebaseState(synced.state, deps.read(), theirs.state);
    synced = theirs;
    deps.replace(next);
    stash();
  };

  const pushAll = async (): Promise<void> => {
    for (let tries = 0; tries < PUSH_TRIES && dirty(); tries += 1) {
      const mine = deps.read();
      const version = await deps.save(mine, synced.version);
      if (stopped) return;
      if (version !== null) {
        synced = { state: mine, version };
        stash();
        continue;
      }
      const theirs = await deps.load();
      if (stopped) return;
      if (theirs) adopt(theirs);
      // 줄이 없어졌으면 이 화면의 것을 새로 저장한다
      else synced = { ...synced, version: null };
    }
    if (dirty()) throw new Error("다른 기기와 저장이 계속 겹쳤어요");
  };

  const pullNew = async (): Promise<void> => {
    const theirs = await deps.load();
    if (stopped || !theirs || theirs.version === synced.version) return;
    adopt(theirs);
  };

  return {
    dirty,
    stash,
    push: () => inTurn(pushAll),
    pull: () => inTurn(pullNew),
    stop: () => {
      stopped = true;
    },
  };
}
