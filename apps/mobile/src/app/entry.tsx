import { ENTRY_MEMO_MAX, ENTRY_TITLE_MAX } from "@/lib/manager-engine";
import { monthOf, todayKst } from "@/lib/month-grid";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, TextInput, View, type TextInputProps } from "react-native";

import { MonthArrows, MonthGrid } from "~/components/month";
import { say } from "~/components/toast";
import { Button, Press, Txt } from "~/components/ui";
import { putEntry, removeEntry } from "~/lib/actions";
import { buzz } from "~/lib/phone";
import { dayTitle } from "~/lib/today";
import { useOverview } from "~/overview";
import { makeId, manager } from "~/state";
import { c, card } from "~/theme";

const REMIND = [
  { day: 7, label: "7일 전" },
  { day: 3, label: "3일 전" },
  { day: 1, label: "하루 전" },
  { day: 0, label: "당일" },
] as const;

function Field(props: TextInputProps) {
  return <TextInput placeholderTextColor={c.muted} maxFontSizeMultiplier={1.5} {...props} style={[{ minHeight: 54, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 16, borderWidth: 1.5, borderColor: c.lineStrong, backgroundColor: c.surface, fontSize: 16, fontWeight: "600", color: c.ink }, props.style]} />;
}

/** 내 일정을 넣거나 고친다. 웹의 "내 일정"과 같은 것이라 로그인하면 PC에도 나온다 */
export default function EntrySheet() {
  const { id, day } = useLocalSearchParams<{ id?: string; day?: string }>();
  const { state, nowMs } = useOverview();
  const router = useRouter();
  const today = todayKst(nowMs);
  const before = state.entries.find((entry) => entry.id === id);
  const [title, setTitle] = useState(before?.title ?? "");
  const [memo, setMemo] = useState(before?.memo ?? "");
  const [date, setDate] = useState(before?.date ?? day ?? today);
  const [month, setMonth] = useState(monthOf(date));
  const [full, setFull] = useState(false);
  const [reminderDays, setReminderDays] = useState<readonly number[]>(before?.reminderDays ?? [1]);

  const save = (): void => {
    const now = manager.get();
    manager.set((current) => putEntry(current, { id: before?.id, title: title.trim(), memo: memo.trim(), date, reminderDays }, makeId));
    if (manager.get() === now) return setFull(true);
    buzz("done");
    router.back();
    say(before ? "일정을 고쳤어요" : `${dayTitle(date)}에 넣었어요`);
  };
  const remove = (): void => {
    const { entries } = manager.get();
    manager.set((now) => removeEntry(now, id ?? ""));
    router.back();
    say("일정을 지웠어요", () => manager.set((now) => ({ ...now, entries })));
  };

  return (
    <ScrollView style={{ backgroundColor: c.paper }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 20, paddingTop: 30, paddingBottom: 40, gap: 14 }}>
      <Txt size="xl" title>
        {before ? "일정 고치기" : "내 일정 넣기"}
      </Txt>
      <Field accessibilityLabel="일정 이름" value={title} onChangeText={setTitle} maxLength={ENTRY_TITLE_MAX} placeholder="예: 토익 시험" returnKeyType="done" />
      <View style={[card, { paddingHorizontal: 8, gap: 8 }]}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 10 }}>
          <Txt size="l" title style={{ flex: 1 }}>
            {dayTitle(date)}
          </Txt>
          <MonthArrows month={month} onChange={setMonth} />
        </View>
        <MonthGrid month={month} picked={date} today={today} marksOn={() => []} onPick={setDate} onMonth={setMonth} />
      </View>
      <Txt bold style={{ marginTop: 4 }}>
        언제 알릴까요?
      </Txt>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {REMIND.map(({ day: early, label }) => {
          const on = reminderDays.includes(early);
          return (
            <Press key={early} selected={on} onPress={() => setReminderDays((now) => (on ? now.filter((item) => item !== early) : [...now, early].sort((a, b) => b - a)))} style={{ minHeight: 42, justifyContent: "center", paddingHorizontal: 16, borderRadius: 999, borderWidth: 1.5, borderColor: on ? c.primary : c.lineStrong, backgroundColor: on ? c.primary : c.surface }}>
              <Txt bold color={on ? c.inverse : c.ink}>
                {label}
              </Txt>
            </Press>
          );
        })}
      </View>
      <Field accessibilityLabel="메모" value={memo} onChangeText={setMemo} maxLength={ENTRY_MEMO_MAX} placeholder="메모 (안 적어도 돼요)" multiline style={{ minHeight: 88, textAlignVertical: "top" }} />
      {full ? <Txt bold color={c.no}>일정이 너무 많아 더 넣을 수 없어요. 지난 일정을 지워 주세요</Txt> : null}
      <Button disabled={!title.trim()} onPress={save}>
        {before ? "고친 대로 저장" : "넣기"}
      </Button>
      {before ? (
        <Press onPress={remove} style={{ alignSelf: "center", padding: 14 }}>
          <Txt bold color={c.no}>
            이 일정 지우기
          </Txt>
        </Press>
      ) : null}
    </ScrollView>
  );
}
