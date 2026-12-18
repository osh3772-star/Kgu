import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { sortSchedules } from "@/lib/calendar-engine";
import { useAppStore } from "@/state/app-store";
import { colors, radii, spacing, touchTarget } from "@/theme/tokens";

type ProfileViewProps = {
  compact: boolean;
};

const GRADE_OPTIONS: readonly { label: string; value: number | null }[] = [
  { label: "미선택", value: null },
  { label: "1학년", value: 1 },
  { label: "2학년", value: 2 },
  { label: "3학년", value: 3 },
  { label: "4학년", value: 4 },
  { label: "초과학기(5+)", value: 5 },
];

const SEMESTER_OPTIONS: readonly { label: string; value: number | null }[] = [
  { label: "미선택", value: null },
  { label: "1~2학기", value: 2 },
  { label: "3~4학기", value: 4 },
  { label: "5~6학기", value: 5 },
  { label: "7학기 이상", value: 7 },
];

const INCOME_OPTIONS: readonly { label: string; value: number | null }[] = [
  { label: "비워 두기 (선택)", value: null },
  { label: "기초·차상위 (0)", value: 0 },
  { label: "1~3구간", value: 3 },
  { label: "4~6구간", value: 6 },
  { label: "7~8구간", value: 8 },
  { label: "9구간", value: 9 },
  { label: "10구간", value: 10 },
];

export function ProfileView({ compact }: ProfileViewProps) {
  const router = useRouter();
  const { profile, schedules, updateProfile } = useAppStore();

  const evaluated = sortSchedules(schedules, profile);
  const matchedCount = evaluated.filter(
    (entry) => entry.evaluation.eligibility === "match",
  ).length;
  const openCount = evaluated.filter(
    (entry) =>
      entry.evaluation.phase === "open" &&
      entry.evaluation.eligibility !== "mismatch",
  ).length;

  return (
    <View style={styles.stack}>
      <View style={[styles.summaryCard, compact && styles.cardCompact]}>
        <Text role="heading" aria-level={2} style={styles.summaryTitle}>
          현재 조건으로 {matchedCount}건 일치 · 지금 신청 가능 {openCount}건
        </Text>
        <Text style={styles.summaryBody}>
          입력한 정보는 나에게 맞는 장학금·세금 일정을 우선 정렬하는 데만
          쓰여요. 소득분위는 비워 두어도 캘린더가 정상 동작해요.
        </Text>
        <Pressable
          role="button"
          accessibilityLabel="내 조건으로 정렬된 캘린더 보러 가기"
          onPress={() => router.push("/calendar")}
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.primaryButtonPressed,
          ]}
        >
          <Text style={styles.primaryButtonText}>맞춤 캘린더 보러 가기</Text>
        </Pressable>
      </View>

      <View style={[styles.card, compact && styles.cardCompact]}>
        <View style={styles.section}>
          <Text style={styles.label}>학년</Text>
          <View style={styles.chipRow}>
            {GRADE_OPTIONS.map((opt) => {
              const active = profile.grade === opt.value;
              return (
                <Pressable
                  key={opt.label}
                  role="button"
                  aria-pressed={active}
                  onPress={() => updateProfile({ grade: opt.value })}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>이수 학기 수</Text>
          <View style={styles.chipRow}>
            {SEMESTER_OPTIONS.map((opt) => {
              const active = profile.semesterCount === opt.value;
              return (
                <Pressable
                  key={opt.label}
                  role="button"
                  aria-pressed={active}
                  onPress={() => updateProfile({ semesterCount: opt.value })}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>아르바이트 · 근로소득 여부</Text>
          <Text style={styles.hint}>
            근로장려금(3월)과 종합소득세 3.3% 환급(5월) 일정을 골라 드려요.
          </Text>
          <View style={styles.chipRow}>
            {[
              { label: "예, 하고 있어요", value: true },
              { label: "아니요", value: false },
              { label: "미선택", value: null },
            ].map((opt) => {
              const active = profile.hasParttimeJob === opt.value;
              return (
                <Pressable
                  key={opt.label}
                  role="button"
                  aria-pressed={active}
                  onPress={() => updateProfile({ hasParttimeJob: opt.value })}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>학자금 지원구간 · 소득분위 (선택)</Text>
          <Text style={styles.hint}>
            실제 소득 금액은 받지 않아요. 기초·차상위(0구간)부터 10구간까지
            선택할 수 있어요.
          </Text>
          <View style={styles.chipRow}>
            {INCOME_OPTIONS.map((opt) => {
              const active = profile.incomeBand === opt.value;
              return (
                <Pressable
                  key={opt.label}
                  role="button"
                  aria-pressed={active}
                  onPress={() => updateProfile({ incomeBand: opt.value })}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    marginTop: spacing.xxl,
    gap: spacing.xl,
  },
  summaryCard: {
    padding: spacing.xl,
    borderRadius: radii.xl,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    gap: spacing.md,
  },
  summaryTitle: {
    color: colors.ink,
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "800",
  },
  summaryBody: {
    color: colors.inkSoft,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  card: {
    padding: spacing.xxl,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    gap: spacing.xl,
  },
  cardCompact: {
    padding: spacing.xl,
    borderRadius: radii.lg,
  },
  section: {
    gap: spacing.sm,
  },
  label: {
    color: colors.ink,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "800",
  },
  hint: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "500",
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  chip: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    justifyContent: "center",
  },
  chipActive: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  chipText: {
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
  chipTextActive: {
    color: colors.inverse,
  },
  primaryButton: {
    alignSelf: "flex-start",
    minHeight: 48,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    justifyContent: "center",
  },
  primaryButtonPressed: {
    backgroundColor: colors.primaryPressed,
  },
  primaryButtonText: {
    color: colors.inverse,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "800",
  },
});
