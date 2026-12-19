import { SiteFrame } from "@/components/site/site-frame";
import { VaultView } from "@/components/site/vault-view";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function VaultScreen() {
  return (
    <SiteFrame screen="vault">
      <VaultView />
    </SiteFrame>
  );
}