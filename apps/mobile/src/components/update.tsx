import Constants from "expo-constants";
import { Linking, Platform, View } from "react-native";

import { Button, Txt } from "~/components/ui";
import { c } from "~/theme";

const STORE = `market://details?id=${Constants.expoConfig?.android?.package ?? "com.daehaksaengzip.app"}`;

/** 옛 앱이 새 서버와 맞지 않을 때. 여기서 멈춰야 계정의 정보를 옛 모양으로 덮지 않는다 */
export function UpdateFirst() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 28, backgroundColor: c.paper }}>
      <Txt size="xl" title>
        앱을 업데이트해 주세요
      </Txt>
      <Txt color={c.muted} style={{ textAlign: "center" }}>
        {Platform.OS === "ios" ? "앱 스토어에서 대학생zip을 찾아 업데이트하면 이어서 쓸 수 있어요" : "새 앱으로 바꾸면 이어서 쓸 수 있어요"}. 넣어 둔 정보와 서류는 그대로 있어요
      </Txt>
      {Platform.OS === "ios" ? null : <Button onPress={() => void Linking.openURL(STORE).catch(() => undefined)}>업데이트하러 가기</Button>}
    </View>
  );
}
