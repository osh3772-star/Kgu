import { CalendarView } from "@/components/calendar-view";
import { ScreenShell } from "@/components/screen-shell";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function CalendarScreen() {
  return (
    <ScreenShell screen="calendar">
      {({ compact, width }) => <CalendarView compact={compact} width={width} />}
    </ScreenShell>
  );
}
