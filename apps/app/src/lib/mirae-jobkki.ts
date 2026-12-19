import { kguPlusPointRules } from "@kgu/scholarship-data/kgu-plus";
import {
  languageGroupsFor,
  languageTestInfo,
  matchLanguageScore,
  type LanguageMatch,
} from "@kgu/scholarship-data/language-match";
import { miraeJobkkiType1Guide } from "@kgu/scholarship-data/type1";

import { findCertificate, type CertificateMatch } from "./certificates.ts";
import type { LangScore, ManagerProfile } from "./manager-engine.ts";

/**
 * 미래잡끼 유형Ⅰ 예상 금액. 목록표 칸 그대로 맞춰 보는 것이라 "예상"이고,
 * 실제 지급은 학교가 서류를 보고 정한다. 공지에 없는 규칙(학기당 개수 등)은 넣지 않는다.
 */

export const TYPE1_GUIDE = miraeJobkkiType1Guide;

export type CertEstimate = CertificateMatch & {
  /** 같은 자격증으로 받는 KGU+ 포인트(인재개발처 공지 38382) */
  readonly points: number;
};

export type LangEstimate = {
  readonly test: string;
  readonly label: string;
  readonly score: string;
  readonly result: LanguageMatch;
};

export type Type1Estimate = {
  readonly certs: readonly CertEstimate[];
  /** 목록표에서 찾지 못한 자격증 이름 */
  readonly unlisted: readonly string[];
  readonly langs: readonly LangEstimate[];
  readonly certTotal: number;
  readonly langTotal: number;
  readonly total: number;
  readonly points: number;
};

function admissionYearOf(profile: ManagerProfile): number | null {
  return /^\d{4}$/.test(profile.admissionYear) ? Number(profile.admissionYear) : null;
}

function groupIndexOf(profile: ManagerProfile): number | null {
  return profile.langGroup ? Number(profile.langGroup) - 1 : null;
}

export function langGroupOptions(admissionYear: string): readonly string[] | null {
  return /^\d{4}$/.test(admissionYear) ? languageGroupsFor(Number(admissionYear)) : null;
}

export function estimateLanguage(profile: ManagerProfile, score: LangScore): LangEstimate {
  return {
    test: score.test,
    label: languageTestInfo(score.test)?.label ?? score.test,
    score: score.score,
    result: matchLanguageScore(admissionYearOf(profile), groupIndexOf(profile), score.test, score.score),
  };
}

/** 기본정보의 자격증과 서류함 자격증을 합쳐(이름 중복 제거) 계산한다. */
export function estimateType1(
  profile: ManagerProfile,
  vaultCertNames: readonly string[] = [],
): Type1Estimate {
  const names = [...new Set([...profile.certs, ...vaultCertNames].map((name) => name.trim()).filter(Boolean))];
  const certs: CertEstimate[] = [];
  const unlisted: string[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const hit = findCertificate(name);
    if (!hit) {
      unlisted.push(name);
      continue;
    }
    if (seen.has(hit.name)) continue;
    seen.add(hit.name);
    certs.push({ ...hit, points: kguPlusPointRules.certificate_points[hit.grade] });
  }
  certs.sort((a, b) => b.amount - a.amount);
  const langs = profile.langScores.map((score) => estimateLanguage(profile, score));
  const certTotal = certs.reduce((sum, cert) => sum + cert.amount, 0);
  const langTotal = langs.reduce(
    (sum, lang) => sum + (lang.result.status === "ok" ? lang.result.amount : 0),
    0,
  );
  return {
    certs,
    unlisted,
    langs,
    certTotal,
    langTotal,
    total: certTotal + langTotal,
    points: certs.reduce((sum, cert) => sum + cert.points, 0),
  };
}

/** 어학 결과를 한 줄 글로 */
export function languageResultText(result: LanguageMatch): string {
  switch (result.status) {
    case "ok":
      return `${result.cohortLabel} 표 ${result.grade}등급(기준 ${result.cell}) · ${result.amount / 10_000}만원${
        result.needsCheck ? " (표 원문 확인 필요)" : ""
      }`;
    case "below":
      return `${result.cohortLabel} 표의 C등급 기준에 못 미쳐요`;
    case "no_table":
      return "입학년도를 넣어 주세요(2026학번 이후 표는 아직 없어요)";
    case "no_group":
      return "어학 계열 그룹을 골라 주세요";
    case "manual":
      return "이 시험은 표가 복잡해서 원문 표로 확인해 주세요";
    case "invalid":
      return "점수를 숫자나 레벨로 적어 주세요";
  }
}

/** 지금(nowMs) 기준 신청 기간 상태 */
export function type1WindowState(nowMs: number): "before" | "open" | "closed" {
  const starts = TYPE1_GUIDE.windows.map((window) => Date.parse(window.starts_at));
  const ends = TYPE1_GUIDE.windows.map((window) => Date.parse(window.ends_at));
  if (TYPE1_GUIDE.windows.some((_, index) => nowMs >= (starts[index] ?? 0) && nowMs <= (ends[index] ?? 0))) {
    return "open";
  }
  // 다음 기간이 남아 있으면(예: 4학년 기간과 1~3학년 기간 사이) 아직 전이다.
  return starts.some((start) => nowMs < start) ? "before" : "closed";
}

export const KGU_PLUS_POINT_GUIDE = {
  period: kguPlusPointRules.application_period,
  how: kguPlusPointRules.notes.find((note) => note.startsWith("신청 방법")) ?? null,
  sourceUrl: kguPlusPointRules.source.url,
};
