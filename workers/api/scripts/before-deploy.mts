import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** 운영에 올리기 직전에 본다(.github/workflows/deploy.yml). 하나라도 틀리면 아무것도 올리지 않는다 */
const root = join(import.meta.dirname, "../../..");
const problems: string[] = [];

// DB 구조가 바뀐 코드를 DB보다 먼저 올리면 서버가 없는 표를 찾는다
const newest = readdirSync(join(root, "supabase/migrations")).filter((name) => name.endsWith(".sql")).sort().at(-1);
const applied = readFileSync(join(root, "supabase/applied.txt"), "utf8").trim();
if (newest !== applied) problems.push(`운영 DB에 아직 적용하지 않은 변경이 있다: ${newest}. 먼저 DB에 적용하고 supabase/applied.txt를 그 이름으로 고쳐 합친다.`);

// 시험용 주소로 만든 웹을 올리면 학생이 아무것도 못 쓴다
const folder = join(root, "apps/app/dist-web/_expo");
const code = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".js")).map((name) => readFileSync(join(folder, name), "utf8")).join("\n");
if (/127\.0\.0\.1:\d+|sb_publishable_(e2e|test)/.test(code)) problems.push("웹이 시험용 주소로 만들어졌다.");
for (const address of ["https://kgu-api.team03click.workers.dev/api/kosaf", "https://uhzohngjekjalqamzodv.supabase.co"]) if (!code.includes(address)) problems.push(`웹에 운영 주소가 없다: ${address}`);

for (const problem of problems) console.error(`::error::${problem}`);
if (problems.length > 0) process.exit(1);
console.log("올려도 된다: DB는 최신이고, 웹은 운영 주소로 만들어졌다.");
