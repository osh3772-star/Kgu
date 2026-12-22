import type { AiJobRecommendation, CareerProfile } from "@kgu/shared";

import { DEMO_JOB_AI } from "../content/demo-job-ai.ts";
import { createDemoStudentProfile } from "../content/demo-student.ts";
import { buildCareerProfilePayload } from "./jobs-client.ts";

/**
 * 데모 학생에게 보여 줄, 미리 받아 둔 인턴·취업 AI 결과.
 * 실제 공고에는 데모 학생이 찾는 IT 인턴이 없는 날이 많아 실시간 체험이 "공고 없음"으로 끝난다. 그래서 예시 공고로 한 번 받아 둔다.
 */
export type DemoJobAi = {
  readonly model: string;
  /** 받은 날(한국 시간, YYYY-MM-DD) */
  readonly generatedAt: string;
  /** 데모 학생·예시 공고가 바뀌었는데 다시 만들지 않은 것을 테스트가 찾는 값 */
  readonly inputHash: string;
  readonly recommendation: AiJobRecommendation;
};

const DEMO_CAREER = JSON.stringify(buildCareerProfilePayload(createDemoStudentProfile()));

/** 커리어 정보가 데모 학생 그대로인지. 공고 저장·일정 추가처럼 커리어와 상관없는 일을 해도 그대로다 */
export function isDemoCareer(profile: CareerProfile): boolean {
  return JSON.stringify(profile) === DEMO_CAREER;
}

/** 전공·직무·스펙을 하나라도 바꾸면 남의 결과가 되므로 null */
export function demoJobAiFor(profile: CareerProfile): DemoJobAi | null {
  return isDemoCareer(profile) ? DEMO_JOB_AI : null;
}
