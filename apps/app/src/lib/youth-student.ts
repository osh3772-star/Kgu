import { findKguDepartment } from "@kgu/scholarship-data/departments";
import { YOUTH_CODES, type YouthStudentCodes } from "@kgu/shared";

import type { ManagerProfile } from "./manager-engine.ts";
import { isIncoming, secondMajorOf } from "./profile-rules.ts";

const { school, job, major } = YOUTH_CODES;
const MAJORS: Readonly<Record<string, readonly string[]>> = {
  "이공·자연": [major.science, major.engineering],
  "인문·사회": [major.humanities, major.social, major.business],
  예체능: [major.arts],
  교육: [major.humanities, major.social],
};

/** 내 정보를 온통청년의 요건 코드로 옮긴다. 정책을 고를 때 화면 안에서만 쓴다 */
export function youthCodesOf(profile: ManagerProfile, nowMs: number): YouthStudentCodes {
  const leaving = profile.status === "졸업예정" || Number(profile.year) >= 4;
  return {
    schools: [school.college, ...(leaving ? [school.graduating] : []), ...(isIncoming(profile, nowMs) ? [school.highGraduating, school.highGraduate] : [])],
    // 아르바이트는 재직자가 아니라 단기근로자다. 창업은 재학생도 준비할 수 있어 남긴다
    jobs: [job.jobless, job.founder, ...(profile.partTime === "yes" ? [job.shortTerm, job.daily] : [])],
    majors: [profile.field, findKguDepartment(secondMajorOf(profile))?.field ?? ""].flatMap((field) => MAJORS[field] ?? []),
  };
}
