/**
 * 데모 학생이 볼 장학금 "AI 쉽게 보기" 결과를 받아 파일로 남긴다. 데모를 볼 때는 AI를 부르지 않는다.
 *
 *   node scripts/demo-explain-ai.mts requests <보낼 내용.json>   운영 공고와 데모 학생으로 보낼 내용을 만든다
 *   (로그인한 브라우저에서 POST /api/explain 으로 하나씩 보내 받은 답을 { key: 응답 } 으로 모은다)
 *   node scripts/demo-explain-ai.mts save <보낼 내용.json> <답.json>  검사하고 src/content/demo-explain-ai.ts에 쓴다
 *
 * 보내는 것은 공개된 공고와 가상 학생의 조건 요약뿐이다. 이름·학번은 없다.
 * 사람이 검수해 앱이 판정한 공고만 받는다. 공공데이터 공고는 지역·소속 제한을 몰라 데모에 AI 설명을 두지 않는다.
 * 검사: 형식(zod)과, 공고에 없는 숫자를 지어냈는지(inventedParts). 하나라도 걸리면 그 공고는 넣지 않는다.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { aiExplanationSchema, parseStudentJevCheck, type ExplainRequest } from "../../../packages/shared/src/index.ts";
import { inventedParts } from "../../../packages/shared/src/notice-assist.ts";
import { createDemoStudentProfile } from "../src/content/demo-student.ts";
import { easyExplanationFor } from "../src/content/easy-explanations.ts";
import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import type { DemoExplainAi } from "../src/lib/demo-explain-ai.ts";
import { buildExplainRequestFromEvaluation } from "../src/lib/explain-client.ts";
import { parseLiveSchedules } from "../src/lib/live-data.ts";
import { analyze, mergeCatalogWithSchedules } from "../src/lib/manager-engine.ts";

const API = "https://kgu-api.team03click.workers.dev";
type Wanted = { readonly key: string; readonly request: ExplainRequest };

async function getJson(path: string): Promise<unknown> {
  const response = await fetch(`${API}${path}`, { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json();
}

async function makeRequests(): Promise<Wanted[]> {
  const profile = createDemoStudentProfile();
  const schedules = parseLiveSchedules(await getJson("/api/schedules"));
  if (!schedules) throw new Error("운영 공고를 읽지 못했습니다.");
  const evaluations = analyze(mergeCatalogWithSchedules(SCHOLARSHIP_CATALOG, schedules), profile, Date.now());
  // 미리 써 둔 설명이 있는 대표 장학금은 AI 칸이 없다
  return evaluations
    .filter((item) => easyExplanationFor(item.scholarship.id) === null)
    .map((item) => ({ key: `sch:${item.scholarship.id}`, request: buildExplainRequestFromEvaluation(item, true) }));
}

function save(requests: readonly Wanted[], answers: Readonly<Record<string, unknown>>): void {
  const generatedAt = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
  const kept: DemoExplainAi[] = [];
  for (const { key, request } of requests) {
    const raw = answers[key] as { model?: unknown; explanation?: unknown; jevCheck?: unknown } | undefined;
    const parsed = aiExplanationSchema.safeParse(raw?.explanation);
    if (!raw || !parsed.success || typeof raw.model !== "string") {
      console.log(`뺌(형식): ${key}`);
      continue;
    }
    const { summary, steps, caution } = parsed.data;
    const invented = inventedParts([summary, ...steps, caution ?? ""].join("\n"), JSON.stringify(request));
    if (invented.length > 0) {
      console.log(`뺌(공고에 없는 숫자 ${invented.join(", ")}): ${key}`);
      continue;
    }
    kept.push({ key, request, model: raw.model, generatedAt, explanation: parsed.data, jevCheck: parseStudentJevCheck(raw.jevCheck) });
  }
  const target = join(dirname(fileURLToPath(import.meta.url)), "../src/content/demo-explain-ai.ts");
  writeFileSync(
    target,
    [
      "// 이 파일은 scripts/demo-explain-ai.mts가 만든다. 손으로 고치지 말고 다시 받는다.",
      'import type { DemoExplainAi } from "../lib/demo-explain-ai.ts";',
      "",
      "/** 운영 AI(POST /api/explain)가 공개 공고와 가상 학생의 조건으로 쓴 실제 글. 고치지 않고 그대로 둔다 */",
      `export const DEMO_EXPLAIN_AI: readonly DemoExplainAi[] = ${JSON.stringify(kept, null, 2)};`,
      "",
    ].join("\n"),
    "utf8",
  );
  console.log(`${kept.length}/${requests.length}개를 저장했습니다.`);
}

const [mode, requestFile, answerFile] = process.argv.slice(2);
if (mode === "requests" && requestFile) {
  const requests = await makeRequests();
  writeFileSync(requestFile, JSON.stringify(requests, null, 2), "utf8");
  console.log(`${requests.length}개: ${requests.map((item) => item.key).join(" / ")}`);
} else if (mode === "save" && requestFile && answerFile) {
  save(
    JSON.parse(readFileSync(requestFile, "utf8")) as Wanted[],
    JSON.parse(readFileSync(answerFile, "utf8")) as Record<string, unknown>,
  );
} else {
  throw new Error("사용법: requests <파일> 또는 save <보낼 내용> <답>");
}
