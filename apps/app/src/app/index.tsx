import { Redirect } from "expo-router";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function IndexScreen() {
  return <Redirect href="/login" />;
}
