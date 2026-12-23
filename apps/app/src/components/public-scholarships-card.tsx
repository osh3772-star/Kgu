import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { usePublicScholarships } from "@/hooks/use-public-scholarships";
import { publicToEntryDraft } from "@/lib/calendar-mine";
import { kstDate, publicScholarshipPhase, type PublicScholarship } from "@/lib/live-data";
import { openExternalUrl } from "@/lib/open-external-url";
import { screenText } from "@/lib/sentences";
import { colors, radii, spacing, touchTarget } from "@/theme/tokens";

type PublicScholarshipsCardProps = {
  compact: boolean;
  /** 있으면 항목마다 "캘린더에 넣기" / "캘린더에서 수정" 버튼을 보여 준다 */
  onAddToCalendar?: (item: PublicScholarship) => void;
  /** 있으면 항목마다 "AI 쉽게 보기" 버튼을 보여 준다 */
  onExplain?: (item: PublicScholarship) => void;
  /** 이미 내 캘린더에 등록된 ref 집합(pub:...) */
  existingRefs?: ReadonlySet<string>;
};

const INITIAL_COUNT = 6;
const DATA_PORTAL_URL = "https://www.data.go.kr/data/15028252/fileData.do";

/**
 * 공공데이터포털의 한국장학재단 학자금지원정보 중 "지금 모집 중인" 항목.
 * 학교·소득·학년 조건을 판정할 수 없는 참고 자료라서 검수 완료 일정과 따로 보여 준다.
 */
export function PublicScholarshipsCard({
  compact,
  onAddToCalendar,
  onExplain,
  existingRefs,
}: PublicScholarshipsCardProps) {
  const state = usePublicScholarships();
  const [showAll, setShowAll] = useState(false);

  if (state.status === "off") {
    return null;
  }

  const today = kstDate(new Date());
  const list = state.status === "ready" ? state.list : null;
  const items = list ? list.items : [];
  const visible = showAll ? items : items.slice(0, INITIAL_COUNT);

  return (
    <View style={[styles.card, compact && styles.cardCompact]}>
      <Text role="heading" aria-level={2} style={styles.heading}>
        {screenText("한국장학재단 공공데이터 · 지금 모집 중인 장학금")}
      </Text>
      <View style={styles.notes}>
        <Text style={styles.note}>
          공공데이터포털(한국장학재단 학자금지원정보)에서 가져온 자료예요.
          {list?.dataDate ? ` 기준일 ${list.dataDate}.` : ""}
        </Text>
        <Text style={styles.note}>
          매달 갱신돼서 최신 공고와 다를 수 있고, 지역·소속이 제한된 장학금도
          섞여 있어요.
        </Text>
        <Text style={styles.note}>
          신청 전에 꼭 홈페이지에서 대상 조건을 확인해요.
        </Text>
      </View>

      {state.status === "loading" ? (
        <Text style={styles.note}>불러오는 중이에요...</Text>
      ) : null}
      {state.status === "failed" ? (
        <View style={styles.retryRow}>
          <Text style={styles.note}>
            공공데이터를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.
          </Text>
          <Pressable
            role="button"
            onPress={() => state.retry()}
            style={styles.linkButton}
          >
            <Text style={styles.linkButtonText}>다시 불러오기</Text>
          </Pressable>
        </View>
      ) : null}
      {list?.stale ? (
        <View style={styles.staleBanner}>
          <Text style={styles.staleBannerText}>
            공공데이터포털 응답이 지연되어 최근 저장된 자료를 보여 드려요.
          </Text>
        </View>
      ) : null}
      {list && items.length === 0 ? (
        <Text style={styles.note}>지금 모집 중인 장학금 자료가 없어요.</Text>
      ) : null}

      <View style={styles.list}>
        {visible.map((item) => {
          const phase = publicScholarshipPhase(item, today);
          const alreadyAdded = existingRefs?.has(publicToEntryDraft(item).ref) ?? false;
          return (
            <View
              key={`${item.name}|${item.org ?? ""}|${item.end}`}
              style={[styles.item, compact && styles.itemCompact]}
            >
              <View style={styles.tagRow}>
                <View style={styles.sourcePill}>
                  <Text style={styles.sourcePillText}>공공데이터</Text>
                </View>
                {item.kind ? (
                  <View style={styles.kindPill}>
                    <Text style={styles.kindPillText}>{item.kind}</Text>
                  </View>
                ) : null}
                <View style={phase.open ? styles.phaseOpen : styles.phaseOther}>
                  <Text
                    style={phase.open ? styles.phaseOpenText : styles.phaseText}
                  >
                    {phase.label}
                  </Text>
                </View>
              </View>

              <Text role="heading" aria-level={3} style={styles.itemTitle}>
                {screenText(item.name)}
              </Text>

              {item.org ? (
                <Text style={styles.row}>
                  <Text style={styles.rowLabel}>운영 기관 </Text>
                  {item.org}
                  {item.orgType ? ` (${item.orgType})` : ""}
                </Text>
              ) : null}
              <Text style={styles.row}>
                <Text style={styles.rowLabel}>모집 기간 </Text>
                {(item.start ?? "미정").replace(/-/g, ".")} ~{" "}
                {item.end.replace(/-/g, ".")}
              </Text>
              {item.support ? (
                <Text style={styles.row}>
                  <Text style={styles.rowLabel}>지원 내용 </Text>
                  {item.support}
                </Text>
              ) : null}
              {item.income ? (
                <Text style={styles.row}>
                  <Text style={styles.rowLabel}>소득 기준 </Text>
                  {item.income}
                </Text>
              ) : null}
              {item.grade ? (
                <Text style={styles.row}>
                  <Text style={styles.rowLabel}>성적 기준 </Text>
                  {item.grade}
                </Text>
              ) : null}

              <View style={styles.actions}>
                {onAddToCalendar ? (
                  <Pressable
                    role="button"
                    aria-label={`${item.name} 마감일을 ${alreadyAdded ? "캘린더에서 수정" : "캘린더에 넣기"}`}
                    onPress={() => onAddToCalendar(item)}
                    style={[styles.linkButton, compact && styles.linkButtonCompact]}
                  >
                    <Text style={styles.linkButtonText}>
                      {alreadyAdded ? "캘린더에서 수정" : "캘린더에 넣기"}
                    </Text>
                  </Pressable>
                ) : null}
                {onExplain ? (
                  <Pressable
                    role="button"
                    aria-label={`${item.name} AI 쉽게 보기`}
                    onPress={() => onExplain(item)}
                    style={[styles.linkButton, compact && styles.linkButtonCompact]}
                  >
                    <Text style={styles.linkButtonText}>AI 쉽게 보기</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  role="link"
                  onPress={() => void openExternalUrl(item.link ?? DATA_PORTAL_URL)}
                  style={[styles.linkButton, compact && styles.linkButtonCompact]}
                >
                  <Text style={styles.linkButtonText}>
                    {item.link ? "홈페이지 열기" : "공공데이터 원본 열기"}
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      {items.length > INITIAL_COUNT ? (
        <Pressable
          role="button"
          aria-expanded={showAll}
          onPress={() => setShowAll((prev) => !prev)}
          style={styles.moreButton}
        >
          <Text style={styles.moreButtonText}>
            {showAll ? "접기" : `전체 ${items.length}건 보기`}
          </Text>
        </Pressable>
      ) : null}

      {list?.truncated ? (
        <Text style={styles.note}>
          자료가 많아 일부만 보여 줘요. 전체는 공공데이터포털에서 확인해요.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.xl,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    gap: spacing.md,
  },
  cardCompact: {
    padding: spacing.lg,
    borderRadius: radii.lg,
  },
  heading: {
    color: colors.ink,
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  notes: {
    gap: spacing.xs,
  },
  note: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
  },
  list: {
    gap: spacing.md,
  },
  item: {
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.line,
    gap: spacing.xs,
  },
  itemCompact: {
    padding: 14,
  },
  tagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  sourcePill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  },
  sourcePillText: {
    color: colors.inkSoft,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "800",
  },
  kindPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.primarySoft,
  },
  kindPillText: {
    color: colors.primary,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "800",
  },
  phaseOpen: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
  },
  phaseOther: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  phaseOpenText: {
    color: colors.inverse,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "800",
  },
  phaseText: {
    color: colors.accentInk,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "800",
  },
  itemTitle: {
    marginTop: spacing.xs,
    color: colors.ink,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: "800",
  },
  row: {
    color: colors.inkSoft,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  rowLabel: {
    color: colors.ink,
    fontWeight: "800",
  },
  actions: {
    marginTop: spacing.sm,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  linkButton: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    justifyContent: "center",
    alignItems: "center",
  },
  linkButtonCompact: {
    flexGrow: 1,
  },
  linkButtonText: {
    color: colors.primary,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
  },
  moreButton: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    justifyContent: "center",
    alignItems: "center",
  },
  moreButtonText: {
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
  retryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  staleBanner: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  staleBannerText: {
    color: colors.accentInk,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "700",
  },
});
