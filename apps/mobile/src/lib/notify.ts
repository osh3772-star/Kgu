import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import type { Alarm } from "~/lib/alarms";

/** 알림을 휴대폰에 예약한다. 서버를 거치지 않아 인터넷이 없어도 오고, 무엇을 신청하는지 밖으로 나가지 않는다 */

const CHANNEL = "deadline";
const CATEGORY = "deadline";
export type AlarmChoice = "applied" | "later" | "open";
export type Answer = { readonly choice: AlarmChoice; readonly alarm: Alarm };

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/** 알림을 보내도 되는지 묻는다. 이미 허락했으면 창이 뜨지 않는다 */
export async function allowAlarms(): Promise<boolean> {
  // 아이폰은 앱이 꺼져 있을 때 누른 단추를 앱을 열어야만 알 수 있다. 안드로이드는 alarm-task가 꺼진 채로 처리한다
  const options = { opensAppToForeground: Platform.OS === "ios" };
  await Notifications.setNotificationChannelAsync(CHANNEL, { name: "마감 알림", importance: Notifications.AndroidImportance.HIGH });
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: "applied" satisfies AlarmChoice, buttonTitle: "신청했어요", options },
    { identifier: "later" satisfies AlarmChoice, buttonTitle: "내일 다시", options },
  ]);
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** 묻지 않고 지금 허락돼 있는지만 본다. 휴대폰 설정에서 끄면 앱은 모른 채 "알려 드려요"라고 하게 된다 */
export async function alarmsAllowed(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

const contentOf = (alarm: Alarm): Notifications.NotificationContentInput => ({
  title: alarm.title,
  body: alarm.body,
  data: { alarm },
  ...(alarm.sid ? { categoryIdentifier: CATEGORY } : {}),
});

async function put(alarm: Alarm): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    identifier: alarm.id,
    content: contentOf(alarm),
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: alarm.at, channelId: CHANNEL },
  });
}

/** 안드로이드에서 앱이 꺼진 채 받은 단추는 data가 풀리지 않고 글자(dataString)로만 온다 */
function alarmIn(content: Notifications.NotificationContent): Alarm | undefined {
  const raw = content as { readonly data?: unknown; readonly dataString?: unknown };
  try {
    const data = raw.data ?? (typeof raw.dataString === "string" ? (JSON.parse(raw.dataString) as unknown) : null);
    return (data as { alarm?: Alarm } | null)?.alarm;
  } catch {
    return undefined;
  }
}
const LATER = "later:";

/** 예약을 고치는 일은 하나씩 차례로 한다. 겹치면 방금 끝낸 장학금의 알림을 앞선 맞추기가 되살린다 */
let queue: Promise<unknown> = Promise.resolve();
function inTurn(work: () => Promise<void>): Promise<void> {
  const run = queue.then(work);
  queue = run.catch(() => undefined);
  return run;
}

/**
 * 예약을 이 목록과 똑같이 맞춘다. 그대로인 것은 건드리지 않는다(글자를 고칠 때마다 60개를 다시 예약하면 느려진다).
 * "내일 다시"로 미룬 것은 아직 알릴 장학금(waiting)이면 남겨 두고, 끝냈거나 알림을 껐으면 지운다.
 */
export const syncAlarms = (alarms: readonly Alarm[], badge: number, waiting: readonly string[] = []): Promise<void> =>
  inTurn(async () => {
    const wanted = new Map(alarms.map((alarm) => [alarm.id, alarm]));
    for (const { identifier, content } of await Notifications.getAllScheduledNotificationsAsync()) {
      if (identifier.startsWith(LATER) && waiting.includes(identifier.slice(LATER.length))) continue;
      const [want, now] = [wanted.get(identifier), alarmIn(content)];
      if (want && now && want.at === now.at && want.title === now.title && want.body === now.body) wanted.delete(identifier);
      else await Notifications.cancelScheduledNotificationAsync(identifier);
    }
    for (const alarm of wanted.values()) await put(alarm);
    await Notifications.setBadgeCountAsync(badge).catch(() => false);
  });

export const remindLater = (alarm: Alarm, at: number): Promise<void> => inTurn(() => put({ ...alarm, id: `${LATER}${alarm.sid ?? alarm.id}`, at }));

/** 곧 하나 띄워 모양을 보여 준다. 안드로이드는 5초보다 빨리 예약하지 못해 5~10초 걸린다 */
export async function previewAlarm(alarm: Alarm): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: contentOf(alarm),
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3, channelId: CHANNEL },
  });
}

/** 누른 알림에서 무엇을 골랐는지 읽는다. 우리 알림이 아니면 null */
export function readAnswer({ actionIdentifier, notification }: Notifications.NotificationResponse): Answer | null {
  const alarm = alarmIn(notification.request.content);
  return alarm ? { alarm, choice: actionIdentifier === "applied" || actionIdentifier === "later" ? actionIdentifier : "open" } : null;
}

/** 안드로이드는 단추를 눌러도 알림이 그대로 남아, 눌리지 않은 것처럼 보인다. 답을 받았으면 치운다 */
export async function clearAnswered({ notification }: Notifications.NotificationResponse): Promise<void> {
  await Notifications.dismissNotificationAsync(notification.request.identifier).catch(() => undefined);
}

/** 알림이나 알림의 단추를 눌렀을 때. 알림을 눌러 앱을 켰으면 켜진 다음 바로 불린다 */
export function onAnswer(handle: (answer: Answer) => void): () => void {
  const read = (response: Notifications.NotificationResponse): void => {
    const answer = readAnswer(response);
    Notifications.clearLastNotificationResponse();
    if (answer && answer.choice !== "open") void clearAnswered(response);
    if (answer) handle(answer);
  };
  const last = Notifications.getLastNotificationResponse();
  if (last) read(last);
  const listener = Notifications.addNotificationResponseReceivedListener(read);
  return () => listener.remove();
}
