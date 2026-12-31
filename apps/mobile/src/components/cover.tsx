import { useEffect, useState } from "react";
import { AppState, Dimensions, Platform, StyleSheet, View } from "react-native";

import { Txt } from "~/components/ui";
import { c } from "~/theme";

/** 태블릿에서 화면을 나눠 쓰는 중인지. 옆 앱을 누를 때마다 blur가 오는데, 그때 덮으면 서류를 보며 신청서를 쓸 수 없다 */
function sharingScreen(): boolean {
  const [mine, all] = [Dimensions.get("window"), Dimensions.get("screen")];
  return mine.width * mine.height < all.width * all.height * 0.8;
}

/**
 * 최근 앱 화면에는 앱의 마지막 모습이 찍힌다. 서류가 보이는 화면은 앱을 벗어나는 순간 덮는다.
 * 아이폰은 inactive, 안드로이드는 blur가 그 순간에 온다.
 */
export function Cover() {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const listeners = [
      AppState.addEventListener("change", (status) => setAway(status !== "active")),
      ...(Platform.OS === "android" ? [AppState.addEventListener("blur", () => setAway(!sharingScreen())), AppState.addEventListener("focus", () => setAway(false))] : []),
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
