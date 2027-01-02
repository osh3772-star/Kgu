import { Slot } from "expo-router";

import { GiryongiLauncher } from "@/components/giryongi/launcher";
import { PageAnalytics } from "@/components/page-analytics";
import { installChunkRetry } from "@/lib/chunk-retry";
import { installErrorReport } from "@/lib/report-error";
import { AppStoreProvider } from "@/state/app-store";
import { ReminderSync } from "@/state/deadline-alerts";
import { ManagerStoreProvider } from "@/state/manager-store";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

installChunkRetry();
installErrorReport();

/** 웹 전용. 화면 전환은 브라우저 주소 그대로(스택 애니메이션 없이) 바꾼다. */
export default function RootLayout() {
  return (
    <AppStoreProvider>
      <ManagerStoreProvider>
        <Slot />
        <GiryongiLauncher />
        <PageAnalytics />
        <ReminderSync />
      </ManagerStoreProvider>
    </AppStoreProvider>
  );
}