import type { ReactNode } from "react";
import { Platform, RefreshControl, ScrollView, View, type ScrollViewProps, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Txt } from "~/components/ui";
import { useSize } from "~/size";
import { c } from "~/theme";

export function Header({ title, sub, right }: { readonly title: string; readonly sub?: string; readonly right?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        {sub ? (
          <Txt bold color={c.muted}>
            {sub}
          </Txt>
        ) : null}
        <Txt size="xxl" title>
          {title}
        </Txt>
      </View>
      {right}
    </View>
  );
}

/**
 * 탭 안에서 스크롤되는 칸의 자리. 아이폰·아이패드는 상태 표시줄과 탭만큼을 스크롤 칸이 스스로 비우고(아이패드의 탭은 위에 있다),
 * 안드로이드는 라우터가 아래 탭만큼을 비운다. 여기서 또 비우면 그만큼 두 번 빈다.
 */
export function useTabScroll(): Pick<ScrollViewProps, "contentInsetAdjustmentBehavior" | "style"> & { readonly contentContainerStyle: ViewStyle } {
  const { top } = useSafeAreaInsets();
  const { two } = useSize();
  return {
    style: { flex: 1, backgroundColor: c.paper },
    contentInsetAdjustmentBehavior: "automatic",
    contentContainerStyle: { width: "100%", maxWidth: 1200, alignSelf: "center", paddingTop: Platform.OS === "ios" ? 14 : top + 14, paddingBottom: 28, paddingHorizontal: two ? 28 : 18 },
  };
}

/** 상태 표시줄(아이패드는 위의 탭까지)이 투명해서, 올라간 글자가 시계와 겹쳐 보인다. 그 자리만 바탕색으로 덮는다. 스크롤 칸 뒤에 둔다 */
export function StatusShade() {
  const { top } = useSafeAreaInsets();
  return <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, height: top, backgroundColor: c.paper }} />;
}

/** 탭 화면의 틀. 당기면 새 공고를 받는다. narrow는 넣을 것이 적은 화면을 가운데에 모은다 */
export function Screen({
  children,
  refreshing,
  onRefresh,
  narrow,
  ...header
}: Parameters<typeof Header>[0] & { readonly children: ReactNode; readonly refreshing?: boolean; readonly onRefresh?: () => void; readonly narrow?: boolean }) {
  const { contentContainerStyle, ...scroll } = useTabScroll();
  return (
    <>
      <ScrollView
        {...scroll}
        contentContainerStyle={[contentContainerStyle, { gap: 14 }, narrow ? { maxWidth: 640 } : null]}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing ?? false} onRefresh={onRefresh} tintColor={c.primary} /> : undefined}
      >
        <Header {...header} />
        {children}
      </ScrollView>
      <StatusShade />
    </>
  );
}

/**
 * 휴대폰에서는 위아래로, 넓은 화면에서는 나란히 놓는 두 묶음.
 * 돌려서 놓는 법이 바뀌면 새로 그린다(key). 그대로 두면 아이패드가 나누는 비율(flex)을 적용하지 않아 오른쪽이 화면 밖으로 잘린다.
 */
export function Columns({ on, first = 1, children }: { readonly on: boolean; /** 왼쪽이 오른쪽의 몇 배인지 */ readonly first?: number; readonly children: readonly [ReactNode, ReactNode] }) {
  return (
    <View key={on ? "나란히" : "위아래"} style={on ? { flexDirection: "row", alignItems: "flex-start", gap: 20 } : { gap: 14 }}>
      {children.map((part, at) => (
        <View key={at} style={[{ gap: 14 }, on ? { flex: at === 0 ? first : 1 } : null]}>
          {part}
        </View>
      ))}
    </View>
  );
}
