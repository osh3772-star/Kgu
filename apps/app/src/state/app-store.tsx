import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  SEED_SCHEDULES,
  type CalendarScheduleItem,
  type StudentProfile,
} from "@/lib/calendar-engine";
import { toSessionUser } from "@/lib/auth-user";
import { fetchLiveSchedules } from "@/lib/live-data";
import { getSupabase } from "@/lib/supabase";

export type DemoUser = {
  readonly provider: "google" | "kakao" | "demo";
  readonly name: string;
  readonly label: string;
};

/**
 * 일정 출처. live = Workers API(DB)의 검수 완료 일정, demo = 서버가 없거나 실패해서 내장 예시 일정,
 * loading = 서버에서 불러오는 중(예시 일정을 잠깐이라도 보여 주지 않는다).
 */
export type ScheduleSource = "loading" | "live" | "demo";

type AppStoreValue = {
  readonly user: DemoUser | null;
  /** 구글 OAuth 직후 세션 메모리에만 보관하는 Google API 액세스 토큰(DB 저장 안 함). */
  readonly googleCalendarToken: string | null;
  readonly profile: StudentProfile;
  readonly scheduleSource: ScheduleSource;
  readonly schedules: readonly CalendarScheduleItem[];
  readonly drafts: readonly CalendarScheduleItem[];
  /** 서버(DB)에 저장돼 있는 초안의 id. 여기에 없는 초안은 이 화면에만 있는 것이라 공개할 수 없다. */
  readonly serverDraftIds: ReadonlySet<string>;
  readonly signIn: (provider: DemoUser["provider"]) => void;
  readonly signOut: () => void;
  readonly clearGoogleCalendarToken: () => void;
  readonly updateProfile: (patch: Partial<StudentProfile>) => void;
  readonly addDraft: (
    draft: CalendarScheduleItem,
    options?: { readonly stored?: boolean },
  ) => void;
  /** 서버에서 불러온 초안으로 서버 초안 목록을 바꾼다(이 화면에만 있는 초안은 그대로 둔다). */
  readonly replaceServerDrafts: (
    serverDrafts: readonly CalendarScheduleItem[],
  ) => void;
  /** 서버에 저장된 승인 결과(검수 완료 일정)를 학생 캘린더에 반영하고 초안에서 뺀다. */
  readonly publishApproved: (item: CalendarScheduleItem) => void;
  /** 서버가 없는 데모 모드에서만 쓴다. 이 화면 안에서만 공개된 것처럼 보인다. */
  readonly approveDraft: (draftId: string) => void;
  readonly rejectDraft: (draftId: string) => void;
};

const STORAGE_KEY = "kgu-calendar-demo-v1";

const DEFAULT_PROFILE: StudentProfile = {
  grade: 3,
  semesterCount: 5,
  major: "",
  hasParttimeJob: true,
  incomeBand: null,
};

const AppStoreContext = createContext<AppStoreValue | null>(null);

function readPersistedProfile(): StudentProfile | null {
  if (typeof window === "undefined" || !window.localStorage) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    return {
      grade: typeof record["grade"] === "number" ? record["grade"] : null,
      semesterCount:
        typeof record["semesterCount"] === "number"
          ? record["semesterCount"]
          : null,
      major: typeof record["major"] === "string" ? record["major"] : "",
      hasParttimeJob:
        typeof record["hasParttimeJob"] === "boolean"
          ? record["hasParttimeJob"]
          : null,
      incomeBand:
        typeof record["incomeBand"] === "number" ? record["incomeBand"] : null,
    };
  } catch {
    return null;
  }
}

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<DemoUser | null>(null);
  const [googleCalendarToken, setGoogleCalendarToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<StudentProfile>(DEFAULT_PROFILE);
  const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  const [scheduleSource, setScheduleSource] = useState<ScheduleSource>(
    apiUrl ? "loading" : "demo",
  );
  const [schedules, setSchedules] = useState<readonly CalendarScheduleItem[]>(
    apiUrl ? [] : SEED_SCHEDULES,
  );
  const [drafts, setDrafts] = useState<readonly CalendarScheduleItem[]>([]);
  const [serverDraftIds, setServerDraftIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );

  useEffect(() => {
    const saved = readPersistedProfile();
    if (saved) {
      setProfile(saved);
    }
  }, []);

  // 구글·카카오 로그인이 끝나고 돌아오면 Supabase 세션을 받아 로그인 상태로 만든다.
  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) {
      return undefined;
    }
    let cancelled = false;
    const readGoogleToken = (session: { readonly provider_token?: string | null; readonly user: { readonly app_metadata?: Record<string, unknown> } } | null): string | null => {
      if (!session || session.user.app_metadata?.["provider"] !== "google") {
        return null;
      }
      const token = session.provider_token?.trim();
      return token ? token : null;
    };
    void supabase.auth.getSession().then(({ data }) => {
      const found = data.session ? toSessionUser(data.session.user) : null;
      if (!cancelled && found) {
        setUser(found);
      }
      if (!cancelled) {
        const token = readGoogleToken(data.session);
        if (token) {
          setGoogleCalendarToken(token);
        }
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        const found = toSessionUser(session.user);
        if (found) {
          setUser(found);
        }
        const token = readGoogleToken(session);
        if (token) {
          setGoogleCalendarToken(token);
        }
      } else {
        setUser((prev) => (prev?.provider === "demo" ? prev : null));
        setGoogleCalendarToken(null);
      }
    });
    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!apiUrl) {
      return undefined;
    }
    let cancelled = false;
    void fetchLiveSchedules(apiUrl).then((live) => {
      if (cancelled) {
        return;
      }
      if (live === null) {
        setSchedules(SEED_SCHEDULES);
        setScheduleSource("demo");
        return;
      }
      setSchedules(live);
      setScheduleSource("live");
    });
    return () => {
      cancelled = true;
    };
  }, [apiUrl]);

  const value = useMemo<AppStoreValue>(() => {
    const persistProfile = (next: StudentProfile): void => {
      if (typeof window !== "undefined" && window.localStorage) {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          // 저장 공간 제한 시 메모리 상태만 유지한다.
        }
      }
    };

    return {
      user,
      googleCalendarToken,
      profile,
      scheduleSource,
      schedules,
      drafts,
      serverDraftIds,
      signIn: (provider) => {
        const labels: Record<DemoUser["provider"], string> = {
          google: "Google 계정(데모)",
          kakao: "카카오 계정(데모)",
          demo: "경기대 학생 데모",
        };
        setUser({
          provider,
          name: "경기대 재학생",
          label: labels[provider],
        });
      },
      signOut: () => {
        setUser(null);
        setGoogleCalendarToken(null);
        void getSupabase()?.auth.signOut();
      },
      clearGoogleCalendarToken: () => {
        setGoogleCalendarToken(null);
      },
      updateProfile: (patch) => {
        setProfile((prev) => {
          const next = { ...prev, ...patch };
          persistProfile(next);
          return next;
        });
      },
      addDraft: (draft, options) => {
        setDrafts((prev) => [draft, ...prev.filter((item) => item.id !== draft.id)]);
        if (options?.stored) {
          setServerDraftIds((prev) => new Set(prev).add(draft.id));
        }
      },
      replaceServerDrafts: (serverDrafts) => {
        const ids = new Set(serverDrafts.map((item) => item.id));
        setServerDraftIds(ids);
        setDrafts((prev) => [
          ...serverDrafts,
          ...prev.filter((item) => !ids.has(item.id) && !serverDraftIds.has(item.id)),
        ]);
      },
      publishApproved: (item) => {
        setDrafts((prev) => prev.filter((draft) => draft.id !== item.id));
        setServerDraftIds((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
        setSchedules((prev) => [
          item,
          ...prev.filter((existing) => existing.id !== item.id),
        ]);
      },
      approveDraft: (draftId) => {
        setDrafts((prevDrafts) => {
          const target = prevDrafts.find((item) => item.id === draftId);
          if (target) {
            const verified: CalendarScheduleItem = {
              ...target,
              status: "verified",
              sourceLabel: "관리자 검수 완료",
              verifiedAt: new Date().toISOString(),
            };
            setSchedules((prevSchedules) => [
              verified,
              ...prevSchedules.filter((item) => item.id !== verified.id),
            ]);
          }
          return prevDrafts.filter((item) => item.id !== draftId);
        });
      },
      rejectDraft: (draftId) => {
        setDrafts((prev) => prev.filter((item) => item.id !== draftId));
      },
    };
  }, [user, googleCalendarToken, profile, scheduleSource, schedules, drafts, serverDraftIds]);

  return (
    <AppStoreContext.Provider value={value}>
      {children}
    </AppStoreContext.Provider>
  );
}

export function useAppStore(): AppStoreValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error("AppStoreProvider 안에서 useAppStore를 호출해야 합니다.");
  }
  return ctx;
}
