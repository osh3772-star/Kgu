import {
  adminSummarySchema,
  backupListSchema,
  chatFlagListSchema,
  crawlSourceSummarySchema,
  crawlSummarySchema,
  feedStatusListSchema,
  inquirySchema,
  ownerOverviewSchema,
  restoreResultSchema,
  visitResponseSchema,
  wikiChatReplySchema,
  youthSyncSchema,
  type AdminSummary,
  type BackupDay,
  type ChatFlagAction,
  type ChatFlagItem,
  type CrawlSourceSummary,
  type CrawlSummary,
  type FeedStatus,
  type Inquiry,
  type InquiryStatus,
  type OwnerOverview,
  type OwnerSourceCreateInput,
  type OwnerSourcePatchInput,
  type RestoreResult,
  type VisitStats,
  type WikiChatReply,
} from "@kgu/shared";

import { adminRequest, type AdminResult } from "./live-data.ts";

/**
 * 개발자 화면(/dev) API 클라이언트. 서버가 개발자(owner) 계정인지 다시 확인한다.
 * 응답은 Workers와 같이 쓰는 모양(@kgu/shared의 owner.ts)으로 검사하고, 다르면 실패로 본다.
 */

type Parser<T> = { safeParse(input: unknown): { success: true; data: T } | { success: false } };
type Method = "GET" | "POST" | "PATCH" | "DELETE";

export type DevApi = ReturnType<typeof createDevApi>;

export function createDevApi(
  baseUrl: string | undefined,
  readToken: () => Promise<string>,
  fetchImpl: typeof fetch = fetch,
) {
  const send = async (method: Method, path: string, body?: unknown): Promise<AdminResult<unknown>> =>
    adminRequest(baseUrl, await readToken(), path, method, fetchImpl, body);

  async function call<T>(parser: Parser<T>, method: Method, path: string, body?: unknown): Promise<AdminResult<T>> {
    const result = await send(method, path, body);
    if (!result.ok) return result;
    const parsed = parser.safeParse(result.value);
    return parsed.success ? { ok: true, value: parsed.data } : { ok: false, reason: "unavailable" };
  }

  /** 응답이 { [key]: 값 } 한 겹에 싸여 있을 때 그 값만 꺼낸다. */
  async function callIn<T>(key: string, parser: Parser<T>, method: Method, path: string, body?: unknown): Promise<AdminResult<T>> {
    const inner: Parser<T> = {
      safeParse: (input) =>
        parser.safeParse(typeof input === "object" && input !== null ? (input as Record<string, unknown>)[key] : undefined),
    };
    return call(inner, method, path, body);
  }

  const idPath = (base: string, id: string) => `${base}/${encodeURIComponent(id)}`;

  return {
    overview: (): Promise<AdminResult<OwnerOverview>> => call(ownerOverviewSchema, "GET", "/api/owner/overview"),
    feeds: (): Promise<AdminResult<FeedStatus[]>> =>
      callIn("feeds", feedStatusListSchema.shape.feeds, "GET", "/api/owner/feeds"),
    /** 방문 통계. 읽는 키를 아직 넣지 않았으면 null */
    visits: (): Promise<AdminResult<VisitStats | null>> =>
      callIn("stats", visitResponseSchema.shape.stats, "GET", "/api/owner/visits"),
    crawlNow: (): Promise<AdminResult<CrawlSummary>> => call(crawlSummarySchema, "POST", "/api/owner/crawl", {}),

    backups: (): Promise<AdminResult<BackupDay[]>> => callIn("backups", backupListSchema.shape.backups, "GET", "/api/owner/backups"),
    makeBackup: (): Promise<AdminResult<BackupDay[]>> => callIn("backups", backupListSchema.shape.backups, "POST", "/api/owner/backups", {}),
    /** 하루치 백업 내용 그대로 */
    backupFile: (day: string): Promise<AdminResult<unknown>> => send("GET", idPath("/api/owner/backups", day)),
    /** 사라진 학생 정보만 되살린다. userId를 주면 그 학생만 그날로 되돌린다 */
    restoreBackup: (day: string, userId: string | null): Promise<AdminResult<RestoreResult>> =>
      call(restoreResultSchema, "POST", `${idPath("/api/owner/backups", day)}/restore`, { userId }),

    inquiries: (filter: "new" | "all"): Promise<AdminResult<Inquiry[]>> =>
      callIn("inquiries", inquirySchema.array(), "GET", `/api/owner/inquiries?status=${filter}`),
    setInquiryStatus: (id: string, status: InquiryStatus): Promise<AdminResult<Inquiry>> =>
      callIn("inquiry", inquirySchema, "PATCH", idPath("/api/owner/inquiries", id), { status }),

    /** 챗봇에 물어본다. 검수 전 글까지 읽으므로 총괄만 부를 수 있다 */
    askWiki: (question: string): Promise<AdminResult<WikiChatReply>> => call(wikiChatReplySchema, "POST", "/api/owner/chat", { question }),

    /** 학생이 "틀렸어요"를 누른 답. 처리하면 남은 것을 돌려준다 */
    chatFlags: (): Promise<AdminResult<ChatFlagItem[]>> => callIn("flags", chatFlagListSchema.shape.flags, "GET", "/api/owner/chat-flags"),
    actOnChatFlag: (target: string, action: ChatFlagAction): Promise<AdminResult<ChatFlagItem[]>> =>
      callIn("flags", chatFlagListSchema.shape.flags, "PATCH", "/api/owner/chat-flags", { target, action }),

    addStaff: (email: string, label: string): Promise<AdminResult<AdminSummary>> =>
      callIn("admin", adminSummarySchema, "POST", "/api/owner/admins", {
        email: email.trim(),
        ...(label.trim() ? { label: label.trim() } : {}),
      }),
    removeStaff: (userId: string): Promise<AdminResult<unknown>> => send("DELETE", idPath("/api/owner/admins", userId)),

    addSource: (input: OwnerSourceCreateInput): Promise<AdminResult<CrawlSourceSummary>> =>
      callIn("source", crawlSourceSummarySchema, "POST", "/api/owner/sources", input),
    updateSource: (id: string, patch: OwnerSourcePatchInput): Promise<AdminResult<CrawlSourceSummary>> =>
      callIn("source", crawlSourceSummarySchema, "PATCH", idPath("/api/owner/sources", id), patch),
    removeSource: (id: string): Promise<AdminResult<unknown>> => send("DELETE", idPath("/api/owner/sources", id)),

    /**
     * 온통청년 청년정책을 처음부터 끝까지 다시 받는다. 서버가 한 번에 22쪽까지만 받아서, 남은 쪽이 있으면 이어서 부른다.
     * 다시 받은 정책 수를 돌려준다.
     */
    async refreshYouth(onProgress: (nextPage: number) => void = () => {}): Promise<AdminResult<number>> {
      let received = 0;
      let startPage: number | null = 1;
      while (startPage !== null) {
        const part: AdminResult<{ nextPage: number | null; activeUpserted: number }> = await call(
          youthSyncSchema,
          "POST",
          "/api/admin/youth-policies/sync",
          { startPage, maxPages: 22 },
        );
        if (!part.ok) return part;
        received += part.value.activeUpserted;
        // 쪽 번호가 늘지 않으면 끝없이 돌지 않게 멈춘다
        startPage = part.value.nextPage !== null && part.value.nextPage > startPage ? part.value.nextPage : null;
        if (startPage !== null) onProgress(startPage);
      }
      return { ok: true, value: received };
    },
  };
}
