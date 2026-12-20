import { useRouter, type Href } from "expo-router";
import { useEffect } from "react";

import { CalendarView } from "@/components/calendar-view";
import { SiteFrame } from "@/components/site/site-frame";
import { useViewportWidth } from "@/hooks/use-viewport-width";
import { consumeReturnTo } from "@/lib/return-to";
import { useAppStore } from "@/state/app-store";
import { layout } from "@/theme/tokens";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function CalendarScreen() {
  const router = useRouter();
  const { user } = useAppStore();
  const width = useViewportWidth();

  // Supabase OAuth 콜백(/calendar) 직후 로그인 전에 보던 내부 화면(/jobs, /my 등)으로 복귀한다.
  useEffect(() => {
    if (!user) return;
    const next = consumeReturnTo();
    if (next && next !== "/calendar") {
      router.replace(next as Href);
    }
  }, [router, user]);

  return (
    <SiteFrame screen="calendar">
      <CalendarView mode="student" compact={width < layout.compactBreakpoint} width={Math.min(width, layout.maxWidth)} />
    </SiteFrame>
  );
}
