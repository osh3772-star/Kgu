import { useRouter, type ErrorBoundaryProps } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BrandMark } from "@/components/brand-mark";
import { ScreenHeading } from "@/components/screen-heading";
import { SkipLink } from "@/components/skip-link";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { useScreenTitle } from "@/hooks/use-screen-title";
import { reportError } from "@/lib/report-error";
import { colors, radii, spacing, touchTarget } from "@/theme/tokens";

type ActionKey = "retry" | "home";

/**
 * 화면을 그리다 오류가 났을 때 보여 주는 공통 오류 화면.
 * 오류 원문(메시지·스택)은 학생 화면에 보여 주지 않는다.
 */
export function AppErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const router = useRouter();
  useEffect(() => reportError(error, "screen"), [error]);
  const [hovered, setHovered] = useState<ActionKey | null>(null);
  const titleId = "screen-title-error";
  useScreenTitle("화면을 불러오지 못했어요");
  useFocusTitleOnNavigate(titleId);

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={["top", "right", "bottom", "left"]}
    >
      <SkipLink />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View
          role="main"
          nativeID="main-content"
          tabIndex={-1}
          style={styles.content}
        >
          <View style={styles.brandRow}>
            <BrandMark />
            <Text style={styles.brandName}>대학생zip</Text>
          </View>

          <View style={styles.badge}>
            <Text style={styles.badgeText}>문제가 생겼어요</Text>
          </View>
          <ScreenHeading titleId={titleId} style={styles.title}>
            화면을 불러오지 못했어요.
          </ScreenHeading>
          <Text style={styles.body}>
            넣어 둔 정보는 그대로 있어요. 다시 시도하거나 처음 화면으로 가 주세요.
          </Text>

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="다시 시도"
              onPress={() => {
                // 다시 시도가 실패해도 처리되지 않은 Promise 거부를 남기지 않는다.
                void retry().catch(() => undefined);
              }}
              onHoverIn={() => setHovered("retry")}
              onHoverOut={() =>
                setHovered((current) => (current === "retry" ? null : current))
              }
              style={({ pressed }) => [
                styles.button,
                styles.primaryButton,
                hovered === "retry" && styles.primaryButtonHovered,
                pressed && styles.primaryButtonPressed,
              ]}
            >
              <Text style={styles.primaryButtonText}>다시 시도</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="처음 화면으로 이동"
              onPress={() => router.replace("/")}
              onHoverIn={() => setHovered("home")}
              onHoverOut={() =>
                setHovered((current) => (current === "home" ? null : current))
              }
              style={({ pressed }) => [
                styles.button,
                styles.secondaryButton,
                hovered === "home" && styles.secondaryButtonHovered,
                pressed && styles.secondaryButtonPressed,
              ]}
            >
              <Text style={styles.secondaryButtonText}>처음 화면으로</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  content: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  brandName: {
    color: colors.ink,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  badge: {
    marginTop: 36,
    alignSelf: "flex-start",
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.accentSoft,
  },
  badgeText: {
    color: colors.accentInk,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  title: {
    marginTop: spacing.lg,
    color: colors.ink,
    fontSize: 40,
    lineHeight: 50,
    fontWeight: "800",
    letterSpacing: -1,
  },
  body: {
    marginTop: 14,
    maxWidth: 460,
    color: colors.inkSoft,
    fontSize: 16,
    lineHeight: 27,
    fontWeight: "500",
  },
  actions: {
    marginTop: spacing.xxl,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  button: {
    minHeight: touchTarget + 4,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  primaryButton: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  primaryButtonHovered: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  primaryButtonPressed: {
    backgroundColor: colors.primaryPressed,
    borderColor: colors.primaryPressed,
  },
  primaryButtonText: {
    color: colors.inverse,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
  },
  secondaryButton: {
    backgroundColor: colors.surface,
    borderColor: colors.lineStrong,
  },
  secondaryButtonHovered: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  secondaryButtonPressed: {
    borderColor: colors.primaryPressed,
    backgroundColor: colors.primarySoft,
  },
  secondaryButtonText: {
    color: colors.ink,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
  },
});
