import type { ReactNode } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Txt } from "~/components/ui";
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

/** 탭 화면의 틀: 상태 표시줄과 아래 탭을 피하고, 당기면 새 공고를 받는다 */
export function Screen({
  children,
  refreshing,
  onRefresh,
  ...header
}: Parameters<typeof Header>[0] & { readonly children: ReactNode; readonly refreshing?: boolean; readonly onRefresh?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.paper }}
      contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: insets.bottom + 96, paddingHorizontal: 18, gap: 14 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing ?? false} onRefresh={onRefresh} tintColor={c.primary} /> : undefined}
    >
      <Header {...header} />
      {children}
    </ScrollView>
  );
}
