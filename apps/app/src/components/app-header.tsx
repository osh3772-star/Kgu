import { StyleSheet, Text, View } from "react-native";

import { BrandMark } from "@/components/brand-mark";
import { colors, radii, spacing } from "@/theme/tokens";

/** 앱 상단 바: 브랜드와 현재 단계 표시. */
export function AppHeader() {
  return (
    <View style={styles.header}>
      <View style={styles.brand}>
        <BrandMark />
        <View>
          <Text style={styles.brandName}>KGU 캘린더</Text>
          <Text style={styles.brandMeta}>경기대학교 학생 앱</Text>
        </View>
      </View>
      <View style={styles.stagePill}>
        <View style={styles.stageDot} />
        <Text style={styles.stageText}>뼈대 화면 · v0.1.0</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  brandName: {
    color: colors.ink,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  brandMeta: {
    marginTop: 1,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "500",
  },
  stagePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  stageDot: {
    width: 6,
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
  },
  stageText: {
    color: colors.inkSoft,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
});
