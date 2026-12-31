import { findKguDepartment } from "@kgu/scholarship-data/departments";
import { canJudgeKosaf, judgeKosaf, type KosafStudent } from "@kgu/shared/kosaf-match";

import type { PublicScholarship } from "./live-data.ts";
import { effectiveBracket, type ManagerProfile } from "./manager-engine.ts";
import { todayKst } from "./month-grid.ts";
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

/** 지금 모집 중인 재단·기업 장학금 가운데 내 학년과 계열에 맞는 것. 마감이 빠른 순서 그대로다. 학년이나 계열을 모르면 고르지 않는다 */
export function myFoundations(items: readonly PublicScholarship[], profile: ManagerProfile, nowMs: number): PublicScholarship[] {
  const student = kosafStudentOf(profile, nowMs);
  const today = todayKst(nowMs);
  return canJudgeKosaf(student) ? items.filter((item) => item.end >= today && judgeKosaf(item, student).group === "mine") : [];
}
