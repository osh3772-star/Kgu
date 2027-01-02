import { z } from "zod";

import type { Archive } from "./archive.ts";
import { periodText, rowsOf, searchUrls, type BoardRow } from "./board.ts";
import { findBoards, innerScholarships, isOwnScholarship, walkFound, type BoardDeps, type FoundBoard } from "./boards.ts";
import type { Browser } from "./browser.ts";
import { codeVerdict } from "./clues.ts";
import { INFO_ITEMS, type InfoItem } from "./items.ts";
import type { AskAi } from "./decision.ts";
import { FILLED, isBlank, judge, likelyBodies, type Body } from "./judge.ts";
import { makeMap, ownDomains, schoolMapSchema, type SchoolMap, type SiteRole } from "./map.ts";
import type { Net } from "./net.ts";
import { bodyOf, commonLines, fingerprint, withoutMenus, type SavedPage } from "./page.ts";
import { insideLinks, noticeTitles, pickByName, pickFromInside, pickFromMenu, pickFromNotices, pickNoticesByName, pickTogether, worthReading, type Candidate } from "./pick.ts";
import { createReader, type Reader } from "./reader.ts";
import { findLawRule, readLawRule } from "./readers/law.ts";
import { listRegulations, readRegulation, wantedRegulations } from "./readers/lmx.ts";
import type { School } from "./schools.ts";

/**
 * 학교 하나의 첫 자료를 깐다. 지도를 만들고, 볼 쪽을 고르고, 읽어 저장하고, 칸이 찼는지 잰다.
 * 값을 뽑지는 않는다. 여기서 나온 "칸마다 볼 원문"을 다음 단계가 읽는다.
 */
const hitSchema = z.object({
  url: z.string(),
  title: z.string(),
  p: z.number(),
  /** site 안내 쪽 · rule 학교 규정집 · law 국가법령정보센터 · notice 공지 · board 게시판 */
  kind: z.enum(["site", "rule", "law", "notice", "board"]),
  /** 누가 쟀나. code는 낱말의 증거로, ai는 판정 AI가 읽고 */
  by: z.enum(["code", "ai"]),
});
export type Hit = z.infer<typeof hitSchema>;
const itemResultSchema = z.object({
  id: z.string(),
  name: z.string(),
  filled: z.boolean(),
  /** 확실한 것부터 */
  sources: z.array(hitSchema),
  /** 비었으면 까닭 */
  why: z.string().nullable(),
});
export type ItemResult = z.infer<typeof itemResultSchema>;
const foundBoardSchema = z.object({ role: z.enum(["scholarship", "notice"]), name: z.string(), url: z.string(), listUrl: z.string(), by: z.enum(["whole", "tab", "search", "mixed"]), drawn: z.boolean() });
const walkedSchema = z.object({
  at: z.string(),
  walks: z.array(
    z.object({
      board: foundBoardSchema,
      walk: z.object({
        rows: z.array(z.object({ title: z.string(), date: z.string(), url: z.string().nullable() })),
        pages: z.number(),
        stopped: z.enum(["충분히 옛 글", "정한 쪽 수", "새 글이 없음", "다음 쪽을 못 찾음", "안 열림"]),
        reader: z.enum(["fetch", "browser"]),
      }),
    }),
  ),
});
const noticeSchema = z.object({
  title: z.string(),
  date: z.string(),
  url: z.string().nullable(),
  /** 글자로 적힌 신청 기간. 없으면 null */
  period: z.string().nullable(),
  /** 기간이 글자로 없을 때 저장해 둔 본문 그림 */
  images: z.array(z.string()),
});
export type ScholarshipNotice = z.infer<typeof noticeSchema>;
export const fillResultSchema = z.object({
  school: z.string(),
  filledAt: z.string(),
  seconds: z.number(),
  items: z.array(itemResultSchema),
  boards: z.array(foundBoardSchema.extend({ rows: z.number(), pages: z.number(), oldest: z.string().nullable(), stopped: z.string() })),
  scholarships: z.array(noticeSchema),
  pages: z.array(z.object({ url: z.string(), title: z.string(), via: z.string(), modifiedOn: z.string().nullable(), print: z.string() })),
  stats: z.record(z.string(), z.number()),
});
export type FillResult = z.infer<typeof fillResultSchema>;

export type FillDeps = {
  readonly net: Net;
  readonly browser: Browser | null;
  readonly ask: AskAi;
  readonly archive: Archive;
  readonly now: () => Date;
  readonly log: (line: string) => void;
  /** 이 날 수보다 오래된 것은 다시 읽는다 */
  readonly reuseDays: number;
};

const DAY = 86_400_000;
/** 공지를 뒤로 넘기는 길이. 해마다 같은 때 올라오는 글을 한 번은 보려고 한 해를 본다 */
const BOARD_DAYS = 370;
const BOARD_PAGES = 24;
const MIXED_PAGES = 12;
const NOTICES_TO_READ = 24;
/** 링크가 곧 내용인 칸. 메뉴처럼 보여도 빼지 않는다 */
const LINKS_ARE_CONTENT = new Set(["depts", "clubs", "rules", "notice", "sch_board"]);
const MAX_IMAGE = 4_000_000;
/** 메뉴 이름과 글 속의 증거가 모두 맞으면 AI에게 다시 묻지 않는다. 직접 읽은 13칸 가운데 12칸이 맞았다 */
const SURE_BY_CODE = 0.85;
/** 게시판 목록은 이 시간 안에 본 것이면 다시 넘기지 않는다 */
const BOARD_HOURS = 12;

/** 공지에서 찾아도 나오지 않는 칸 */
const NOT_IN_NOTICES = new Set(["hours", "liberal", "curriculum", "sch_rule", "sch_board", "contacts", "rules", "depts", "notice"]);
/** 그 칸의 답이 있을 안쪽 사이트. 그 사이트를 못 읽었으면 그것이 빈 까닭이다 */
const SITE_OF: Readonly<Record<string, SiteRole>> = {
  dorm_apply: "dorm", dorm_life: "dorm", lib_hours: "library", lib_loan: "library", intern: "intern", career: "career", counsel: "counsel", exchange: "global", sch_fresh: "admission", points: "points",
};
const ACCESS_WORDS = { blocked: "학교가 수집을 막음", unread: "막았는지 확인하지 못함", failed: "안 열림", empty: "열렸지만 글이 없음" } as const;

function whyEmpty(item: InfoItem, map: SchoolMap): string {
  const role = SITE_OF[item.id];
  const sites = role === undefined ? [] : map.sites.filter((site) => site.role === role);
  const shut = sites.find((site) => site.access !== "open");
  return shut && !sites.some((site) => site.access === "open") && shut.access !== "open" ? `${shut.label} 사이트: ${ACCESS_WORDS[shut.access]}` : "못 찾음";
}

export async function mapOf(school: School, { net, browser, archive, now, reuseDays }: FillDeps): Promise<SchoolMap> {
  const old = archive.read("map.json", schoolMapSchema);
  if (old && reuseDays > 0 && now().getTime() - Date.parse(old.madeAt) < 30 * DAY) return old;
  const map = await makeMap(school, net, browser, now().toISOString());
  archive.write("map.json", map);
  return map;
}

/** 규정집에서 읽는다. 없는 학교는 국가법령정보센터의 학칙을 본다 */
async function readRules(school: School, map: SchoolMap, { net, archive, now, reuseDays }: FillDeps): Promise<SavedPage[]> {
  const savedAt = now().toISOString();
  const since = new Date(now().getTime() - reuseDays * DAY).toISOString();
  const kept = archive.pages().filter((page) => (page.via === "lmx" || page.via === "law") && page.savedAt >= since);
  if (kept.length > 0) return kept;
  if (map.lmx !== null) {
    const origin = map.lmx;
    const wanted = wantedRegulations(await listRegulations(net, origin));
    const pages = (await Promise.all(wanted.map((rule) => readRegulation(net, origin, rule, savedAt)))).filter((page) => page !== null);
    pages.forEach(archive.save);
    if (pages.length > 0) return pages;
  }
  const rule = await findLawRule(net, school.name);
  const page = rule && (await readLawRule(net, rule, savedAt));
  if (!page) return [];
  archive.save(page);
  return [page];
}

export async function fillSchool(school: School, deps: FillDeps): Promise<FillResult> {
  const { net, browser, ask, archive, now, log, reuseDays } = deps;
  const started = Date.now();
  const say = (text: string): void => log(`${school.name} ${Math.round((Date.now() - started) / 1000)}초  ${text}`);
  const today = new Date(now().getTime() + 9 * 3_600_000).toISOString().slice(0, 10);

  const map = await mapOf(school, deps);
  say(`메뉴 ${map.menu.length} · 안쪽 사이트 ${map.sites.length - 1} · 규정집 ${map.lmx ?? "없음"}`);
  const isOwn = ownDomains(school, map.alsoHosts);
  const drawnHosts = new Set(map.sites.filter((site) => site.reader === "browser").map((site) => new URL(site.url).host));
  const reuseSince = new Date(now().getTime() - reuseDays * DAY).toISOString();
  const reader: Reader = createReader({ net, browser, archive, now: () => now().toISOString(), reuseSince, drawnHosts });
  const boardDeps: BoardDeps = { net, browser, today, drawnHosts };

  const names = new Map<string, string>();
  const hits = new Map<string, Map<string, Hit>>(INFO_ITEMS.map((item) => [item.id, new Map()]));
  const hitsOf = (item: InfoItem): Hit[] => [...(hits.get(item.id)?.values() ?? [])].sort((a, b) => b.p - a.p);
  const isFilled = (item: InfoItem): boolean => (hitsOf(item)[0]?.p ?? 0) >= FILLED;
  const empty = (): InfoItem[] => INFO_ITEMS.filter((item) => !isFilled(item));
  const count = (): string => `찬 칸 ${INFO_ITEMS.length - empty().length}/52`;

  const bodies = (pages: readonly SavedPage[], common: ReadonlySet<string>, keepLinks = false): Body[] =>
    pages.map((page) => {
      const body = bodyOf(page.lines, common);
      const lines = keepLinks ? body : withoutMenus(body, page.links);
      return { url: page.url, title: (names.get(page.url) ?? page.title ?? lines[0] ?? "").slice(0, 80), lines };
    });
  /** 그 칸을 글마다 재어 적는다. enough보다 확실한 글이 나오면 멈춘다 */
  const consider = async (item: InfoItem, list: readonly Body[], kind: Hit["kind"], enough: number): Promise<void> => {
    const known = hits.get(item.id);
    for (const body of list) {
      if (!known || known.has(body.url)) continue;
      const code = codeVerdict(item, body.lines, body.title, kind === "rule" || kind === "law" ? "rule" : "page");
      const noneInRule = code === 0 && (kind === "rule" || kind === "law");
      const answer = code >= SURE_BY_CODE || noneInRule || isBlank(body.lines) ? null : await judge(ask, item, body);
      const p = answer ?? code;
      known.set(body.url, { url: body.url, title: body.title, p, kind, by: answer === null ? "code" : "ai" });
      if (p >= enough) return;
    }
  };
  const considerSite = async (items: readonly InfoItem[], picks: ReadonlyMap<string, readonly Candidate[]>, kind: Hit["kind"] = "site"): Promise<void> => {
    const pages = reader.pages();
    const common = commonLines(pages.map((page) => page.lines));
    const plain = bodies(pages, common);
    const withLinks = bodies(pages, common, true);
    await Promise.all(
      items.map(async (item) => {
        const all = LINKS_ARE_CONTENT.has(item.id) ? withLinks : plain;
        const byUrl = new Map(all.map((body) => [body.url, body]));
        const picked = (picks.get(item.id) ?? []).flatMap((candidate) => byUrl.get(candidate.url) ?? []);
        await consider(item, [...new Set([...picked.slice(0, 3), ...likelyBodies(item, all, 4)])], kind, 0.75);
      }),
    );
  };
  const pickAll = async (items: readonly InfoItem[], pick: (item: InfoItem) => Promise<Candidate[]>): Promise<Map<string, readonly Candidate[]>> => {
    const picks = new Map<string, readonly Candidate[]>();
    await Promise.all(
      items.map(async (item) => {
        const found = await pick(item);
        picks.set(item.id, found);
        for (const candidate of found) if (!names.has(candidate.url)) names.set(candidate.url, candidate.text);
      }),
    );
    return picks;
  };

  // 규정집과 게시판은 다른 사이트이거나 따로 도는 일이라 함께 시작한다
  const rulesTask = readRules(school, map, deps);
  const boardsTask = readBoards();

  const first = await pickAll(INFO_ITEMS, (item) => pickTogether(pickByName(item, map.menu), () => pickFromMenu(ask, item, map.menu)));
  await reader.readAll(worthReading(first.values(), 2, 0.08));
  await reader.redrawThin(10);
  await considerSite(INFO_ITEMS, first);
  say(`메뉴에서 고른 ${reader.pages().length}쪽을 읽음 · ${count()}`);

  const links = insideLinks(reader.pages(), map.menu, isOwn);
  const second = await pickAll(empty(), (item) => pickTogether(pickByName(item, links), () => pickFromInside(ask, item, links)));
  await reader.readAll(worthReading(second.values(), 3, 0.06));
  await reader.redrawThin(8);
  await considerSite(empty(), second);
  say(`안쪽 메뉴까지 ${reader.pages().length}쪽 · ${count()}`);

  const rules = await rulesTask;
  const ruleBodies = bodies(rules, new Set());
  const ruleKind: Hit["kind"] = rules[0]?.via === "law" ? "law" : "rule";
  for (const body of ruleBodies) names.set(body.url, body.title);
  // 규정은 이미 찬 칸도 잰다. 안내와 규정을 견줘야 틀린 것이 드러난다
  await Promise.all(INFO_ITEMS.map((item) => consider(item, likelyBodies(item, ruleBodies, 3), ruleKind, 2)));
  if (rules.length > 0) say(`규정 ${rules.length}개 · ${count()}`);

  const { boards, rows, opened, unopened } = await boardsTask;
  for (const board of boards) {
    const title = board.role === "scholarship" ? "장학 공지" : "공지";
    if (board.role === "notice" || board.by !== "mixed") hits.get(board.role === "scholarship" ? "sch_board" : "notice")?.set(board.listUrl, { url: board.listUrl, title, p: 1, kind: "board", by: "code" });
  }
  const third = await pickFromBoards();
  await considerSite(empty(), third, "notice");
  const common = commonLines(reader.pages().map((page) => page.lines));
  const scholarships = [...(await Promise.all(opened.map(({ row, page }) => finishNotice(row, page, common)))).filter((notice) => notice !== null), ...unopened];
  say(`공지까지 ${reader.pages().length}쪽 · 교내장학금 신청 글 ${scholarships.length} · ${count()}`);

  const pages = [...new Map([...reader.pages(), ...rules].map((page) => [page.url, page])).values()];
  const result: FillResult = {
    school: school.name,
    filledAt: now().toISOString(),
    seconds: Math.round((Date.now() - started) / 1000),
    items: INFO_ITEMS.map((item) => ({ id: item.id, name: item.name, filled: isFilled(item), sources: hitsOf(item).slice(0, 6), why: isFilled(item) ? null : whyEmpty(item, map) })),
    boards,
    scholarships,
    pages: pages.map((page) => ({ url: page.url, title: names.get(page.url) ?? page.title, via: page.via, modifiedOn: page.modifiedOn, print: fingerprint(page.lines, page.via === "lmx" || page.via === "law" ? new Set() : common) })),
    stats: { ...reader.stats, rules: rules.length },
  };
  archive.write("common.json", [...common]);
  archive.write("rows.json", rows);
  archive.write("result.json", result);
  return result;

  async function readBoards(): Promise<{ boards: FillResult["boards"]; rows: BoardRow[]; opened: { row: BoardRow; page: SavedPage | null }[]; unopened: ScholarshipNotice[] }> {
    const since = new Date(Date.parse(today) - BOARD_DAYS * DAY).toISOString().slice(0, 10);
    const kept = reuseDays > 0 ? archive.read("boards.json", walkedSchema) : null;
    const fresh = kept !== null && now().getTime() - Date.parse(kept.at) < BOARD_HOURS * 3_600_000;
    const walks = fresh
      ? kept.walks
      : await Promise.all((await findBoards(boardDeps, map.menu, map.hints)).map(async (board) => ({ board, walk: await walkFound(boardDeps, board, since, board.role === "notice" ? 4 : board.by === "mixed" ? MIXED_PAGES : BOARD_PAGES) })));
    if (!fresh && walks.length > 0) archive.write("boards.json", { at: now().toISOString(), walks });
    const found = walks.map(({ board }) => board);
    const scholarshipRows = walks.filter(({ board }) => board.role === "scholarship").flatMap(({ walk }) => walk.rows);
    const inner = (await innerScholarships(ask, scholarshipRows)).filter((row) => row.date <= today);
    const board = found.find(({ role }) => role === "scholarship");
    const opened = await Promise.all(inner.slice(0, NOTICES_TO_READ).map(async (row) => ({ row, page: await openNotice(row, board) })));
    return {
      boards: walks.map(({ board: { role, name, url, listUrl, by, drawn }, walk }) => ({ role, name, url, listUrl, by, drawn: drawn || walk.reader === "browser", rows: walk.rows.length, pages: walk.pages, oldest: walk.rows.map((row) => row.date).sort()[0] ?? null, stopped: walk.stopped })),
      rows: walks.flatMap(({ walk }) => walk.rows),
      opened,
      unopened: inner.slice(NOTICES_TO_READ).map((row) => ({ ...row, period: periodText([], row.title), images: [] })),
    };
  }

  async function openNotice(row: BoardRow, board: FoundBoard | undefined): Promise<SavedPage | null> {
    const page = row.url !== null ? await reader.read(row.url) : board ? await reader.follow(board.listUrl, row.title) : null;
    if (page) names.set(page.url, row.title);
    return page;
  }

  /**
   * 기간은 모든 쪽을 읽은 뒤에 본다. 쪽마다 걸린 배너를 빼야 하기 때문이다.
   * 전북대는 모든 쪽 위에 국가장학금 기간이 있어서, 공지 24개의 기간이 모두 그 날짜로 나왔다(2027-01-02).
   * 읽어 보니 학교 밖 장학금이면 null이다.
   */
  async function finishNotice(row: BoardRow, page: SavedPage | null, shared: ReadonlySet<string>): Promise<ScholarshipNotice | null> {
    if (!page) return { ...row, period: periodText([], row.title), images: [] };
    const body = bodyOf(page.lines, shared);
    const at = body.findIndex((line) => line.includes(row.title.slice(0, 20)));
    if (body.join("").length > 300 && !(await isOwnScholarship(ask, row.title, body.slice(Math.max(0, at))))) return null;
    const period = periodText(body, row.title);
    const images: string[] = [];
    if (period === null) {
      for (const url of page.images.slice(0, 4)) {
        const image = await net.bytes(url, MAX_IMAGE);
        if (image && /image\//i.test(image.type) && image.body.length > 20_000) images.push(archive.saveImage(url, image.body, image.type));
      }
    }
    return { title: row.title, date: row.date, url: page.url, period, images };
  }

  /** 아직 빈 칸을 공지에서 찾는다. 게시판에서 그 낱말로 찾을 수 있으면 찾아 본다 */
  async function pickFromBoards(): Promise<Map<string, readonly Candidate[]>> {
    const wanted = empty().filter((item) => !NOT_IN_NOTICES.has(item.id));
    const general = boards.find((board) => board.role === "notice");
    const searched = new Map<string, { text: string; url: string }[]>();
    if (general && !general.drawn) {
      const got = await net.get(general.url);
      await Promise.all(
        wanted.map(async (item) => {
          const url = searchUrls(got.html, got.url, item.words[0] ?? item.name)[0];
          if (url === undefined) return;
          const page = await net.get(url);
          searched.set(item.id, (page.status === 200 ? rowsOf(page.html, page.url) : []).flatMap((row) => (row.url ? [{ text: row.title, url: row.url }] : [])));
        }),
      );
    }
    const read = new Set(reader.pages().map((page) => page.url));
    const known = [...rows.flatMap((row) => (row.url ? [{ text: row.title, url: row.url }] : [])), ...reader.pages().flatMap((page) => page.links)];
    const common = noticeTitles(known, read, isOwn);
    const picks = await pickAll(wanted, async (item) => {
      const notices = [...new Map([...noticeTitles(searched.get(item.id) ?? [], read, isOwn), ...common].map((link) => [link.url, link])).values()].slice(0, 240);
      const asked = await pickFromNotices(ask, item, notices);
      return asked.length > 0 ? asked : pickNoticesByName(item, notices);
    });
    await reader.readAll(worthReading(picks.values(), 2, 0.1));
    return picks;
  }
}
