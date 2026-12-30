import type { ExportEvent } from "@kgu/shared/ics";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { toSessionUser } from "@/lib/auth-user";
import {
  SEED_SCHEDULES,
  type CalendarScheduleItem,
  type StudentProfile,
} from "@/lib/calendar-engine";
import { checkGoogleCalendarAccess } from "@/lib/google-calendar";
import { finishCalendarConnect, readCalendarReturn } from "@/lib/google-calendar-connect";
import {
  clearSessionGoogleToken,
  exchangeCalendarCode,
  readSessionGoogleToken,
  writeSessionGoogleToken,
} from "@/lib/kakao-auth";
import { fetchLiveSchedules } from "@/lib/live-data";
import { getSupabase } from "@/lib/supabase";

export type DemoUser = {
  readonly provider: "google" | "kakao" | "demo";
  readonly name: string;
  readonly label: string;
};

/**
 * 일정 출처:
 * - loading: API에서 불러오는 중
 * - live: Workers API(DB)의 검수 완료 일정
 * - error: API 호출 실패(조용히 예시 데이터로 덮어쓰지 않고 사용자 재시도/예시 선택 허용)
 * - demo: API 주소 미설정 로컬 환경 또는 사용자가 명시적으로 예시 보기를 고른 경우
 */
export type ScheduleSource = "loading" | "live" | "error" | "demo";

/** 구글 캘린더 연결에 대해 달력 화면에 알릴 일. 달력 화면이 읽어 안내하고 밀린 일정을 보낸 뒤 비운다. */
export type GoogleCalendarConnectState =
  /** 연결하지 않은 채 "구글 캘린더"를 눌렀다. event는 내 목록에 없는 공식 일정일 때만 있다. */
  | { readonly status: "asked"; readonly name: string; readonly event: ExportEvent | null }
  /** 구글 화면에서 막 돌아왔다. */
  | { readonly status: "checking" | "connected" }
  | { readonly status: "failed"; readonly message: string };

type AppStoreValue = {
  readonly user: DemoUser | null;
  /** calendar.events 권한이 검증된 Google API 액세스 토큰(DB 미저장, sessionStorage만 사용). */
  readonly googleCalendarToken: string | null;
  readonly googleCalendarConnect: GoogleCalendarConnectState | null;
  readonly profile: StudentProfile;
  readonly scheduleSource: ScheduleSource;
  readonly schedules: readonly CalendarScheduleItem[];
  readonly drafts: readonly CalendarScheduleItem[];
  /** 서버(DB)에 저장돼 있는 초안의 id. 여기에 없는 초안은 이 화면에만 있는 것이라 공개할 수 없다. */
  readonly serverDraftIds: ReadonlySet<string>;
  readonly signIn: (provider: DemoUser["provider"]) => void;
  readonly signOut: () => void;
  readonly clearGoogleCalendarToken: () => void;
  /** 연결 단추 앞으로 데려가 달라고 달력 화면에 알린다. 연결되면 그 일정이 바로 들어간다. */
  readonly askGoogleCalendar: (name: string, event: ExportEvent | null) => void;
  readonly acknowledgeGoogleCalendarConnect: () => void;
  readonly reloadSchedules: () => void;
  readonly useDemoSchedules: () => void;
  readonly updateProfile: (patch: Partial<StudentProfile>) => void;
  readonly addDraft: (
    draft: CalendarScheduleItem,
    options?: { readonly stored?: boolean },
  ) => void;
  readonly replaceServerDrafts: (
    serverDrafts: readonly CalendarScheduleItem[],
  ) => void;
  readonly publishApproved: (item: CalendarScheduleItem) => void;
  readonly approveDraft: (draftId: string) => void;
  readonly rejectDraft: (draftId: string) => void;
};

/** 임의 학년/학기/알바 기본값 없이 미입력(null)으로 시작한다. */
const DEFAULT_PROFILE: StudentProfile = {
  grade: null,
  semesterCount: null,
  major: "",
  field: "",
  hasParttimeJob: null,
  incomeBand: null,
};

const AppStoreContext = createContext<AppStoreValue | null>(null);

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<DemoUser | null>(null);
  const [googleCalendarToken, setGoogleCalendarToken] = useState<string | null>(null);
  const [googleCalendarConnect, setGoogleCalendarConnect] = useState<GoogleCalendarConnectState | null>(null);
  const [profile, setProfile] = useState<StudentProfile>(DEFAULT_PROFILE);
  const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  const [scheduleSource, setScheduleSource] = useState<ScheduleSource>(
    apiUrl ? "loading" : "demo",
  );
  const [schedules, setSchedules] = useState<readonly CalendarScheduleItem[]>(
    apiUrl ? [] : SEED_SCHEDULES,
  );
  const [reloadTick, setReloadTick] = useState(0);
  const [drafts, setDrafts] = useState<readonly CalendarScheduleItem[]>([]);
  const [serverDraftIds, setServerDraftIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );

  // 탭이 열려 있는 동안만 유지되는 구글 캘린더 토큰을 복원하고, 연결 화면에서 막 돌아왔으면 연결을 마무리한다.
  useEffect(() => {
    const saved = readSessionGoogleToken();
    if (saved) {
      setGoogleCalendarToken(saved);
    }
    const returned = readCalendarReturn(window.location.href);
    if (returned.kind === "none") return;
    // 로그인용 클라이언트가 이 주소를 "로그인 아님"으로 먼저 판단하게 한 뒤 주소창을 정리한다.
    getSupabase();
    window.history.replaceState(window.history.state, "", returned.cleanUrl);
    if (returned.kind === "failed") {
      setGoogleCalendarConnect({ status: "failed", message: returned.message });
      return;
    }
    setGoogleCalendarConnect({ status: "checking" });
    void finishCalendarConnect(returned.code, exchangeCalendarCode, checkGoogleCalendarAccess).then((result) => {
      if (result.status === "connected") {
        writeSessionGoogleToken(result.token);
        setGoogleCalendarToken(result.token);
        setGoogleCalendarConnect({ status: "connected" });
        return;
      }
      // 이미 쓴 코드가 남은 주소로 다시 들어온 경우: 연결은 살아 있으니 실패로 알리지 않는다.
      setGoogleCalendarConnect(saved ? null : result);
    });
  }, []);

  // 구글·카카오 로그인 세션 수신. 캘린더 권한은 로그인과 따로 받으므로 여기서는 다루지 않는다.
  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) {
      return undefined;
    }
    let cancelled = false;
    void supabase.auth.getSession().then(({ data }) => {
      const found = data.session ? toSessionUser(data.session.user) : null;
      if (!cancelled && found) {
        setUser(found);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        const found = toSessionUser(session.user);
        if (found) {
          setUser(found);
        }
        return;
      }
      setUser((prev) => (prev?.provider === "demo" ? prev : null));
      // 로그인하지 않고 캘린더만 연결한 학생도 있으므로, 첫 확인(INITIAL_SESSION)이 아니라 로그아웃일 때만 연결을 푼다.
      if (event === "SIGNED_OUT") {
        clearSessionGoogleToken();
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
    setScheduleSource("loading");
    void fetchLiveSchedules(apiUrl).then((live) => {
      if (cancelled) {
        return;
      }
      if (live === null) {
        setSchedules([]);
        setScheduleSource("error");
        return;
      }
      setSchedules(live);
      setScheduleSource("live");
    });
    return () => {
      cancelled = true;
    };
  }, [apiUrl, reloadTick]);

  const reloadSchedules = useCallback(() => {
    if (!apiUrl) {
      setSchedules(SEED_SCHEDULES);
      setScheduleSource("demo");
      return;
    }
    setReloadTick((prev) => prev + 1);
  }, [apiUrl]);

  const useDemoSchedules = useCallback(() => {
    setSchedules(SEED_SCHEDULES);
    setScheduleSource("demo");
  }, []);

  const value = useMemo<AppStoreValue>(
    () => ({
      user,
      googleCalendarToken,
      googleCalendarConnect,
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
        clearSessionGoogleToken();
        setGoogleCalendarToken(null);
        // 이 기기에서만 나간다. 기본값은 휴대폰을 포함한 모든 기기의 로그인을 끊는다
        void getSupabase()?.auth.signOut({ scope: "local" });
      },
      clearGoogleCalendarToken: () => {
        clearSessionGoogleToken();
        setGoogleCalendarToken(null);
      },
      askGoogleCalendar: (name, event) => setGoogleCalendarConnect({ status: "asked", name, event }),
      acknowledgeGoogleCalendarConnect: () => setGoogleCalendarConnect(null),
      reloadSchedules,
      useDemoSchedules,
      updateProfile: (patch) => {
        setProfile((prev) => ({ ...prev, ...patch }));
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
    }),
    [
      user,
      googleCalendarToken,
      googleCalendarConnect,
      profile,
      scheduleSource,
      schedules,
      drafts,
      serverDraftIds,
      reloadSchedules,
      useDemoSchedules,
    ],
  );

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
