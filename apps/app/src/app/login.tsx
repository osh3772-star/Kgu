import { LoginView } from "@/components/login-view";
import { ScreenShell } from "@/components/screen-shell";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function LoginScreen() {
  return (
    <ScreenShell screen="login">
      {({ compact }) => <LoginView compact={compact} />}
    </ScreenShell>
  );
}
