import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

/** 운영에 올린 뒤 학생이 받는 것이 방금 올린 것인지 본다(.github/workflows/deploy.yml). 아니면 작업이 실패로 끝나 메일이 온다 */
const web = join(import.meta.dirname, "../../../apps/app/dist-web");
const SITES = ["https://kgu-calendar.pages.dev", "https://team03-app.team03click.workers.dev"];
/** 새 파일이 전 세계로 퍼지는 데 1분쯤 걸린다 */
const PATIENCE_MS = 4 * 60_000;
const sha = (bytes: Uint8Array | string): string => createHash("sha256").update(bytes).digest("hex");

const scripts = [...new Set(readFileSync(join(web, "index.html"), "utf8").match(/\/_expo\/static\/js\/web\/[\w.-]+\.js/g) ?? [])];
if (scripts.length === 0) throw new Error("첫 화면의 코드 주소를 못 찾았다");

/** 틀린 것을 말로 돌려준다. 다 맞으면 빈 목록 */
async function wrong(): Promise<string[]> {
  const ask = (url: string): Promise<Response | null> => fetch(url, { signal: AbortSignal.timeout(20_000), headers: { "cache-control": "no-cache" } }).catch(() => null);
  const health = await ask("https://kgu-api.team03click.workers.dev/health");
  const found = health?.ok ? [] : [`서버가 답하지 않는다(${health?.status ?? "연결 안 됨"})`];
  for (const site of SITES) {
    const home = await ask(site);
    const html = home?.ok ? await home.text() : "";
    if (!scripts.every((path) => html.includes(path))) found.push(`${site}의 첫 화면이 아직 옛것이다(${home?.status ?? "연결 안 됨"})`);
    for (const path of scripts) {
      const file = await ask(site + path);
      if (!file?.ok || sha(new Uint8Array(await file.arrayBuffer())) !== sha(readFileSync(join(web, path)))) found.push(`${site}${path}가 올린 것과 다르다(${file?.status ?? "연결 안 됨"})`);
    }
  }
  return found;
}

const until = Date.now() + PATIENCE_MS;
let problems = await wrong();
while (problems.length > 0 && Date.now() < until) {
  await sleep(10_000);
  problems = await wrong();
}
for (const problem of problems) console.error(`::error::${problem}`);
if (problems.length > 0) process.exit(1);
console.log(`서버가 답하고, 두 주소 모두 방금 올린 웹을 준다(코드 ${scripts.length}개 확인).`);
