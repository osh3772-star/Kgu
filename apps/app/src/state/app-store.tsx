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

export type DemoUser = {
  readonly provider: "google" | "kakao" | "demo";
  readonly name: string;
  readonly label: string;
};

type AppStoreValue = {
  readonly user: DemoUser | null;
  readonly profile: StudentProfile;
  readonly schedules: readonly CalendarScheduleItem[];
  readonly drafts: readonly CalendarScheduleItem[];
  readonly signIn: (provider: DemoUser["provider"]) => void;
  readonly signOut: () => void;
  readonly updateProfile: (patch: Partial<StudentProfile>) => void;
  readonly addDraft: (draft: CalendarScheduleItem) => void;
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
  const [profile, setProfile] = useState<StudentProfile>(DEFAULT_PROFILE);
  const [schedules, setSchedules] = useState<readonly CalendarScheduleItem[]>(
    SEED_SCHEDULES,
  );
  const [drafts, setDrafts] = useState<readonly CalendarScheduleItem[]>([]);

  useEffect(() => {
    const saved = readPersistedProfile();
    if (saved) {
      setProfile(saved);
    }
  }, []);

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
      profile,
      schedules,
      drafts,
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
      },
      updateProfile: (patch) => {
        setProfile((prev) => {
          const next = { ...prev, ...patch };
          persistProfile(next);
          return next;
        });
      },
      addDraft: (draft) => {
        setDrafts((prev) => [draft, ...prev]);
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
  }, [user, profile, schedules, drafts]);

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
