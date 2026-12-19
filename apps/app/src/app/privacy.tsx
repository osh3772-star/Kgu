import { LegalView } from "@/components/site/legal-view";
import { PRIVACY } from "@/content/legal";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function PrivacyScreen() {
  return <LegalView doc={PRIVACY} />;
}
