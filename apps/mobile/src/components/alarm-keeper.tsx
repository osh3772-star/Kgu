import { useRootNavigationState } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";

import { answerAlarm, bookAlarms } from "~/lib/alarm-keeper";
import { alarmsAllowed, onAnswer } from "~/lib/notify";
import { useGo } from "~/lib/open";
import { fitCalendar } from "~/lib/phone-calendar";
import { buzz } from "~/lib/phone";
import { createSignal, useStore } from "~/lib/store";
import { useOverview } from "~/overview";
import { settings } from "~/state";

/** 휴대폰이 알림을 허락하고 있는지. 설정에서 끄고 돌아온 것도 알아챈다 */
export const allowed = createSignal(true);

/** 정보나 공고가 바뀔 때마다 예약한 알림과 캘린더 앱의 일정을 다시 맞추고, 알림을 누르면 그 화면을 연다 */
export function AlarmKeeper(): null {
  // 화면이 바뀔 때마다 새 함수가 된다. 그때마다 알림을 다시 듣기 시작하면 사이에 누른 것을 놓친다
  const latest = useGo();
  const go = useRef(latest);
  go.current = latest;
  const overview = useOverview();
  const choices = useStore(settings);
  // 알림을 눌러 앱을 켠 경우, 화면이 준비되기 전에 옮기면 멈춘다
  const ready = useRootNavigationState()?.key !== undefined;

  useEffect(() => {
    const timer = setTimeout(() => {
      void bookAlarms(overview).catch(() => undefined);
      void fitCalendar(overview).catch(() => undefined);
    }, 400);
    return () => clearTimeout(timer);
  }, [choices, overview]);

  useEffect(() => {
    if (!ready) return undefined;
    return onAnswer((answer) => {
      void answerAlarm(answer).then((result) => {
        if (!result) buzz("done");
        else if (result.open) go.current("/scholarship/[id]", { id: result.open });
        else go.current("/calendar");
      });
    });
  }, [ready]);

  useEffect(() => {
    const check = (): void => void alarmsAllowed().then((yes) => allowed.set(() => yes), () => undefined);
    check();
    const listener = AppState.addEventListener("change", (status) => {
      if (status === "active") check();
    });
    return () => listener.remove();
  }, []);

  return null;
}
