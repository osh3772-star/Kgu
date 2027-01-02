import { crawlSourceRowsSchema, noticeHashRowsSchema, noticeUrlRowsSchema, type Source } from "@kgu/shared";

import { extractWithGeminiOrFallback } from "./extract.ts";
import { isRobotsBlockedHost, isSafePublicHttpUrl, sha256Hex } from "./guard.ts";
import { readDecisionConfig } from "./decision.ts";
import { checkDraftWithJev } from "./jev.ts";
import { fetchKosaf } from "./kosaf.ts";
import { logError, reasonOf } from "./log.ts";
import { createScheduleStore, extractHashOf, readSupabaseRestConfig, type StoreEnv } from "./store.ts";

/**
 * 매일 07:00 KST(22:00 UTC) 실행되는 허용 출처 수집 크론.
 * - 경기대 사이트(kyonggi.ac.kr)와 사설 IP/내부 주소(SSRF)는 절대 수집하지 않는다.
 * - 인스타그램은 Non-goal이므로 건너뛴다.
 * - 각 출처 실패는 개별 try/catch로 격리해 다른 출처와 크론 전체를 막지 않는다.
 * - 추출 결과는 항상 schedules.status = 'draft'로만 저장한다.
 * - 끝까지 처리한 글만 "본 글"(notices)로 남긴다. AI나 저장이 한 번 실패해도 다음 날 다시 읽는다.
 */

export type CronEnv = StoreEnv & {
  FIRECRAWL_API_KEY?: string;
  DATA_GO_KR_KEY?: string;
  AI_API_KEY?: string;
  AI_MODEL_ID?: string;
  AI_FALLBACK_MODEL_ID?: string;
  AI_REASONING_EFFORT?: string;
  DECISION_API_KEY?: string;
  DECISION_MODEL_ID?: string;
  DECISION_DAILY_TOKENS?: string;
};

export type CrawlSummary = {
  readonly checked: number;
  readonly draftsCreated: number;
  readonly skipped: number;
  readonly failed: number;
};

const SOURCE_TIMEOUT_MS = 10_000;
const FIRECRAWL_MAX_CHARS = 15_000;
/** 하루에 한 출처에서 새로 읽는 글 수(크레딧 아끼기) */
const MAX_DETAIL_LINKS_PER_SOURCE = 5;
/** 목록에서 살펴볼 글 수. 고정 공지가 여러 개여도 그 아래 새 글까지 본다 */
const MAX_LISTED_LINKS = 40;
const DAY_MS = 86_400_000;
const KEYWORD_PATTERN = /장학|국가장학|근로장려금|종합소득세|비교과|학자금/;

/** 게시판 목록 마크다운에서 같은 호스트·키워드 포함 개별 공고 링크를 목록 순서대로 뽑는다. */
export function extractCandidateNoticeLinks(
  markdown: string,
  listUrl: string,
): Array<{ readonly title: string; readonly url: string }> {
  let base: URL;
  try {
    base = new URL(listUrl);
  } catch {
    return [];
  }
  const seen = new Set<string>([listUrl]);
  const results: Array<{ readonly title: string; readonly url: string }> = [];
  const linkPattern = /\[([^\]]{4,120})\]\(([^)\s]+)\)/g;
  for (const match of markdown.matchAll(linkPattern)) {
    const rawTitle = match[1]?.trim() ?? "";
    const rawHref = match[2]?.trim() ?? "";
    if (!rawTitle || !hasRelevantKeyword(rawTitle)) continue;
    let resolved: URL;
    try {
      resolved = new URL(rawHref, base);
    } catch {
      continue;
    }
    const href = resolved.toString();
    if (resolved.hostname !== base.hostname || seen.has(href)) continue;
    if (isRobotsBlockedHost(href) || !isSafePublicHttpUrl(href)) continue;
    seen.add(href);
    results.push({ title: rawTitle, url: href });
    if (results.length >= MAX_LISTED_LINKS) break;
  }
  return results;
}

async function scrapeMarkdown(
  url: string,
  firecrawlKey: string,
  fetchFn: typeof fetch,
): Promise<string | null> {
  if (isRobotsBlockedHost(url) || !isSafePublicHttpUrl(url)) {
    return null;
  }
  const response = await fetchFn("https://api.firecrawl.dev/v1/scrape", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${firecrawlKey}`,
    },
    body: JSON.stringify({
      url,
      formats: ["markdown"],
      onlyMainContent: true,
    }),
    signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
  });
  if (!response.ok) {
    return null;
  }
  const payload: unknown = await response.json().catch(() => null);
  if (
    typeof payload === "object" &&
    payload !== null &&
    "data" in payload &&
    typeof (payload as { data?: unknown }).data === "object" &&
    (payload as { data?: unknown }).data !== null
  ) {
    const md = (payload as { data: { markdown?: unknown } }).data.markdown;
    return typeof md === "string" && md.trim().length >= 10
      ? md.trim().slice(0, FIRECRAWL_MAX_CHARS)
      : null;
  }
  return null;
}

function hasRelevantKeyword(title: string): boolean {
  return KEYWORD_PATTERN.test(title);
}

type NoticeLink = { readonly title: string; readonly url: string };

/** 아직 안 읽은 글 중 오늘 읽을 것. 많으면 날마다 다른 자리부터 골라, 읽히지 않는 글이 앞을 막아도 나머지를 읽는다 */
export function pickToday(unread: readonly NoticeLink[], nowMs: number): readonly NoticeLink[] {
  if (unread.length <= MAX_DETAIL_LINKS_PER_SOURCE) return unread;
  const start = (Math.floor(nowMs / DAY_MS) * MAX_DETAIL_LINKS_PER_SOURCE) % unread.length;
  return [...unread.slice(start), ...unread.slice(0, start)].slice(0, MAX_DETAIL_LINKS_PER_SOURCE);
}

export async function runScheduledCrawl(
  env: CronEnv,
  fetchFn: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<CrawlSummary> {
  const rest = readSupabaseRestConfig(env);
  const store = createScheduleStore(env, fetchFn);
  if (!rest || !store) {
    return { checked: 0, draftsCreated: 0, skipped: 0, failed: 0 };
  }

  /** Supabase REST 호출. 실패한 응답은 던져서, 저장되지 않은 일을 된 것으로 넘기지 않는다 */
  const db = async (path: string, method: "GET" | "POST" | "PATCH" | "DELETE" = "GET", body?: unknown): Promise<unknown> => {
    const response = await fetchFn(`${rest.baseUrl}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: rest.serviceKey,
        authorization: `Bearer ${rest.serviceKey}`,
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json", prefer: "return=representation" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`db_${method.toLowerCase()}_${response.status}`);
    return response.json().catch(() => null);
  };
  const fetchedAt = new Date(nowMs).toISOString();
  const markChecked = (sourceId: string): Promise<unknown> =>
    db(`sources?id=eq.${encodeURIComponent(sourceId)}`, "PATCH", { last_checked_at: fetchedAt });
  const hashOf = async (url: string): Promise<{ readonly id: string; readonly content_hash: string } | null> =>
    noticeHashRowsSchema.parse(await db(`notices?select=id,content_hash&url=eq.${encodeURIComponent(url)}&limit=1`))[0] ?? null;

  let sources: Array<Pick<Source, "id" | "name" | "list_url" | "kind" | "crawl_enabled">>;
  try {
    sources = crawlSourceRowsSchema.parse(await db("sources?select=id,name,list_url,kind,crawl_enabled&crawl_enabled=eq.true"));
  } catch (error) {
    logError("crawl_failed", { target: "sources", reason: reasonOf(error) });
    return { checked: 0, draftsCreated: 0, skipped: 0, failed: 1 };
  }

  let checked = 0;
  let draftsCreated = 0;
  let skipped = 0;
  let failed = 0;

  /** 글 하나를 AI로 읽어 초안으로 저장한다. 같은 글로 만든 초안이 있으면 넘어간다 */
  const draftFrom = async (title: string, url: string, markdown: string, noticeId: string | null): Promise<void> => {
    const extractHash = await extractHashOf(url, markdown);
    if (await store.findByExtractHash(extractHash)) return;
    const { draft } = await extractWithGeminiOrFallback(
      { title, sourceUrl: url, rawText: markdown },
      {
        apiKey: env.AI_API_KEY,
        modelId: env.AI_MODEL_ID,
        fallbackModelId: env.AI_FALLBACK_MODEL_ID,
        reasoningEffort: env.AI_REASONING_EFFORT,
        fetchImpl: fetchFn,
      },
    );
    const jev = await checkDraftWithJev(
      {
        title: draft.title,
        startsAt: draft.startsAt,
        endsAt: draft.endsAt,
        amount: draft.amount,
        grades: draft.target.grades,
        minGpa: draft.target.minGpa,
        gpaScale: draft.target.gpaScale,
        requiredDocuments: draft.requiredDocuments,
        eligibility: draft.eligibility,
      },
      markdown,
      readDecisionConfig(env, "public"),
      fetchFn,
    );
    await store.addDraft(jev.status === "ok" ? { ...draft, aiCheck: jev.check } : draft, extractHash, noticeId);
    draftsCreated += 1;
  };

  /** 처음 보는 글: 본 글로 적고 초안을 만든다. 초안을 못 만들면 적은 것을 지워 다음 날 다시 읽는다 */
  const readNew = async (sourceId: string, link: NoticeLink, markdown: string, draft: boolean): Promise<void> => {
    const inserted = noticeHashRowsSchema.parse(
      await db("notices?select=id,content_hash", "POST", {
        source_id: sourceId,
        url: link.url,
        title: link.title,
        content_hash: await sha256Hex(markdown),
        raw_markdown: markdown,
        fetched_at: fetchedAt,
      }),
    );
    const noticeId = inserted[0]?.id ?? null;
    if (!draft) return;
    try {
      await draftFrom(link.title, link.url, markdown, noticeId);
    } catch (error) {
      if (noticeId) await db(`notices?id=eq.${encodeURIComponent(noticeId)}`, "DELETE").catch(() => undefined);
      throw error;
    }
  };

  const unreadOf = async (links: readonly NoticeLink[]): Promise<readonly NoticeLink[]> => {
    const list = links.map((link) => `"${link.url.replace(/["\\]/g, "")}"`).join(",");
    const seen = new Set(noticeUrlRowsSchema.parse(await db(`notices?select=url&url=in.(${encodeURIComponent(list)})`)).map((row) => row.url));
    return links.filter((link) => !seen.has(link.url));
  };

  for (const source of sources) {
    try {
      if (source.kind === "instagram") {
        skipped += 1;
        continue;
      }

      if (source.kind === "public_data") {
        const kosaf = await fetchKosaf(env.DATA_GO_KR_KEY, fetchFn, nowMs);
        if (kosaf.status === "failed") {
          failed += 1;
        } else if (kosaf.status === "not_configured") {
          skipped += 1;
        } else {
          checked += 1;
          await markChecked(source.id);
        }
        continue;
      }

      const listUrl = source.list_url?.trim() ?? "";
      const firecrawlKey = env.FIRECRAWL_API_KEY?.trim() ?? "";
      if (!listUrl || !firecrawlKey || isRobotsBlockedHost(listUrl) || !isSafePublicHttpUrl(listUrl)) {
        skipped += 1;
        continue;
      }

      const markdown = await scrapeMarkdown(listUrl, firecrawlKey, fetchFn);
      if (!markdown) {
        failed += 1;
        continue;
      }
      checked += 1;
      const contentHash = await sha256Hex(markdown);
      const existing = await hashOf(listUrl);
      if (existing?.content_hash === contentHash) {
        await markChecked(source.id);
        continue;
      }
      /** 이 목록을 다 봤다고 적는다. 적지 않으면 다음 날 같은 목록을 다시 본다 */
      const finishList = (): Promise<unknown> =>
        existing
          ? db(`notices?id=eq.${encodeURIComponent(existing.id)}`, "PATCH", {
              content_hash: contentHash,
              raw_markdown: markdown,
              fetched_at: fetchedAt,
            })
          : readNew(source.id, { title: source.name, url: listUrl }, markdown, false);

      const links = source.kind === "notice_board" ? extractCandidateNoticeLinks(markdown, listUrl) : [];
      if (links.length > 0) {
        const unread = await unreadOf(links);
        let missed = 0;
        for (const link of pickToday(unread, nowMs)) {
          try {
            const detail = await scrapeMarkdown(link.url, firecrawlKey, fetchFn);
            if (!detail) throw new Error("detail_unreadable");
            await readNew(source.id, link, detail, true);
          } catch (error) {
            logError("crawl_failed", { target: link.title, reason: reasonOf(error) });
            missed += 1;
          }
        }
        failed += missed;
        if (missed === 0 && unread.length <= MAX_DETAIL_LINKS_PER_SOURCE) await finishList();
      } else {
        const firstHeading =
          markdown
            .split(/\r?\n/)
            .map((line) => line.replace(/^#+\s*/, "").trim())
            .find((line) => line.length >= 2) ?? source.name;
        const relevant = hasRelevantKeyword(`${source.name} ${firstHeading}`);
        if (existing) {
          if (relevant) await draftFrom(source.name, listUrl, markdown, existing.id);
          await finishList();
        } else {
          await readNew(source.id, { title: source.name, url: listUrl }, markdown, relevant);
        }
      }

      await markChecked(source.id);
    } catch (error) {
      logError("crawl_failed", { target: source.name, reason: reasonOf(error) });
      failed += 1;
    }
  }

  return { checked, draftsCreated, skipped, failed };
}
