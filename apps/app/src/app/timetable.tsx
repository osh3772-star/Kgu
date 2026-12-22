import { TimetableView } from "@/components/zip/timetable-view";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

/** 시간표: 캡처를 읽어 강의명·강의실을 주간 표와 캘린더에 넣는다 */
export default function TimetableScreen() {
  return <TimetableView />;
}
