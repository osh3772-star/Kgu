import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";

import { answerAlarm } from "~/lib/alarm-keeper";
import { clearAnswered, readAnswer } from "~/lib/notify";

/** 안드로이드는 앱이 완전히 꺼져 있어도 알림의 단추를 이 일이 받는다. 앱을 부르는 첫 파일(index.ts)에서 불러야 한다 */
const TASK = "deadline-answer";

TaskManager.defineTask<Notifications.NotificationTaskPayload>(TASK, async ({ data }) => {
  if (!data || !("actionIdentifier" in data)) return;
  const answer = readAnswer(data);
  // 알림 자체를 누른 것은 앱이 열리면서 화면이 처리한다
  if (!answer || answer.choice === "open") return;
  await answerAlarm(answer);
  await clearAnswered(data);
});
void Notifications.registerTaskAsync(TASK).catch(() => undefined);
