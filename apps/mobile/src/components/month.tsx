import { buildMonth, monthOf, shiftMonth, WEEKDAYS } from "@/lib/month-grid";
import { View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { FadeIn } from "react-native-reanimated";

import { Icon, Press, Txt } from "~/components/ui";
import { buzz } from "~/lib/phone";
import { dayTitle } from "~/lib/today";
import { c } from "~/theme";

export type Month = ReturnType<typeof monthOf>;
/** 날짜 아래 찍는 점. 끝나는 날은 채운 점, 시작하는 날은 빈 점 */
export type Mark = { readonly id: string; readonly name: string; readonly color: string; readonly filled: boolean };

export function MonthArrows({ month, onChange }: { readonly month: Month; readonly onChange: (month: Month) => void }) {
  const move = (delta: number): void => onChange(shiftMonth(month.year, month.month, delta));
  return (
    <>
      <Press label="지난달" onPress={() => move(-1)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
        <Icon name={{ ios: "chevron.left", android: "chevron_left", web: "chevron_left" }} />
      </Press>
      <Press label="다음 달" onPress={() => move(1)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
        <Icon name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} />
      </Press>
    </>
  );
}

/** 한 달. 옆으로 밀면 달이 바뀐다 */
export function MonthGrid({
  month,
  picked,
  today,
  marksOn,
  onPick,
  onMonth,
}: {
  readonly month: Month;
  readonly picked: string;
  readonly today: string;
  readonly marksOn: (date: string) => readonly Mark[];
  readonly onPick: (date: string) => void;
  readonly onMonth: (month: Month) => void;
}) {
  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-24, 24],
    failOffsetY: [-16, 16],
    onDeactivate: ({ translationX }) => {
      if (Math.abs(translationX) < 50) return;
      buzz("tap");
      onMonth(shiftMonth(month.year, month.month, translationX < 0 ? 1 : -1));
    },
  });
  return (
    <GestureDetector gesture={pan}>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: "row" }}>
          {WEEKDAYS.map((name) => (
            <Txt key={name} size="s" bold color={name === "일" ? c.no : c.muted} style={{ flex: 1, textAlign: "center" }}>
              {name}
            </Txt>
          ))}
        </View>
        <Animated.View key={`${month.year}-${month.month}`} entering={FadeIn.duration(160)}>
          {buildMonth(month.year, month.month).map((week) => (
            <View key={week[0]?.date} style={{ flexDirection: "row" }}>
              {week.map(({ date, day, weekday, inMonth }) => {
                const marks = marksOn(date);
                const on = date === picked;
                return (
                  <Press key={date} selected={on} label={[dayTitle(date), ...marks.map(({ name }) => name)].join(", ")} onPress={() => onPick(date)} style={{ flex: 1, height: 52, alignItems: "center", gap: 4 }}>
                    <View style={{ width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 17, borderWidth: date === today && !on ? 2 : 0, borderColor: c.primary, backgroundColor: on ? c.primary : "transparent" }}>
                      <Txt bold maxFontSizeMultiplier={1.2} color={on ? c.inverse : !inMonth ? c.muted : weekday === 0 ? c.no : c.ink}>
                        {String(day)}
                      </Txt>
                    </View>
                    <View style={{ flexDirection: "row", gap: 3 }}>
                      {marks.slice(0, 3).map(({ id, color, filled }) => (
                        <View key={id} style={{ width: 7, height: 7, borderRadius: 4, borderWidth: 1.5, borderColor: color, backgroundColor: filled ? color : "transparent" }} />
                      ))}
                    </View>
                  </Press>
                );
              })}
            </View>
          ))}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
