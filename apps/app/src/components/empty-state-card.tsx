import { StyleSheet, Text, View } from "react-native";

import type { NextStep } from "@/content/screens";
import { colors, radii, spacing } from "@/theme/tokens";

type EmptyStateCardProps = {
  title: string;
  body: string;
  steps: readonly NextStep[];
  compact: boolean;
  stackSteps: boolean;
};

/** 빈 화면 안내 카드. 지금 상태와 다음 단계를 읽기 쉽게 정리한다. */
export function EmptyStateCard({
  title,
  body,
  steps,
  compact,
  stackSteps,
}: EmptyStateCardProps) {
  return (
    <View style={[styles.card, compact && styles.cardCompact]}>
      <View style={styles.header}>
        <View style={styles.badge}>
          <View style={styles.badgeDot} />
          <Text style={styles.badgeText}>빈 화면</Text>
        </View>
        <Text style={styles.meta}>다음 단계 {steps.length}개</Text>
      </View>

      <Text
        accessibilityRole="header"
        aria-level={2}
        style={[styles.title, compact && styles.titleCompact]}
      >
        {title}
      </Text>
      <Text style={styles.body}>{body}</Text>

      <View style={styles.divider} />
      <Text style={styles.sectionLabel}>앞으로 채울 것</Text>

      <View style={[styles.steps, stackSteps && styles.stepsStacked]}>
        {steps.map((step, index) => (
          <View key={step.title} style={styles.step}>
            <View style={styles.stepIndex}>
              <Text style={styles.stepIndexText}>
                {String(index + 1).padStart(2, "0")}
              </Text>
            </View>
            <View style={styles.stepCopy}>
              <Text style={styles.stepTitle}>{step.title}</Text>
              <Text style={styles.stepDetail}>{step.detail}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 36,
    padding: spacing.xxl,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  cardCompact: {
    marginTop: 28,
    padding: 22,
    borderRadius: radii.lg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.accentSoft,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
  },
  badgeText: {
    color: colors.accentInk,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "800",
    letterSpacing: 0.1,
  },
  meta: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  title: {
    marginTop: 20,
    color: colors.ink,
    fontSize: 26,
    lineHeight: 36,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  titleCompact: {
    marginTop: 16,
    fontSize: 22,
    lineHeight: 32,
    letterSpacing: -0.4,
  },
  body: {
    marginTop: 10,
    maxWidth: 620,
    color: colors.inkSoft,
    fontSize: 15,
    lineHeight: 26,
    fontWeight: "500",
    letterSpacing: -0.05,
  },
  divider: {
    marginVertical: spacing.xl,
    height: 1,
    backgroundColor: colors.line,
  },
  sectionLabel: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  steps: {
    marginTop: 14,
    flexDirection: "row",
    gap: spacing.md,
  },
  stepsStacked: {
    flexDirection: "column",
  },
  step: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceMuted,
  },
  stepIndex: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  stepIndexText: {
    color: colors.primary,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  stepCopy: {
    flex: 1,
  },
  stepTitle: {
    color: colors.ink,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "700",
    letterSpacing: -0.1,
  },
  stepDetail: {
    marginTop: 3,
    color: colors.inkSoft,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "500",
  },
});
