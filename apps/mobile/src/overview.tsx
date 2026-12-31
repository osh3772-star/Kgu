import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";

import { buildOverview, type Overview } from "~/lib/build-overview";
import { useStore } from "~/lib/store";
import { manager, notices } from "~/state";

const MINUTE_MS = 60_000;

/** 지금 시각. 1분마다, 그리고 앱으로 돌아올 때 새로 읽어 "3일 남음"이 어제 것으로 남지 않게 한다 */
function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE_MS);
    const listener = AppState.addEventListener("change", (status) => {
      if (status === "active") setNow(Date.now());
    });
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, []);
  return now;
}

const OverviewContext = createContext<Overview | null>(null);

/** 판정과 할 일은 여기서 한 번만 계산하고 모든 화면이 나눠 쓴다 */
export function OverviewProvider({ children }: { readonly children: ReactNode }) {
  const state = useStore(manager);
  const { raw } = useStore(notices);
  const now = useNow();
  const overview = useMemo(() => buildOverview(state, raw, now), [now, raw, state]);
  return <OverviewContext value={overview}>{children}</OverviewContext>;
}

export function useOverview(): Overview {
  const overview = use(OverviewContext);
  if (!overview) throw new Error("OverviewProvider 안에서만 쓸 수 있어요");
  return overview;
}
