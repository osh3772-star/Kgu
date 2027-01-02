import { defaultArchiveRoot, openArchive } from "./archive.ts";
import { launchBrowser, type Browser } from "./browser.ts";
import { fillResultSchema, fillSchool, mapOf, type FillDeps, type FillResult } from "./fill.ts";
import { createDecision, createFileMeter, readDecisionKey } from "./decision.ts";
import { createNet } from "./net.ts";
import { findSchool, TRIAL_SCHOOLS, type School } from "./schools.ts";

const HELP = `쓰는 법
  pnpm collect map 광운대학교            지도 만들기
  pnpm collect fill 광운대학교 충북대    처음 채우기. 여러 학교를 나란히 돌린다
  pnpm collect fill --trial              시험 학교 12곳 모두
  pnpm collect status [학교]             찬 칸, 빈 까닭, 게시판

덧붙이는 말
  --fresh       보관함에 있어도 다시 읽는다(보통은 7일 안에 읽은 것을 다시 쓴다)
  --no-browser  크롬을 쓰지 않는다
  --ai=50000    판정 AI(Gemini Decision 2)를 이 토큰 수까지만 쓴다. 적지 않으면 AI를 부르지 않는다
                이 PC에서는 얼마를 적어도 하루 100만 토큰을 넘지 않는다
`;

const args = process.argv.slice(2);
const flags = new Set(args.filter((arg) => arg.startsWith("--")));
const [command = "", ...names] = args.filter((arg) => !arg.startsWith("--"));

function schoolsFrom(list: readonly string[]): School[] {
  if (flags.has("--trial")) return [...TRIAL_SCHOOLS];
  return list.map((name) => {
    const school = findSchool(name);
    if (!school) throw new Error(`모르는 학교: ${name}. 아는 학교: ${TRIAL_SCHOOLS.map((one) => one.name).join(", ")}`);
    return school;
  });
}

const filled = (result: FillResult): number => result.items.filter((item) => item.filled).length;

function show(result: FillResult, long: boolean): void {
  const withPeriod = result.scholarships.filter((notice) => notice.period !== null).length;
  console.log(`\n${result.school}  찬 칸 ${filled(result)}/52 · 원문 ${result.pages.length}쪽 · 교내장학금 신청 글 ${result.scholarships.length}개(기간이 글자로 있는 것 ${withPeriod}) · ${result.seconds}초`);
  for (const board of result.boards) console.log(`  ${board.role === "scholarship" ? "장학" : "공지"} 게시판: ${board.name} · 글 ${board.rows}개(${board.pages}쪽, ${board.oldest ?? "-"}까지, ${board.stopped}) ${board.listUrl}`);
  const byReason = new Map<string, string[]>();
  for (const item of result.items) if (!item.filled) byReason.set(item.why ?? "", [...(byReason.get(item.why ?? "") ?? []), item.name]);
  for (const [why, items] of byReason) console.log(`  빈칸(${why}): ${items.join(", ")}`);
  if (!long) return;
  for (const item of result.items) if (item.filled) console.log(`  ${item.name}: ${item.sources.filter((hit) => hit.p >= 0.6).map((hit) => `${hit.title} ${hit.p.toFixed(2)} ${hit.url}`).join("\n      ")}`);
  for (const notice of result.scholarships) console.log(`  [${notice.date}] ${notice.title} → ${notice.period ?? (notice.images.length > 0 ? `그림 ${notice.images.length}장` : "기간 못 찾음")}`);
}

async function withTools(run: (deps: Omit<FillDeps, "archive">) => Promise<void>): Promise<void> {
  const net = createNet();
  const limit = Number(args.find((arg) => arg.startsWith("--ai="))?.slice(5) ?? 0);
  if (!Number.isFinite(limit) || limit < 0) throw new Error("--ai= 뒤에는 쓸 토큰 수를 적어 주세요. 예: --ai=50000");
  const meter = createFileMeter();
  const ai = createDecision(limit > 0 ? readDecisionKey() : null, limit, { meter });
  let browser: Browser | null = null;
  if (!flags.has("--no-browser")) browser = await launchBrowser(net);
  try {
    await run({ net, browser, ask: ai.ask, now: () => new Date(), log: (line) => console.log(line), reuseDays: flags.has("--fresh") ? 0 : 7 });
    console.log(`\n연 쪽 ${net.stats.asked} · 막아서 안 연 쪽 ${net.stats.blocked} · 안 열린 쪽 ${net.stats.failed} · 판정 AI ${ai.stats.calls}번, ${ai.stats.tokens}토큰(실패 ${ai.stats.failed}) · 이 PC에서 오늘 쓴 것 ${meter.used()}토큰`);
    if (ai.stats.off !== null) console.log(`판정 AI를 부르지 않거나 멈췄습니다. 나머지는 코드로 쟀습니다: ${ai.stats.off}`);
  } finally {
    await browser?.close();
  }
}

async function main(): Promise<void> {
  if (command === "map") {
    await withTools(async (deps) => {
      for (const school of schoolsFrom(names)) {
        const map = await mapOf(school, { ...deps, archive: openArchive(school.name) });
        console.log(`\n${map.school}  메뉴 ${map.menu.length} · 규정집 ${map.lmx ?? "없음"}`);
        for (const site of map.sites) console.log(`  ${site.label}: ${site.access}${site.reader === "browser" ? "(브라우저)" : ""} 메뉴 ${site.links} ${site.url}${site.why ? ` ${site.why}` : ""}`);
      }
    });
  } else if (command === "fill") {
    const schools = schoolsFrom(names);
    if (schools.length === 0) throw new Error("학교 이름을 적어 주세요.");
    await withTools(async (deps) => {
      const results = await Promise.allSettled(schools.map((school) => fillSchool(school, { ...deps, archive: openArchive(school.name) })));
      results.forEach((result, at) => {
        if (result.status === "fulfilled") show(result.value, false);
        else console.log(`\n${schools[at]?.name}  실패: ${String(result.reason)}`);
      });
      const done = results.flatMap((result) => (result.status === "fulfilled" ? [filled(result.value)] : []));
      if (done.length > 1) console.log(`\n평균 ${(done.reduce((sum, one) => sum + one, 0) / done.length).toFixed(1)}칸`);
    });
  } else if (command === "status") {
    for (const school of names.length > 0 ? schoolsFrom(names) : TRIAL_SCHOOLS) {
      const result = openArchive(school.name).read("result.json", fillResultSchema);
      if (result) show(result, names.length > 0);
      else console.log(`\n${school.name}  아직 안 채움`);
    }
    console.log(`\n보관함: ${defaultArchiveRoot()}`);
  } else console.log(HELP);
}

await main().catch((error: unknown) => {
  console.error((error as Error).message);
  process.exitCode = 1;
});
