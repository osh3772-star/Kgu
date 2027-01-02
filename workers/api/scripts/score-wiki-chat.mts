/**
 * 챗봇 시험: docs/wiki/_questions.tsv의 질문을 진짜 AI로 물어 보고 점수를 낸다.
 *
 *   1. 배포하지 않고 서버의 열쇠로 돌린다(kv_namespaces와 triggers를 뺀 설정 사본을 쓴다):
 *      wrangler dev --remote --config <사본> --port 8791 --var ADMIN_API_TOKEN:<아무 글>
 *   2. ADMIN_API_TOKEN=<같은 글> node workers/api/scripts/score-wiki-chat.mts [묶음 번호]
 *
 * AI 업체의 분당 한도(Solar Mini 4.5, Tier 0은 100번)를 학생 기능과 나눠 쓴다. 그래서 1초에 하나씩만 묻는다.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { wikiChatReplySchema, type WikiChatReply } from "@kgu/shared";

const API = process.env["WIKI_CHAT_API"] ?? "http://127.0.0.1:8791";
const token = process.env["ADMIN_API_TOKEN"];
if (!token) throw new Error("ADMIN_API_TOKEN이 없어요.");

type Item = { readonly question: string; readonly want: string; readonly set: number };
const items: Item[] = [];
let set = 1;
for (const line of readFileSync(join(import.meta.dirname, "../../../docs/wiki/_questions.tsv"), "utf8").split(/\r?\n/)) {
  if (/^# .+ 묶음/.test(line)) set += 1;
  const [question, want] = line.startsWith("#") ? [] : line.split("\t");
  if (question && want) items.push({ question, want, set });
}
const only = Number(process.argv[2] ?? 0);

async function ask({ question }: Item): Promise<WikiChatReply> {
  const response = await fetch(`${API}/api/owner/chat`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ question }),
  });
  if (!response.ok) throw new Error(`${question}: HTTP ${response.status}`);
  return wikiChatReplySchema.parse(await response.json());
}

/** 맞음 · 글(답이 든 글을 보여 줌) · 틀림 */
function grade(want: string, reply: WikiChatReply): "맞음" | "글" | "틀림" {
  const said = reply.status === "answered";
  if (want === "-") return said ? "틀림" : "맞음";
  if (want === "!") return reply.status === "urgent" ? "맞음" : "틀림";
  if (want.startsWith("@")) return reply.screens.some(({ path }) => want.split(",").includes(path.replace("/", "@"))) ? "맞음" : "틀림";
  const right = reply.pieces.some(({ slug }) => want.split(",").includes(slug));
  return right ? (said ? "맞음" : "글") : "틀림";
}

const asked = items.filter((item) => only === 0 || item.set === only);
const results = await Promise.all(
  asked.map(async (item, index) => {
    await sleep(index * 1_000);
    const reply = await ask(item);
    return { ...item, reply, mark: grade(item.want, reply) };
  }),
);
for (const { question, want, reply, mark } of results) {
  // 점수는 어느 글로 답했는지만 본다. 답이 맞는지는 사람이 읽어야 안다
  console.log(`${mark}\t${question}\t${want}\t${reply.status}\t${reply.text.replace(/\n/g, " ")}`);
}
const kinds = [["답이 있는 질문", /\//], ["답이 없는 질문", /^-$/], ["앱 화면으로 보낼 질문", /^@/]] as const;
for (const [name, pattern] of kinds) {
  const group = results.filter(({ want }) => pattern.test(want));
  const count = (mark: string): number => group.filter((one) => one.mark === mark).length;
  console.error(`${name} ${group.length}개: 맞음 ${count("맞음")}, 글로 보여 줌 ${count("글")}, 틀림 ${count("틀림")}`);
}
