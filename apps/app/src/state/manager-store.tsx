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

import { SCHOLARSHIP_CATALOG } from "@/content/scholarship-catalog";
import {
  createPrepared,
  DEFAULT_STATE,
  parseManagerState,
  ENTRY_MAX,
  parseEntries,
  parseReceived,
  toCalendarProfile,
  type CalendarEntry,
  type ManagerProfile,
  type ManagerState,
  type Prepared,
  type PreparedDoc,
  type Scholarship,
  type VaultFileMeta,
} from "@/lib/manager-engine";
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

/**
 * 장학금 매니저 상태(내 정보·직접 추가한 장학금·신청 준비함·카테고리)와 서류함 파일.
 * - 로그인 전: 상태는 localStorage, 파일은 IndexedDB. 이 브라우저 안에만 있다.
 * - 로그인 후: 내 계정(Supabase)에 저장한다. 처음 로그인하면 이 브라우저에 있던 것을 계정으로 옮기고,
 *   다 옮겨지면 브라우저 사본은 지운다. 계정에 이미 저장된 게 있으면 그걸 불러오고 브라우저 것은 그대로 둔다.
 * - 로그아웃하면 화면에서 계정 데이터를 비우고 브라우저 저장으로 돌아간다.
 * 정적 HTML과 첫 화면이 같도록, 저장된 값은 화면이 뜬 뒤(useEffect) 읽는다.
 */

const STORAGE_KEY = "kgu-manager-v1";
const SAVE_DELAY_MS = 400;

export type NewFileInfo = {
  readonly cat: string;
  readonly docType: string;
  readonly issued: string;
  readonly certName: string;
};

type ManagerStoreValue = {
  /** 저장된 값을 다 읽었다(그 전에는 기본값을 보여 준다) */
  readonly ready: boolean;
  /** 로그인해서 내 계정에 저장하는 중 */
  readonly signedIn: boolean;
  readonly state: ManagerState;
  readonly catalog: readonly Scholarship[];
  readonly files: readonly VaultFileMeta[];
  readonly storage: VaultStorage | null;
  readonly toast: string;
  readonly notify: (message: string) => void;
  readonly setProfile: (patch: Partial<ManagerProfile>) => void;
  readonly addCategory: (name: string) => string | null;
  readonly addCustom: (scholarship: Scholarship) => void;
  readonly removeCustom: (id: string) => void;
  /** 이미 받은 장학금으로 표시하거나(true) 표시를 푼다(false). 받은 장학금은 추천에서 빠진다. */
  readonly setReceived: (scholarshipId: string, received: boolean) => void;
  /** 내 캘린더에 일정·메모를 넣는다(id는 새로 만든다). 형식이 틀리면 null */
  readonly addEntry: (entry: Omit<CalendarEntry, "id">) => CalendarEntry | null;
  /** 넣은 일정·메모를 고친다. 형식이 틀리면 false */
  readonly updateEntry: (entry: CalendarEntry) => boolean;
  readonly removeEntry: (id: string) => void;
  /** 준비함에 담는다. 이미 담겨 있으면 false */
  readonly addPrepared: (scholarship: Scholarship) => boolean;
  readonly updatePrepared: (id: string, patch: Partial<Pick<Prepared, "status" | "memo" | "deadline">>) => void;
  readonly setPreparedFile: (preparedId: string, docId: string, fileId: string) => void;
  readonly addPreparedDoc: (preparedId: string, name: string, cats: readonly string[]) => void;
  readonly removePreparedDoc: (preparedId: string, docId: string) => void;
  readonly removePrepared: (id: string) => void;
  readonly addFiles: (picked: readonly File[], info: NewFileInfo) => Promise<VaultFileMeta[]>;
  /** 실패하면 알림을 띄우고 false */
  readonly updateFile: (meta: VaultFileMeta) => Promise<boolean>;
  /** 실패하면 알림을 띄우고 false */
  readonly removeFile: (id: string) => Promise<boolean>;
  readonly readFile: (id: string) => Promise<Blob | null>;
  /** 넣은 개수. 실패하면 알림을 띄우고 null */
  readonly addSamples: () => Promise<number | null>;
  /** 실패하면 알림을 띄우고 null */
  readonly downloadBackup: () => Promise<Blob | null>;
  readonly restoreBackup: (file: File) => Promise<boolean>;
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

function readSavedState(): { state: ManagerState; saved: boolean } {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { state: DEFAULT_STATE, saved: false };
    }
    return { state: parseManagerState(JSON.parse(raw)), saved: true };
  } catch {
    return { state: DEFAULT_STATE, saved: false };
  }
}

function clearSavedState(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 지우지 못해도 계정 저장에는 문제가 없다.
  }
}

function mapPrepared(
  list: readonly Prepared[],
  id: string,
  change: (item: Prepared) => Prepared,
): Prepared[] {
  return list.map((item) => (item.id === id ? change(item) : item));
}

/** 파일 이름표를 바꿨을 때 준비함 연결도 같이 바꾼다. */
function relinkFile(state: ManagerState, fromId: string, toId: string): ManagerState {
  return {
    ...state,
    prepared: state.prepared.map((item) => ({
      ...item,
      docs: item.docs.map((row) => (row.fileId === fromId ? { ...row, fileId: toId } : row)),
    })),
  };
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
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filesRef = useRef<readonly VaultFileMeta[]>([]);
  filesRef.current = files;
  const backendRef = useRef<Backend | null>(null);
  /** 로그인·로그아웃이 겹칠 때 늦게 끝난 쪽이 화면을 덮지 않게 하는 번호 */
  const generation = useRef(0);
  /** 마지막으로 계정에 저장한 내용(같으면 다시 보내지 않는다) */
  const lastSaved = useRef<string | null>(null);
  const saveFailed = useRef(false);

  // 일정 캘린더(학년·학기·소득분위·근로 여부)와 내 정보를 맞춘다.
  const { updateProfile: updateCalendarProfile } = useAppStore();
  const calendarSync = useRef(updateCalendarProfile);
  calendarSync.current = updateCalendarProfile;
  const syncCalendar = useRef(false);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }
    toastTimer.current = setTimeout(() => setToast(""), 2600);
  }, []);

  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  useEffect(() => {
    const openLocal = async (gen: number): Promise<void> => {
      const store = await localFileStore();
      const { state: saved, saved: hadSaved } = readSavedState();
      const list = await store.list().catch(() => []);
      if (generation.current !== gen) return;
      backendRef.current = { kind: "local", store };
      lastSaved.current = null;
      syncCalendar.current = hadSaved;
      setState(saved);
      setFiles(list);
      setStorage(store.kind);
      setReady(true);
    };

    /** 처음 로그인: 이 브라우저에 있던 상태와 파일을 계정으로 옮긴다. */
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
        // 옮길 게 없으면 첫 변경 때 계정에 줄을 만든다.
        return { state: DEFAULT_STATE, saved: false };
      }
      let next = local.state;
      let moved = 0;
      let failed = 0;
      for (const meta of localFiles) {
        if (generation.current !== gen) return local;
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
      await saveRemoteState(client, userId, next);
      if (failed === 0) {
        clearSavedState();
        await clearLocalFiles().catch(() => undefined);
        notifyRef.current(
          moved > 0 ? `이 브라우저의 정보와 서류 ${moved}개를 내 계정으로 옮겼어요` : "이 브라우저의 정보를 내 계정으로 옮겼어요",
        );
      } else {
        notifyRef.current(`서류 ${failed}개를 옮기지 못했어요. 로그아웃하면 이 브라우저에서 다시 볼 수 있어요`);
      }
      return { state: next, saved: true };
    };

    const openAccount = async (client: SupabaseClient, userId: string, gen: number): Promise<void> => {
      setReady(false);
      const remote = remoteFileStore(client, userId);
      try {
        const loaded = await loadRemoteState(client);
        const result = loaded ? { state: loaded, saved: true } : await migrateLocal(client, userId, remote, gen);
        const list = await remote.list();
        if (generation.current !== gen) return;
        backendRef.current = { kind: "account", store: remote, client, userId };
        lastSaved.current = result.saved ? JSON.stringify(stateToRow(result.state, userId)) : null;
        saveFailed.current = false;
        syncCalendar.current = result.saved;
        setState(result.state);
        setFiles(list);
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
    // 콜백 안에서 바로 Supabase를 부르면 인증 잠금에 걸릴 수 있어 한 박자 미룬다(supabase-js 안내).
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
        // 저장 공간이 모자라면 화면 상태만 유지한다.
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
        },
        () => {
          if (!saveFailed.current) {
            notifyRef.current("내 계정에 저장하지 못했어요. 인터넷 연결을 확인해 주세요");
          }
          saveFailed.current = true;
        },
      );
    }, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready, state]);

  useEffect(() => {
    if (ready && syncCalendar.current) {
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

  const value = useMemo<ManagerStoreValue>(() => {
    const catalog = [...SCHOLARSHIP_CATALOG, ...state.custom];
    const store = (): FileStore | null => backendRef.current?.store ?? null;
    return {
      ready,
      signedIn: storage === "account",
      state,
      catalog,
      files,
      storage,
      toast,
      notify,
      setProfile: (patch) => {
        syncCalendar.current = true;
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
          received: prev.received.filter((item) => item !== id),
        }));
      },
      setReceived: (scholarshipId, received) => {
        setState((prev) => {
          const has = prev.received.includes(scholarshipId);
          if (has === received) return prev;
          return {
            ...prev,
            received: received
              ? parseReceived([scholarshipId, ...prev.received])
              : prev.received.filter((item) => item !== scholarshipId),
          };
        });
      },
      addEntry: (draft) => {
        const entry = parseEntries([{ ...draft, id: makeId("e") }])[0] ?? null;
        if (!entry || state.entries.length >= ENTRY_MAX) return null;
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
      removeEntry: (id) => {
        setState((prev) => ({ ...prev, entries: prev.entries.filter((item) => item.id !== id) }));
      },
      addPrepared: (scholarship) => {
        if (state.prepared.some((item) => item.sid === scholarship.id)) {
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
        syncCalendar.current = true;
        setState(parseManagerState(imported.state));
        await refreshFiles();
        return true;
      },
    };
  }, [ready, state, files, storage, toast, notify, refreshFiles]);

  return <ManagerStoreContext.Provider value={value}>{children}</ManagerStoreContext.Provider>;
}

export function useManager(): ManagerStoreValue {
  const ctx = useContext(ManagerStoreContext);
  if (!ctx) {
    throw new Error("ManagerStoreProvider 안에서 useManager를 호출해야 합니다.");
  }
  return ctx;
}
