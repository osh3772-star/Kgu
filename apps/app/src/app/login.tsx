import { LoginView } from "@/components/login-view";
import { SiteFrame } from "@/components/site/site-frame";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function LoginScreen() {
  return (
    <SiteFrame screen="login" lead="">
      <LoginView />
    </SiteFrame>
  );
}