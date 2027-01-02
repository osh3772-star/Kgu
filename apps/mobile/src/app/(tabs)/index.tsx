import { leftText, todoIdsOf, type Todo } from "@/lib/campus";
import { activeEntries } from "@/lib/manager-engine";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { View } from "react-native";
import Swipeable from "react-native-gesture-handler/ReanimatedSwipeable";

import { allowed } from "~/components/alarm-keeper";
import { Columns, Screen } from "~/components/screen";
import { useSwipeGuard } from "~/components/swipe-guard";
import { say } from "~/components/toast";
import { Button, Icon, Pill, Press, Txt, type IconName } from "~/components/ui";
import { finishTodo } from "~/lib/actions";
import { planAlarms } from "~/lib/alarms";
import type { Overview } from "~/lib/build-overview";
import { cardsOf } from "~/lib/cards";
import { useGo, useOpen } from "~/lib/open";
import { buzz, openLink } from "~/lib/phone";
import { useRefresh } from "~/lib/refresh";
import { useStore } from "~/lib/store";
import { dayTitle, nextDays, weekdayOf, whenText } from "~/lib/today";
import { useOverview } from "~/overview";
import { DEVICE, useSize } from "~/size";
import { documents, manager, settings } from "~/state";
import { c, card } from "~/theme";

const ART = {
  coins: require("../../../public/zip/coins.webp"),
  books: require("../../../public/zip/books.webp"),
  calendar: require("../../../public/zip/calendar.webp"),
  career: require("../../../public/zip/career.webp"),
  credits: require("../../../public/zip/credits.webp"),
  idcard: require("../../../public/zip/idcard.webp"),
  purse: require("../../../public/zip/purse-open.webp"),
} as const;
const artOf = (topic: string): number => ART[topic as keyof typeof ART] ?? ART.calendar;

/** 다녀오면 끝냈는지 물어볼 단추("신청하러 가기", "마치러 가기", "홈택스 열기"). 공고를 읽고 온 것은 묻지 않는다 */
const TO_FINISH = /신청|마치|홈택스/;

const SHORT_AMOUNT = 24;

function useTodo(overview: Overview): { readonly finish: (todo: Todo, done: boolean) => void; readonly act: (todo: Todo) => void } {
  const open = useOpen();
  const finish = (todo: Todo, done: boolean): void => {
    const mark = (value: boolean): void => manager.set((now) => finishTodo(now, overview.catalog, todo.id, value, Date.now()));
    mark(done);
    buzz(done ? "done" : "tap");
    if (done) say("잘했어요! 할 일에서 뺐어요", () => mark(false));
  };
  const act = (todo: Todo): void => {
    const { action } = todo;
    if (!action?.external) return action ? open(action.href) : undefined;
    void openLink(action.href).then(() => {
      if (TO_FINISH.test(action.label)) say("신청을 마쳤나요?", () => finish(todo, true), "다 했어요");
    });
  };
  return { finish, act };
}

/** 가장 급한 일 하나를 크게 */
function Hero({ todo, amount, onAct, onDone }: { readonly todo: Todo; readonly amount: string | undefined; readonly onAct: () => void; readonly onDone: () => void }) {
  return (
    <View style={[card, { padding: 22, gap: 12, overflow: "hidden", backgroundColor: c.primary }]}>
      <View style={{ flexDirection: "row" }}>
        <Pill tone={todo.hot ? "hot" : "night"}>{todo.right || "지금"}</Pill>
      </View>
      <View style={{ gap: 4, paddingRight: 88 }}>
        <Txt size="xl" title color={c.inverse}>
          {todo.title}
        </Txt>
        <Txt bold color={c.sky}>
          {todo.sub}
        </Txt>
        {amount ? (
          <Txt size="l" title color={c.accent}>
            {amount}
          </Txt>
        ) : null}
      </View>
      <Image source={artOf(todo.topic)} contentFit="contain" style={{ position: "absolute", right: 14, top: 18, width: 92, height: 92 }} />
      {todo.more ? (
        <Txt size="s" color={c.sky}>
          {todo.more}
        </Txt>
      ) : null}
      <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
        {todo.action ? (
          <View style={{ flex: 1 }}>
            <Button tone="light" onPress={onAct}>
              {todo.action.label}
            </Button>
          </View>
        ) : null}
        <Press label={`${todo.title}, 다 했어요`} onPress={onDone} style={{ minHeight: 48, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 16, borderCurve: "continuous", borderWidth: 1.5, borderColor: "rgba(255, 255, 255, 0.45)" }}>
          <Icon name={{ ios: "checkmark", android: "check", web: "check" }} size={18} color={c.inverse} />
          <Txt bold color={c.inverse}>
            다 했어요
          </Txt>
        </Press>
      </View>
    </View>
  );
}

function AlarmLine({ overview }: { readonly overview: Overview }) {
  const router = useRouter();
  const { alerts, hour } = useStore(settings);
  const blocked = !useStore(allowed) && alerts;
  const [next] = useMemo(() => planAlarms(overview.state, overview.catalog, hour, overview.nowMs), [hour, overview]);
  return (
    <Press onPress={() => router.push("/alerts")} style={[card, { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 }]}>
      <Icon name={{ ios: "bell.fill", android: "notifications", web: "notifications" }} color={alerts ? c.accentBorder : c.muted} />
      <View style={{ flex: 1 }}>
        <Txt bold>{blocked ? `${DEVICE}에서 알림이 꺼져 있어요` : alerts ? (next ? `다음 알림 · ${whenText(next.at, overview.nowMs)}` : "알릴 마감이 없어요") : "마감 전에 알려 드릴까요?"}</Txt>
        <Txt size="s" color={c.muted} numberOfLines={1}>
          {blocked ? "켜야 마감을 알려 드릴 수 있어요" : alerts ? (next?.title ?? "장학금을 담으면 알려 드려요") : "앱을 열지 않아도 7일·3일·1일 전에 알려요"}
        </Txt>
      </View>
      {alerts && !blocked ? <Icon name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} size={16} color={c.muted} /> : <Pill tone="hot">켜기</Pill>}
    </Press>
  );
}

function Tiles({ open, left }: { readonly open: number; readonly left: string }) {
  const go = useGo();
  const saved = useStore(documents).length;
  const tiles = [
    { art: ART.coins, value: `${open}개`, name: "열린 장학금", onPress: () => go("/scholarships") },
    { art: ART.credits, value: left, name: "남은 학점", onPress: () => go("/me", { screen: "my" }) },
    { art: ART.idcard, value: `${saved}개`, name: "모은 서류", onPress: () => go("/files") },
  ] as const;
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      {tiles.map((tile) => (
        <Press key={tile.name} label={`${tile.name} ${tile.value}`} onPress={tile.onPress} style={[card, { flex: 1, padding: 13, gap: 2 }]}>
          <Image source={tile.art} contentFit="contain" style={{ width: 38, height: 38 }} />
          <Txt size="l" title numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>
            {tile.value}
          </Txt>
          <Txt size="s" bold color={c.muted} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>
            {tile.name}
          </Txt>
        </Press>
      ))}
    </View>
  );
}

/** 이번 주에 끝나는 것이 있는 날 */
function Week({ overview }: { readonly overview: Overview }) {
  const go = useGo();
  const ends = new Set([...overview.dates.map((date) => date.to), ...activeEntries(overview.state.entries).map((entry) => entry.end ?? entry.date)]);
  return (
    <View style={[card, { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 10 }]}>
      {nextDays(overview.nowMs, 7).map((day, at) => (
        <Press key={day} label={`${dayTitle(day)}${ends.has(day) ? ", 끝나는 일이 있어요" : ""}`} onPress={() => go("/calendar", { day, asked: String(Date.now()) })} style={{ flex: 1, alignItems: "center", gap: 6 }}>
          <Txt size="s" bold maxFontSizeMultiplier={1.2} color={c.muted}>
            {at === 0 ? "오늘" : weekdayOf(day)}
          </Txt>
          <View style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: at === 0 ? c.primary : ends.has(day) ? c.accentSoft : "transparent" }}>
            <Txt bold maxFontSizeMultiplier={1.2} color={at === 0 ? c.inverse : c.ink}>
              {String(Number(day.slice(8)))}
            </Txt>
          </View>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: ends.has(day) ? c.accent : "transparent" }} />
        </Press>
      ))}
    </View>
  );
}

function TodoRow({ todo, amount, onAct, onDone }: { readonly todo: Todo; readonly amount: string | undefined; readonly onAct: () => void; readonly onDone: (done: boolean) => void }) {
  const done = todo.group === "done";
  const { swiping, press } = useSwipeGuard();
  const words = (
    <>
      <Txt bold color={done ? c.muted : c.ink} style={done ? { textDecorationLine: "line-through" } : undefined}>
        {todo.title}
      </Txt>
      <Txt size="s" color={c.muted}>
        {todo.sub}
      </Txt>
      {amount && !done ? (
        <Txt size="s" bold color={c.accentInk}>
          {amount}
        </Txt>
      ) : null}
    </>
  );
  return (
    <Swipeable
      {...swiping}
      enabled={!done}
      friction={1.6}
      rightThreshold={70}
      onSwipeableOpen={() => onDone(true)}
      renderRightActions={() => (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 110, margin: 1, marginLeft: 8, alignItems: "center", justifyContent: "center", borderRadius: 20, backgroundColor: c.ok }}>
          <Txt bold color="#FFFFFF">
            다 했어요
          </Txt>
        </View>
      )}
    >
      <View style={[card, { flexDirection: "row", alignItems: "center", gap: 14, padding: 15, borderRadius: 20 }]}>
        <Press
          label={`${todo.title}, ${done ? "아직 안 했어요로 되돌리기" : "다 했어요"}`}
          onPress={press(() => onDone(!done))}
          style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 16, borderWidth: 2, borderColor: done ? c.ok : c.lineStrong, backgroundColor: done ? c.ok : "transparent" }}
        >
          {done ? <Icon name={{ ios: "checkmark", android: "check", web: "check" }} size={17} color="#FFFFFF" /> : null}
        </Press>
        {todo.action && !done ? (
          <Press label={`${todo.title}, ${todo.sub}, ${todo.action.label}`} onPress={press(onAct)} style={{ flex: 1 }}>
            {words}
          </Press>
        ) : (
          <View style={{ flex: 1 }}>{words}</View>
        )}
        {todo.right && !done ? <Pill tone={todo.hot ? "hot" : "soft"}>{todo.right}</Pill> : null}
      </View>
    </Swipeable>
  );
}

const PROMISES: readonly { readonly icon: IconName; readonly title: string; readonly text: string }[] = [
  { icon: { ios: "bell.fill", android: "notifications", web: "notifications" }, title: "마감 전에 먼저 알려요", text: "앱을 열지 않아도, 인터넷이 없어도" },
  { icon: { ios: "camera.fill", android: "photo_camera", web: "photo_camera" }, title: "서류는 찍으면 PDF로", text: "주민등록번호는 문질러 지워요" },
  { icon: { ios: "lock.fill", android: "lock", web: "lock" }, title: `내 정보는 내 ${DEVICE}에`, text: "로그인하면 PC와도 이어져요" },
];

function Welcome() {
  const router = useRouter();
  const { side } = useSize();
  return (
    <Screen narrow={!side} title="대학생zip" sub="경기대 학생의 장학금과 일정">
      <Columns on={side}>
        <View style={[card, { alignItems: "center", gap: 14, padding: 26, backgroundColor: c.primary }]}>
          <Image source={ART.purse} contentFit="contain" style={{ width: 150, height: 150 }} />
          <Txt size="xl" title color={c.inverse} style={{ textAlign: "center" }}>
            네 가지만 고르면{"\n"}받을 장학금이 보여요
          </Txt>
          <View style={{ alignSelf: "stretch", marginTop: 4 }}>
            <Button tone="light" onPress={() => router.push("/start")}>
              시작하기
            </Button>
          </View>
          <Press onPress={() => router.push("/login")} style={{ minHeight: 36, justifyContent: "center" }}>
            <Txt bold color={c.sky}>
              웹에서 쓰던 계정이 있어요
            </Txt>
          </Press>
        </View>
        <>
          {PROMISES.map(({ icon, title, text }) => (
            <View key={title} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 6, paddingVertical: 4 }}>
              <View style={{ width: 46, height: 46, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: c.surface }}>
                <Icon name={icon} color={c.accentBorder} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt bold>{title}</Txt>
                <Txt size="s" color={c.muted}>
                  {text}
                </Txt>
              </View>
            </View>
          ))}
          <Txt size="s" color={c.muted} style={{ textAlign: "center", marginTop: 4 }}>
            경기대학교가 만든 공식 앱이 아니에요
          </Txt>
        </>
      </Columns>
    </Screen>
  );
}

export default function TodoScreen() {
  const overview = useOverview();
  const { finish, act } = useTodo(overview);
  const { refreshing, refresh } = useRefresh();
  const { two } = useSize();
  const [showDone, setShowDone] = useState(false);
  const { todos, state, nowMs } = overview;
  const cards = useMemo(() => cardsOf(overview), [overview]);
  if (!overview.started) return <Welcome />;

  // 할 일에는 한눈에 읽히는 금액만 붙인다("연 440만원", "등록금 전액")
  const amounts = new Map(cards.filter(({ amount }) => /\d|전액/.test(amount) && amount.length <= SHORT_AMOUNT).flatMap((item) => todoIdsOf(item.item).map((id) => [id, item.amount])));
  const [first, ...rest] = todos.now;
  const [today = ""] = nextDays(nowMs, 1);
  const groups = [
    { title: "지금 할 수 있어요", items: rest.filter((todo) => todo.sureness === 0) },
    { title: "조건을 먼저 확인해요", items: rest.filter((todo) => todo.sureness > 0) },
    { title: "곧 시작해요", items: todos.soon },
    { title: "틈날 때 준비해요", items: todos.prep },
    ...(showDone ? [{ title: "다 한 일", items: todos.done }] : []),
  ];

  return (
    <Screen title={todos.now.length > 0 ? `지금 할 일 ${todos.now.length}개` : "급한 일이 없어요"} sub={dayTitle(today)} refreshing={refreshing} onRefresh={refresh}>
      <Columns on={two}>
        <>
          {first ? <Hero todo={first} amount={amounts.get(first.id)} onAct={() => act(first)} onDone={() => finish(first, true)} /> : null}
          <AlarmLine overview={overview} />
          <Tiles open={cards.filter(({ place }) => place === "now").length} left={leftText(state.profile)} />
          <Week overview={overview} />
        </>
        <>
          {groups.map(({ title, items }) =>
            items.length > 0 ? (
              <View key={title} style={{ gap: 9 }}>
                <Txt size="l" title style={{ marginTop: two ? 0 : 8 }}>
                  {title}
                </Txt>
                {items.map((todo) => (
                  <TodoRow key={`${todo.id}${todo.group}`} todo={todo} amount={amounts.get(todo.id)} onAct={() => act(todo)} onDone={(done) => finish(todo, done)} />
                ))}
              </View>
            ) : null,
          )}
          {todos.done.length > 0 ? (
            <Press onPress={() => setShowDone((now) => !now)} style={{ alignSelf: "center", padding: 12 }}>
              <Txt bold color={c.muted}>
                {showDone ? "다 한 일 접기" : `다 한 일 ${todos.done.length}개 보기`}
              </Txt>
            </Press>
          ) : null}
        </>
      </Columns>
    </Screen>
  );
}
