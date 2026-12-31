import { findKguDepartment } from "@kgu/scholarship-data/departments";
import type { KosafStudent } from "@kgu/shared/kosaf-match";

import { effectiveBracket, type ManagerProfile } from "./manager-engine.ts";
import { isIncoming, secondMajorOf } from "./profile-rules.ts";

const numberOf = (text: string): number | null => (Number(text) > 0 ? Number(text) : null);

/** 한국장학재단 공공데이터의 대상 칸과 맞춰 볼 내 정보. 화면 안에서만 쓰고 어디로도 보내지 않는다 */
export function kosafStudentOf(profile: ManagerProfile, nowMs: number): KosafStudent {
  const second = secondMajorOf(profile);
  return {
    semesters: numberOf(profile.semesters),
    year: numberOf(profile.year),
    incoming: isIncoming(profile, nowMs),
    fields: [profile.field, findKguDepartment(second)?.field ?? ""].filter(Boolean),
    majors: [profile.major, second].filter(Boolean),
    region: profile.region,
    bracket: effectiveBracket(profile),
    traits: [
      ...(profile.basic || profile.nearPoor || profile.singleParent ? (["lowIncome"] as const) : []),
      ...(profile.disabled ? (["disabled"] as const) : []),
      ...(profile.veteran ? (["veteran"] as const) : []),
    ],
  };
}
