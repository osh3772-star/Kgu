import type { ReminderItem } from "@kgu/shared";
import { useEffect, useSyncExternalStore } from "react";

import { hereSubscription, loadReminders, saveReminders, turnOffPush, turnOnPush, type TurnOnResult } from "@/lib/deadline-push";
import { buildReminders } from "@/lib/reminders";
import { getSupabase } from "@/lib/supabase";
import { useAppStore } from "@/state/app-store";
import { useManager } from "@/state/manager-store";

/** 이 계정의 마감 알림. 화면을 옮겨 다녀도 다시 묻지 않게 한 곳에 둔다 */
type Alerts = {
  readonly userId: string;
  /** 적어 둔 알림 목록. 알림을 켠 기기가 하나도 없으면 null */
  readonly items: readonly ReminderItem[] | null;
  /** 이 브라우저로 알림이 오는지 */
  readonly here: boolean;
};

const SAVE_DELAY_MS = 2000;

let current: Alerts | null = null;
const listeners = new Set<() => void>();

function set(next: Alerts | null): void {
  current = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 아직 모르거나 로그인하지 않았으면 null */
export function useDeadlineAlerts(): Alerts | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}

async function signedInUser(): Promise<string | null> {
  const session = await getSupabase()?.auth.getSession().catch(() => null);
  return session?.data.session?.user.id ?? null;
}

/** 이 계정이 알림을 켰는지 한 번 읽는다. 읽지 못하면 모르는 채로 두고 다음 화면에서 다시 읽는다 */
async function open(): Promise<void> {
  const client = getSupabase();
  const userId = await signedInUser();
  if (!client || !userId || current?.userId === userId) return;
  try {
    const items = await loadReminders(client);
    const subscription = items ? await hereSubscription().catch(() => null) : null;
    const mine = subscription ? await client.from("push_devices").select("id").eq("endpoint", subscription.endpoint).maybeSingle() : null;
    set({ userId, items, here: Boolean(mine?.data) });
  } catch {
    set(null);
  }
}

async function write(items: readonly ReminderItem[]): Promise<boolean> {
  const client = getSupabase();
  const before = current;
  if (!client || !before) return false;
  const saved = await saveReminders(client, items);
  if (saved && current?.userId === before.userId) set({ ...current, items });
  return saved;
}

export async function turnOnAlerts(key: string, items: readonly ReminderItem[]): Promise<TurnOnResult> {
  // 사파리는 누른 순간에 바로 물어야 허용 창을 띄운다. 다른 것을 기다린 뒤에 부르면 막힌다
  const asked = Notification.requestPermission();
  const client = getSupabase();
  const userId = await signedInUser();
  const permission = await asked;
  if (permission !== "granted") return permission === "denied" ? "blocked" : "dismissed";
  if (!client || !userId) return "failed";
  const result = await turnOnPush(client, key).catch((): TurnOnResult => "failed");
  if (result !== "on") return result;
  set({ userId, items: current?.userId === userId ? current.items : null, here: true });
  return (await write(items)) ? "on" : "failed";
}

/** 이 기기의 알림을 끈다. 여럿이 쓰는 PC에 내 알림이 남지 않게 로그아웃할 때도 부른다 */
export async function turnOffAlerts(): Promise<void> {
  const client = getSupabase();
  const userId = await signedInUser();
  if (!client || !userId) return;
  await turnOffPush(client, userId).catch(() => undefined);
  set(null);
  await open();
}

/** 탈퇴한 뒤: 서버의 줄은 계정과 함께 지워졌으니 이 브라우저의 주소만 버린다 */
export async function forgetAlertsHere(): Promise<void> {
  await hereSubscription()
    .then((subscription) => subscription?.unsubscribe())
    .catch(() => undefined);
}

/** 알림을 켠 계정이면, 정보가 바뀔 때마다 알릴 목록을 다시 적는다. PC에서 "제출 완료"로 바꾸면 휴대폰 알림에서도 빠진다 */
export function ReminderSync(): null {
  const { ready, signedIn, state, catalog } = useManager();
  const { scheduleSource } = useAppStore();
  const alerts = useDeadlineAlerts();

  useEffect(() => {
    if (!ready) return;
    if (signedIn) void open();
    else set(null);
  }, [ready, signedIn]);

  useEffect(() => {
    // 공고를 받지 못했을 때 적으면 있던 알림이 지워진다
    if (!ready || !signedIn || scheduleSource !== "live" || !alerts?.items) return undefined;
    const next = buildReminders(state, catalog, Date.now());
    if (JSON.stringify(next) === JSON.stringify(alerts.items)) return undefined;
    const timer = setTimeout(() => void write(next), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [alerts, catalog, ready, scheduleSource, signedIn, state]);

  return null;
}
