import { HomeView } from "@/components/site/home-view";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

/** 장학닷컴 처음 화면(대학생zip 안의 장학금 서비스) */
export default function ScholarshipScreen() {
  return <HomeView />;
}
