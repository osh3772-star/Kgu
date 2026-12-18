import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import {
  SCREEN_ORDER,
  SCREENS,
  type ScreenKey,
} from "@/content/screens";
import { colors, radii, spacing, touchTarget } from "@/theme/tokens";

type ScreenNavProps = {
  activeKey: ScreenKey;
  compact: boolean;
};

/** 빈 화면 3개를 키보드·터치로 오갈 수 있는 내비게이션. */
export function ScreenNav({ activeKey, compact }: ScreenNavProps) {
  const router = useRouter();
  const [hoveredKey, setHoveredKey] = useState<ScreenKey | null>(null);

  return (
    <View style={styles.nav} role="navigation" aria-label="화면 이동">
      {SCREEN_ORDER.map((key) => {
        const item = SCREENS[key];
        const active = key === activeKey;
        const hovered = key === hoveredKey;

        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            aria-current={active ? "page" : undefined}
            // 화면에 보이는 "01로그인"과 같은 띄어쓰기로 시작해야 음성 제어(WCAG 2.5.3)가 이름을 찾는다.
            accessibilityLabel={`${item.step}${item.navLabel} 화면으로 이동`}
            onPress={() => router.replace(item.path)}
            onHoverIn={() => setHoveredKey(key)}
            onHoverOut={() =>
              setHoveredKey((current) => (current === key ? null : current))
            }
            style={({ pressed }) => [
              styles.tab,
              compact && styles.tabCompact,
              active ? styles.tabActive : styles.tabIdle,
              !active && (hovered || pressed) && styles.tabHovered,
              active && pressed && styles.tabActivePressed,
            ]}
          >
            <Text
              style={[
                styles.tabIndex,
                active ? styles.tabIndexActive : styles.tabIndexIdle,
              ]}
            >
              {item.step}
            </Text>
            <Text
              style={[
                styles.tabLabel,
                active ? styles.tabLabelActive : styles.tabLabelIdle,
              ]}
            >
              {item.navLabel}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  nav: {
    marginTop: spacing.xl,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  tab: {
    minHeight: touchTarget,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: spacing.lg,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  tabCompact: {
    flex: 1,
    paddingHorizontal: spacing.sm,
  },
  tabActive: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  tabIdle: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
  },
  tabHovered: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  tabActivePressed: {
    backgroundColor: colors.primaryPressed,
    borderColor: colors.primaryPressed,
  },
  tabIndex: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
    letterSpacing: 0.4,
    fontVariant: ["tabular-nums"],
  },
  tabIndexActive: {
    color: colors.accent,
  },
  tabIndexIdle: {
    color: colors.muted,
  },
  tabLabel: {
    color: colors.inkSoft,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    letterSpacing: -0.1,
    textAlign: "center",
  },
  tabLabelActive: {
    color: colors.inverse,
  },
  tabLabelIdle: {
    color: colors.inkSoft,
  },
});
