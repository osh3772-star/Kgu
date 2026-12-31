import { useEffect } from "react";
import { AccessibilityInfo, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Press, Txt } from "~/components/ui";
import { createSignal, useStore } from "~/lib/store";
import { c } from "~/theme";

type Toast = { readonly text: string; readonly run?: (() => void) | undefined; readonly label: string };
const toast = createSignal<Toast | null>(null);

/** 방금 한 일을 짧게 알린다. run을 주면 단추가 붙는다(보통은 "되돌리기") */
export function say(text: string, run?: () => void, label = "되돌리기"): void {
  toast.set(() => ({ text, run, label }));
  AccessibilityInfo.announceForAccessibility(text);
}

export function ToastHost() {
  const now = useStore(toast);
  const { bottom } = useSafeAreaInsets();
  useEffect(() => {
    if (!now) return undefined;
    const timer = setTimeout(() => toast.set((current) => (current === now ? null : current)), now.run ? 6000 : 2800);
    return () => clearTimeout(timer);
  }, [now]);
  if (!now) return null;
  const { run, label } = now;
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 16, right: 16, bottom: bottom + 78, alignItems: "center" }}>
      <Animated.View
        entering={FadeInDown.duration(180)}
        exiting={FadeOutDown.duration(140)}
        style={{ width: "100%", maxWidth: 520, minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 18, paddingRight: 8, borderRadius: 18, borderCurve: "continuous", backgroundColor: c.night, boxShadow: "0 8px 24px rgba(15, 43, 73, 0.28)" }}
      >
        <Txt bold color={c.inverse} style={{ flex: 1, paddingVertical: 12 }}>
          {now.text}
        </Txt>
        {run ? (
          <Press
            onPress={() => {
              toast.set(() => null);
              run();
            }}
            style={{ padding: 12 }}
          >
            <Txt bold color={c.accent}>
              {label}
            </Txt>
          </Press>
        ) : null}
      </Animated.View>
    </View>
  );
}
