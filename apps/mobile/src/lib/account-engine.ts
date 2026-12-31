import { createAccountSync, type AccountSync, type Synced } from "@/lib/account-sync.ts";
import { mergeManagerStates } from "@/lib/calendar-mine.ts";
import { DEFAULT_STATE, type ManagerState, type VaultFileMeta } from "@/lib/manager-engine.ts";
import { rebaseState, same } from "@/lib/state-rebase.ts";

import { NO_JOBS, syncFiles, type AccountFiles, type FileJobs, type PhoneFiles } from "~/lib/cloud-files.ts";
import type { Store } from "~/lib/store.ts";

/**
 * 휴대폰의 정보와 계정을 맞춘다. 고치는 규칙은 웹과 같은 것을 쓴다(account-sync, state-rebase).
 * 휴대폰 기능도 Supabase도 모르는 순수한 흐름이라 node --test로 두 기기와 끊김, 앱 꺼짐을 흉내 내 검사한다.
 */

/**
 * 휴대폰의 정보가 누구 것이고, 마지막으로 계정과 같았던 때 어땠는지.
 * 지금 상태(manager)와 다른 만큼이 아직 저장하지 못한 수정이다. 그래서 앱이 꺼졌다 켜져도 무엇을 올릴지 안다.
 */
export type Link = {
  readonly userId: string;
  readonly base: ManagerState;
  /** 이 사람의 것을 치우다가 앱이 꺼졌으면, 켜질 때 마저 치운다. 반쯤 치운 것을 다음 사람에게 섞지 않으려는 것이다 */
  readonly leaving?: boolean;
};
/** 저장하지 못한 채 다른 사람이 로그인했을 때 따로 치워 둔 것. 그 사람이 다시 로그인하면 이어서 저장한다 */
export type Parked = { readonly base: ManagerState; readonly mine: ManagerState; readonly documents: readonly VaultFileMeta[]; readonly jobs: FileJobs };

export type Saving = "saved" | "waiting" | "offline";
export type Remote = {
  /** 계정에 저장된 줄이 없으면 null. 로그인이 풀렸거나 끊겼으면 null이 아니라 오류를 던져야 한다 */
  readonly load: () => Promise<Synced | null>;
  readonly save: (state: ManagerState, version: string | null) => Promise<string | null>;
  readonly files: AccountFiles;
};
export type EngineDeps = {
  readonly manager: Store<ManagerState>;
  readonly documents: Store<readonly VaultFileMeta[]>;
  readonly jobs: Store<FileJobs>;
  readonly link: Store<Link | null>;
  readonly parked: Store<Readonly<Record<string, Parked>>>;
  readonly phone: PhoneFiles;
  readonly remoteOf: (userId: string) => Remote;
  readonly onSaving: (saving: Saving) => void;
};
export type Engine = {
  /** 이 사람의 계정을 연다. 처음이면 휴대폰에 넣어 둔 것으로 계정의 빈칸을 채운다 */
  readonly open: (userId: string) => Promise<boolean>;
  /** 로그인이 풀렸다. 정보는 휴대폰에 두고, 같은 사람이 다시 로그인하면 이어서 저장한다 */
  readonly close: () => void;
  /** 고친 것을 지금 저장한다 */
  readonly flush: () => Promise<boolean>;
  /** 다른 기기에서 바뀐 것을 가져오고, 고친 것을 저장한다 */
  readonly refresh: () => Promise<boolean>;
  /** 휴대폰에만 있고 계정에 없는 것이 있는지 */
  readonly unsaved: () => boolean;
  /** 로그아웃·탈퇴: 이 사람의 정보와 서류를 휴대폰에서 지운다 */
  readonly erase: () => void;
};

const SAVE_DELAY_MS = 800;
const RETRY_MS = 20_000;

export function createEngine({ manager, documents, jobs, link, parked, phone, remoteOf, onSaving }: EngineDeps): Engine {
  let userId: string | null = null;
  let sync: AccountSync | null = null;
  /** 사람이 바뀔 때마다 커진다. 앞사람의 늦은 답을 알아보고 버린다 */
  let turn = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  const edited = (): boolean => {
    const known = link.get();
    return known !== null && !same(manager.get(), known.base);
  };
  const hasJobs = (): boolean => jobs.get().up.length + jobs.get().gone.length > 0;
  const unsaved = (): boolean => edited() || (link.get() !== null && hasJobs());

  const unpark = (id: string): void => parked.set((now) => Object.fromEntries(Object.entries(now).filter(([key]) => key !== id)));

  /** 치우기로 적어 둔 사람의 것을 휴대폰에서 지운다. 몇 번을 해도 같다 */
  const clear = (): void => {
    const known = link.get();
    if (!known?.leaving) return;
    const keep = parked.get()[known.userId]?.jobs.up ?? [];
    documents.get().filter(({ id }) => !keep.includes(id)).forEach(phone.erase);
    manager.set(() => DEFAULT_STATE);
    documents.set(() => []);
    jobs.set(() => NO_JOBS);
    link.set(() => null);
  };
  const leave = (keepUnsaved: boolean): void => {
    const known = link.get();
    if (!known) return;
    if (keepUnsaved && unsaved()) {
      const { up } = jobs.get();
      const mine: Parked = { base: known.base, mine: manager.get(), documents: documents.get().filter(({ id }) => up.includes(id)), jobs: jobs.get() };
      parked.set((now) => ({ ...now, [known.userId]: mine }));
    }
    link.set(() => ({ ...known, leaving: true }));
    clear();
  };

  const connect = async (id: string, remote: Remote, mine: number): Promise<void> => {
    const theirs = await remote.load();
    if (turn !== mine) return;
    const known = link.get();
    const kept = known ? undefined : parked.get()[id];
    const here = manager.get();
    let next = here;
    if (known) {
      if (theirs) next = rebaseState(known.base, here, theirs.state);
    } else {
      const start = kept ? rebaseState(kept.base, kept.mine, theirs?.state ?? kept.base) : theirs?.state;
      if (start) next = mergeManagerStates(start, here);
      if (kept) documents.set((now) => [...kept.documents, ...now.filter((file) => !kept.documents.some((item) => item.id === file.id))]);
      jobs.set(() => ({ up: documents.get().map((file) => file.id), gone: kept?.jobs.gone ?? [] }));
    }
    // 합친 정보를 먼저 적고 기준을 나중에 적는다. 사이에 앱이 꺼져도 합치기를 한 번 더 할 뿐이다.
    // 거꾸로 적으면 다른 기기의 수정을 내가 되돌린 것으로 알고 계정에서 지운다
    manager.set(() => next);
    link.set(() => ({ userId: id, base: theirs?.state ?? DEFAULT_STATE }));
    unpark(id);
    sync = createAccountSync(theirs ?? { state: DEFAULT_STATE, version: null }, {
      load: remote.load,
      save: remote.save,
      read: manager.get,
      replace: (state) => manager.set(() => state),
      keep: (copy) => link.set((now) => now && { ...now, base: copy?.base ?? manager.get() }),
    });
  };

  const plan = (ms: number, pull: boolean): void => {
    clearTimeout(timer);
    timer = setTimeout(() => void run(pull), ms);
  };
  /** 한 번에 하나씩. 저장과 불러오기가 겹치면 늦게 온 옛 답이 새 수정을 되돌린다 */
  const run = (pull: boolean): Promise<boolean> => {
    const mine = turn;
    const task = async (): Promise<boolean> => {
      if (turn !== mine || userId === null) return false;
      const remote = remoteOf(userId);
      const stillHere = (): boolean => turn === mine;
      const before = link.get()?.base;
      try {
        const first = sync === null;
        if (first) await connect(userId, remote, mine);
        else if (pull) await sync?.pull();
        if (!stillHere()) return false;
        await sync?.push();
        if (stillHere() && (first || pull || hasJobs())) await syncFiles({ documents, jobs, phone, account: remote.files, stillHere });
        if (!stillHere()) return false;
        onSaving(edited() ? "waiting" : "saved");
        return true;
      } catch {
        if (!stillHere()) return false;
        // 저장되는 동안에도 계속 고치고 있으면 끊긴 것이 아니다. 곧 이어서 저장한다
        const moving = link.get()?.base !== before;
        onSaving(moving ? "waiting" : "offline");
        plan(moving ? SAVE_DELAY_MS : RETRY_MS, true);
        return false;
      }
    };
    const result = queue.then(task);
    queue = result;
    return result;
  };
  const stop = (): void => {
    turn += 1;
    clearTimeout(timer);
    sync?.stop();
    sync = null;
    userId = null;
  };

  const onEdit = (): void => {
    if (userId === null || !unsaved()) return;
    onSaving("waiting");
    plan(SAVE_DELAY_MS, false);
  };
  manager.subscribe(onEdit);
  jobs.subscribe(onEdit);
  clear();

  return {
    open: (id) => {
      stop();
      clear();
      if (link.get() && link.get()?.userId !== id) leave(true);
      userId = id;
      onSaving("waiting");
      return run(true);
    },
    close: stop,
    flush: () => (unsaved() ? run(false) : Promise.resolve(true)),
    refresh: () => run(true),
    unsaved,
    erase: () => {
      const id = userId ?? link.get()?.userId;
      stop();
      leave(false);
      if (!id) return;
      parked.get()[id]?.documents.forEach(phone.erase);
      unpark(id);
    },
  };
}
