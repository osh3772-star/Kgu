import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { AppStoreProvider } from "@/state/app-store";
import { colors } from "@/theme/tokens";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function RootLayout() {
  return (
    <AppStoreProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.paper },
        }}
      >
        <Stack.Screen name="index" options={{ title: "KGU 캘린더" }} />
        <Stack.Screen
          name="login"
          options={{ title: "로그인 · KGU 캘린더" }}
        />
        <Stack.Screen
          name="calendar"
          options={{ title: "장학금 일정 · KGU 캘린더" }}
        />
        <Stack.Screen
          name="profile"
          options={{ title: "프로필 · KGU 캘린더" }}
        />
        <Stack.Screen
          name="+not-found"
          options={{ title: "페이지를 찾을 수 없어요 · KGU 캘린더" }}
        />
      </Stack>
    </AppStoreProvider>
  );
}
