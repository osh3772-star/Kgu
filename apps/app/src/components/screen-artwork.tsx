import { StyleSheet, Text, View } from "react-native";

import { BrandMark } from "@/components/brand-mark";
import type { ArtVariant } from "@/content/screens";
import { colors, radii, spacing } from "@/theme/tokens";

type ScreenArtworkProps = {
  variant: ArtVariant;
  label: string;
  compact: boolean;
};

type CellTone = "primary" | "accent" | "ink" | "outline";

const CALENDAR_ROWS: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6],
  [7, 8, 9, 10, 11, 12, 13],
  [14, 15, 16, 17, 18, 19, 20],
  [21, 22, 23, 24, 25, 26, 27],
];

const CALENDAR_TONES: Readonly<Record<number, CellTone>> = {
  9: "primary",
  12: "accent",
  17: "outline",
  24: "ink",
};

/**
 * 히어로 옆 장식 일러스트.
 * 화면별로 다른 미리보기를 보여 주되, 실제 데이터·기능은 아니다(스크린리더에서 숨김).
 */
export function ScreenArtwork({ variant, label, compact }: ScreenArtworkProps) {
  return (
    <View
      style={[styles.stage, compact && styles.stageCompact]}
      accessibilityElementsHidden
      aria-hidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.offsetCard} />
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.binders}>
            <View style={styles.binder} />
            <View style={styles.binder} />
          </View>
          <View style={styles.captionRow}>
            <View style={styles.captionDot} />
            <Text style={styles.caption}>{label}</Text>
          </View>
        </View>

        {variant === "brand" ? <BrandPoster /> : null}
        {variant === "calendar" ? <PlannerGrid /> : null}
        {variant === "profile" ? <ProfilePreview /> : null}
      </View>
    </View>
  );
}

function BrandPoster() {
  return (
    <View style={styles.brandPoster}>
      <BrandMark size="lg" />
      <Text style={styles.brandPosterName}>KGU 캘린더</Text>
      <Text style={styles.brandPosterMeta}>경기대학교 학생 앱</Text>
    </View>
  );
}

function PlannerGrid() {
  return (
    <View style={styles.grid}>
      {CALENDAR_ROWS.map((row, rowIndex) => (
        <View key={`row-${rowIndex}`} style={styles.gridRow}>
          {row.map((cellIndex) => {
            const tone = CALENDAR_TONES[cellIndex];
            return (
              <View
                key={`cell-${cellIndex}`}
                style={[
                  styles.cell,
                  tone === "primary" && styles.cellPrimary,
                  tone === "accent" && styles.cellAccent,
                  tone === "ink" && styles.cellInk,
                  tone === "outline" && styles.cellOutline,
                ]}
              >
                {tone === "primary" ? <View style={styles.cellMark} /> : null}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

type PreviewTone = "primary" | "neutral" | "accent";

function ProfilePreview() {
  return (
    <View>
      <PreviewRow label="학년" fill="72%" tone="primary" />
      <PreviewRow label="학기 수" fill="54%" tone="neutral" />
      <PreviewRow label="알바 여부" fill="64%" tone="accent" />
      <View style={styles.optionalRow}>
        <Text style={styles.previewLabel}>소득분위</Text>
        <View style={styles.optionalPill}>
          <Text style={styles.optionalPillText}>선택 입력</Text>
        </View>
      </View>
    </View>
  );
}

type PreviewRowProps = {
  label: string;
  fill: `${number}%`;
  tone: PreviewTone;
};

function PreviewRow({ label, fill, tone }: PreviewRowProps) {
  return (
    <View style={styles.previewRow}>
      <Text style={styles.previewLabel}>{label}</Text>
      <View style={styles.previewTrack}>
        <View
          style={[
            styles.previewFill,
            tone === "primary" && styles.previewFillPrimary,
            tone === "accent" && styles.previewFillAccent,
            { width: fill },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    width: 310,
    paddingRight: 10,
    paddingBottom: 10,
  },
  stageCompact: {
    width: "100%",
    maxWidth: 430,
  },
  offsetCard: {
    position: "absolute",
    top: 10,
    left: 10,
    // 오른쪽 6px 여백: 2도 회전한 모서리가 부모 상자 밖으로 넘치지 않게 한다.
    right: 6,
    bottom: 0,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
    transform: [{ rotate: "2deg" }],
  },
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: 18,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.lg,
  },
  binders: {
    flexDirection: "row",
    gap: 5,
  },
  binder: {
    width: 16,
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.lineStrong,
  },
  captionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  captionDot: {
    width: 6,
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
  },
  caption: {
    color: colors.inkSoft,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
  brandPoster: {
    alignItems: "center",
    paddingTop: 4,
    paddingBottom: 6,
  },
  brandPosterName: {
    marginTop: spacing.lg,
    color: colors.ink,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  brandPosterMeta: {
    marginTop: 3,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500",
  },
  grid: {
    gap: spacing.sm,
  },
  gridRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  cell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: radii.xs,
    backgroundColor: colors.artCell,
    alignItems: "center",
    justifyContent: "center",
  },
  cellPrimary: {
    backgroundColor: colors.primary,
  },
  cellAccent: {
    backgroundColor: colors.accent,
  },
  cellInk: {
    backgroundColor: colors.ink,
  },
  cellOutline: {
    backgroundColor: colors.primarySoft,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  cellMark: {
    width: 8,
    height: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  previewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 38,
  },
  previewLabel: {
    width: 64,
    color: colors.inkSoft,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "600",
  },
  previewTrack: {
    flex: 1,
    height: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.artCell,
    overflow: "hidden",
  },
  previewFill: {
    height: "100%",
    borderRadius: radii.pill,
    backgroundColor: colors.lineStrong,
  },
  previewFillPrimary: {
    backgroundColor: colors.primary,
  },
  previewFillAccent: {
    backgroundColor: colors.accent,
  },
  optionalRow: {
    marginTop: spacing.xs,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  optionalPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.accentSoft,
  },
  optionalPillText: {
    color: colors.accentInk,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
  },
});
