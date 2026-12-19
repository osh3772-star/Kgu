import { CalendarView } from "@/components/calendar-view";
import { SiteFrame } from "@/components/site/site-frame";
import { useViewportWidth } from "@/hooks/use-viewport-width";
import { layout } from "@/theme/tokens";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function CalendarScreen() {
  const width = useViewportWidth();
  return (
    <SiteFrame screen="calendar">
      <CalendarView mode="student" compact={width < layout.compactBreakpoint} width={Math.min(width, layout.maxWidth)} />
    </SiteFrame>
  );
}