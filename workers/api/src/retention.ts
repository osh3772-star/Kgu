import { readSupabaseRestConfig, type StoreEnv } from "./store.ts";

/**
 * 개인정보처리방침 8번에 적은 보관 기간을 지킨다. 매일 크론이 부른다.
 * - AI 사용 횟수: 하루 상한을 세는 데만 쓰므로 지난 것은 지운다. 시차와 되짚어 볼 여유로 며칠만 둔다
 * - 문의: 답을 마친 것은 받은 날부터 1년이 지나면 지운다. 아직 답하지 않은 문의는 지우지 않는다
 * - 챗봇의 "틀렸어요": 확인을 마친 것은 받은 날부터 90일이 지나면 지운다
 */

const DAY_MS = 86_400_000;
const AI_USAGE_DAYS = 14;
const INQUIRY_DAYS = 365;
const CHAT_FLAG_DAYS = 90;
const TIMEOUT_MS = 8000;

export type RetentionResult = { readonly deleted: readonly string[]; readonly failed: readonly string[] };

export async function deleteOldRecords(env: StoreEnv, fetchFn: typeof fetch, nowMs: number): Promise<RetentionResult> {
  const rest = readSupabaseRestConfig(env);
  if (!rest) return { deleted: [], failed: [] };
  const day = (days: number): string => new Date(nowMs - days * DAY_MS).toISOString().slice(0, 10);
  const jobs = [
    { table: "ai_daily_usage", where: `usage_date=lt.${day(AI_USAGE_DAYS)}` },
    { table: "inquiries", where: `status=neq.new&created_at=lt.${day(INQUIRY_DAYS)}` },
    { table: "chat_flags", where: `status=neq.new&created_at=lt.${day(CHAT_FLAG_DAYS)}` },
  ];
  const results = await Promise.all(
    jobs.map(async ({ table, where }) => {
      const response = await fetchFn(`${rest.baseUrl}/rest/v1/${table}?${where}`, {
        method: "DELETE",
        headers: { apikey: rest.serviceKey, authorization: `Bearer ${rest.serviceKey}`, prefer: "return=minimal" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }).catch(() => null);
      return { table, ok: response?.ok === true };
    }),
  );
  return {
    deleted: results.filter((item) => item.ok).map((item) => item.table),
    failed: results.filter((item) => !item.ok).map((item) => item.table),
  };
}
