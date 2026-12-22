import {
  applyCellAnswers,
  cellQuestions,
  flagOddTimes,
  mergeTimetableReadings,
  readSemester,
  readUpstageAnswerText,
  sheetPrompt,
  sheetReadingSchema,
  tablePrompt,
  tableReadingSchema,
  upstageChatCompletionResponseSchema,
  type MergedReading,
  type ReadClass,
  type SheetReading,
  type TableReading,
  type TermKey,
  type TimetableReadRequest,
} from "@kgu/shared";

import { AttemptError, parseJsonAnswerText, summarizeIssues } from "./gemini.ts";
import { askJevAboutImage, type JevConfig } from "./jev.ts";

/**
 * 시간표 캡처 읽기. 이미지 AI(DeepSeek V4.1 Flash)가 표와 확대 칸을 따로 읽고, 판정형 AI(Jev)가 칸 그림을 보고 채점한다.
 * 요일·시각은 앱이 픽셀로 잰 값을 쓴다. 순서와 시험 결과는 docs/timetable.md.
 *
 * 이미지는 이 요청의 메모리에서만 다룬다. 저장하지 않고, 이미지·읽은 글·키를 로그나 오류 문구에 남기지 않는다.
 */

const DEFAULT_URL = "https://vaaya.ai/api/llm/v1/chat/completions";
const DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash:free";
const TIMEOUT_MS = 25_000;
const MAX_TOKENS = 4_000;
const RETRY_DELAY_MS = 700;

export type TimetableAiConfig = { readonly apiKey: string; readonly url: string; readonly model: string };

/** 키가 없거나 주소가 https가 아니면 null. OpenAI 형식 주소면 어디든 쓸 수 있다(DeepSeek 본사 키도 같은 형식). */
export function readTimetableAiConfig(env: {
  TIMETABLE_AI_API_KEY?: string;
  TIMETABLE_AI_URL?: string;
  TIMETABLE_AI_MODEL_ID?: string;
}): TimetableAiConfig | null {
  const apiKey = env.TIMETABLE_AI_API_KEY?.trim();
  const url = env.TIMETABLE_AI_URL?.trim() || DEFAULT_URL;
  if (!apiKey || !url.startsWith("https://")) return null;
  return { apiKey, url, model: env.TIMETABLE_AI_MODEL_ID?.trim() || DEFAULT_MODEL };
}

/** 생각 과정 없이 바로 옮겨 적게 한다(시험에서 정확도는 같고 3~4초로 빨랐다). DeepSeek 본사와 중개 서비스의 설정 이름이 다르다. */
function withoutThinking(url: string): Record<string, unknown> {
  return new URL(url).hostname === "api.deepseek.com" ? { thinking: { type: "disabled" } } : { reasoning: { enabled: false } };
}

type Schema<T> = {
  readonly safeParse: (
    value: unknown,
  ) =>
    | { readonly success: true; readonly data: T }
    | { readonly success: false; readonly error: { readonly issues: readonly { path: readonly PropertyKey[]; message: string }[] } };
};

async function askOnce<T>(config: TimetableAiConfig, prompt: string, image: string, schema: Schema<T>, fetchFn: typeof fetch): Promise<T> {
  let response: Response;
  try {
    response = await fetchFn(config.url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        temperature: 0,
        max_tokens: MAX_TOKENS,
        response_format: { type: "json_object" },
        ...withoutThinking(config.url),
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: image } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new AttemptError("network", error instanceof Error ? error.name : "Error");
  }
  if (!response.ok) {
    // 키(401·403)·잔액(402)·하루 무료 한도 문제는 다시 물어도 같다
    const daily = response.status === 429 && JSON.stringify(await response.json().catch(() => null)).includes('"free_daily_limit"');
    throw new AttemptError(daily ? "daily_limit" : `http_${response.status}`, "", daily || [401, 402, 403].includes(response.status));
  }
  const envelope = upstageChatCompletionResponseSchema.safeParse(await response.json().catch(() => null));
  const text = envelope.success ? readUpstageAnswerText(envelope.data) : null;
  if (!text) throw new AttemptError("empty", "");
  const parsed = schema.safeParse(parseJsonAnswerText(text));
  if (!parsed.success) throw new AttemptError("schema", summarizeIssues(parsed.error));
  return parsed.data;
}

/** 형식이 틀리거나 잠깐 막히면 한 번 더 묻는다. */
async function ask<T>(
  config: TimetableAiConfig,
  prompt: (feedback: string | null) => string,
  image: string,
  schema: Schema<T>,
  fetchFn: typeof fetch,
  retryDelayMs: number,
): Promise<T> {
  try {
    return await askOnce(config, prompt(null), image, schema, fetchFn);
  } catch (error) {
    const failed = error instanceof AttemptError ? error : new AttemptError("unknown", "");
    if (failed.fatal) throw failed;
    if (failed.code !== "schema") await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    return askOnce(config, prompt(failed.code === "schema" ? failed.message : null), image, schema, fetchFn);
  }
}

export type TimetableReadOutcome =
  | {
      readonly status: "ok";
      readonly classes: readonly ReadClass[];
      readonly semester: { readonly year: number; readonly term: TermKey } | null;
      readonly measured: boolean;
    }
  | { readonly status: "not_timetable" }
  /** code는 짧은 실패 코드만(http_429, daily_limit, network…). 이미지나 답은 담지 않는다 */
  | { readonly status: "failed"; readonly code: string };

/** 확인할 항목이 적을수록 좋은 읽기다. 요일·시각을 못 맞춘 읽기는 가장 나쁘다. */
function doubt(reading: MergedReading): number {
  return (reading.measured ? 0 : 1_000) + reading.classes.reduce((sum, item) => sum + item.check.length, 0);
}

export async function readTimetable(
  request: TimetableReadRequest,
  config: TimetableAiConfig,
  jev: JevConfig | null,
  fetchFn: typeof fetch = fetch,
  retryDelayMs: number = RETRY_DELAY_MS,
): Promise<TimetableReadOutcome> {
  let table: TableReading;
  let sheet: SheetReading | null;
  try {
    [table, sheet] = await Promise.all([
      ask(config, tablePrompt, request.table, tableReadingSchema, fetchFn, retryDelayMs),
      request.sheet
        ? // 확대 칸을 못 읽어도 표 읽기로 이어 간다(강의명·강의실에 확인 표시가 붙는다)
          ask(config, () => sheetPrompt(request.blocks.length), request.sheet, sheetReadingSchema, fetchFn, retryDelayMs).catch(() => null)
        : Promise.resolve(null),
    ]);
  } catch (error) {
    return { status: "failed", code: error instanceof AttemptError ? error.code : "unknown" };
  }
  if (!table.isTimetable || table.classes.length === 0) return { status: "not_timetable" };

  const { blocks, lineGap } = request;
  let merged = mergeTimetableReadings({ blocks, lineGap, table, sheet });
  if (merged.problem) {
    // 잰 칸 수와 AI가 읽은 수가 다르면, 무엇이 다른지 알려 주고 한 번 더 읽힌다
    const problem = merged.problem;
    const again = await askOnce(config, tablePrompt(problem), request.table, tableReadingSchema, fetchFn).catch(() => null);
    const second = again ? mergeTimetableReadings({ blocks, lineGap, table: again, sheet }) : null;
    if (second && doubt(second) < doubt(merged)) merged = second;
  }
  if (merged.classes.length === 0) return { status: "not_timetable" };

  let classes: readonly ReadClass[] = merged.classes;
  const questions = jev && request.sheet ? cellQuestions(classes) : null;
  if (jev && request.sheet && questions) {
    const answers = await askJevAboutImage("sheet", request.sheet.slice(request.sheet.indexOf(",") + 1), questions, jev, fetchFn);
    // 고친 강의명이 다른 요일의 같은 강의와 이어지면 수업 길이도 다시 견준다
    classes = flagOddTimes(applyCellAnswers(classes, answers));
  }
  return {
    status: "ok",
    classes,
    semester: readSemester(table),
    measured: merged.measured,
  };
}
