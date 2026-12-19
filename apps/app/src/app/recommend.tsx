import { RecommendView } from "@/components/site/recommend-view";
import { SiteFrame } from "@/components/site/site-frame";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function RecommendScreen() {
  return (
    <SiteFrame screen="recommend">
      <RecommendView />
    </SiteFrame>
  );
}