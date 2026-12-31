import { useEffect, useState } from "react";
import { AppState, Platform, StyleSheet, View } from "react-native";

import { Txt } from "~/components/ui";
import { c } from "~/theme";

/**
 * 최근 앱 화면에는 앱의 마지막 모습이 찍힌다. 서류가 보이는 화면은 앱을 벗어나는 순간 덮는다.
 * 아이폰은 inactive, 안드로이드는 blur가 그 순간에 온다.
 */
export function Cover() {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const listeners = [
      AppState.addEventListener("change", (status) => setAway(status !== "active")),
      ...(Platform.OS === "android" ? [AppState.addEventListener("blur", () => setAway(true)), AppState.addEventListener("focus", () => setAway(false))] : []),
    ];
    return () => listeners.forEach((listener) => listener.remove());
  }, []);
  if (!away) return null;
  return (
    <View testID="cover" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center", backgroundColor: c.paper }]}>
      <Txt size="l" title>
        대학생zip 서류함
      </Txt>
    </View>
  );
}
