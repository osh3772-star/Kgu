import { SkeletonScreen } from "@/components/skeleton-screen";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function ProfileScreen() {
  return <SkeletonScreen screen="profile" />;
}
