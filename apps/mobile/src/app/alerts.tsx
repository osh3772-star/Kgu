import { Linking, ScrollView, View } from "react-native";

import { allowed } from "~/components/alarm-keeper";
import { Button, Chips, Icon, Toggle, Txt } from "~/components/ui";
import { account } from "~/lib/account";
import { planAlarms } from "~/lib/alarms";
import { allowAlarms, previewAlarm } from "~/lib/notify";
import { buzz } from "~/lib/phone";
import { useStore } from "~/lib/store";
import { whenText } from "~/lib/today";
import { useOverview } from "~/overview";
import { DEVICE } from "~/size";
import { settings } from "~/state";
import { c, card, sheet } from "~/theme";

const HOURS = [8, 9, 12, 18, 21].map((hour) => ({ value: hour, label: hour < 12 ? `아침 ${hour}시` : hour === 12 ? "낮 12시" : `저녁 ${hour - 12}시` }));

/** 마감 알림을 켜고, 받을 시각을 고르고, 앞으로 울릴 것을 미리 본다 */
export default function AlertsSheet() {
  const { state, catalog, nowMs } = useOverview();
  const { alerts, hour } = useStore(settings);
  const blocked = !useStore(allowed);
  const signedIn = useStore(account).status === "in";
  const planned = planAlarms(state, catalog, hour, nowMs);

  const turn = async (on: boolean): Promise<void> => {
    const yes = !on || (await allowAlarms());
    if (on) allowed.set(() => yes);
    if (!yes) return;
    settings.set((now) => ({ ...now, alerts: on }));
    buzz(on ? "done" : "tap");
  };
  const [first] = planned;

  return (
    <ScrollView style={{ backgroundColor: c.paper }} contentContainerStyle={[sheet, { gap: 16 }]}>
      <Txt size="xl" title>
        마감 알림
      </Txt>
      <View style={[card, { flexDirection: "row", alignItems: "center", gap: 12 }]}>
        <Icon name={{ ios: "bell.fill", android: "notifications", web: "notifications" }} color={alerts ? c.accentBorder : c.muted} />
        <View style={{ flex: 1 }}>
          <Txt bold>7일·3일·1일 전과 마감 날</Txt>
          <Txt size="s" color={c.muted}>
            {DEVICE}에 예약해 둬서 인터넷이 없어도 울려요
          </Txt>
        </View>
        <Toggle label="마감 알림" on={alerts} onChange={(on) => void turn(on)} />
      </View>
      {blocked ? (
        <View style={[card, { gap: 12 }]}>
          <Txt bold>{DEVICE}에서 알림이 꺼져 있어요</Txt>
          <Button tone="quiet" onPress={() => void Linking.openSettings()}>
            설정 열기
          </Button>
        </View>
      ) : null}
      {alerts ? (
        <>
          <Txt size="l" title style={{ marginTop: 6 }}>
            몇 시에 알릴까요?
          </Txt>
          <Chips options={HOURS} value={hour} onChange={(value) => settings.set((now) => ({ ...now, hour: value }))} />
          {first ? (
            <Button tone="quiet" icon={{ ios: "bell.badge", android: "notifications_active", web: "notifications_active" }} onPress={() => void previewAlarm(first)}>
              잠시 뒤에 하나 받아 보기
            </Button>
          ) : null}
        </>
      ) : null}
      <Txt size="l" title style={{ marginTop: 6 }}>
        {alerts ? "이렇게 알려 드려요" : "켜면 이렇게 알려 드려요"}
      </Txt>
      {planned.length > 0 ? (
        <View style={[card, { gap: 0, paddingVertical: 6 }]}>
          {planned.slice(0, 8).map((alarm, at) => (
            <View key={alarm.id} style={{ paddingVertical: 11, borderTopWidth: at === 0 ? 0 : 1, borderTopColor: c.surfaceMuted }}>
              <Txt size="s" bold color={c.accentInk}>
                {whenText(alarm.at, nowMs)}
              </Txt>
              <Txt bold>{alarm.title}</Txt>
            </View>
          ))}
        </View>
      ) : (
        <Txt color={c.muted}>알릴 마감이 아직 없어요. 장학금을 담거나 일정을 넣으면 생겨요</Txt>
      )}
      <Txt size="s" color={c.muted}>
        알림에서 바로 &ldquo;신청했어요&rdquo;를 누르면 그 장학금은 더 울리지 않아요
      </Txt>
      {alerts && signedIn ? (
        <Txt size="s" color={c.muted}>
          이 {DEVICE}의 웹사이트에서도 알림을 켰다면 웹 알림은 꺼 주세요. 두 번 울려요
        </Txt>
      ) : null}
    </ScrollView>
  );
}
