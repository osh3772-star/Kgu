import { LegalView } from "@/components/site/legal-view";
import { TERMS } from "@/content/legal";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function TermsScreen() {
  return <LegalView doc={TERMS} />;
}
