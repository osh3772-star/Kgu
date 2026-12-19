import { InfoView } from "@/components/site/info-view";
import { SiteFrame } from "@/components/site/site-frame";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function InfoScreen() {
  return (
    <SiteFrame screen="info">
      <InfoView />
    </SiteFrame>
  );
}