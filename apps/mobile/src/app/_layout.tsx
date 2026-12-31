import Constants from "expo-constants";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { Stack } from "expo-router/stack";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { AlarmKeeper } from "~/components/alarm-keeper";
import { ToastHost } from "~/components/toast";
import { UpdateFirst } from "~/components/update";
import { startAccount, stopAccount } from "~/lib/account";
import { watchCrashes } from "~/lib/crash";
import { sweepLeftovers } from "~/lib/documents";
import { useStore } from "~/lib/store";
import { needsUpdate } from "~/lib/update";
import { OverviewProvider } from "~/overview";
import { notices, refreshNotices } from "~/state";
import { c, DISPLAY } from "~/theme";

export { Problem as ErrorBoundary } from "~/components/problem";

watchCrashes();
sweepLeftovers();
void SplashScreen.preventAutoHideAsync();

/** 이만큼 지난 공고는 앱으로 돌아올 때 새로 받는다 */
const OLD_MS = 60 * 60_000;

export default function Layout() {
  const [loaded, failed] = useFonts({ [DISPLAY]: require("../../public/fonts/baskinrobbins-r.otf") });
  // 글꼴을 못 읽어도 휴대폰 글꼴로 연다. 첫 그림에 갇히면 안 된다
  const ready = loaded || failed !== null;
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);
  const old = needsUpdate(useStore(notices).raw, Constants.expoConfig?.version);
  useEffect(() => {
    if (old) stopAccount();
    else startAccount();
  }, [old]);
  useEffect(() => {
    void refreshNotices();
    const listener = AppState.addEventListener("change", (status) => {
      if (status === "active" && Date.now() - (notices.get().at ?? 0) > OLD_MS) void refreshNotices();
    });
    return () => listener.remove();
  }, []);
  if (!ready) return null;
  if (old) return <UpdateFirst />;
  const sheet = { presentation: "formSheet", sheetGrabberVisible: true, sheetCornerRadius: 28, contentStyle: { backgroundColor: c.paper } } as const;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.paper }}>
      <StatusBar style="dark" />
      <OverviewProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.paper } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="scholarship/[id]" options={{ ...sheet, sheetAllowedDetents: [0.75, 1] }} />
        <Stack.Screen name="alerts" options={{ ...sheet, sheetAllowedDetents: [0.7, 1] }} />
        <Stack.Screen name="entry" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
        <Stack.Screen name="login" options={{ ...sheet, sheetAllowedDetents: [0.8, 1] }} />
        <Stack.Screen name="account" options={{ ...sheet, sheetAllowedDetents: [0.7, 1] }} />
        <Stack.Screen name="submit" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
        <Stack.Screen name="scan" options={{ presentation: "fullScreenModal" }} />
        <Stack.Screen name="[web]" options={{ presentation: "transparentModal", animation: "none", contentStyle: { backgroundColor: "transparent" } }} />
        <Stack.Screen name="start" options={{ presentation: "fullScreenModal" }} />
      </Stack>
      <AlarmKeeper />
      <ToastHost />
      </OverviewProvider>
    </GestureHandlerRootView>
  );
}
