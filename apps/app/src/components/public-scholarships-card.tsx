import { canJudgeKosaf, judgeKosaf, kosafPlace, kosafTitle } from "@kgu/shared/kosaf-match";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { NavLink } from "@/components/site/nav-link";
import { usePublicScholarships } from "@/hooks/use-public-scholarships";
import { publicToEntryDraft } from "@/lib/calendar-mine";
import { infoHref } from "@/lib/campus";
import { kosafStudentOf } from "@/lib/kosaf-student";
import { kstDate, publicScholarshipPhase, type PublicScholarship } from "@/lib/live-data";
import { openExternalUrl } from "@/lib/open-external-url";
import { screenText } from "@/lib/sentences";
import { useManager } from "@/state/manager-store";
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
/** 같은 이름의 장학금이 여럿이라 기관과 마감일까지 붙여야 하나를 가리킨다 */
const keyOf = (item: PublicScholarship): string => `${item.name}|${item.org ?? ""}|${item.end}`;

/**
 * 공공데이터포털의 한국장학재단 학자금지원정보 중 "지금 모집 중인" 항목.
 * 대학·학년·계열은 자료의 칸으로 맞춰 보고(kosaf-match), 글로 적힌 자격은 판정하지 않고 그대로 보여 준다.
 * 사람이 검수한 일정이 아니라서 따로 둔다.
 */
export function PublicScholarshipsCard({ compact, onAddToCalendar, onExplain, existingRefs }: PublicScholarshipsCardProps) {
  const state = usePublicScholarships();
  const { state: mine } = useManager();
  const [open, setOpen] = useState({ all: false, local: false, special: false, no: false });
  const toggle = (key: keyof typeof open): void => setOpen((now) => ({ ...now, [key]: !now[key] }));

  if (state.status === "off") {
    return null;
  }

  const nowMs = Date.now();
  const today = kstDate(new Date(nowMs));
  const list = state.status === "ready" ? state.list : null;
  const items = list ? list.items : [];
  const student = kosafStudentOf(mine.profile, nowMs);
  const judged = canJudgeKosaf(student);
  const rows = items.map((item) => ({ item, ...(judged ? judgeKosaf(item, student) : { group: "mine" as const, why: null }) }));
  const first = rows.filter(({ group }) => group === "mine");
  const special = rows.filter(({ group, item }) => group === "special" && !item.region);
  const local = rows.filter(({ group, item }) => group === "special" && item.region);
  const places = [...new Set(local.flatMap(({ item }) => kosafPlace(item) ?? []))];
  const others = rows.filter(({ group }) => group === "no");

  const card = ({ item, why }: (typeof rows)[number]): ReactNode => {
    const phase = publicScholarshipPhase(item, today);
    const alreadyAdded = existingRefs?.has(publicToEntryDraft(item).ref) ?? false;
    const title = kosafTitle(item);
    const facts: readonly (readonly [string, string | null])[] = [
      ["대상", item.need],
      ["사는 곳", item.region],
      ["모집 기간", `${(item.start ?? "미정").replace(/-/g, ".")} ~ ${item.end.replace(/-/g, ".")}`],
      ["지원 내용", item.support],
      ["소득 기준", item.income],
      ["성적 기준", item.grade],
      ["추천", item.recommend],
      ["운영 기관", item.org && `${item.org}${item.orgType && item.orgType !== "기타" && !item.org.includes(item.orgType) ? ` (${item.orgType})` : ""}`],
    ];
    return (
      <View key={keyOf(item)} style={[styles.item, compact && styles.itemCompact]}>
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
            <Text style={phase.open ? styles.phaseOpenText : styles.phaseText}>{phase.label}</Text>
          </View>
          {why ? (
            <View style={styles.phaseOther}>
              <Text style={styles.phaseText}>{why}</Text>
            </View>
          ) : null}
        </View>

        <Text role="heading" aria-level={4} style={styles.itemTitle}>
          {screenText(title)}
        </Text>
        {facts.map(([label, value]) =>
          value ? (
            <Text key={label} style={styles.row}>
              <Text style={styles.rowLabel}>{label} </Text>
              {value}
            </Text>
          ) : null,
        )}

        <View style={styles.actions}>
          {onAddToCalendar ? (
            <Pressable
              role="button"
              aria-label={`${title} 마감일을 ${alreadyAdded ? "캘린더에서 수정" : "캘린더에 넣기"}`}
              onPress={() => onAddToCalendar(item)}
              style={[styles.linkButton, compact && styles.linkButtonCompact]}
            >
              <Text style={styles.linkButtonText}>{alreadyAdded ? "캘린더에서 수정" : "캘린더에 넣기"}</Text>
            </Pressable>
          ) : null}
          {onExplain ? (
            <Pressable role="button" aria-label={`${title} AI 쉽게 보기`} onPress={() => onExplain(item)} style={[styles.linkButton, compact && styles.linkButtonCompact]}>
              <Text style={styles.linkButtonText}>AI 쉽게 보기</Text>
            </Pressable>
          ) : null}
          <Pressable
            role="link"
            aria-label={`${title} ${item.link ? "홈페이지 열기" : "공공데이터 원본 열기"}`}
            onPress={() => void openExternalUrl(item.link ?? DATA_PORTAL_URL)}
            style={[styles.linkButton, compact && styles.linkButtonCompact]}
          >
            <Text style={styles.linkButtonText}>{item.link ? "홈페이지 열기" : "공공데이터 원본 열기"}</Text>
          </Pressable>
        </View>
      </View>
    );
  };
  const more = (key: keyof typeof open, label: string): ReactNode => (
    <Pressable role="button" aria-expanded={open[key]} onPress={() => toggle(key)} style={styles.moreButton}>
      <Text style={styles.moreButtonText}>{open[key] ? "접기" : label}</Text>
    </Pressable>
  );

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
        <Text style={styles.note}>매달 갱신돼서 최신 공고와 다를 수 있어요. 신청 전에 꼭 홈페이지에서 대상 조건을 확인해요.</Text>
      </View>

      {state.status === "loading" ? <Text style={styles.note}>불러오는 중이에요...</Text> : null}
      {state.status === "failed" ? (
        <View style={styles.retryRow}>
          <Text style={styles.note}>공공데이터를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.</Text>
          <Pressable role="button" onPress={() => state.retry()} style={styles.linkButton}>
            <Text style={styles.linkButtonText}>다시 불러오기</Text>
          </Pressable>
        </View>
      ) : null}
      {list?.stale ? (
        <View style={styles.staleBanner}>
          <Text style={styles.staleBannerText}>공공데이터포털 응답이 지연되어 최근 저장된 자료를 보여 드려요.</Text>
        </View>
      ) : null}
      {list && items.length === 0 ? <Text style={styles.note}>지금 모집 중인 장학금 자료가 없어요.</Text> : null}

      {items.length > 0 ? (
        judged ? (
          <View style={styles.notes}>
            <Text role="heading" aria-level={3} style={styles.groupTitle}>
              학년과 계열이 맞는 {first.length}건
            </Text>
            <Text style={styles.note}>학교·학년·계열 칸만 맞춰 봤어요. "대상"을 읽고 나도 되는지 확인해 주세요.</Text>
          </View>
        ) : (
          <Text style={styles.note}>
            학과와 학년을 넣으면 나에게 맞는 것부터 보여 줘요. <NavLink href={infoHref({ tab: "academic", field: mine.profile.major.trim() ? "year" : "major" })}>지금 넣기</NavLink>
          </Text>
        )
      ) : null}
      <View style={styles.list}>{(open.all ? first : first.slice(0, INITIAL_COUNT)).map(card)}</View>
      {first.length > INITIAL_COUNT ? more("all", judged ? `맞는 ${first.length}건 모두 보기` : `전체 ${first.length}건 보기`) : null}

      {local.length > 0 ? (
        <View style={styles.notes}>
          {places.length > 0 ? <Text style={styles.note}>나나 부모님이 {places.join(", ")}에 살면 받을 수 있는 것도 있어요.</Text> : null}
          {more("local", `사는 곳 조건이 있는 ${local.length}건 보기`)}
        </View>
      ) : null}
      {open.local ? <View style={styles.list}>{local.map(card)}</View> : null}
      {special.length > 0 ? more("special", `가족·학과처럼 따로 자격이 있는 ${special.length}건 보기`) : null}
      {open.special ? <View style={styles.list}>{special.map(card)}</View> : null}
      {others.length > 0 ? more("no", `대상이 아닌 ${others.length}건과 까닭 보기`) : null}
      {open.no ? (
        <View style={styles.notes}>
          {others.map(({ item, why }) => (
            <Text key={keyOf(item)} style={styles.row}>
              <Text style={styles.rowLabel}>{screenText(kosafTitle(item))} </Text>
              {why}
            </Text>
          ))}
        </View>
      ) : null}

      {list?.truncated ? <Text style={styles.note}>자료가 많아 일부만 보여 줘요. 전체는 공공데이터포털에서 확인해요.</Text> : null}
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
  groupTitle: {
    marginTop: spacing.sm,
    color: colors.ink,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: "800",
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
