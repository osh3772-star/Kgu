import { myFoundations } from "@/lib/kosaf-student";
import { useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { RefreshControl, SectionList, View } from "react-native";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";

import { ScholarshipDetail } from "~/components/scholarship-detail";
import { Header, StatusShade, useTabScroll } from "~/components/screen";
import { useSwipeGuard } from "~/components/swipe-guard";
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
import { useSize } from "~/size";
import { documents, foundations, makeId, manager, notices } from "~/state";
import { c, card } from "~/theme";

const FILTERS = [
  { value: "all", label: "모두" },
  { value: "교내", label: "교내" },
  { value: "교외", label: "교외" },
  { value: "box", label: "담은 것" },
] as const;
type Filter = (typeof FILTERS)[number]["value"];

function Row({ item, boxed, applied, open, onOpen }: { readonly item: Card; readonly boxed: boolean; readonly applied: boolean; /** 옆에 펼쳐 둔 것인지 */ readonly open: boolean; readonly onOpen: () => void }) {
  const swipe = useRef<SwipeableMethods>(null);
  const { swiping, press } = useSwipeGuard();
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
      {...swiping}
      // 두 줄로 놓았을 때 옆 칸과 높이를 맞춘다
      containerStyle={{ flex: 1 }}
      childrenContainerStyle={{ flex: 1 }}
      friction={1.6}
      rightThreshold={64}
      onSwipeableOpen={toggle}
      renderRightActions={() => (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 104, margin: 1, marginLeft: 8, alignItems: "center", justifyContent: "center", gap: 4, borderRadius: 22, backgroundColor: boxed ? c.muted : c.accent }}>
          <Icon name={boxed ? { ios: "tray.and.arrow.up.fill", android: "remove", web: "remove" } : { ios: "tray.and.arrow.down.fill", android: "add", web: "add" }} color={boxed ? c.inverse : c.ink} />
          <Txt bold color={boxed ? c.inverse : c.ink}>
            {boxed ? "빼기" : "담기"}
          </Txt>
        </View>
      )}
    >
      <Press label={`${item.name}, ${item.amount}${item.dday ? `, ${item.dday}` : ""}`} more={[{ label: boxed ? "준비함에서 빼기" : "준비함에 담기", run: toggle }]} onPress={press(onOpen)} {...(open ? { selected: true } : {})} style={[card, { flex: 1, gap: 8, padding: 16, borderWidth: 2, borderColor: open ? c.primary : c.surface }]}>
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

/** 한 줄에 놓을 만큼씩 묶는다 */
const linesOf = (cards: readonly Card[], perLine: number): (readonly Card[])[] => cards.flatMap((_, at) => (at % perLine === 0 ? [cards.slice(at, at + perLine)] : []));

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
  const router = useRouter();
  const overview = useOverview();
  const { state, nowMs } = overview;
  const { at } = useStore(notices);
  const { refreshing, refresh } = useRefresh();
  const scroll = useTabScroll();
  const { two, side } = useSize();
  const go = useGo();
  const [filter, setFilter] = useState<Filter>("all");
  /** 목록 옆에 펼친 장학금. 고르기 전에는 맨 위의 것을 보여 준다 */
  const [picked, setPicked] = useState<string | null>(null);
  const cards = useMemo(() => cardsOf(overview), [overview]);
  const boxed = new Set(state.prepared.map(({ sid }) => sid));
  const shown = cards.filter(({ id, item }) => filter === "all" || (filter === "box" ? boxed.has(id) : item.kind === filter));
  const perLine = two && !side ? 2 : 1;
  const sections = PLACES.map(({ place, title }) => ({ title, data: linesOf(shown.filter((item) => item.place === place), perLine) })).filter(({ data }) => data.length > 0);
  const beside = side ? (shown.find(({ id }) => id === picked) ?? sections[0]?.data[0]?.[0]) : undefined;
  const open = cards.filter(({ place }) => place === "now").length;
  const { items: listed } = useStore(foundations);
  const more = useMemo(() => myFoundations(listed, state.profile, nowMs).length, [listed, nowMs, state.profile]);

  const list = (
    <SectionList
      {...scroll}
      sections={sections}
      keyExtractor={(line) => line.map(({ id }) => id).join()}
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
      renderItem={({ item: line }) => (
        <View style={{ flexDirection: "row", gap: 12 }}>
          {line.map((item) => (
            <View key={item.id} style={{ flex: 1 }}>
              <Row
                item={item}
                boxed={boxed.has(item.id)}
                applied={item.place === "now" && hasApplied(state, formOf(item.item, overview.catalog).main)}
                open={item.id === beside?.id}
                onOpen={() => (side ? setPicked(item.id) : router.push({ pathname: "/scholarship/[id]", params: { id: item.id } }))}
              />
            </View>
          ))}
          {line.length < perLine ? <View style={{ flex: 1 }} /> : null}
        </View>
      )}
      ListEmptyComponent={
        <View style={[card, { marginTop: 18, alignItems: "center", padding: 28 }]}>
          <Txt bold>{filter === "box" ? "아직 담은 장학금이 없어요" : "조건에 맞는 장학금이 없어요"}</Txt>
          <Txt color={c.muted} style={{ textAlign: "center" }}>
            {filter === "box" ? "장학금을 왼쪽으로 밀면 담겨요" : "내 정보를 더 넣으면 다시 찾아봐요"}
          </Txt>
        </View>
      }
      ListFooterComponent={
        <View style={{ width: "100%", maxWidth: 640, alignSelf: "center", gap: 16, marginTop: 20 }}>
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
  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: c.paper }}>
      <View style={side ? { width: 430 } : { flex: 1 }}>{list}</View>
      {beside ? (
        <View style={{ flex: 1, borderLeftWidth: 1, borderLeftColor: c.line }}>
          <ScholarshipDetail key={beside.id} id={beside.id} inTab onClose={() => setPicked(null)} />
        </View>
      ) : null}
      <StatusShade />
    </View>
  );
}
