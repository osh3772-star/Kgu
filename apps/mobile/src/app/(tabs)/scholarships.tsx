import { myFoundations } from "@/lib/kosaf-student";
import { useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { RefreshControl, SectionList, View } from "react-native";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Header } from "~/components/screen";
import { say } from "~/components/toast";
import { Chips, Icon, Pill, Press, Txt } from "~/components/ui";
import { hasApplied, togglePrepared } from "~/lib/actions";
import { cardsOf, formOf, PLACES, type Card } from "~/lib/cards";
import { useGo } from "~/lib/open";
import { buzz } from "~/lib/phone";
import { useRefresh } from "~/lib/refresh";
import { useStore } from "~/lib/store";
import { whenText } from "~/lib/today";
import { useOverview } from "~/overview";
import { documents, foundations, makeId, manager, notices } from "~/state";
import { c, card } from "~/theme";

const FILTERS = [
  { value: "all", label: "모두" },
  { value: "교내", label: "교내" },
  { value: "교외", label: "교외" },
  { value: "box", label: "담은 것" },
] as const;
type Filter = (typeof FILTERS)[number]["value"];

function Row({ item, boxed, applied }: { readonly item: Card; readonly boxed: boolean; readonly applied: boolean }) {
  const router = useRouter();
  const swipe = useRef<SwipeableMethods>(null);
  const toggle = (): void => {
    const before = manager.get();
    manager.set((now) => togglePrepared(now, item.item, makeId, documents.get()));
    buzz("done");
    say(boxed ? "준비함에서 뺐어요" : "준비함에 담았어요. 마감 전에 알려 드려요", () => manager.set((now) => ({ ...now, prepared: before.prepared })));
    swipe.current?.close();
  };
  return (
    <Swipeable
      ref={swipe}
      friction={1.6}
      rightThreshold={64}
      onSwipeableOpen={toggle}
      renderRightActions={() => (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 104, marginLeft: 8, alignItems: "center", justifyContent: "center", gap: 4, borderRadius: 22, backgroundColor: boxed ? c.muted : c.accent }}>
          <Icon name={boxed ? { ios: "tray.and.arrow.up.fill", android: "remove", web: "remove" } : { ios: "tray.and.arrow.down.fill", android: "add", web: "add" }} color={boxed ? c.inverse : c.ink} />
          <Txt bold color={boxed ? c.inverse : c.ink}>
            {boxed ? "빼기" : "담기"}
          </Txt>
        </View>
      )}
    >
      <Press label={`${item.name}, ${item.amount}${item.dday ? `, ${item.dday}` : ""}`} more={[{ label: boxed ? "준비함에서 빼기" : "준비함에 담기", run: toggle }]} onPress={() => router.push({ pathname: "/scholarship/[id]", params: { id: item.id } })} style={[card, { gap: 8 }]}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          {applied ? <Pill tone="ok">신청했어요</Pill> : item.dday ? <Pill tone={item.hot ? "hot" : "soft"}>{item.dday}</Pill> : null}
          {boxed && !applied ? <Pill tone="info">담았어요</Pill> : null}
          <Txt size="s" bold color={c.muted}>
            {item.from}
          </Txt>
        </View>
        <View style={{ gap: 1 }}>
          <Txt bold color={c.inkSoft}>
            {item.name}
          </Txt>
          <Txt size={item.amount.length > 34 ? "m" : item.amount.length > 16 ? "l" : "xl"} title color={c.primary}>
            {item.amount}
          </Txt>
        </View>
        <View style={{ flexDirection: "row", gap: 14 }}>
          {item.met.length > 0 && item.place !== "type" ? <Mark ok text={item.left.length === 0 && item.place === "now" ? "조건이 다 맞아요" : `맞는 조건 ${item.met.length}개`} /> : null}
          {item.left.length > 0 && item.place !== "type" ? <Mark text={`${item.place === "next" ? "준비할 것" : "확인할 것"} ${item.left.length}개`} /> : null}
          {item.place === "type" ? <Mark text="공고마다 조건이 달라요" /> : null}
        </View>
      </Press>
    </Swipeable>
  );
}

function Mark({ ok, text }: { readonly ok?: boolean; readonly text: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <Icon size={15} color={ok ? c.ok : c.accentBorder} name={ok ? { ios: "checkmark.circle.fill", android: "check_circle", web: "check_circle" } : { ios: "questionmark.circle.fill", android: "help", web: "help" }} />
      <Txt size="s" bold color={ok ? c.ok : c.accentInk}>
        {text}
      </Txt>
    </View>
  );
}

export default function ScholarshipsScreen() {
  const overview = useOverview();
  const { state, nowMs } = overview;
  const { at } = useStore(notices);
  const { refreshing, refresh } = useRefresh();
  const insets = useSafeAreaInsets();
  const go = useGo();
  const [filter, setFilter] = useState<Filter>("all");
  const cards = useMemo(() => cardsOf(overview), [overview]);
  const boxed = new Set(state.prepared.map(({ sid }) => sid));
  const shown = cards.filter(({ id, item }) => filter === "all" || (filter === "box" ? boxed.has(id) : item.kind === filter));
  const sections = PLACES.map(({ place, title }) => ({ title, data: shown.filter((item) => item.place === place) })).filter(({ data }) => data.length > 0);
  const open = cards.filter(({ place }) => place === "now").length;
  const { items: listed } = useStore(foundations);
  const more = useMemo(() => myFoundations(listed, state.profile, nowMs).length, [listed, nowMs, state.profile]);

  return (
    <SectionList
      style={{ flex: 1, backgroundColor: c.paper }}
      contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: insets.bottom + 96, paddingHorizontal: 18 }}
      sections={sections}
      keyExtractor={({ id }) => id}
      stickySectionHeadersEnabled={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} />}
      ListHeaderComponent={
        <View style={{ gap: 14 }}>
          <Header title="장학금" sub={open > 0 ? `지금 열린 것 ${open}개` : "지금 받는 신청이 없어요"} />
          <Chips options={FILTERS} value={filter} onChange={setFilter} />
          {boxed.size === 0 ? (
            <Txt size="s" bold color={c.accentInk}>
              왼쪽으로 밀어 담아 보세요. 서류와 마감을 챙겨 드려요
            </Txt>
          ) : null}
        </View>
      }
      renderSectionHeader={({ section }) => (
        <Txt size="l" title style={{ marginTop: 22, marginBottom: 9 }}>
          {section.title}
        </Txt>
      )}
      ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
      renderItem={({ item }) => <Row item={item} boxed={boxed.has(item.id)} applied={item.place === "now" && hasApplied(state, formOf(item.item, overview.catalog).main)} />}
      ListEmptyComponent={
        <View style={[card, { marginTop: 18, alignItems: "center", padding: 28 }]}>
          <Txt bold>{filter === "box" ? "아직 담은 장학금이 없어요" : "조건에 맞는 장학금이 없어요"}</Txt>
          <Txt color={c.muted} style={{ textAlign: "center" }}>
            {filter === "box" ? "장학금을 왼쪽으로 밀면 담겨요" : "내 정보를 더 넣으면 다시 찾아봐요"}
          </Txt>
        </View>
      }
      ListFooterComponent={
        <View style={{ gap: 16, marginTop: 20 }}>
          <Press onPress={() => go("/me", { screen: "more" })} style={[card, { flexDirection: "row", alignItems: "center", gap: 12 }]}>
            <Icon name={{ ios: "magnifyingglass", android: "search", web: "search" }} />
            <View style={{ flex: 1 }}>
              <Txt bold>{more > 0 ? `재단·기업 장학금 ${more}건 더 보기` : "더 찾아보기"}</Txt>
              <Txt size="s" color={c.muted}>
                {more > 0 ? "내 학년과 계열에 맞는 것이에요. 우리 지역 청년정책도 있어요" : "재단·기업 장학금과 우리 지역 청년정책"}
              </Txt>
            </View>
            <Icon name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} size={16} color={c.muted} />
          </Press>
          <Txt size="s" color={c.muted} style={{ textAlign: "center" }}>
            {at ? `공고는 ${whenText(at, nowMs)}에 받았어요. 인터넷이 없어도 보여요` : "아직 새 공고를 받지 못했어요. 당겨서 다시 받아요"}
          </Txt>
        </View>
      }
    />
  );
}
