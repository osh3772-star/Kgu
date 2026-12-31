import { Platform } from "react-native";

import { API } from "~/lib/api";

const MAX_PER_LAUNCH = 5;
const sent = new Set<string>();

type Handler = (error: unknown, fatal?: boolean) => void;
type ErrorHub = { readonly getGlobalHandler: () => Handler; readonly setGlobalHandler: (handler: Handler) => void };

/** 앱이 멈춘 오류를 운영자에게 알린다(웹과 같은 곳으로). 누구에게 생겼는지, 무엇을 적었는지는 보내지 않는다 */
export function reportCrash(error: unknown, where: "screen" | "window"): void {
  if (__DEV__ || !(error instanceof Error)) return;
  const message = `${error.name}: ${error.message}`.slice(0, 500);
  if (sent.has(message) || sent.size >= MAX_PER_LAUNCH) return;
  sent.add(message);
  const at = /[\w.-]*bundle[\w.-]*:\d+:\d+/.exec(error.stack ?? "")?.[0];
  void fetch(`${API}/api/client-error`, { method: "POST", body: JSON.stringify({ message, path: `/app/${Platform.OS}`, where, ...(at ? { at: at.slice(0, 200) } : {}) }) }).catch(() => undefined);
}

/** 화면 밖(알림, 저장)에서 난 오류도 받는다. 원래 하던 처리는 그대로 이어서 한다 */
export function watchCrashes(): void {
  const hub = (globalThis as { ErrorUtils?: ErrorHub }).ErrorUtils;
  if (!hub) return;
  const before = hub.getGlobalHandler();
  hub.setGlobalHandler((error, fatal) => {
    reportCrash(error, "window");
    before(error, fatal);
  });
}
