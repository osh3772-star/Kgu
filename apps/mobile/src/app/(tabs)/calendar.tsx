import { monthOf, todayKst } from "@/lib/month-grid";
import { reminderTitle } from "@kgu/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";

import { CalendarSwitch } from "~/components/calendar-switch";
import { MonthArrows, MonthGrid } from "~/components/month";
import { Columns, Screen } from "~/components/screen";
import { say } from "~/components/toast";
import { Button, Icon, Pill, Press, Txt } from "~/components/ui";
import { keyOf } from "~/lib/calendar-plan";
import { dayItems, itemsOn, upcoming, type DayItem } from "~/lib/cards";
import { addToPhoneCalendar, openLink } from "~/lib/phone";
import { useRefresh } from "~/lib/refresh";
import { useStore } from "~/lib/store";
import { dayTitle } from "~/lib/today";
import { useOverview } from "~/overview";
import { DEVICE, useSize } from "~/size";
import { phoneCalendar } from "~/state";
import { c, card } from "~/theme";

const COLOR: Readonly<Record<DayItem["kind"], string>> = { deadline: c.accent, academic: c.primary, mine: c.ok };
/** 위의 색 위에 적는 글자 */
const INK: Readonly<Record<DayItem["kind"], string>> = { deadline: c.ink, academic: c.inverse, mine: c.inverse };
const NAME: Readonly<Record<DayItem["kind"], string>> = { deadline: "장학금 마감", academic: "학사 일정", mine: "내 일정" };

function ItemRow({ item, right }: { readonly item: DayItem; readonly right: string }) {
  const router = useRouter();
  /** 저절로 들어가 있는 일정. 또 넣으면 두 번 보인다 */
  const inApp = useStore(phoneCalendar).made[keyOf(item.sid, reminderTitle(item.title), item.to)] !== undefined;
  const open = (): void => {
    if (item.kind === "mine") router.push({ pathname: "/entry", params: { id: item.id } });
    else if (item.sid) router.push({ pathname: "/scholarship/[id]", params: { id: item.sid } });
    else if (item.url) void openLink(item.url);
  };
  const keep = async (): Promise<void> => {
    if (await addToPhoneCalendar({ title: item.title, day: item.to, url: item.url, notes: item.when })) say(`${DEVICE} 캘린더에 넣었어요`);
  };
  return (
    <View style={[card, { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, paddingRight: 6, borderRadius: 18 }]}>
      <View style={{ width: 5, alignSelf: "stretch", borderRadius: 3, backgroundColor: COLOR[item.kind] }} />
      <Press label={`${item.title}, ${item.when}, ${right}`} onPress={open} style={{ flex: 1 }}>
        <Txt bold>{item.title}</Txt>
        <Txt size="s" color={c.muted}>
          {item.when}
        </Txt>
      </Press>
      <Pill tone={item.kind === "deadline" ? "soft" : "info"}>{right}</Pill>
      {inApp ? (
        <View style={{ width: 10 }} />
      ) : (
        <Press label={`${item.title} ${DEVICE} 캘린더에 넣기`} onPress={() => void keep()} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Icon name={{ ios: "calendar.badge.plus", android: "calendar_add_on", web: "calendar_add_on" }} />
        </Press>
      )}
    </View>
  );
}

/** 그날 이 일정이 시작인지 끝인지 */
const roleOn = (item: DayItem, day: string): string => (item.from !== item.to && item.from === day ? "시작" : item.kind === "deadline" ? "마감" : item.from !== item.to ? "끝" : "일정");

export default function CalendarScreen() {
  const overview = useOverview();
  const router = useRouter();
  const { nowMs } = overview;
  const today = todayKst(nowMs);
  /** 다른 화면에서 고른 날. asked는 누른 때라서, 같은 날을 다시 눌러도 그날로 간다 */
  const { day, asked } = useLocalSearchParams<{ day?: string; asked?: string }>();
  const [picked, setPicked] = useState(day ?? today);
  const [month, setMonth] = useState(monthOf(day ?? today));
  const items = useMemo(() => dayItems(overview), [overview]);
  const { refresh, refreshing } = useRefresh();
  const { two, side } = useSize();
  const go = (date: string): void => {
    setPicked(date);
    setMonth(monthOf(date));
  };

  // 앱을 켜 둔 채 날이 바뀌면 오늘도 따라간다. 다른 날을 보고 있었으면 그대로 둔다
  const lastToday = useRef(today);
  useEffect(() => {
    if (lastToday.current === today) return;
    if (picked === lastToday.current) go(today);
    lastToday.current = today;
  }, [picked, today]);

  useEffect(() => {
    if (!day) return;
    setPicked(day);
    setMonth(monthOf(day));
  }, [asked, day]);

  const onDay = itemsOn(items, picked);
  const next = upcoming(items, nowMs, 6).filter(({ item }) => !onDay.includes(item));

  return (
    <Screen
      title={`${month.month}월`}
      sub={`${month.year}년`}
      onRefresh={refresh}
      refreshing={refreshing}
      right={
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          {picked === today && monthOf(today).month === month.month && monthOf(today).year === month.year ? null : (
            <Press onPress={() => go(today)} style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: 14, borderRadius: 999, backgroundColor: c.primarySoft }}>
              <Txt bold color={c.primary}>
                오늘
              </Txt>
            </Press>
          )}
          <MonthArrows month={month} onChange={setMonth} />
        </View>
      }
    >
      <Columns on={side} first={1.7}>
        <View style={[card, { paddingHorizontal: 8, paddingVertical: 14, gap: 8 }]}>
          <MonthGrid
            wide={two}
            month={month}
            picked={picked}
            today={today}
            onPick={setPicked}
            onMonth={setMonth}
            marksOn={(date) => itemsOn(items, date).map((item) => ({ id: item.id, name: `${item.title} ${roleOn(item, date)}`, role: roleOn(item, date), color: COLOR[item.kind], ink: INK[item.kind], filled: item.to === date }))}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 14 }}>
            {(["deadline", "academic", "mine"] as const).map((kind) => (
              <View key={kind} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: COLOR[kind] }} />
                <Txt size="s" color={c.muted}>
                  {NAME[kind]}
                </Txt>
              </View>
            ))}
          </View>
        </View>

        <Columns on={two && !side}>
          <>
            <Txt size="l" title style={{ marginTop: side ? 0 : 6 }}>
              {dayTitle(picked)}
            </Txt>
            {onDay.map((item) => (
              <ItemRow key={item.id} item={item} right={roleOn(item, picked)} />
            ))}
            <Button tone="quiet" icon={{ ios: "plus", android: "add", web: "add" }} onPress={() => router.push({ pathname: "/entry", params: { day: picked } })}>
              이날에 내 일정 넣기
            </Button>
            <CalendarSwitch />
          </>
          <>
            {next.length > 0 ? (
              <Txt size="l" title style={{ marginTop: two && !side ? 6 : 10 }}>
                다가오는 날
              </Txt>
            ) : null}
            {next.map(({ item, days }) => (
              <ItemRow key={item.id} item={item} right={days === 0 ? "오늘" : item.kind === "deadline" ? `${days}일 남음` : `${days}일 뒤`} />
            ))}
          </>
        </Columns>
      </Columns>
    </Screen>
  );
}
