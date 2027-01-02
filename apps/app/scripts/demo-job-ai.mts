/**
 * 데모 학생의 인턴·취업 AI 결과를 한 번 받아 파일로 남긴다. /jobs는 이 파일만 읽는다(데모를 볼 때 AI를 부르지 않는다).
 * 서버와 같은 코드(recommendJobsWithGemini: Solar가 쓰고 판정 AI가 검사)를 쓴다. 데모 학생이나 예시 공고를 바꾸면 다시 돌린다.
 *
 *   node scripts/demo-job-ai.mts --key-file <Upstage 키 파일>   (판정 AI 열쇠는 이 PC의 것을 쓴다)
 *
 * 키는 출력하지 않는다. 보내는 것은 가상 학생과 예시 공고뿐이다.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createFileMeter, readDecisionKey } from "../../../packages/collector/src/decision.ts";
import { DEFAULT_DECISION_MODEL } from "../../../packages/shared/src/decision.ts";
import { rankJobPostings } from "../../../packages/shared/src/job-matching.ts";
import { readGeminiConfig } from "../../../workers/api/src/gemini.ts";
import { recommendJobsWithGemini } from "../../../workers/api/src/job-ai.ts";
import { createDemoStudentProfile } from "../src/content/demo-student.ts";
import { getDemoJobPostings } from "../src/content/job-catalog.ts";
import { buildCareerProfilePayload } from "../src/lib/jobs-client.ts";
import { badDemoText, demoAiInputHash } from "./demo-job-ai-check.mts";

const TRIES = 3;

function readKey(flag: string, what: string): string {
  const at = process.argv.indexOf(flag);
  const raw = at > 0 ? readFileSync(process.argv[at + 1] ?? "", "utf8") : "";
  // 키만 적은 파일과 이름=키 형식(.env)을 모두 읽는다
  const line = raw.split(/\r?\n/).map((text) => text.trim()).find((text) => text !== "" && !text.startsWith("#")) ?? "";
  const key = line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
  if (!key) throw new Error(`${what} 키가 없습니다(${flag} <파일>).`);
  return key;
}

// 모델 설정은 workers/api/wrangler.jsonc와 같은 값이다.
const config = readGeminiConfig({
  AI_API_KEY: readKey("--key-file", "Upstage"),
  AI_MODEL_ID: "solar-mini-4-5",
  AI_FALLBACK_MODEL_ID: "none",
  AI_REASONING_EFFORT: "max",
});
const jev = { apiKey: readDecisionKey(), model: DEFAULT_DECISION_MODEL, meter: createFileMeter() };
if (!config) throw new Error("AI 설정을 읽지 못했습니다.");

const nowMs = Date.now();
const profile = buildCareerProfilePayload(createDemoStudentProfile());
// 서버(handleJobRecommend)와 같은 순서: 희망 유형·직무로 거르고 규칙 점수로 줄 세운다.
const candidates = rankJobPostings(
  getDemoJobPostings(nowMs).filter(
    (job) =>
      profile.employmentTypes.includes(job.employmentType) &&
      job.jobCategories.some((category) => profile.targetRoles.includes(category)),
  ),
  profile,
  new Date(nowMs).toISOString(),
).filter((entry) => entry.phase !== "closed");
console.log(`후보 ${candidates.length}건: ${candidates.map((entry) => `${entry.job.title}(${entry.score}점)`).join(", ")}`);

for (let attempt = 1; attempt <= TRIES; attempt += 1) {
  const startedAt = Date.now();
  const outcome = await recommendJobsWithGemini(profile, candidates, config, fetch, jev);
  const seconds = Math.round((Date.now() - startedAt) / 100) / 10;
  if (outcome.status === "failed") {
    console.log(`${attempt}번째: ${seconds}초, 실패(${outcome.reason})`);
    continue;
  }
  const problems = [
    ...(outcome.quality?.reviewed ? [] : ["판정 AI가 검사하지 못함"]),
    ...(outcome.quality?.replacedByFacts ? ["AI 글 대신 코드 문장이 들어감"] : []),
    ...(outcome.recommendation.recommendations.length === candidates.length ? [] : ["빠진 공고가 있음"]),
    ...badDemoText(outcome.recommendation).map((text) => `날짜가 있거나 잘린 글: ${text}`),
  ];
  console.log(`${attempt}번째: ${seconds}초, 다시 쓴 추천 ${outcome.quality?.rewritten ?? 0}건${problems.length > 0 ? `, 버림(${problems.join(" / ")})` : ", 통과"}`);
  if (problems.length > 0) continue;

  const generatedAt = new Date(nowMs + 9 * 3_600_000).toISOString().slice(0, 10);
  const saved = { model: outcome.model, generatedAt, inputHash: demoAiInputHash(), recommendation: outcome.recommendation };
  const target = join(dirname(fileURLToPath(import.meta.url)), "../src/content/demo-job-ai.ts");
  writeFileSync(
    target,
    [
      "// 이 파일은 scripts/demo-job-ai.mts가 만든다. 손으로 고치지 말고 스크립트를 다시 돌린다.",
      'import type { DemoJobAi } from "../lib/demo-job-ai.ts";',
      "",
      `/** ${outcome.model}가 쓰고 ${jev.model}가 검사한 결과(${generatedAt}). 가상 학생과 예시 공고만 보냈다 */`,
      `export const DEMO_JOB_AI: DemoJobAi = ${JSON.stringify(saved, null, 2)};`,
      "",
    ].join("\n"),
    "utf8",
  );
  console.log("src/content/demo-job-ai.ts에 저장했습니다.");
  process.exit(0);
}
throw new Error(`${TRIES}번 모두 쓸 수 없는 결과였습니다. 파일은 바꾸지 않았습니다.`);
