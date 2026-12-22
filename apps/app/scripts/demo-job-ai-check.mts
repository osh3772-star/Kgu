import { createHash } from "node:crypto";

import type { AiJobRecommendation } from "../../../packages/shared/src/jobs.ts";
import { createDemoStudentProfile } from "../src/content/demo-student.ts";
import { getDemoJobPostings } from "../src/content/job-catalog.ts";
import { buildCareerProfilePayload } from "../src/lib/jobs-client.ts";

/** AI에 보낸 것(데모 학생 + 예시 공고)의 지문. 예시 공고 날짜는 볼 때마다 바뀌므로 뺀다. */
export function demoAiInputHash(): string {
  const jobs = getDemoJobPostings(0).map(({ startsAt: _startsAt, endsAt: _endsAt, ...rest }) => rest);
  const input = JSON.stringify({ profile: buildCareerProfilePayload(createDemoStudentProfile()), jobs });
  return createHash("sha256").update(input).digest("hex").slice(0, 16);
}

/** 저장해 두면 틀린 말이 되는 날짜·남은 날(예시 공고 마감은 오늘을 기준으로 움직인다)과, 길어서 잘린 글 */
const BAD_TEXT = /\d{4}[-.]\s?\d{1,2}[-.]\s?\d{1,2}|\d{1,2}월\s*\d{1,2}일|D\s?-\s?\d+|\d+\s*일\s*(?:남|뒤|후|안에|이내)|…$/;

export function badDemoText(recommendation: AiJobRecommendation): string[] {
  const texts = [
    recommendation.overallSummary,
    recommendation.caution,
    ...recommendation.recommendations.flatMap((rec) => [rec.headlineReason, ...rec.strengths, ...rec.gaps, ...rec.prepTips]),
    ...recommendation.skillRoadmap.flatMap((step) => [step.item, step.why, step.action]),
  ];
  return texts.filter((text) => BAD_TEXT.test(text));
}
