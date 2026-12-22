import { TERMS, timetableClassSchema, type ClassCheck, type ReadClass, type TermKey, type TimetableReadRequest } from "@kgu/shared";

/** 읽는 데 보통 3~4초, 다시 읽으면 10초 안팎이다 */
const TIMEOUT_MS = 70_000;
const CHECKS: readonly ClassCheck[] = ["time", "name", "room"];

/** 브라우저에서 다듬은 캡처(만드는 곳은 timetable-image.ts). 표를 못 찾았으면 전체 그림만 있다 */
export type PreparedImage =
  | {
      readonly kind: "table";
      readonly table: string;
      readonly sheet: string;
      readonly blocks: readonly { readonly col: number; readonly from: number; readonly to: number }[];
      /** 수업 칸 하나하나의 그림(blocks와 순서가 같다). 학생에게 확인을 부탁할 때만 화면에 띄우고 보내지 않는다 */
      readonly cells: readonly string[];
      readonly lineGap: number;
      /** 글씨가 너무 작아 잘못 읽을 수 있다 */
      readonly tooSmall: boolean;
    }
  | { readonly kind: "whole"; readonly table: string };

export type TimetableReading = {
  readonly classes: readonly ReadClass[];
  readonly semester: { readonly year: number; readonly term: TermKey } | null;
  /** 요일·시각을 캡처에서 쟀는가. false면 AI가 읽은 시각이라 모두 확인해야 한다 */
  readonly measured: boolean;
  /** 글자를 읽은 AI 이름(화면 표시용) */
  readonly reader: string;
};

export type TimetableReadResult =
  | { readonly ok: true; readonly reading: TimetableReading }
  | { readonly ok: false; readonly message: string };

/** 학생이 붙여 넣은 에브리타임 시간표 주소. 아니면 null. 새 탭으로 여는 데만 쓰고 서버로 보내지 않는다 */
export function everytimeLink(text: string): string | null {
  const id = /^(?:https?:\/\/)?(?:www\.)?everytime\.kr\/@([A-Za-z0-9_-]{4,64})\/?$/.exec(text.trim())?.[1];
  return id ? `https://everytime.kr/@${id}` : null;
}

const FAILED = "캡처를 읽지 못했어요. 잠시 뒤 다시 하거나 수업을 직접 넣어 주세요.";

export function toReadRequest(image: PreparedImage): TimetableReadRequest {
  return image.kind === "table"
    ? { table: image.table, sheet: image.sheet, blocks: [...image.blocks], lineGap: image.lineGap }
    : { table: image.table, sheet: null, blocks: [], lineGap: 0 };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 서버 답을 다시 검사한다. 형식이 틀린 수업은 버리고, 하나도 안 남으면 null */
export function parseReading(raw: unknown): TimetableReading | null {
  if (!isRecord(raw) || raw["status"] !== "ok" || !Array.isArray(raw["classes"])) return null;
  const classes = raw["classes"].flatMap((value: unknown): ReadClass[] => {
    const parsed = timetableClassSchema.safeParse(value);
    if (!parsed.success || !isRecord(value)) return [];
    const { check, otherName, otherRoom, cell } = value;
    return [
      {
        ...parsed.data,
        check: Array.isArray(check) ? CHECKS.filter((key) => check.includes(key)) : [],
        ...(typeof otherName === "string" && otherName ? { otherName } : {}),
        ...(typeof otherRoom === "string" && otherRoom ? { otherRoom } : {}),
        ...(typeof cell === "number" && Number.isInteger(cell) && cell >= 1 ? { cell } : {}),
      },
    ];
  });
  const semester = raw["semester"];
  const term = isRecord(semester) ? TERMS.find((key) => key === semester["term"]) : undefined;
  return classes.length === 0
    ? null
    : {
        classes,
        semester: isRecord(semester) && term && typeof semester["year"] === "number" ? { year: semester["year"], term } : null,
        measured: raw["measured"] === true,
        reader: typeof raw["model"] === "string" && raw["model"].includes("qwen") ? "Qwen 3.8" : "DeepSeek V4.1 Flash",
      };
}

export async function requestTimetableRead(
  apiBase: string | undefined,
  token: string | null,
  image: PreparedImage,
  fetchFn: typeof fetch = fetch,
): Promise<TimetableReadResult> {
  const base = apiBase?.trim().replace(/\/+$/, "");
  if (!base) return { ok: false, message: "지금은 캡처를 읽을 수 없어요. 수업을 직접 넣어 주세요." };
  try {
    const response = await fetchFn(`${base}/api/timetable/read`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(toReadRequest(image)),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body: unknown = await response.json().catch(() => null);
    const reading = response.ok ? parseReading(body) : null;
    if (reading) return { ok: true, reading };
    const message = isRecord(body) && typeof body["message"] === "string" ? body["message"].trim() : "";
    return { ok: false, message: message || FAILED };
  } catch {
    return { ok: false, message: "서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요." };
  }
}
