import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import {
  OFFICIAL_SOURCES,
  OFFICIAL_SOURCES_CHECKED_AT,
} from "@/content/official-sources";
import { openExternalUrl } from "@/lib/open-external-url";
import { screenText } from "@/lib/sentences";
import { colors, radii, spacing, touchTarget } from "@/theme/tokens";

type OfficialSourcesCardProps = {
  compact: boolean;
  stackLinks: boolean;
};

/** 공식 사이트 바로가기 카드. 직접 확인한 주소만 둔다. */
export function OfficialSourcesCard({
  compact,
  stackLinks,
}: OfficialSourcesCardProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  return (
    <View style={[styles.card, compact && styles.cardCompact]}>
      <View style={styles.header}>
        <View style={styles.badge}>
          <View style={styles.badgeDot} />
          <Text style={styles.badgeText}>공식 사이트</Text>
        </View>
        <Text style={styles.meta}>{OFFICIAL_SOURCES_CHECKED_AT} 확인</Text>
      </View>

      <Text
        accessibilityRole="header"
        aria-level={2}
        style={[styles.title, compact && styles.titleCompact]}
      >
        공식 사이트에서 직접 확인해요.
      </Text>
      <Text style={styles.body}>
        일정의 근거가 되는 공식 페이지만 모았어요. 궁금한 내용은 원문에서 먼저
        확인해요.
      </Text>

      <View style={[styles.links, stackLinks && styles.linksStacked]}>
        {OFFICIAL_SOURCES.map((source) => {
          const hovered = hoveredId === source.id;
          // 웹은 실제 <a href>로 그려 새 탭·키보드 Enter·링크 메뉴를 그대로 쓴다.
          // 앱(안드로이드)은 기본 브라우저로 연다.
          const externalProps =
            Platform.OS === "web"
              ? {
                  href: source.url,
                  hrefAttrs: { target: "_blank", rel: "noopener noreferrer" },
                }
              : { onPress: () => openExternalUrl(source.url) };

          return (
            <Pressable
              key={source.id}
              {...externalProps}
              accessibilityRole="link"
              accessibilityLabel={`${source.groupLabel} 사이트 열기, ${source.title}, ${screenText(source.detail)}`}
              accessibilityHint="공식 사이트를 브라우저에서 열어요"
              onHoverIn={() => setHoveredId(source.id)}
              onHoverOut={() =>
                setHoveredId((current) => (current === source.id ? null : current))
              }
              style={({ pressed }) => [
                styles.link,
                stackLinks && styles.linkStacked,
                (hovered || pressed) && styles.linkHovered,
                pressed && styles.linkPressed,
              ]}
            >
              <View style={styles.linkTop}>
                <View style={styles.pill}>
                  <Text style={styles.pillText}>{source.groupLabel}</Text>
                </View>
                <Text style={styles.linkAction}>사이트 열기</Text>
              </View>
              <Text style={styles.linkTitle}>{source.title}</Text>
              <Text style={styles.linkDetail}>{screenText(source.detail)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: spacing.xl,
    padding: spacing.xxl,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  cardCompact: {
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.primarySoft,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
  },
  badgeText: {
    color: colors.primary,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "800",
    letterSpacing: 0.1,
  },
  meta: {
    color: colors.muted,
    fontSize: 13,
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
    marginTop: 14,
    fontSize: 20,
    lineHeight: 28,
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
  links: {
    marginTop: spacing.xl,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  linksStacked: {
    flexDirection: "column",
  },
  link: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 300,
    minHeight: touchTarget,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceMuted,
  },
  linkStacked: {
    width: "100%",
    flexBasis: "auto",
  },
  linkHovered: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  linkPressed: {
    borderColor: colors.primaryPressed,
  },
  linkTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
  },
  pillText: {
    color: colors.primary,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  linkAction: {
    color: colors.primary,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "800",
  },
  linkTitle: {
    marginTop: 14,
    color: colors.ink,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  linkDetail: {
    marginTop: 4,
    color: colors.inkSoft,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "500",
  },
});
