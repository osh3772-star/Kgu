import { ProfileView } from "@/components/profile-view";
import { ScreenShell } from "@/components/screen-shell";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function ProfileScreen() {
  return (
    <ScreenShell screen="profile">
      {({ compact }) => <ProfileView compact={compact} />}
    </ScreenShell>
  );
}
