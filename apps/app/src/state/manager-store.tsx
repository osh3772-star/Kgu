import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  createDemoStudentProfile,
  DEMO_PREPARED_IDS,
  isDemoStudent,
} from "@/content/demo-student";
import { SCHOLARSHIP_CATALOG } from "@/content/scholarship-catalog";
import { createAccountSync, type AccountSync, type Synced } from "@/lib/account-sync";
import { writeChatConsent } from "@/lib/chat-client";
import { mergeManagerStates } from "@/lib/calendar-mine";
import {
  createPrepared,
  DEFAULT_PROFILE,
  DEFAULT_STATE,
  ENTRY_MAX,
  findLinkedEntry,
  isReceivedActive,
  mergeCatalogWithSchedules,
  parseEntries,
  parseManagerState,
  toCalendarProfile,
  withCertificate,
  type CalendarEntry,
  type GoogleSyncState,
  type ManagerProfile,
  type ManagerState,
  type Prepared,
  type PreparedDoc,
  type PrepStatus,
  type Scholarship,
  type VaultFileMeta,
} from "@/lib/manager-engine";
import { OWNERLESS_COPY_KEY, readPending, writePending } from "@/lib/pending-copy";
import { applyProfilePatch } from "@/lib/profile-rules";
import { forNewRound, withPrepStatus, withReceived } from "@/lib/received-state";
import { currentTerm, gradedTerm } from "@/lib/school-term";
import { rebaseState } from "@/lib/state-rebase";
import { getSupabase } from "@/lib/supabase";
import {
  addSampleFiles,
  clearLocalFiles,
  exportBackup,
  importBackup,
  localFileStore,
  MAX_FILE_BYTES,
  type FileStore,
  type VaultStorage,
} from "@/lib/vault-db";
import {
  isRemoteFileId,
  loadRemoteState,
  RemoteStoreError,
  remoteFileStore,
  saveRemoteState,
} from "@/lib/vault-remote";
import { hasAccountRoom, isUnsafeFile } from "@/lib/vault-store";
import { useAppStore } from "@/state/app-store";

const STORAGE_KEY = "kgu-manager-v1";
const DEMO_PRESET_KEY = "kgu-manager-demo-preset-v1";
/** 합칠지 묻는 창을 "나중에"로 닫았다. 이 탭에서는 다시 묻지 않는다 */
const MERGE_LATER_KEY = "kgu-manager-merge-later";
const SAVE_DELAY_MS = 400;
/** 저장에 실패하면 이만큼 뒤에 저절로 다시 해 본다 */
const SAVE_RETRY_MS = 30_000;
/** 계정을 열지 못하면 이만큼 뒤에 다시 연다 */
const ACCOUNT_RETRY_MS = 10_000;
/** 다른 기기에서 고친 것을 다시 확인하는 최소 간격 */
const PULL_GAP_MS = 20_000;

export type NewFileInfo = {
  readonly cat: string;
  readonly docType: string;
  readonly issued: string;
  readonly certName: string;
};

export type PendingMerge = {
  readonly localState: ManagerState;
  readonly localFileCount: number;
};

type ManagerStoreValue = {
  readonly ready: boolean;
  readonly signedIn: boolean;
  readonly state: ManagerState;
  readonly catalog: readonly Scholarship[];
  /** 내 서류. 예시 파일은 데모 체험 중에만 들어 있다 */
  readonly files: readonly VaultFileMeta[];
  /** 서류함에 있는 모든 파일(예전에 넣은 예시 파일 포함) */
  readonly vaultFiles: readonly VaultFileMeta[];
  readonly storage: VaultStorage | null;
  readonly toast: string;
  /** 로그인했는데 계정을 아직 열지 못했다. 고친 것은 들고 있다가 열리면 저장한다 */
  readonly accountDown: boolean;
  /** 원격 저장 실패 상태(재시도 배너 표시용). */
  readonly saveError: boolean;
  readonly retrySave: () => Promise<boolean>;
  /** 아직 저장하지 않은 수정을 지금 계정에 저장한다. 로그아웃하기 전에 부른다 */
  readonly saveNow: () => Promise<boolean>;
  /** 비로그인 로컬 데이터와 기존 계정 데이터가 둘 다 있을 때 병합 선택 대기. */
  readonly pendingMerge: PendingMerge | null;
  /** later: 아무것도 지우지 않고 창만 닫는다. 다음에 로그인하면 다시 묻는다 */
  readonly resolveMerge: (choice: "merge" | "keep-account" | "later") => Promise<void>;
  readonly notify: (message: string) => void;
  /**
   * 내 정보를 고친다. 맞물린 칸(profile-rules)도 같이 바뀐다.
   * 목록이나 plan의 일부만 바꿀 때는 함수로 넘긴다. 기다리는 동안 바뀐 다른 칸을 옛 값으로 덮지 않는다
   */
  readonly setProfile: (patch: ProfilePatch) => void;
  readonly addCategory: (name: string) => string | null;
  readonly addCustom: (scholarship: Scholarship) => void;
  readonly removeCustom: (id: string) => void;
  readonly setReceived: (scholarship: Scholarship, received: boolean) => void;
  /** 내 캘린더에 일정·메모를 넣는다(동일 ref 활성 일정이 이미 있으면 null 반환 — 중복 차단). */
  readonly addEntry: (entry: Omit<CalendarEntry, "id">) => CalendarEntry | null;
  readonly updateEntry: (entry: CalendarEntry) => boolean;
  readonly markEntrySynced: (id: string, googleEventId: string | null, sync: GoogleSyncState) => void;
  readonly queueEntryDelete: (id: string, removeImmediately?: boolean) => void;
  readonly removeEntry: (id: string) => void;
  readonly addPrepared: (scholarship: Scholarship) => boolean;
  readonly updatePrepared: (id: string, patch: Partial<Pick<Prepared, "memo" | "deadline">>) => void;
  readonly setPrepStatus: (id: string, status: PrepStatus) => void;
  /** 지난 회차에 낸 장학금을 이번 회차 준비로 되돌린다 */
  readonly restartPrepared: (id: string, scholarship: Scholarship) => void;
  readonly setPreparedFile: (preparedId: string, docId: string, fileId: string) => void;
  readonly addPreparedDoc: (preparedId: string, name: string, cats: readonly string[]) => void;
  readonly removePreparedDoc: (preparedId: string, docId: string) => void;
  readonly removePrepared: (id: string) => void;
  readonly addFiles: (picked: readonly File[], info: NewFileInfo) => Promise<VaultFileMeta[]>;
  readonly updateFile: (meta: VaultFileMeta) => Promise<boolean>;
  readonly removeFile: (id: string) => Promise<boolean>;
  readonly readFile: (id: string) => Promise<Blob | null>;
  readonly downloadBackup: () => Promise<Blob | null>;
  /** 지금 정보를 백업으로 바꾼다. 되살리지 못한 서류 수를 준다. 백업 파일이 아니면 null */
  readonly restoreBackup: (file: File) => Promise<{ readonly failed: number } | null>;
  /** 1클릭 데모 학생 체험 중인지. 무엇을 눌러 보든 끝내기·로그인·백업 불러오기 전까지 그대로다 */
  readonly isDemoPreset: boolean;
  /** 덮어쓰기 경고가 필요한 기존 입력·서류 데이터가 있는지 */
  readonly hasUserData: boolean;
  readonly loadDemoStudent: () => Promise<boolean>;
  readonly clearDemoStudent: () => Promise<void>;
  /** 회원 탈퇴 직후 로컬 저장소·메모리 상태를 즉시 비운다(원격 재저장 방지 포함). */
  readonly clearAllLocalData: () => Promise<void>;
};

export type ProfilePatch = Partial<ManagerProfile> | ((now: ManagerProfile) => Partial<ManagerProfile>);

const ManagerStoreContext = createContext<ManagerStoreValue | null>(null);

/**
 * 앱 안에 넣은 웹 화면에서 쓴다(docs/app-plan.md). 정보는 앱이 한 벌만 들고 있고, 이 화면은 받아서 보여 주고 고친 것을 돌려준다.
 * 화면마다 따로 저장하면 앱의 다른 화면과 말이 갈린다.
 */
export type HostStore = {
  readonly state: ManagerState;
  readonly save: (state: ManagerState) => void;
  /** 앱에서 로그인했는지. 그러면 앱이 계정에 저장한다 */
  readonly signedIn: boolean;
  /** 앱 서류함의 목록. 파일은 앱에만 있다 */
  readonly files: readonly VaultFileMeta[];
};

type Backend =
  | { readonly kind: "local"; readonly store: FileStore }
  | { readonly kind: "host"; readonly store: FileStore }
  | {
      readonly kind: "account";
      readonly store: FileStore;
      readonly userId: string;
      readonly sync: AccountSync;
    };

export function makeId(prefix = ""): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replaceAll("-", "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}${Date.now().toString(36)}${random}`;
}

/** 이 브라우저의 저장소. 사생활 보호 설정으로 막혀 있으면 null */
function browserStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function readText(key: string): string | null {
  try {
    return browserStore()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeText(key: string, value: string | null): void {
  try {
    if (value === null) browserStore()?.removeItem(key);
    else browserStore()?.setItem(key, value);
  } catch {
    // 저장 공간이 모자라면 화면의 상태만 남는다
  }
}

type BrowserState = { readonly state: ManagerState; readonly saved: boolean };

function readSavedState(): BrowserState {
  // 누구의 것인지 모르는 예전 사본은 로그인 전 정보처럼 다뤄, 합칠지 학생에게 묻는다
  const raw = readText(STORAGE_KEY) ?? readText(OWNERLESS_COPY_KEY);
  if (!raw) return { state: DEFAULT_STATE, saved: false };
  try {
    return { state: parseManagerState(JSON.parse(raw)), saved: true };
  } catch {
    return { state: DEFAULT_STATE, saved: false };
  }
}

function clearSavedState(): void {
  writeText(STORAGE_KEY, null);
  writeText(OWNERLESS_COPY_KEY, null);
}

const readDemoPresetFlag = (): boolean => readText(DEMO_PRESET_KEY) === "1";
const writeDemoPresetFlag = (enabled: boolean): void => writeText(DEMO_PRESET_KEY, enabled ? "1" : null);

/** 합칠지 묻는 창을 이 탭에서 나중으로 미뤘는지. 새로 로그인하거나 탭을 새로 열면 다시 묻는다 */
function mergePutOff(userId: string): boolean {
  try {
    return window.sessionStorage.getItem(MERGE_LATER_KEY) === userId;
  } catch {
    return false;
  }
}

function putOffMerge(userId: string): void {
  try {
    window.sessionStorage.setItem(MERGE_LATER_KEY, userId);
  } catch {
    // 적어 두지 못하면 다음 새로고침 때 다시 묻는다
  }
}

function mapPrepared(
  list: readonly Prepared[],
  id: string,
  change: (item: Prepared) => Prepared,
): Prepared[] {
  return list.map((item) => (item.id === id ? change(item) : item));
}

function relinkFile(state: ManagerState, fromId: string, toId: string): ManagerState {
  return {
    ...state,
    prepared: state.prepared.map((item) => ({
      ...item,
      docs: item.docs.map((row) => (row.fileId === fromId ? { ...row, fileId: toId } : row)),
    })),
  };
}

type MovedFiles = { readonly state: ManagerState; readonly moved: number; readonly failed: number };

/** 이 브라우저의 서류를 계정으로 올린다. 준비함이 가리키던 파일 이름표도 같이 바꾼다 */
async function moveLocalFiles(to: FileStore, state: ManagerState, stillHere: () => boolean): Promise<MovedFiles> {
  const from = await localFileStore();
  let next = state;
  let moved = 0;
  let failed = 0;
  for (const meta of await from.list().catch(() => [])) {
    if (!stillHere()) break;
    const blob = isUnsafeFile(meta) ? null : await from.get(meta.id).catch(() => null);
    if (!blob) {
      failed += 1;
      continue;
    }
    let target = meta;
    if (!isRemoteFileId(meta.id)) {
      target = { ...meta, id: makeId("f") };
      next = relinkFile(next, meta.id, target.id);
    }
    try {
      await to.put(target, blob);
      moved += 1;
    } catch {
      failed += 1;
    }
  }
  return { state: next, moved, failed };
}

function hasMeaningfulLocalData(local: BrowserState, localFileCount: number): boolean {
  if (localFileCount > 0) return true;
  if (!local.saved) return false;
  // 칸을 하나씩 적어 두면 나중에 생긴 칸(자격증 이름, KGU+ 포인트, 들은 과목)을 빠뜨린다. 처음 값과 다르면 모두 센다
  const profile = local.state.profile as Record<string, unknown>;
  const empty = DEFAULT_PROFILE as Record<string, unknown>;
  const hasProfile = Object.keys(empty).some((key) => JSON.stringify(profile[key]) !== JSON.stringify(empty[key]));
  return (
    hasProfile ||
    local.state.custom.length > 0 ||
    local.state.prepared.length > 0 ||
    local.state.received.length > 0 ||
    local.state.entries.length > 0
  );
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof RemoteStoreError ? error.message : fallback;
}

export function ManagerStoreProvider({ children, host }: { children: ReactNode; host?: HostStore }) {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<ManagerState>(DEFAULT_STATE);
  const [files, setFiles] = useState<readonly VaultFileMeta[]>([]);
  const [storage, setStorage] = useState<VaultStorage | null>(null);
  const [toast, setToast] = useState("");
  const [saveError, setSaveError] = useState(false);
  const [accountDown, setAccountDown] = useState(false);
  const [pendingMerge, setPendingMerge] = useState<PendingMerge | null>(null);
  const [isDemoPreset, setIsDemoPreset] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const myFiles = useMemo(() => (isDemoPreset ? files : files.filter((file) => !file.sample)), [files, isDemoPreset]);
  const filesRef = useRef<readonly VaultFileMeta[]>([]);
  filesRef.current = myFiles;
  const stateRef = useRef<ManagerState>(DEFAULT_STATE);
  const backendRef = useRef<Backend | null>(null);
  /** 이 탭이 브라우저 저장소에 마지막으로 쓰거나 읽은 상태(로그인 전) */
  const localBase = useRef<ManagerState>(DEFAULT_STATE);
  /** 저장된 정보를 불러오는 사이에 학생이 고친 것. 불러온 뒤 그 위에 다시 올린다. 버리면 느린 인터넷에서 처음 넣은 값이 사라진다 */
  const early = useRef<((now: ManagerState) => ManagerState)[]>([]);
  const generation = useRef(0);
  const saveFailed = useRef(false);
  /** 계정을 열지 못했으면, 다시 열어 보는 함수 */
  const reopenAccount = useRef<(() => void) | null>(null);

  const hostRef = useRef(host);
  hostRef.current = host;
  /** 앱과 이 화면이 마지막으로 주고받은 상태 */
  const hostBase = useRef<ManagerState | null>(null);

  const { updateProfile: updateCalendarProfile, schedules: serverSchedules } = useAppStore();
  const calendarSync = useRef(updateCalendarProfile);
  calendarSync.current = updateCalendarProfile;

  /** 상태를 바꾸는 유일한 길. 화면을 다시 그리기 전에도 stateRef가 늘 최신이라, 늦게 끝난 요청이 옛 값으로 덮지 않는다 */
  const change = useCallback((next: ManagerState | ((now: ManagerState) => ManagerState)) => {
    if (typeof next === "function" && backendRef.current === null) early.current.push(next);
    stateRef.current = typeof next === "function" ? next(stateRef.current) : next;
    setState(stateRef.current);
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }
    toastTimer.current = setTimeout(() => setToast(""), 3000);
  }, []);

  const refreshFiles = useCallback(async () => {
    const backend = backendRef.current;
    if (!backend) return;
    const list = await backend.store.list().catch(() => null);
    if (list && backendRef.current === backend) {
      setFiles(list);
    }
  }, []);

  const saveNow = useCallback(async (): Promise<boolean> => {
    const backend = backendRef.current;
    if (backend?.kind !== "account") return true;
    try {
      await backend.sync.push();
      if (backendRef.current === backend) {
        saveFailed.current = false;
        setSaveError(false);
      }
      return true;
    } catch {
      if (backendRef.current === backend) {
        if (!saveFailed.current) notify("내 계정에 저장하지 못했어요. 이 브라우저에 두고 다시 저장해 볼게요");
        saveFailed.current = true;
        setSaveError(true);
      }
      return false;
    }
  }, [notify]);

  const retrySave = useCallback(async (): Promise<boolean> => {
    if (reopenAccount.current) {
      reopenAccount.current();
      return false;
    }
    const saved = await saveNow();
    notify(saved ? "내 계정에 다시 저장했어요" : "아직 계정에 저장하지 못했어요. 연결을 확인해 주세요");
    return saved;
  }, [notify, saveNow]);

  // 다른 탭·다른 기기와 맞춘다: 화면을 떠날 때 저장하고, 돌아오면 그사이 바뀐 것을 가져온다
  useEffect(() => {
    let lastPull = Date.now();
    const onOnline = (): void => {
      if (reopenAccount.current) reopenAccount.current();
      else void saveNow();
    };
    const onVisibility = (): void => {
      if (document.visibilityState === "hidden") {
        void saveNow();
        return;
      }
      if (reopenAccount.current) {
        reopenAccount.current();
        return;
      }
      const backend = backendRef.current;
      if (backend?.kind !== "account" || Date.now() - lastPull < PULL_GAP_MS) return;
      lastPull = Date.now();
      void backend.sync.pull().then(refreshFiles, () => undefined);
    };
    const onStorage = (event: StorageEvent): void => {
      if (event.key !== STORAGE_KEY || event.newValue === null || backendRef.current?.kind !== "local") return;
      const theirs = readSavedState().state;
      const base = localBase.current;
      localBase.current = theirs;
      change((mine) => rebaseState(base, mine, theirs));
      setIsDemoPreset(readDemoPresetFlag());
      void refreshFiles();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [change, refreshFiles, saveNow]);

  useEffect(() => {
    if (!saveError && !accountDown) return undefined;
    const timer = setInterval(() => (reopenAccount.current ? reopenAccount.current() : void saveNow()), accountDown ? ACCOUNT_RETRY_MS : SAVE_RETRY_MS);
    return () => clearInterval(timer);
  }, [accountDown, saveError, saveNow]);

  useEffect(() => {
    /** 지금 저장소에서 손을 뗀다. 앞 계정의 늦은 답이 다음 사람의 화면이나 계정을 건드리지 않게 가장 먼저 한다 */
    const leave = (): void => {
      if (backendRef.current?.kind === "account") backendRef.current.sync.stop();
      backendRef.current = null;
      reopenAccount.current = null;
      saveFailed.current = false;
      setReady(false);
    };

    const show = (backend: Backend, next: ManagerState, list: readonly VaultFileMeta[], merge: PendingMerge | null): void => {
      backendRef.current = backend;
      setAccountDown(false);
      setSaveError(false);
      setPendingMerge(merge);
      change(early.current.reduce((now, edit) => edit(now), next));
      early.current = [];
      setFiles(list);
      setIsDemoPreset(backend.kind === "local" && readDemoPresetFlag());
      setStorage(backend.store.kind);
      setReady(true);
    };

    const openLocal = async (gen: number): Promise<void> => {
      leave();
      setAccountDown(false);
      const store = await localFileStore();
      const { state: saved } = readSavedState();
      const list = await store.list().catch(() => []);
      if (generation.current !== gen) return;
      localBase.current = saved;
      show({ kind: "local", store }, saved, list, null);
    };

    /** 처음 만든 계정에 로그인 전 정보를 옮긴다. 그사이 다른 기기가 계정에 저장했으면 null(합칠지 묻는다) */
    const fillNewAccount = async (
      client: SupabaseClient,
      userId: string,
      remote: FileStore,
      local: ManagerState,
      gen: number,
    ): Promise<Synced | null> => {
      const files = await moveLocalFiles(remote, local, () => generation.current === gen);
      if (generation.current !== gen) return null;
      const version = await saveRemoteState(client, userId, files.state, null);
      if (version === null) return null;
      if (files.failed === 0) {
        clearSavedState();
        await clearLocalFiles().catch(() => undefined);
        notify(
          files.moved > 0
            ? `이 브라우저의 정보와 서류 ${files.moved}개를 내 계정으로 옮겼어요`
            : "이 브라우저의 정보를 내 계정으로 옮겼어요",
        );
      } else {
        notify(`서류 ${files.failed}개를 옮기지 못했어요. 로그아웃하면 이 브라우저에서 다시 볼 수 있어요`);
      }
      return { state: files.state, version };
    };

    const openAccount = async (client: SupabaseClient, userId: string, gen: number): Promise<void> => {
      leave();
      // 데모 학생 체험 중 로그인하면 가짜 데이터·예시 파일이 실제 계정으로 이관되지 않도록 먼저 비운다.
      // 학과나 학년을 자기 것으로 고쳤으면 지우지 않고, 아래에서 합칠지 묻는다.
      const demo = readDemoPresetFlag();
      if (demo && isDemoStudent(readSavedState().state.profile)) {
        clearSavedState();
        await clearLocalFiles().catch(() => undefined);
      }
      writeDemoPresetFlag(false);
      const remote = remoteFileStore(client, userId);
      try {
        let saved: Synced | null = await loadRemoteState(client, userId);
        // 지난번에 저장하지 못한 내 수정. 계정의 최신 상태 위에 내가 고친 것만 올린다
        const store = browserStore();
        const pending = store ? readPending(store, userId) : null;
        const local = readSavedState();
        const localFiles = await (await localFileStore()).list().catch(() => []);
        const hasLocal = hasMeaningfulLocalData(local, localFiles.length);
        // 데모에서 고쳐 쓴 정보에는 가상 자격증·포인트가 섞여 있다. 새 계정에도 저절로 옮기지 않는다
        if (hasLocal && !saved && !pending && !demo) {
          saved = await fillNewAccount(client, userId, remote, local.state, gen);
          saved ??= await loadRemoteState(client, userId);
        }
        const left = readSavedState();
        const conflict =
          hasLocal && left.saved && !mergePutOff(userId)
            ? { localState: left.state, localFileCount: localFiles.length }
            : null;
        const list = await remote.list();
        if (generation.current !== gen) return;
        const synced: Synced = saved ?? { state: DEFAULT_STATE, version: null };
        const sync = createAccountSync(synced, {
          load: () => loadRemoteState(client, userId),
          save: (next, version) => saveRemoteState(client, userId, next, version),
          read: () => stateRef.current,
          replace: change,
          keep: (copy) => {
            const keeper = browserStore();
            if (keeper) writePending(keeper, userId, copy);
          },
        });
        const next = pending ? rebaseState(pending.base, pending.mine, synced.state) : synced.state;
        show({ kind: "account", store: remote, userId, sync }, next, list, conflict);
      } catch {
        if (generation.current !== gen) return;
        // 로그인 전 화면으로 바꾸면 내 정보가 사라진 것처럼 보이고, 거기 새로 넣은 값은 나중에 계정의 옛 값에 밀린다
        setAccountDown(true);
        reopenAccount.current = () => void openAccount(client, userId, ++generation.current);
      }
    };

    const given = hostRef.current;
    if (given) {
      const gen = ++generation.current;
      void localFileStore().then((store) => {
        if (generation.current !== gen) return;
        hostBase.current = given.state;
        show({ kind: "host", store }, given.state, given.files, null);
      });
      return () => {
        generation.current += 1;
      };
    }

    const client = getSupabase();
    if (!client) {
      void openLocal(++generation.current);
      return;
    }
    let currentUser: string | null | undefined;
    const apply = (userId: string | null) => {
      if (userId === currentUser) return;
      // 다른 사람으로 바뀌는 사이에 고친 것은 다음 사람에게 넘기지 않는다
      if (currentUser !== undefined) early.current = [];
      currentUser = userId;
      const gen = ++generation.current;
      if (userId) {
        void openAccount(client, userId, gen);
      } else {
        void openLocal(gen);
      }
    };
    void client.auth.getSession().then(
      ({ data }) => apply(data.session?.user.id ?? null),
      () => apply(null),
    );
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      const userId = session?.user.id ?? null;
      setTimeout(() => apply(userId), 0);
    });
    return () => {
      generation.current += 1;
      data.subscription.unsubscribe();
    };
  }, [change, notify]);

  // 앱의 다른 화면이나 다른 기기에서 바뀐 것을 받는다. 그사이 여기서 고친 칸은 지킨다
  const hostState = host?.state;
  const hostFiles = host?.files;
  const signedInApp = host?.signedIn === true;
  useEffect(() => {
    const base = hostBase.current;
    if (!hostState || !base || hostState === base) return;
    hostBase.current = hostState;
    change((mine) => rebaseState(base, mine, hostState));
  }, [change, hostState]);
  useEffect(() => {
    if (hostFiles) setFiles(hostFiles);
  }, [hostFiles]);

  useEffect(() => {
    const backend = backendRef.current;
    if (!ready || !backend) return undefined;
    if (backend.kind === "host") {
      // 앱이 보낸 것을 방금 합쳤으면 화면에 그려진 state는 한발 늦다. 늘 최신인 stateRef를 보낸다
      const mine = stateRef.current;
      // 앱이 되돌려 준 내 수정에 다시 답하면 끝없이 주고받는다
      if (JSON.stringify(mine) !== JSON.stringify(hostBase.current)) {
        hostBase.current = mine;
        hostRef.current?.save(mine);
      }
      return undefined;
    }
    if (backend.kind === "local") {
      localBase.current = state;
      writeText(STORAGE_KEY, JSON.stringify(state));
      return undefined;
    }
    // 저장이 끝나기 전에 창을 닫아도 잃지 않게 이 브라우저에 먼저 적어 둔다
    backend.sync.stash();
    if (!backend.sync.dirty()) return undefined;
    const timer = setTimeout(() => void saveNow(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready, state, saveNow]);

  // ManagerState.profile을 AppStore의 단일 프로필 뷰로 항상 동기화한다.
  useEffect(() => {
    if (ready) {
      calendarSync.current(toCalendarProfile(state.profile));
    }
  }, [ready, state.profile]);

  const resolveMerge = useCallback(
    async (choice: "merge" | "keep-account" | "later") => {
      const backend = backendRef.current;
      setPendingMerge(null);
      if (!pendingMerge || backend?.kind !== "account") return;
      if (choice === "later") {
        putOffMerge(backend.userId);
        notify("그대로 두었어요. 다음에 로그인하면 다시 물어볼게요");
        return;
      }
      if (choice === "keep-account") {
        clearSavedState();
        await clearLocalFiles().catch(() => undefined);
        notify("계정 데이터만 유지하고 이 브라우저 임시 사본을 비웠어요");
        return;
      }
      const moved = await moveLocalFiles(backend.store, pendingMerge.localState, () => backendRef.current === backend);
      if (backendRef.current !== backend) return;
      change((now) => mergeManagerStates(now, moved.state));
      await refreshFiles();
      if (!(await saveNow())) return;
      // 계정에 다 들어간 것을 확인한 뒤에만 지운다. 남은 서류가 있으면 다음에 다시 묻는다
      if (moved.failed === 0) {
        clearSavedState();
        await clearLocalFiles().catch(() => undefined);
      }
      notify(
        moved.failed > 0
          ? `정보는 합쳤지만 서류 ${moved.failed}개는 옮기지 못했어요`
          : moved.moved > 0
            ? `이 브라우저의 정보와 서류 ${moved.moved}개를 합쳤어요`
            : "이 브라우저의 정보를 내 계정과 합쳤어요",
      );
    },
    [change, notify, pendingMerge, refreshFiles, saveNow],
  );

  const catalog = useMemo(() => {
    const base = mergeCatalogWithSchedules(SCHOLARSHIP_CATALOG, serverSchedules);
    return [...base, ...state.custom];
  }, [serverSchedules, state.custom]);

  const clearAllLocalData = useCallback(async (): Promise<void> => {
    // 기다리던 저장이 삭제된 계정에 다시 저장하거나 사본을 남기지 않도록 먼저 끊는다.
    const backend = backendRef.current;
    backendRef.current = null;
    if (backend?.kind === "account") {
      backend.sync.stop();
      const store = browserStore();
      if (store) writePending(store, backend.userId, null);
    }
    saveFailed.current = false;
    setSaveError(false);
    setPendingMerge(null);
    clearSavedState();
    writeChatConsent(false);
    writeDemoPresetFlag(false);
    await clearLocalFiles().catch(() => undefined);
    change(DEFAULT_STATE);
    setFiles([]);
    setIsDemoPreset(false);
    setStorage(null);
  }, [change]);

  const hasUserData = useMemo(
    () => hasMeaningfulLocalData({ state, saved: true }, files.length),
    [state, files.length],
  );

  const value = useMemo<ManagerStoreValue>(() => {
    const store = (): FileStore | null => backendRef.current?.store ?? null;
    const setProfile = (patch: ProfilePatch): void => {
      change((now) => ({
        ...now,
        profile: applyProfilePatch(now.profile, typeof patch === "function" ? patch(now.profile) : patch),
      }));
    };
    /** 서류함에 이름을 적어 올린 자격증을 내 정보에도 넣는다. 따로 두면 서류는 있는데 "자격증을 따면 신청할 수 있어요"가 뜬다 */
    const linkCertificate = (info: Pick<NewFileInfo, "cat" | "certName">): void => {
      if (info.cat !== "cert" || !info.certName.trim()) return;
      setProfile((now) => withCertificate(now, info.certName));
    };
    return {
      ready,
      signedIn: storage === "account" || signedInApp,
      state,
      catalog,
      files: myFiles,
      vaultFiles: files,
      storage,
      toast,
      accountDown,
      saveError,
      retrySave,
      saveNow,
      pendingMerge,
      resolveMerge,
      notify,
      setProfile,
      addCategory: (name) => {
        const trimmed = name.trim();
        if (!trimmed) return null;
        const found = stateRef.current.cats.find((cat) => cat.name === trimmed);
        if (found) return found.id;
        const id = makeId("u_");
        change((prev) => ({ ...prev, cats: [...prev.cats, { id, name: trimmed }] }));
        return id;
      },
      addCustom: (scholarship) => {
        change((prev) => ({ ...prev, custom: [...prev.custom, scholarship] }));
      },
      removeCustom: (id) => {
        change((prev) => ({
          ...prev,
          custom: prev.custom.filter((item) => item.id !== id),
          prepared: prev.prepared.filter((item) => item.sid !== id),
          received: prev.received.filter((item) => item !== id && !item.startsWith(`${id}__`)),
        }));
      },
      setReceived: (scholarship, received) => change((prev) => withReceived(prev, scholarship, received, Date.now())),
      addEntry: (draft) => {
        if (findLinkedEntry(stateRef.current.entries, draft.ref, catalog)) return null;
        const entry = parseEntries([{ ...draft, id: makeId("e") }])[0] ?? null;
        if (!entry || stateRef.current.entries.length >= ENTRY_MAX) return null;
        change((prev) => ({ ...prev, entries: parseEntries([...prev.entries, entry]) }));
        return entry;
      },
      updateEntry: (entry) => {
        const parsed = parseEntries([entry])[0];
        if (!parsed) return false;
        change((prev) => ({
          ...prev,
          entries: parseEntries(prev.entries.map((item) => (item.id === parsed.id ? parsed : item))),
        }));
        return true;
      },
      markEntrySynced: (id, googleEventId, sync) => {
        change((prev) => ({
          ...prev,
          entries: prev.entries.map((item) =>
            item.id === id
              ? {
                  ...item,
                  googleEventId: googleEventId ?? item.googleEventId ?? null,
                  googleSync: sync,
                }
              : item,
          ),
        }));
      },
      queueEntryDelete: (id, removeImmediately = false) => {
        change((prev) => ({
          ...prev,
          entries: removeImmediately
            ? prev.entries.filter((item) => item.id !== id)
            : prev.entries.map((item) =>
                item.id === id
                  ? { ...item, deleted: true, googleSync: "pending_delete" as const }
                  : item,
              ),
        }));
      },
      removeEntry: (id) => {
        change((prev) => ({ ...prev, entries: prev.entries.filter((item) => item.id !== id) }));
      },
      addPrepared: (scholarship) => {
        if (stateRef.current.prepared.some((item) => item.sid === scholarship.id)) {
          return false;
        }
        const prepared = createPrepared(scholarship, filesRef.current, () => makeId("p"));
        change((prev) => ({ ...prev, prepared: [prepared, ...prev.prepared] }));
        return true;
      },
      updatePrepared: (id, patch) => {
        change((prev) => ({ ...prev, prepared: mapPrepared(prev.prepared, id, (item) => ({ ...item, ...patch })) }));
      },
      setPrepStatus: (id, status) => {
        change((prev) => ({ ...prev, prepared: mapPrepared(prev.prepared, id, (item) => withPrepStatus(item, status, Date.now())) }));
      },
      restartPrepared: (id, scholarship) => {
        change((prev) => ({ ...prev, prepared: mapPrepared(prev.prepared, id, (item) => forNewRound(item, scholarship, Date.now())) }));
      },
      setPreparedFile: (preparedId, docId, fileId) => {
        change((prev) => ({
          ...prev,
          prepared: mapPrepared(prev.prepared, preparedId, (item) => ({
            ...item,
            docs: item.docs.map((row) => (row.id === docId ? { ...row, fileId } : row)),
          })),
        }));
      },
      addPreparedDoc: (preparedId, name, cats) => {
        const row: PreparedDoc = { id: makeId("d"), name, cats, fileId: "" };
        change((prev) => ({
          ...prev,
          prepared: mapPrepared(prev.prepared, preparedId, (item) => ({
            ...item,
            docs: [...item.docs, row],
          })),
        }));
      },
      removePreparedDoc: (preparedId, docId) => {
        change((prev) => ({
          ...prev,
          prepared: mapPrepared(prev.prepared, preparedId, (item) => ({
            ...item,
            docs: item.docs.filter((row) => row.id !== docId),
          })),
        }));
      },
      removePrepared: (id) => {
        change((prev) => ({ ...prev, prepared: prev.prepared.filter((item) => item.id !== id) }));
      },
      addFiles: async (picked, info) => {
        const target = store();
        if (!target) return [];
        const added: VaultFileMeta[] = [];
        const now = Date.now();
        for (const [index, file] of picked.entries()) {
          if (isUnsafeFile(file)) {
            notify(`${file.name}: 열면 실행될 수 있는 파일이라 받지 않아요. PDF나 사진으로 올려 주세요`);
            continue;
          }
          if (file.size > MAX_FILE_BYTES) {
            notify(`${file.name}: 30MB보다 커서 넣지 않았어요`);
            continue;
          }
          if (target.kind === "account" && !hasAccountRoom([...files, ...added], file.size)) {
            notify("서류함은 한 사람당 100개, 200MB까지예요. 안 쓰는 파일을 지우고 다시 올려 주세요");
            break;
          }
          const meta: VaultFileMeta = {
            id: makeId("f"),
            name: file.name,
            size: file.size,
            type: file.type,
            cat: info.cat,
            docType: info.docType,
            issued: info.issued,
            added: now + index,
            certName: info.certName,
            sample: false,
          };
          try {
            await target.put(meta, file);
            added.push(meta);
          } catch {
            notify(
              target.kind === "account"
                ? `${file.name}: 올리지 못했어요(인터넷 연결 확인)`
                : `${file.name}: 저장하지 못했어요(브라우저 저장 공간 확인)`,
            );
          }
        }
        if (added.length > 0) linkCertificate(info);
        await refreshFiles();
        return added;
      },
      updateFile: async (meta) => {
        const target = store();
        if (!target) return false;
        try {
          await target.updateMeta(meta);
        } catch (error) {
          notify(errorText(error, "파일 정보를 고치지 못했어요"));
          return false;
        }
        linkCertificate(meta);
        await refreshFiles();
        return true;
      },
      removeFile: async (id) => {
        const target = store();
        if (!target) return false;
        try {
          await target.remove(id);
        } catch (error) {
          notify(errorText(error, "파일을 지우지 못했어요"));
          return false;
        }
        change((prev) => ({
          ...prev,
          prepared: prev.prepared.map((item) => ({
            ...item,
            docs: item.docs.map((row) => (row.fileId === id ? { ...row, fileId: "" } : row)),
          })),
        }));
        await refreshFiles();
        return true;
      },
      readFile: async (id) => {
        const target = store();
        return target ? target.get(id).catch(() => null) : null;
      },
      downloadBackup: async () => {
        const target = store();
        if (!target) return null;
        try {
          return await exportBackup(stateRef.current, target);
        } catch {
          notify("백업 파일을 만들지 못했어요");
          return null;
        }
      },
      restoreBackup: async (file) => {
        const target = store();
        const imported = target ? await importBackup(file, target) : null;
        if (!imported) return null;
        change(parseManagerState(imported.state));
        writeDemoPresetFlag(false);
        setIsDemoPreset(false);
        await refreshFiles();
        return { failed: imported.failed };
      },
      isDemoPreset,
      hasUserData,
      loadDemoStudent: async () => {
        if (backendRef.current?.kind === "account") {
          notify("로그인한 계정에서는 데모 예시를 덮어쓸 수 없어요. 로그아웃 후 체험해 주세요");
          return false;
        }
        const target = store();
        const nowMs = Date.now();
        let nextFiles = filesRef.current;
        if (target) {
          try {
            await addSampleFiles(target, () => makeId("f"), nowMs);
            nextFiles = await target.list();
            if (backendRef.current?.store === target) {
              setFiles(nextFiles);
            }
          } catch {
            // 예시 파일 추가에 실패해도 프로필 체험은 이어서 진행한다.
          }
        }
        const prepared = DEMO_PREPARED_IDS.flatMap((sid) => {
          const scholarship = catalog.find((item) => item.id === sid);
          return scholarship ? [createPrepared(scholarship, nextFiles, () => makeId("p"))] : [];
        });
        change({
          ...DEFAULT_STATE,
          // 데모 학생은 늘 이번 학기의 정보다. 옛 성적이라고 묻지 않는다
          profile: { ...createDemoStudentProfile(), gradesTerm: gradedTerm(nowMs), standingTerm: currentTerm(nowMs) },
          prepared,
        });
        if (backendRef.current?.kind === "local") {
          writeDemoPresetFlag(true);
        }
        setIsDemoPreset(true);
        notify("경기대 3학년 데모 학생 정보와 예시 서류를 불러왔어요");
        return true;
      },
      clearDemoStudent: async () => {
        if (backendRef.current?.kind === "account") {
          setIsDemoPreset(false);
          return;
        }
        const target = store();
        if (target) {
          const currentFiles = await target.list().catch(() => filesRef.current);
          for (const meta of currentFiles) {
            if (meta.sample) {
              await target.remove(meta.id).catch(() => undefined);
            }
          }
          await refreshFiles();
        }
        clearSavedState();
        writeDemoPresetFlag(false);
        change(DEFAULT_STATE);
        setIsDemoPreset(false);
        notify("데모 학생 데이터를 초기화했어요");
      },
      clearAllLocalData,
    };
  }, [
    ready,
    state,
    catalog,
    files,
    myFiles,
    storage,
    signedInApp,
    toast,
    accountDown,
    saveError,
    retrySave,
    saveNow,
    pendingMerge,
    resolveMerge,
    isDemoPreset,
    hasUserData,
    clearAllLocalData,
    change,
    notify,
    refreshFiles,
  ]);

  return <ManagerStoreContext.Provider value={value}>{children}</ManagerStoreContext.Provider>;
}

export function useManager(): ManagerStoreValue {
  const ctx = useContext(ManagerStoreContext);
  if (!ctx) {
    throw new Error("ManagerStoreProvider 안에서 useManager를 호출해야 합니다.");
  }
  return ctx;
}

export { isReceivedActive };
