import type { ErrorBoundaryProps } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";

import { Button, Txt } from "~/components/ui";
import { reportCrash } from "~/lib/crash";
import { c } from "~/theme";

/** 화면을 그리다 멈췄을 때. 정보는 휴대폰에 그대로 있다는 것부터 알린다 */
export function Problem({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => reportCrash(error, "screen"), [error]);
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 28, backgroundColor: c.paper }}>
      <Txt size="xl" title>
        화면을 그리지 못했어요
      </Txt>
      <Txt color={c.muted} style={{ textAlign: "center" }}>
        넣어 둔 정보와 서류는 그대로 있어요
      </Txt>
      <Button onPress={() => void retry()}>다시 열기</Button>
    </View>
  );
}
