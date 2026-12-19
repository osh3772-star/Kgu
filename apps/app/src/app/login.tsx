import { LoginView } from "@/components/login-view";
import { SiteFrame } from "@/components/site/site-frame";
import { useViewportWidth } from "@/hooks/use-viewport-width";
import { layout } from "@/theme/tokens";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function LoginScreen() {
  const width = useViewportWidth();
  return (
    <SiteFrame screen="login">
      <LoginView compact={width < layout.compactBreakpoint} />
    </SiteFrame>
  );
}