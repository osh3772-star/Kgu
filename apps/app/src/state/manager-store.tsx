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
import { mergeManagerStates } from "@/lib/calendar-mine";
import {
  createPrepared,
  DEFAULT_PROFILE,
  DEFAULT_STATE,
  ENTRY_MAX,
  findEntryByRef,
  isReceivedActive,
  mergeCatalogWithSchedules,
  parseEntries,
  parseManagerState,
  parseReceived,
  receivedKey,
  toCalendarProfile,
  withCertificate,
  type CalendarEntry,
  type GoogleSyncState,
  type ManagerProfile,
  type ManagerState,
  type Prepared,
  type PreparedDoc,
  type Scholarship,
  type VaultFileMeta,
} from "@/lib/manager-engine";
import { withType1Received } from "@/lib/mirae-jobkki";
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
  stateToRow,
} from "@/lib/vault-remote";
import { useAppStore } from "@/state/app-store";

const STORAGE_KEY = "kgu-manager-v1";
const DIRTY_KEY = "kgu-manager-dirty-v1";
const DEMO_PRESET_KEY = "kgu-manager-demo-preset-v1";
const SAVE_DELAY_MS = 400;

const BLOCKED_UPLOAD_MIMES = new Set([
  "image/svg+xml",
  "text/html",
  "application/xhtml+xml",
  "text/javascript",
  "application/javascript",
  "application/x-msdownload",
]);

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
  readonly files: readonly VaultFileMeta[];
  readonly storage: VaultStorage | null;
  readonly toast: string;
  /** 원격 저장 실패 상태(재시도 배너 표시용). */
  readonly saveError: boolean;
  readonly retrySave: () => Promise<boolean>;
  /** 비로그인 로컬 데이터와 기존 계정 데이터가 둘 다 있을 때 병합 선택 대기. */
  readonly pendingMerge: PendingMerge | null;
  readonly resolveMerge: (choice: "merge" | "keep-account") => Promise<void>;
  readonly notify: (message: string) => void;
  readonly setProfile: (patch: Partial<ManagerProfile>) => void;
  readonly addCategory: (name: string) => string | null;
  readonly addCustom: (scholarship: Scholarship) => void;
  readonly removeCustom: (id: string) => void;
  readonly setReceived: (scholarshipId: string, received: boolean, scholarship?: Scholarship) => void;
  /** 내 캘린더에 일정·메모를 넣는다(동일 ref 활성 일정이 이미 있으면 null 반환 — 중복 차단). */
  readonly addEntry: (entry: Omit<CalendarEntry, "id">) => CalendarEntry | null;
  readonly updateEntry: (entry: CalendarEntry) => boolean;
  readonly markEntrySynced: (id: string, googleEventId: string | null, sync: GoogleSyncState) => void;
  readonly queueEntryDelete: (id: string, removeImmediately?: boolean) => void;
  readonly removeEntry: (id: string) => void;
  readonly addPrepared: (scholarship: Scholarship) => boolean;
  readonly updatePrepared: (id: string, patch: Partial<Pick<Prepared, "status" | "memo" | "deadline">>) => void;
  readonly setPreparedFile: (preparedId: string, docId: string, fileId: string) => void;
  readonly addPreparedDoc: (preparedId: string, name: string, cats: readonly string[]) => void;
  readonly removePreparedDoc: (preparedId: string, docId: string) => void;
  readonly removePrepared: (id: string) => void;
  readonly addFiles: (picked: readonly File[], info: NewFileInfo) => Promise<VaultFileMeta[]>;
  readonly updateFile: (meta: VaultFileMeta) => Promise<boolean>;
  readonly removeFile: (id: string) => Promise<boolean>;
  readonly readFile: (id: string) => Promise<Blob | null>;
  readonly addSamples: () => Promise<number | null>;
  readonly downloadBackup: () => Promise<Blob | null>;
  readonly restoreBackup: (file: File) => Promise<boolean>;
  /** 1클릭 데모 학생 체험 중인지. 무엇을 눌러 보든 끝내기·로그인·백업 불러오기 전까지 그대로다 */
  readonly isDemoPreset: boolean;
  /** 덮어쓰기 경고가 필요한 기존 입력·서류 데이터가 있는지 */
  readonly hasUserData: boolean;
  readonly loadDemoStudent: () => Promise<boolean>;
  readonly clearDemoStudent: () => Promise<void>;
  /** 회원 탈퇴 직후 로컬 저장소·메모리 상태를 즉시 비운다(원격 재저장 방지 포함). */
  readonly clearAllLocalData: () => Promise<void>;
};

const ManagerStoreContext = createContext<ManagerStoreValue | null>(null);

type Backend =
  | { readonly kind: "local"; readonly store: FileStore }
  | {
      readonly kind: "account";
      readonly store: FileStore;
      readonly client: SupabaseClient;
      readonly userId: string;
    };

export function makeId(prefix = ""): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replaceAll("-", "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}${Date.now().toString(36)}${random}`;
}

function readSavedState(key = STORAGE_KEY): { state: ManagerState; saved: boolean } {
  if (typeof window === "undefined" || !window.localStorage) {
    return { state: DEFAULT_STATE, saved: false };
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return { state: DEFAULT_STATE, saved: false };
    }
    return { state: parseManagerState(JSON.parse(raw)), saved: true };
  } catch {
    return { state: DEFAULT_STATE, saved: false };
  }
}

function writeDirtyState(state: ManagerState): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(DIRTY_KEY, JSON.stringify(state));
  } catch {
    // 저장 공간 제한 시 메모리 상태 유지
  }
}

function clearSavedState(key = STORAGE_KEY): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // 무시
  }
}

function readDemoPresetFlag(): boolean {
  if (typeof window === "undefined" || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(DEMO_PRESET_KEY) === "1";
  } catch {
    return false;
  }
}

function writeDemoPresetFlag(enabled: boolean): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    if (enabled) {
      window.localStorage.setItem(DEMO_PRESET_KEY, "1");
    } else {
      window.localStorage.removeItem(DEMO_PRESET_KEY);
    }
  } catch {
    // 무시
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

function hasMeaningfulLocalData(local: { state: ManagerState; saved: boolean }, localFileCount: number): boolean {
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

export function ManagerStoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<ManagerState>(DEFAULT_STATE);
  const [files, setFiles] = useState<readonly VaultFileMeta[]>([]);
  const [storage, setStorage] = useState<VaultStorage | null>(null);
  const [toast, setToast] = useState("");
  const [saveError, setSaveError] = useState(false);
  const [pendingMerge, setPendingMerge] = useState<PendingMerge | null>(null);
  const [isDemoPreset, setIsDemoPreset] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filesRef = useRef<readonly VaultFileMeta[]>([]);
  filesRef.current = files;
  const stateRef = useRef<ManagerState>(state);
  stateRef.current = state;
  const backendRef = useRef<Backend | null>(null);
  const generation = useRef(0);
  const lastSaved = useRef<string | null>(null);
  const saveFailed = useRef(false);

  const { updateProfile: updateCalendarProfile, schedules: serverSchedules } = useAppStore();
  const calendarSync = useRef(updateCalendarProfile);
  calendarSync.current = updateCalendarProfile;

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }
    toastTimer.current = setTimeout(() => setToast(""), 3000);
  }, []);

  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  const retrySave = useCallback(async (): Promise<boolean> => {
    const backend = backendRef.current;
    if (!backend || backend.kind !== "account") {
      setSaveError(false);
      saveFailed.current = false;
      return true;
    }
    const current = stateRef.current;
    const payload = JSON.stringify(stateToRow(current, backend.userId));
    try {
      await saveRemoteState(backend.client, backend.userId, current);
      lastSaved.current = payload;
      saveFailed.current = false;
      setSaveError(false);
      clearSavedState(DIRTY_KEY);
      notifyRef.current("내 계정에 다시 저장했어요");
      return true;
    } catch {
      saveFailed.current = true;
      setSaveError(true);
      writeDirtyState(current);
      notifyRef.current("아직 계정에 저장하지 못했어요. 연결을 확인해 주세요");
      return false;
    }
  }, []);

  const retrySaveRef = useRef(retrySave);
  retrySaveRef.current = retrySave;

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onOnline = () => {
      if (saveFailed.current) {
        void retrySaveRef.current();
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  useEffect(() => {
    const openLocal = async (gen: number): Promise<void> => {
      const store = await localFileStore();
      const { state: saved } = readSavedState();
      const list = await store.list().catch(() => []);
      if (generation.current !== gen) return;
      backendRef.current = { kind: "local", store };
      lastSaved.current = null;
      saveFailed.current = false;
      setSaveError(false);
      setPendingMerge(null);
      setState(saved);
      setFiles(list);
      setIsDemoPreset(readDemoPresetFlag());
      setStorage(store.kind);
      setReady(true);
    };

    const migrateLocalFiles = async (
      remote: FileStore,
      baseState: ManagerState,
      gen: number,
    ): Promise<{ state: ManagerState; moved: number; failed: number }> => {
      const localStore = await localFileStore();
      const localFiles = await localStore.list().catch(() => []);
      let next = baseState;
      let moved = 0;
      let failed = 0;
      for (const meta of localFiles) {
        if (generation.current !== gen) return { state: next, moved, failed };
        if (BLOCKED_UPLOAD_MIMES.has(meta.type.toLowerCase())) {
          failed += 1;
          continue;
        }
        const blob = await localStore.get(meta.id).catch(() => null);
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
          await remote.put(target, blob);
          moved += 1;
        } catch {
          failed += 1;
        }
      }
      return { state: next, moved, failed };
    };

    const migrateLocal = async (
      client: SupabaseClient,
      userId: string,
      remote: FileStore,
      gen: number,
    ): Promise<{ state: ManagerState; saved: boolean }> => {
      const local = readSavedState();
      const localStore = await localFileStore();
      const localFiles = await localStore.list().catch(() => []);
      if (!local.saved && localFiles.length === 0) {
        return { state: DEFAULT_STATE, saved: false };
      }
      const migrated = await migrateLocalFiles(remote, local.state, gen);
      await saveRemoteState(client, userId, migrated.state);
      if (migrated.failed === 0) {
        clearSavedState();
        await clearLocalFiles().catch(() => undefined);
        notifyRef.current(
          migrated.moved > 0
            ? `이 브라우저의 정보와 서류 ${migrated.moved}개를 내 계정으로 옮겼어요`
            : "이 브라우저의 정보를 내 계정으로 옮겼어요",
        );
      } else {
        notifyRef.current(`서류 ${migrated.failed}개를 옮기지 못했어요. 로그아웃하면 이 브라우저에서 다시 볼 수 있어요`);
      }
      return { state: migrated.state, saved: true };
    };

    const openAccount = async (client: SupabaseClient, userId: string, gen: number): Promise<void> => {
      setReady(false);
      // 데모 학생 체험 중 로그인하면 가짜 데이터·예시 파일이 실제 계정으로 이관되지 않도록 먼저 비운다.
      // 학과나 학년을 자기 것으로 고쳤으면 지우지 않고, 아래에서 합칠지 묻는다.
      const demo = readDemoPresetFlag();
      if (demo && isDemoStudent(readSavedState().state.profile)) {
        clearSavedState(STORAGE_KEY);
        clearSavedState(DIRTY_KEY);
        await clearLocalFiles().catch(() => undefined);
      }
      writeDemoPresetFlag(false);
      const remote = remoteFileStore(client, userId);
      try {
        const loaded = await loadRemoteState(client);
        const local = readSavedState();
        const localStore = await localFileStore();
        const localFiles = await localStore.list().catch(() => []);
        const dirty = readSavedState(DIRTY_KEY);

        let result: { state: ManagerState; saved: boolean };
        let conflict: PendingMerge | null = null;
        if (loaded) {
          if (dirty.saved) {
            result = { state: mergeManagerStates(loaded, dirty.state), saved: false };
          } else {
            result = { state: loaded, saved: true };
          }
          if (hasMeaningfulLocalData(local, localFiles.length)) {
            conflict = { localState: local.state, localFileCount: localFiles.length };
          }
        } else if (demo && local.saved) {
          // 데모에서 고쳐 쓴 정보에는 가상 자격증·포인트가 섞여 있다. 새 계정에 저절로 옮기지 않는다
          result = { state: DEFAULT_STATE, saved: false };
          conflict = { localState: local.state, localFileCount: localFiles.length };
        } else {
          result = await migrateLocal(client, userId, remote, gen);
        }

        const list = await remote.list();
        if (generation.current !== gen) return;
        backendRef.current = { kind: "account", store: remote, client, userId };
        lastSaved.current = result.saved ? JSON.stringify(stateToRow(result.state, userId)) : null;
        saveFailed.current = false;
        setSaveError(false);
        setPendingMerge(conflict);
        setState(result.state);
        setFiles(list);
        setIsDemoPreset(false);
        setStorage("account");
        setReady(true);
      } catch {
        if (generation.current !== gen) return;
        notifyRef.current("내 계정 저장소를 열지 못해 이 브라우저에 저장할게요");
        await openLocal(gen);
      }
    };

    const client = getSupabase();
    if (!client) {
      void openLocal(++generation.current);
      return;
    }
    let currentUser: string | null | undefined;
    const apply = (userId: string | null) => {
      if (userId === currentUser) return;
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
  }, []);

  useEffect(() => {
    const backend = backendRef.current;
    if (!ready || !backend) {
      return;
    }
    if (backend.kind === "local") {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // 저장 공간 제한 시 메모리 상태 유지
      }
      return;
    }
    const payload = JSON.stringify(stateToRow(state, backend.userId));
    if (payload === lastSaved.current) {
      return;
    }
    const timer = setTimeout(() => {
      saveRemoteState(backend.client, backend.userId, state).then(
        () => {
          lastSaved.current = payload;
          saveFailed.current = false;
          setSaveError(false);
          clearSavedState(DIRTY_KEY);
        },
        () => {
          writeDirtyState(state);
          if (!saveFailed.current) {
            notifyRef.current("내 계정에 저장하지 못했어요. 상단 버튼으로 다시 저장할 수 있어요");
          }
          saveFailed.current = true;
          setSaveError(true);
        },
      );
    }, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready, state]);

  // ManagerState.profile을 AppStore의 단일 프로필 뷰로 항상 동기화한다.
  useEffect(() => {
    if (ready) {
      calendarSync.current(toCalendarProfile(state.profile));
    }
  }, [ready, state.profile]);

  const refreshFiles = useCallback(async () => {
    const backend = backendRef.current;
    if (!backend) return;
    const list = await backend.store.list().catch(() => null);
    if (list && backendRef.current === backend) {
      setFiles(list);
    }
  }, []);

  const resolveMerge = useCallback(
    async (choice: "merge" | "keep-account") => {
      const pending = pendingMerge;
      const backend = backendRef.current;
      if (!pending || !backend || backend.kind !== "account") {
        setPendingMerge(null);
        return;
      }
      if (choice === "keep-account") {
        clearSavedState();
        await clearLocalFiles().catch(() => undefined);
        setPendingMerge(null);
        notifyRef.current("계정 데이터만 유지하고 이 브라우저 임시 사본을 비웠어요");
        return;
      }
      let merged = mergeManagerStates(stateRef.current, pending.localState);
      const localStore = await localFileStore();
      const localFiles = await localStore.list().catch(() => []);
      let moved = 0;
      let failed = 0;
      for (const meta of localFiles) {
        if (BLOCKED_UPLOAD_MIMES.has(meta.type.toLowerCase())) {
          failed += 1;
          continue;
        }
        const blob = await localStore.get(meta.id).catch(() => null);
        if (!blob) {
          failed += 1;
          continue;
        }
        let target = meta;
        if (!isRemoteFileId(meta.id)) {
          target = { ...meta, id: makeId("f") };
          merged = relinkFile(merged, meta.id, target.id);
        }
        try {
          await backend.store.put(target, blob);
          moved += 1;
        } catch {
          failed += 1;
        }
      }
      try {
        await saveRemoteState(backend.client, backend.userId, merged);
        lastSaved.current = JSON.stringify(stateToRow(merged, backend.userId));
        saveFailed.current = false;
        setSaveError(false);
        setState(merged);
        if (failed === 0) {
          clearSavedState();
          await clearLocalFiles().catch(() => undefined);
        }
        await refreshFiles();
        setPendingMerge(null);
        notifyRef.current(
          failed === 0
            ? moved > 0
              ? `이 브라우저의 정보와 서류 ${moved}개를 합쳤어요`
              : "이 브라우저의 정보를 내 계정과 합쳤어요"
            : `정보는 합쳤지만 서류 ${failed}개는 옮기지 못했어요`,
        );
      } catch {
        setState(merged);
        writeDirtyState(merged);
        saveFailed.current = true;
        setSaveError(true);
        setPendingMerge(null);
        notifyRef.current("합친 내용을 저장하지 못했어요. 상단 버튼으로 다시 저장해 주세요");
      }
    },
    [pendingMerge, refreshFiles],
  );

  const catalog = useMemo(() => {
    const base = mergeCatalogWithSchedules(SCHOLARSHIP_CATALOG, serverSchedules);
    return [...base, ...state.custom];
  }, [serverSchedules, state.custom]);

  const clearAllLocalData = useCallback(async (): Promise<void> => {
    // 원격 debounced save가 삭제된 계정에 다시 저장하거나 DIRTY_KEY를 남기지 않도록 먼저 끊는다.
    backendRef.current = null;
    lastSaved.current = null;
    saveFailed.current = false;
    setSaveError(false);
    setPendingMerge(null);
    clearSavedState(STORAGE_KEY);
    clearSavedState(DIRTY_KEY);
    writeDemoPresetFlag(false);
    await clearLocalFiles().catch(() => undefined);
    setState(DEFAULT_STATE);
    setFiles([]);
    setIsDemoPreset(false);
    setStorage(null);
  }, []);

  const hasUserData = useMemo(
    () => hasMeaningfulLocalData({ state, saved: true }, files.length),
    [state, files.length],
  );

  const value = useMemo<ManagerStoreValue>(() => {
    const store = (): FileStore | null => backendRef.current?.store ?? null;
    /** 서류함에 이름을 적어 올린 자격증을 내 정보에도 넣는다. 따로 두면 서류는 있는데 "자격증을 따면 신청할 수 있어요"가 뜬다 */
    const linkCertificate = (info: Pick<NewFileInfo, "cat" | "certName">): void => {
      if (info.cat !== "cert" || !info.certName.trim()) return;
      setState((prev) => ({ ...prev, profile: { ...prev.profile, ...withCertificate(prev.profile, info.certName) } }));
    };
    return {
      ready,
      signedIn: storage === "account",
      state,
      catalog,
      files,
      storage,
      toast,
      saveError,
      retrySave,
      pendingMerge,
      resolveMerge,
      notify,
      setProfile: (patch) => {
        setState((prev) => ({ ...prev, profile: { ...prev.profile, ...patch } }));
      },
      addCategory: (name) => {
        const trimmed = name.trim();
        if (!trimmed) return null;
        const found = state.cats.find((cat) => cat.name === trimmed);
        if (found) return found.id;
        const id = makeId("u_");
        setState((prev) => ({ ...prev, cats: [...prev.cats, { id, name: trimmed }] }));
        return id;
      },
      addCustom: (scholarship) => {
        setState((prev) => ({ ...prev, custom: [...prev.custom, scholarship] }));
      },
      removeCustom: (id) => {
        setState((prev) => ({
          ...prev,
          custom: prev.custom.filter((item) => item.id !== id),
          prepared: prev.prepared.filter((item) => item.sid !== id),
          received: prev.received.filter((item) => item !== id && !item.startsWith(`${id}__`)),
        }));
      },
      setReceived: (scholarshipId, received, scholarship) => {
        const nowMs = Date.now();
        const target = scholarship ?? catalog.find((item) => item.id === scholarshipId);
        const key = target ? receivedKey(target, nowMs) : scholarshipId;
        setState((before) => {
          const prev = scholarshipId === "mj1" ? { ...before, profile: withType1Received(before.profile, received) } : before;
          if (received) {
            const nextReceived = parseReceived([key, ...prev.received]);
            const nextPrepared = prev.prepared.map((item) =>
              item.sid === scholarshipId ? { ...item, status: "제출 완료" as const } : item,
            );
            return { ...prev, received: nextReceived, prepared: nextPrepared };
          }
          const prefix = `${scholarshipId}__`;
          return {
            ...prev,
            received: prev.received.filter((item) => item !== scholarshipId && !item.startsWith(prefix)),
          };
        });
      },
      addEntry: (draft) => {
        if (draft.ref && findEntryByRef(stateRef.current.entries, draft.ref)) {
          return null;
        }
        const entry = parseEntries([{ ...draft, id: makeId("e") }])[0] ?? null;
        if (!entry || stateRef.current.entries.length >= ENTRY_MAX) return null;
        setState((prev) => ({ ...prev, entries: parseEntries([...prev.entries, entry]) }));
        return entry;
      },
      updateEntry: (entry) => {
        const parsed = parseEntries([entry])[0];
        if (!parsed) return false;
        setState((prev) => ({
          ...prev,
          entries: parseEntries(prev.entries.map((item) => (item.id === parsed.id ? parsed : item))),
        }));
        return true;
      },
      markEntrySynced: (id, googleEventId, sync) => {
        setState((prev) => ({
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
        setState((prev) => ({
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
        setState((prev) => ({ ...prev, entries: prev.entries.filter((item) => item.id !== id) }));
      },
      addPrepared: (scholarship) => {
        if (stateRef.current.prepared.some((item) => item.sid === scholarship.id)) {
          return false;
        }
        const prepared = createPrepared(scholarship, filesRef.current, () => makeId("p"));
        setState((prev) => ({ ...prev, prepared: [prepared, ...prev.prepared] }));
        return true;
      },
      updatePrepared: (id, patch) => {
        setState((prev) => ({
          ...prev,
          prepared: mapPrepared(prev.prepared, id, (item) => ({ ...item, ...patch })),
        }));
      },
      setPreparedFile: (preparedId, docId, fileId) => {
        setState((prev) => ({
          ...prev,
          prepared: mapPrepared(prev.prepared, preparedId, (item) => ({
            ...item,
            docs: item.docs.map((row) => (row.id === docId ? { ...row, fileId } : row)),
          })),
        }));
      },
      addPreparedDoc: (preparedId, name, cats) => {
        const row: PreparedDoc = { id: makeId("d"), name, cats, fileId: "" };
        setState((prev) => ({
          ...prev,
          prepared: mapPrepared(prev.prepared, preparedId, (item) => ({
            ...item,
            docs: [...item.docs, row],
          })),
        }));
      },
      removePreparedDoc: (preparedId, docId) => {
        setState((prev) => ({
          ...prev,
          prepared: mapPrepared(prev.prepared, preparedId, (item) => ({
            ...item,
            docs: item.docs.filter((row) => row.id !== docId),
          })),
        }));
      },
      removePrepared: (id) => {
        setState((prev) => ({ ...prev, prepared: prev.prepared.filter((item) => item.id !== id) }));
      },
      addFiles: async (picked, info) => {
        const target = store();
        if (!target) return [];
        const added: VaultFileMeta[] = [];
        const now = Date.now();
        for (const [index, file] of picked.entries()) {
          if (BLOCKED_UPLOAD_MIMES.has(file.type.toLowerCase())) {
            notify(`${file.name}: 보안상 올릴 수 없는 파일 형식이에요(SVG·HTML·실행파일 차단)`);
            continue;
          }
          if (file.size > MAX_FILE_BYTES) {
            notify(`${file.name}: 30MB보다 커서 넣지 않았어요`);
            continue;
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
        setState((prev) => ({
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
      addSamples: async () => {
        const target = store();
        if (!target) return null;
        try {
          const count = await addSampleFiles(target, () => makeId("f"), Date.now());
          await refreshFiles();
          return count;
        } catch (error) {
          notify(errorText(error, "예시 파일을 넣지 못했어요"));
          await refreshFiles();
          return null;
        }
      },
      downloadBackup: async () => {
        const target = store();
        if (!target) return null;
        try {
          return await exportBackup(state, target);
        } catch {
          notify("백업 파일을 만들지 못했어요");
          return null;
        }
      },
      restoreBackup: async (file) => {
        const target = store();
        if (!target) return false;
        const imported = await importBackup(file, target);
        if (!imported) {
          return false;
        }
        setState(parseManagerState(imported.state));
        writeDemoPresetFlag(false);
        setIsDemoPreset(false);
        await refreshFiles();
        return true;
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
        setState({
          ...DEFAULT_STATE,
          profile: createDemoStudentProfile(),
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
        clearSavedState(STORAGE_KEY);
        clearSavedState(DIRTY_KEY);
        writeDemoPresetFlag(false);
        setState(DEFAULT_STATE);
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
    storage,
    toast,
    saveError,
    retrySave,
    pendingMerge,
    resolveMerge,
    isDemoPreset,
    hasUserData,
    clearAllLocalData,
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
