import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader } from "@/components/app-header";
import { ScreenArtwork } from "@/components/screen-artwork";
import { ScreenHeading } from "@/components/screen-heading";
import { ScreenNav } from "@/components/screen-nav";
import { SkipLink } from "@/components/skip-link";
import { SCREENS, TOTAL_SCREENS, type ScreenKey } from "@/content/screens";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { useScreenTitle } from "@/hooks/use-screen-title";
import { useViewportWidth } from "@/hooks/use-viewport-width";
import { colors, layout, spacing } from "@/theme/tokens";

type ScreenShellProps = {
  screen: ScreenKey;
  children: (ctx: { compact: boolean; width: number }) => ReactNode;
};

/**
 * 3개 화면이 공유하는 접근성 레이아웃 껍데기.
 * 건너뛰기 링크 · 상단 바 · 내비게이션 · 단일 h1 히어로 · 본문 · 푸터 구조를 유지한다.
 */
export function ScreenShell({ screen, children }: ScreenShellProps) {
  const width = useViewportWidth();
  const compact = width < layout.compactBreakpoint;
  const tight = width < 360;
  const spec = SCREENS[screen];
  const titleId = `screen-title-${screen}`;
  useScreenTitle(spec.title);
  useFocusTitleOnNavigate(titleId);

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={["top", "right", "bottom", "left"]}
    >
      <SkipLink />
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          compact && styles.scrollContentCompact,
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.shell}>
          <View role="banner">
            <AppHeader />
          </View>
          <ScreenNav activeKey={screen} compact={compact} />

          <View role="main" nativeID="main-content" tabIndex={-1}>
            <View style={[styles.hero, compact && styles.heroCompact]}>
              <View style={styles.heroCopy}>
                <View style={styles.eyebrowRow}>
                  <View style={styles.stepBadge}>
                    <Text style={styles.stepBadgeText}>
                      {spec.step} / {TOTAL_SCREENS}
                    </Text>
                  </View>
                  <Text style={styles.eyebrowLabel}>{spec.eyebrow}</Text>
                </View>

                <ScreenHeading
                  titleId={titleId}
                  style={[
                    styles.title,
                    compact && styles.titleCompact,
                    tight && styles.titleTight,
                  ]}
                >
                  {spec.title}
                </ScreenHeading>
                <Text
                  style={[
                    styles.description,
                    compact && styles.descriptionCompact,
                  ]}
                >
                  {spec.description}
                </Text>
              </View>

              <ScreenArtwork
                variant={spec.art}
                label={spec.artLabel}
                compact={compact}
              />
            </View>

            {children({ compact, width })}
          </View>

          <View role="contentinfo" style={styles.footer}>
            <Text style={styles.footerText}>웹(PWA) · 안드로이드</Text>
            <Text style={styles.footerText}>경기대학교 · 2026</Text>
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
    alignItems: "center",
    paddingHorizontal: layout.desktopPadding,
    paddingVertical: 36,
  },
  scrollContentCompact: {
    paddingHorizontal: layout.mobilePadding,
    paddingVertical: 20,
  },
  shell: {
    width: "100%",
    maxWidth: layout.maxWidth,
    alignSelf: "center",
  },
  hero: {
    marginTop: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 36,
  },
  heroCompact: {
    marginTop: 28,
    flexDirection: "column",
    alignItems: "stretch",
    gap: spacing.xl,
  },
  heroCopy: {
    flex: 1,
    maxWidth: 600,
  },
  eyebrowRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
  },
  stepBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.primarySoft,
  },
  stepBadgeText: {
    color: colors.primary,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
    letterSpacing: 0.3,
    fontVariant: ["tabular-nums"],
  },
  eyebrowLabel: {
    color: colors.inkSoft,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  title: {
    marginTop: 18,
    color: colors.ink,
    fontSize: 64,
    lineHeight: 72,
    fontWeight: "800",
    letterSpacing: -1.6,
  },
  titleCompact: {
    marginTop: 14,
    fontSize: 44,
    lineHeight: 52,
    letterSpacing: -1,
  },
  titleTight: {
    fontSize: 40,
    lineHeight: 48,
    letterSpacing: -0.8,
  },
  description: {
    marginTop: 18,
    maxWidth: 560,
    color: colors.inkSoft,
    fontSize: 18,
    lineHeight: 30,
    fontWeight: "500",
    letterSpacing: -0.1,
  },
  descriptionCompact: {
    marginTop: 14,
    fontSize: 16,
    lineHeight: 27,
  },
  footer: {
    marginTop: spacing.xl,
    paddingHorizontal: spacing.xs,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  footerText: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "600",
    letterSpacing: 0.1,
  },
});
