import { crawlSourceRowsSchema, noticeHashRowsSchema, type Source } from "@kgu/shared";

import { extractWithGeminiOrFallback } from "./extract.ts";
import { isRobotsBlockedHost, isSafePublicHttpUrl, sha256Hex } from "./guard.ts";
import { checkDraftWithJev, readJevConfig } from "./jev.ts";
import { fetchKosaf } from "./kosaf.ts";
import { createScheduleStore, extractHashOf, readSupabaseRestConfig, type StoreEnv } from "./store.ts";

/**
 * 매일 07:00 KST(22:00 UTC) 실행되는 허용 출처 수집 크론.
 * - 경기대 사이트(kyonggi.ac.kr)와 사설 IP/내부 주소(SSRF)는 절대 수집하지 않는다.
 * - 인스타그램은 Non-goal이므로 건너뛴다.
 * - 각 출처 실패는 개별 try/catch로 격리해 다른 출처와 크론 전체를 막지 않는다.
 * - 추출 결과는 항상 schedules.status = 'draft'로만 저장한다.
 */

export type CronEnv = StoreEnv & {
  FIRECRAWL_API_KEY?: string;
  DATA_GO_KR_KEY?: string;
  AI_API_KEY?: string;
  AI_MODEL_ID?: string;
  AI_FALLBACK_MODEL_ID?: string;
  AI_REASONING_EFFORT?: string;
  JEV_API_KEY?: string;
  JEV_MODEL_ID?: string;
};

export type CrawlSummary = {
  readonly checked: number;
  readonly draftsCreated: number;
  readonly skipped: number;
  readonly failed: number;
};

const SOURCE_TIMEOUT_MS = 10_000;
const FIRECRAWL_MAX_CHARS = 15_000;
const MAX_DETAIL_LINKS_PER_SOURCE = 5;
const KEYWORD_PATTERN = /장학|국가장학|근로장려금|종합소득세|비교과|학자금/;

/** 게시판 목록 마크다운에서 같은 호스트·키워드 포함 개별 공고 링크를 최대 5개 뽑는다. */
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
    if (results.length >= MAX_DETAIL_LINKS_PER_SOURCE) break;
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

async function markSourceChecked(
  baseUrl: string,
  serviceKey: string,
  sourceId: string,
  nowMs: number,
  fetchFn: typeof fetch,
): Promise<void> {
  await fetchFn(`${baseUrl}/rest/v1/sources?id=eq.${encodeURIComponent(sourceId)}`, {
    method: "PATCH",
    headers: {
      apikey: serviceKey,
      authorization: `Bearer ${serviceKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ last_checked_at: new Date(nowMs).toISOString() }),
    signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
  });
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

  let sources: Array<Pick<Source, "id" | "name" | "list_url" | "kind" | "crawl_enabled">>;
  try {
    const res = await fetchFn(
      `${rest.baseUrl}/rest/v1/sources?select=id,name,list_url,kind,crawl_enabled&crawl_enabled=eq.true`,
      {
        headers: {
          apikey: rest.serviceKey,
          authorization: `Bearer ${rest.serviceKey}`,
          accept: "application/json",
        },
        signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
      },
    );
    if (!res.ok) {
      return { checked: 0, draftsCreated: 0, skipped: 0, failed: 1 };
    }
    const parsed = crawlSourceRowsSchema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) {
      return { checked: 0, draftsCreated: 0, skipped: 0, failed: 1 };
    }
    sources = parsed.data;
  } catch {
    return { checked: 0, draftsCreated: 0, skipped: 0, failed: 1 };
  }

  let checked = 0;
  let draftsCreated = 0;
  let skipped = 0;
  let failed = 0;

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
          await markSourceChecked(rest.baseUrl, rest.serviceKey, source.id, nowMs, fetchFn);
        }
        continue;
      }

      const listUrl = source.list_url?.trim() ?? "";
      if (!listUrl || isRobotsBlockedHost(listUrl) || !isSafePublicHttpUrl(listUrl)) {
        skipped += 1;
        continue;
      }
      const firecrawlKey = env.FIRECRAWL_API_KEY?.trim() ?? "";
      if (!firecrawlKey) {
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

      const existingRes = await fetchFn(
        `${rest.baseUrl}/rest/v1/notices?select=id,content_hash&url=eq.${encodeURIComponent(listUrl)}&limit=1`,
        {
          headers: {
            apikey: rest.serviceKey,
            authorization: `Bearer ${rest.serviceKey}`,
            accept: "application/json",
          },
          signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
        },
      );
      const existingParsed = existingRes.ok
        ? noticeHashRowsSchema.safeParse(await existingRes.json().catch(() => null))
        : { success: false as const };
      const existing = existingParsed.success ? existingParsed.data[0] : undefined;

      if (existing && existing.content_hash === contentHash) {
        await markSourceChecked(rest.baseUrl, rest.serviceKey, source.id, nowMs, fetchFn);
        continue;
      }

      let noticeId: string | null = existing?.id ?? null;
      if (existing) {
        await fetchFn(`${rest.baseUrl}/rest/v1/notices?id=eq.${encodeURIComponent(existing.id)}`, {
          method: "PATCH",
          headers: {
            apikey: rest.serviceKey,
            authorization: `Bearer ${rest.serviceKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            content_hash: contentHash,
            raw_markdown: markdown,
            fetched_at: new Date(nowMs).toISOString(),
          }),
          signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
        });
      } else {
        const insertRes = await fetchFn(`${rest.baseUrl}/rest/v1/notices?select=id,content_hash`, {
          method: "POST",
          headers: {
            apikey: rest.serviceKey,
            authorization: `Bearer ${rest.serviceKey}`,
            "content-type": "application/json",
            prefer: "return=representation",
          },
          body: JSON.stringify({
            source_id: source.id,
            url: listUrl,
            title: source.name,
            content_hash: contentHash,
            raw_markdown: markdown,
            fetched_at: new Date(nowMs).toISOString(),
          }),
          signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
        });
        const insertedParsed = insertRes.ok
          ? noticeHashRowsSchema.safeParse(await insertRes.json().catch(() => null))
          : { success: false as const };
        noticeId = insertedParsed.success ? (insertedParsed.data[0]?.id ?? null) : null;
      }

      const candidateLinks =
        source.kind === "notice_board" ? extractCandidateNoticeLinks(markdown, listUrl) : [];

      if (candidateLinks.length > 0) {
        for (const link of candidateLinks) {
          try {
            const seenRes = await fetchFn(
              `${rest.baseUrl}/rest/v1/notices?select=id,content_hash&url=eq.${encodeURIComponent(link.url)}&limit=1`,
              {
                headers: {
                  apikey: rest.serviceKey,
                  authorization: `Bearer ${rest.serviceKey}`,
                  accept: "application/json",
                },
                signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
              },
            );
            const seenParsed = seenRes.ok
              ? noticeHashRowsSchema.safeParse(await seenRes.json().catch(() => null))
              : { success: false as const };
            if (seenParsed.success && seenParsed.data.length > 0) continue;

            const detailMd = await scrapeMarkdown(link.url, firecrawlKey, fetchFn);
            if (!detailMd) continue;
            const detailHash = await sha256Hex(detailMd);
            const insertDetailRes = await fetchFn(
              `${rest.baseUrl}/rest/v1/notices?select=id,content_hash`,
              {
                method: "POST",
                headers: {
                  apikey: rest.serviceKey,
                  authorization: `Bearer ${rest.serviceKey}`,
                  "content-type": "application/json",
                  prefer: "return=representation",
                },
                body: JSON.stringify({
                  source_id: source.id,
                  url: link.url,
                  title: link.title,
                  content_hash: detailHash,
                  raw_markdown: detailMd,
                  fetched_at: new Date(nowMs).toISOString(),
                }),
                signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
              },
            );
            const detailParsed = insertDetailRes.ok
              ? noticeHashRowsSchema.safeParse(await insertDetailRes.json().catch(() => null))
              : { success: false as const };
            const detailNoticeId = detailParsed.success ? (detailParsed.data[0]?.id ?? null) : null;

            const extractHash = await extractHashOf(link.url, detailMd);
            const dup = await store.findByExtractHash(extractHash);
            if (dup) continue;

            const result = await extractWithGeminiOrFallback(
              { title: link.title, sourceUrl: link.url, rawText: detailMd },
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
                title: result.draft.title,
                startsAt: result.draft.startsAt,
                endsAt: result.draft.endsAt,
                amount: result.draft.amount,
                grades: result.draft.target.grades,
                minGpa: result.draft.target.minGpa,
                gpaScale: result.draft.target.gpaScale,
                requiredDocuments: result.draft.requiredDocuments,
                eligibility: result.draft.eligibility,
              },
              detailMd,
              readJevConfig(env),
              fetchFn,
            );
            const draftToSave =
              jev.status === "ok" ? { ...result.draft, aiCheck: jev.check } : result.draft;
            await store.addDraft(draftToSave, extractHash, detailNoticeId);
            draftsCreated += 1;
          } catch {
            failed += 1;
          }
        }
      } else {
        const firstHeading =
          markdown
            .split(/\r?\n/)
            .map((line) => line.replace(/^#+\s*/, "").trim())
            .find((line) => line.length >= 2) ?? source.name;
        if (hasRelevantKeyword(`${source.name} ${firstHeading}`)) {
          const extractHash = await extractHashOf(listUrl, markdown);
          const dup = await store.findByExtractHash(extractHash);
          if (!dup) {
            const result = await extractWithGeminiOrFallback(
              { title: source.name, sourceUrl: listUrl, rawText: markdown },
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
                title: result.draft.title,
                startsAt: result.draft.startsAt,
                endsAt: result.draft.endsAt,
                amount: result.draft.amount,
                grades: result.draft.target.grades,
                minGpa: result.draft.target.minGpa,
                gpaScale: result.draft.target.gpaScale,
                requiredDocuments: result.draft.requiredDocuments,
                eligibility: result.draft.eligibility,
              },
              markdown,
              readJevConfig(env),
              fetchFn,
            );
            const draftToSave =
              jev.status === "ok" ? { ...result.draft, aiCheck: jev.check } : result.draft;
            await store.addDraft(draftToSave, extractHash, noticeId);
            draftsCreated += 1;
          }
        }
      }

      await markSourceChecked(rest.baseUrl, rest.serviceKey, source.id, nowMs, fetchFn);
    } catch {
      failed += 1;
    }
  }

  return { checked, draftsCreated, skipped, failed };
}
