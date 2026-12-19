import { PrepareView } from "@/components/site/prepare-view";
import { SiteFrame } from "@/components/site/site-frame";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function PrepareScreen() {
  return (
    <SiteFrame screen="prepare">
      <PrepareView />
    </SiteFrame>
  );
}