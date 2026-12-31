import * as Calendar from "expo-calendar/legacy";
import * as Haptics from "expo-haptics";
import * as Sharing from "expo-sharing";
import { openBrowserAsync, WebBrowserResultType } from "expo-web-browser";
import { AppState, Linking, Platform, Share } from "react-native";

/** 휴대폰 기능. PC 미리보기에서는 phone.web.ts가 대신한다 */

export function buzz(kind: "tap" | "done" | "warn"): void {
  const run =
    kind === "tap"
      ? Haptics.selectionAsync()
      : Haptics.notificationAsync(kind === "done" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
  void run.catch(() => undefined);
}

/** 앱을 벗어났다가 돌아올 때 끝난다 */
const backInApp = (): Promise<void> =>
  new Promise((done) => {
    let away = false;
    const listener = AppState.addEventListener("change", (status) => {
      if (status !== "active") away = true;
      else if (away) {
        listener.remove();
        done();
      }
    });
  });

/** 바깥 사이트는 앱을 벗어나지 않고 연다. 닫고 돌아오면 끝난다 */
export async function openLink(url: string): Promise<void> {
  try {
    const { type } = await openBrowserAsync(url);
    // 안드로이드는 창을 띄우자마자 끝났다고 한다
    if (type === WebBrowserResultType.OPENED) await backInApp();
  } catch {
    await Linking.openURL(url).catch(() => undefined);
  }
}

/** iOS 16까지는 창을 여는 데도 캘린더 권한이 있어야 한다 */
const ASKS_FIRST = Platform.OS === "ios" && Number.parseInt(String(Platform.Version), 10) < 17;

/** 휴대폰 캘린더의 "일정 추가" 창을 채워서 연다. 넣을지는 그 창에서 학생이 정한다. 넣은 것이 확실할 때만 true(안드로이드는 알 방법이 없다) */
export async function addToPhoneCalendar(event: { readonly title: string; readonly day: string; readonly url: string | null; readonly notes: string }): Promise<boolean> {
  if (ASKS_FIRST && !(await Calendar.requestCalendarPermissionsAsync()).granted) return false;
  const android = Platform.OS === "android";
  // 안드로이드의 종일 일정은 세계 표준시로 날을 센다. 한국의 자정을 주면 하루 전이 될 수 있어, 어디서 세도 같은 날인 때(한국 21시)를 준다
  const start = new Date(`${event.day}T${android ? "12:00:00Z" : "00:00:00"}`);
  // 안드로이드의 창에는 주소 칸이 없다. 메모에 적어 원문을 잃지 않게 한다
  const where = !event.url ? {} : android ? { notes: `${event.notes}\n${event.url}` } : { url: event.url };
  const result = await Calendar.createEventInCalendarAsync({ title: event.title, startDate: start, endDate: start, allDay: true, notes: event.notes, ...where }).catch(() => null);
  return !android && result !== null && result.action !== "canceled";
}

export async function shareText(text: string): Promise<void> {
  await Share.share({ message: text }).catch(() => undefined);
}

export async function shareFile(uri: string, mimeType: string): Promise<void> {
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType });
}
