import { reminderItemSchema, type ReminderItem } from "@kgu/shared";
import type { SupabaseClient } from "@supabase/supabase-js";

import { isAppleDevice, isEmbeddedBrowser } from "./google-calendar-connect.ts";

/**
 * 마감 알림(웹 알림)을 켜고 끄기. 기기는 push_devices, 알릴 목록은 push_reminders에 본인 것만 적는다(RLS).
 * 표는 supabase/migrations/20261231000000_push_reminders.sql, 보내기는 workers/api/src/reminders.ts.
 */

/**
 * 여기서 알림을 켤 수 있는지.
 * install: 아이폰·아이패드는 홈 화면에 추가해서 열어야 한다 · blocked: 학생이 막아 두었다 · none: 브라우저가 못 한다
 */
export type PushPlace = "ok" | "install" | "blocked" | "none";

export function pushPlace(): PushPlace {
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) {
    return Notification.permission === "denied" ? "blocked" : "ok";
  }
  return isAppleDevice(navigator.userAgent) && navigator.maxTouchPoints > 1 && !isEmbeddedBrowser(navigator.userAgent) ? "install" : "none";
}

/** 서버의 공개 열쇠. 알림을 보낼 준비가 안 된 서버면 null */
export async function fetchPushKey(apiBase: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await fetchImpl(`${apiBase.replace(/\/+$/, "")}/api/push/key`);
    const body: unknown = response.ok ? await response.json() : null;
    const key = typeof body === "object" && body !== null ? (body as { key?: unknown }).key : null;
    return typeof key === "string" && key ? key : null;
  } catch {
    return null;
  }
}

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(key.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
}

const sameBytes = (a: Uint8Array, b: ArrayBuffer | null | undefined): boolean =>
  Boolean(b) && a.toString() === new Uint8Array(b as ArrayBuffer).toString();

/** 이 브라우저가 이미 받아 둔 알림 주소 */
export async function hereSubscription(): Promise<PushSubscription | null> {
  if (pushPlace() !== "ok") return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Postgres: 같은 값이 이미 있다 · 정책이 막았다(한 사람당 5대) */
const DUPLICATE = "23505";
const NOT_ALLOWED = "42501";

/** 이 기기를 내 계정에 올린다. taken: 이 브라우저를 쓰던 다른 계정의 주소다 */
export async function saveDevice(client: SupabaseClient, subscription: PushSubscription): Promise<"saved" | "taken" | "full" | "failed"> {
  const { endpoint = "", keys } = subscription.toJSON();
  const { error } = await client.from("push_devices").insert({ endpoint, p256dh: keys?.["p256dh"], auth: keys?.["auth"] });
  if (!error) return "saved";
  if (error.code === NOT_ALLOWED) return "full";
  if (error.code !== DUPLICATE) return "failed";
  // 남의 줄은 보이지 않는다. 보이면 내 것이다
  const { data } = await client.from("push_devices").select("id").eq("endpoint", endpoint).maybeSingle();
  return data ? "saved" : "taken";
}

/** dismissed: 허용 창을 고르지 않고 닫았다 */
export type TurnOnResult = "on" | "blocked" | "dismissed" | "full" | "failed";

/** 허용을 받은 뒤, 이 브라우저의 알림 주소를 만들어 내 계정에 올린다 */
export async function turnOnPush(client: SupabaseClient, key: string): Promise<TurnOnResult> {
  const applicationServerKey = keyBytes(key);
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  const subscribe = () => pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  const old = await pushManager.getSubscription();
  if (old && sameBytes(applicationServerKey, old.options.applicationServerKey)) {
    const saved = await saveDevice(client, old);
    if (saved !== "taken") return saved === "saved" ? "on" : saved;
  }
  // 서버 열쇠가 바뀌었거나 다른 사람이 켜 둔 주소면 버리고 새로 받는다
  await old?.unsubscribe();
  const saved = await saveDevice(client, await subscribe());
  return saved === "saved" ? "on" : saved === "taken" ? "failed" : saved;
}

/** 이 기기의 알림을 끈다. 켠 기기가 더 없으면 알릴 목록도 지운다 */
export async function turnOffPush(client: SupabaseClient, userId: string): Promise<void> {
  const subscription = await hereSubscription();
  if (subscription) {
    await client.from("push_devices").delete().eq("endpoint", subscription.endpoint);
    await subscription.unsubscribe();
  }
  const { count, error } = await client.from("push_devices").select("id", { count: "exact", head: true });
  if (!error && count === 0) await client.from("push_reminders").delete().eq("user_id", userId);
}

/** 적어 둔 알림 목록. 알림을 켠 기기가 없는 계정은 null */
export async function loadReminders(client: SupabaseClient): Promise<ReminderItem[] | null> {
  const { data, error } = await client.from("push_reminders").select("items").maybeSingle();
  if (error) throw new Error("알림 목록을 읽지 못했어요");
  if (!data) return null;
  return reminderItemSchema.array().safeParse(data.items).data ?? [];
}

export async function saveReminders(client: SupabaseClient, items: readonly ReminderItem[]): Promise<boolean> {
  const { error } = await client.from("push_reminders").upsert({ items }, { onConflict: "user_id" });
  return !error;
}
