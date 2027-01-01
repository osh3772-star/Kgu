import { useState } from "react";
import { Linking, Platform, View } from "react-native";

import { say } from "~/components/toast";
import { Button, Icon, Toggle, Txt } from "~/components/ui";
import { turnCalendar } from "~/lib/phone-calendar";
import { buzz } from "~/lib/phone";
import { useStore } from "~/lib/store";
import { DEVICE } from "~/size";
import { phoneCalendar } from "~/state";
import { c, card } from "~/theme";

const WHERE = Platform.OS === "ios" ? "아이폰 캘린더에 바로 들어가고, 바뀌면 같이 바뀌어요" : "삼성·구글 캘린더에 바로 들어가고, 바뀌면 같이 바뀌어요";

/** 캘린더 앱에 저절로 넣기. 한 번 켜 두면 일정마다 누르지 않아도 된다 */
export function CalendarSwitch() {
  const { on, made } = useStore(phoneCalendar);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const count = Object.keys(made).length;
  const turn = async (next: boolean): Promise<void> => {
    setBusy(true);
    const done = await turnCalendar(next).catch(() => null);
    setBusy(false);
    setBlocked(done === false);
    if (done === null) return say("캘린더 앱에 넣지 못했어요. 다시 켜 주세요");
    if (!done) return;
    buzz(next ? "done" : "tap");
    say(next ? `캘린더 앱에 ${Object.keys(phoneCalendar.get().made).length}개를 넣었어요` : "넣었던 일정을 캘린더 앱에서 지웠어요");
  };
  return (
    <View style={[card, { gap: 12 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Icon name={{ ios: "calendar.badge.checkmark", android: "event_available", web: "event_available" }} />
        <View style={{ flex: 1 }}>
          <Txt bold>캘린더 앱에 저절로 넣기</Txt>
          <Txt size="s" color={c.muted}>
            {busy ? "맞추는 중이에요" : on ? `${count > 0 ? `${count}개가 들어 있어요. ` : ""}장학금을 담으면 더 들어가고, 신청을 마치면 빠져요` : WHERE}
          </Txt>
        </View>
        <Toggle label="캘린더 앱에 저절로 넣기" on={on} onChange={(next) => void turn(next)} />
      </View>
      {blocked ? (
        <>
          <Txt size="s" bold color={c.accentInk}>
            {DEVICE} 설정에서 캘린더를 허용하면 켤 수 있어요
          </Txt>
          <Button tone="quiet" onPress={() => void Linking.openSettings()}>
            설정 열기
          </Button>
        </>
      ) : null}
    </View>
  );
}
