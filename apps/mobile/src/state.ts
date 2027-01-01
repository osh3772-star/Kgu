import { DEFAULT_STATE, parseFileMeta, parseManagerState, type ManagerState, type VaultFileMeta } from "@/lib/manager-engine";
import { parseLiveSchedules, parsePublicScholarships, type PublicScholarship } from "@/lib/live-data";

import { API } from "~/lib/api";
import type { PhoneCalendar } from "~/lib/calendar-plan";
import { createStore } from "~/lib/store";

/** 앱이 들고 있는 단 한 벌의 정보. 앱 화면, 안에 넣은 웹 화면, 알림의 단추가 모두 이것을 보고 고친다 */
export const manager = createStore<ManagerState>("manager-state-v1", (raw) => (raw ? parseManagerState(raw) : DEFAULT_STATE));

export type Settings = {
  /** 마감 알림을 켰는지 */
  readonly alerts: boolean;
  /** 아침 알림을 받을 시각(0~23) */
  readonly hour: number;
  /** 서류함을 지문·얼굴로 잠글지. 처음부터 켜 둔다 */
  readonly lock: boolean;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export const settings = createStore<Settings>("settings-v1", (raw) => {
  const saved = isRecord(raw) ? raw : {};
  const hour = Number(saved["hour"]);
  return { alerts: saved["alerts"] === true, hour: Number.isInteger(hour) && hour >= 6 && hour <= 22 ? hour : 9, lock: saved["lock"] !== false };
});

/** 캘린더 앱에 저절로 넣기를 켰는지와, 넣어 둔 일정의 번호 */
export const phoneCalendar = createStore<PhoneCalendar>("phone-calendar-v1", (raw) => {
  const saved = isRecord(raw) ? raw : {};
  const made = isRecord(saved["made"]) ? saved["made"] : {};
  return {
    on: saved["on"] === true,
    calendarId: typeof saved["calendarId"] === "string" ? saved["calendarId"] : null,
    made: Object.fromEntries(Object.entries(made).flatMap(([key, item]) => (isRecord(item) && typeof item["id"] === "string" && typeof item["print"] === "string" ? [[key, { id: item["id"], print: item["print"] }]] : []))),
  };
});

/** 휴대폰에 넣은 서류의 목록. 파일은 lib/documents가 둔다 */
export const documents = createStore<readonly VaultFileMeta[]>("documents-v1", (raw) =>
  Array.isArray(raw) ? raw.flatMap((item) => parseFileMeta(item) ?? []) : [],
);

/** 마지막으로 받은 공고. 인터넷이 없으면 이것을 보여 준다 */
export type Notices = { readonly at: number | null; readonly raw: unknown };
export const notices = createStore<Notices>("notices-v1", (raw) =>
  isRecord(raw) && typeof raw["at"] === "number" && parseLiveSchedules(raw["raw"]) ? { at: raw["at"], raw: raw["raw"] } : { at: null, raw: { schedules: [] } },
);

/** 재단·기업 장학금(한국장학재단 공공데이터). 장학금 탭에서 몇 건이 맞는지 알려 줄 때 쓴다 */
export type Foundations = { readonly at: number; readonly items: readonly PublicScholarship[] };
export const foundations = createStore<Foundations>("foundations-v1", (raw) => ({
  at: isRecord(raw) && typeof raw["at"] === "number" ? raw["at"] : 0,
  items: parsePublicScholarships(raw)?.items ?? [],
}));
/** 자료는 한 달에 한 번 바뀐다. 자주 묻지 않는다 */
const FOUNDATIONS_OLD_MS = 6 * 3_600_000;

export async function refreshFoundations(): Promise<void> {
  if (Date.now() - foundations.get().at < FOUNDATIONS_OLD_MS) return;
  try {
    const response = await fetch(`${API}/api/kosaf`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    const list = response.ok ? parsePublicScholarships(await response.json()) : null;
    if (list) foundations.set(() => ({ at: Date.now(), items: list.items }));
  } catch {
    // 지난 것을 그대로 둔다
  }
}

/** 새 공고를 받는다. 받지 못하면 지난 것을 그대로 두고 false */
export async function refreshNotices(): Promise<boolean> {
  void refreshFoundations();
  try {
    const response = await fetch(`${API}/api/schedules`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    const raw: unknown = response.ok ? await response.json() : null;
    if (!parseLiveSchedules(raw)) return false;
    notices.set(() => ({ at: Date.now(), raw }));
    return true;
  } catch {
    return false;
  }
}

export const makeId = (): string => `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
