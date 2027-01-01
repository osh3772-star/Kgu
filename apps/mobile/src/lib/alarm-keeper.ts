import { withoutReceived } from "@/lib/manager-engine";

import { hasApplied, markApplied } from "~/lib/actions";
import { laterAlarm, planAlarms } from "~/lib/alarms";
import { buildOverview, type Overview } from "~/lib/build-overview";
import { formOf } from "~/lib/cards";
import { fitCalendar } from "~/lib/phone-calendar";
import { remindLater, syncAlarms, type Answer } from "~/lib/notify";
import { hotCount } from "~/lib/today";
import { manager, notices, settings } from "~/state";

const overviewNow = (): Overview => buildOverview(manager.get(), notices.get().raw, Date.now());

/** 예약한 알림을 지금 정보에 맞춘다 */
export function bookAlarms(overview: Overview = overviewNow()): Promise<void> {
  const { alerts, hour } = settings.get();
  const { state, catalog, nowMs } = overview;
  if (!alerts) return syncAlarms([], 0);
  const waiting = withoutReceived(catalog, state.received, nowMs).filter((item) => !hasApplied(state, formOf(item, catalog).main)).map(({ id }) => id);
  return syncAlarms(planAlarms(state, catalog, hour, nowMs), hotCount(overview), waiting);
}

/**
 * 알림에서 고른 대로 한다. 앱이 꺼진 채로도 불리므로(alarm-task) 화면에 기대지 않고 저장된 것만 본다.
 * 화면을 열어야 하면 열 장학금(없어졌으면 null)을 돌려준다.
 */
export async function answerAlarm({ choice, alarm }: Answer): Promise<{ readonly open: string | null } | null> {
  if (choice === "later") {
    const { state, catalog, nowMs } = overviewNow();
    const later = laterAlarm(alarm, state, catalog, settings.get().hour, nowMs);
    if (later) await remindLater(later, later.at);
    return null;
  }
  const { catalog } = overviewNow();
  const card = catalog.find(({ id }) => id === alarm.sid);
  if (choice === "applied" && card) {
    const { main, ids } = formOf(card, catalog);
    manager.set((now) => markApplied(now, main, true, Date.now(), ids));
    await bookAlarms();
    // 캘린더를 못 고쳐도 신청했다는 것은 이미 적혔다. 앱을 열 때 다시 맞춘다
    await fitCalendar().catch(() => undefined);
    return null;
  }
  return { open: card?.id ?? null };
}
