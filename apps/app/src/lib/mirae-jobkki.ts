import { kguPlusPointRules, kguPlusScholarship, kguPlusType2Guide } from "@kgu/scholarship-data/kgu-plus";
import {
  languageGradeNeeds,
  languageGroupsFor,
  languageTestInfo,
  matchLanguageScore,
  type LanguageGradeNeed,
  type LanguageMatch,
} from "@kgu/scholarship-data/language-match";
import { miraeJobkkiType1Guide } from "@kgu/scholarship-data/type1";

import { findCertificate, kindOf, type CertificateMatch } from "./certificates.ts";
import type { LangScore, ManagerProfile } from "./manager-engine.ts";

/** 미래잡끼 상세 창을 바로 여는 주소. 목록만 열면 이번 신청이 끝난 미래잡끼는 보이지 않는다 */
export const MIRAE_TYPE1_HREF = "/recommend?open=mj1";
export const MIRAE_TYPE2_HREF = "/recommend?open=mj2";

/** 만원 단위로. 300000 → "30만원" */
export function man(won: number): string {
  return `${(won / 10_000).toLocaleString("ko-KR")}만원`;
}

/**
 * 미래잡끼 유형Ⅰ 예상 금액. 목록표 칸 그대로 맞춰 보는 것이라 "예상"이고,
 * 실제 지급은 학교가 서류를 보고 정한다. 공지에 없는 규칙(학기당 개수 등)은 넣지 않는다.
 */

export const TYPE1_GUIDE = miraeJobkkiType1Guide;

/** 이번에 신청하면 받을 금액. 같은 자격증·시험은 한 번만 받고, 더 높은 등급이면 차액만 받는다(공지 38402) */
type Payout = {
  readonly pay: number;
  /** 유형Ⅰ로 이미 받은 것(내 정보의 type1Used) */
  readonly used: boolean;
};

export type CertEstimate = CertificateMatch &
  Payout & {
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
  readonly langs: readonly (LangEstimate & Payout)[];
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

/** 내 학번과 계열에서 등급마다 몇 점이 필요한지. 학번이나 계열을 모르거나 표에 없으면 빈 목록 */
export function languageNeeds(profile: ManagerProfile, test: string): readonly LanguageGradeNeed[] {
  return languageGradeNeeds(admissionYearOf(profile), groupIndexOf(profile), test);
}

/** 계산에 넣을 내 자격증·어학 점수. "자격증이 있어요"를 끄면 적어 둔 이름도 세지 않는다 */
export function activeCerts(profile: ManagerProfile): readonly string[] {
  return profile.hasCert ? profile.certs : [];
}
export function activeLangs(profile: ManagerProfile): readonly LangScore[] {
  return profile.hasLang ? profile.langScores : [];
}

/** 이미 받은 어학 성적을 적어 두는 이름 */
const langKey = (score: LangScore): string => `${score.test} ${score.score}`;
const langAmount = (lang: LangEstimate): number => (lang.result.status === "ok" ? lang.result.amount : 0);

type Payable = { readonly key: string; readonly kind: string; readonly amount: number };

/** 받을 금액을 정한다. 금액이 큰 것부터 세고, 같은 종류로 이미 받았거나 센 만큼은 뺀다 */
function settle(items: readonly Payable[], before: readonly Payable[]): Map<string, number> {
  const counted = new Map<string, number>();
  for (const item of before) counted.set(item.kind, Math.max(counted.get(item.kind) ?? 0, item.amount));
  const pay = new Map<string, number>();
  for (const item of [...items].sort((a, b) => b.amount - a.amount)) {
    const done = counted.get(item.kind) ?? 0;
    pay.set(item.key, Math.max(0, item.amount - done));
    counted.set(item.kind, Math.max(done, item.amount));
  }
  return pay;
}

/** 이미 받은 것(type1Used)을 금액으로 */
function usedPayables(profile: ManagerProfile): Payable[] {
  return profile.type1Used.flatMap((key) => {
    const cert = findCertificate(key);
    if (cert) return [{ key, kind: kindOf(cert.label), amount: cert.amount }];
    const [test = "", ...score] = key.split(" ");
    return [{ key, kind: test, amount: langAmount(estimateLanguage(profile, { test, score: score.join(" ") })) }];
  });
}

/** 내 정보의 자격증과 어학 성적으로 계산한다. 서류함에 올린 자격증은 올릴 때 내 정보에도 들어간다(manager-store) */
export function estimateType1(profile: ManagerProfile): Type1Estimate {
  const names = [...new Set(activeCerts(profile).map((name) => name.trim()).filter(Boolean))];
  const found: CertificateMatch[] = [];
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
    found.push(hit);
  }
  const scores = activeLangs(profile).map((score) => ({ ...estimateLanguage(profile, score), key: langKey(score) }));
  const pay = settle(
    [
      ...found.map((hit) => ({ key: hit.label, kind: kindOf(hit.label), amount: hit.amount })),
      ...scores.map((lang) => ({ key: lang.key, kind: lang.test, amount: langAmount(lang) })),
    ],
    usedPayables(profile),
  );
  const certs = found
    .map((hit) => ({
      ...hit,
      points: kguPlusPointRules.certificate_points[hit.grade],
      pay: pay.get(hit.label) ?? 0,
      used: profile.type1Used.includes(hit.label),
    }))
    .sort((a, b) => b.amount - a.amount);
  const langs = scores.map(({ key, ...lang }) => ({ ...lang, pay: pay.get(key) ?? 0, used: profile.type1Used.includes(key) }));
  const certTotal = certs.reduce((sum, cert) => sum + cert.pay, 0);
  const langTotal = langs.reduce((sum, lang) => sum + lang.pay, 0);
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

/** 이번에 신청할 것: 이름과 받을 금액. 이미 받은 것은 빠진다 */
export function type1Items(estimate: Type1Estimate): readonly { readonly name: string; readonly amount: number }[] {
  return [
    ...estimate.certs.map((cert) => ({ name: cert.label, amount: cert.pay })),
    ...estimate.langs.map((lang) => ({ name: `${lang.label} ${lang.score}`, amount: lang.pay })),
  ].filter((item) => item.amount > 0);
}

/** 이미 받은 것의 이름 */
export function type1UsedNames(estimate: Type1Estimate): readonly string[] {
  return [...estimate.certs.filter((cert) => cert.used).map((cert) => cert.label), ...estimate.langs.filter((lang) => lang.used).map((lang) => `${lang.label} ${lang.score}`)];
}

/**
 * 미래잡끼 유형Ⅰ을 "이미 받았어요"로 표시하거나 되돌린다. 전에 신청한 자격증·어학은 다시 신청할 수 없으므로
 * 지금 가진 것을 받은 것으로 적어 두고, 다음에는 새로 딴 것만 센다.
 */
export function withType1Received(profile: ManagerProfile, received: boolean): ManagerProfile {
  const estimate = estimateType1(profile);
  const mine = [
    ...estimate.certs.map((cert) => cert.label),
    ...activeLangs(profile).filter((score) => langAmount(estimateLanguage(profile, score)) > 0).map(langKey),
  ];
  if (received) {
    const added = mine.filter((key) => !profile.type1Used.includes(key));
    return { ...profile, type1Used: [...profile.type1Used, ...added], type1Latest: added };
  }
  // 지난 학기에 받은 것까지 지우면 다시 받을 수 있다고 잘못 알려 준다. 방금 적은 것만 지운다
  const undo = profile.type1Latest ?? mine;
  return { ...profile, type1Used: profile.type1Used.filter((key) => !undo.includes(key)), type1Latest: null };
}

export type Type1Check = { readonly tone: "pass" | "need" | "fail"; readonly text: string };

/**
 * 유형Ⅰ 자격(목록표 자격증이나 C등급 이상 어학)을 갖췄는지. 금액 계산과 같은 표를 본다.
 * 따로 판정하면 카드에는 "조건은 맞아요", 안에는 "목록표에 없는 이름 · 0원"이 뜬다.
 */
export function type1Check(profile: ManagerProfile): Type1Check {
  const estimate = estimateType1(profile);
  const { unlisted, langs } = estimate;
  const items = type1Items(estimate);
  if (items.length > 0) return { tone: "pass", text: items.map((item) => `${item.name} ${man(item.amount)}`).join(", ") };
  const used = type1UsedNames(estimate);
  if (used.length > 0) return { tone: "fail", text: `${used.join(", ")}: 이미 받았어요. 새로 따면 또 신청할 수 있어요` };
  // 있다고만 했거나 표를 고를 정보가 모자라면 아직 모르는 것이다
  if (profile.hasCert && profile.certs.length === 0) {
    return { tone: "need", text: "자격증 이름을 넣으면 등급과 금액이 나와요" };
  }
  if (profile.hasLang && profile.langScores.length === 0) {
    return { tone: "need", text: "어학 점수를 넣으면 등급과 금액이 나와요" };
  }
  const open = langs.find((lang) => lang.result.status !== "ok" && lang.result.status !== "below");
  if (open) return { tone: "need", text: `${open.label}: ${languageResultText(open.result)}` };
  const below = langs.find((lang) => lang.result.status === "below");
  if (below) return { tone: "fail", text: `${below.label} ${below.score}점은 C등급 기준에 못 미쳐요` };
  if (unlisted[0]) return { tone: "fail", text: `${unlisted[0]}: 미래잡끼 목록표에 없는 이름이에요` };
  return { tone: "fail", text: "목록표 자격증이나 공인 어학 성적을 따면 신청할 수 있어요" };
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

type GuideWindows = { readonly windows: readonly { readonly starts_at: string; readonly ends_at: string }[] };

/** 지금(nowMs) 기준 받는 법 안내의 신청 기간 상태 */
export function guideWindowState(guide: GuideWindows, nowMs: number): "before" | "open" | "closed" {
  const starts = guide.windows.map((window) => Date.parse(window.starts_at));
  const ends = guide.windows.map((window) => Date.parse(window.ends_at));
  if (guide.windows.some((_, index) => nowMs >= (starts[index] ?? 0) && nowMs <= (ends[index] ?? 0))) {
    return "open";
  }
  // 다음 기간이 남아 있으면(예: 4학년 기간과 1~3학년 기간 사이) 아직 전이다.
  return starts.some((start) => nowMs < start) ? "before" : "closed";
}

export function type1WindowState(nowMs: number): "before" | "open" | "closed" {
  return guideWindowState(TYPE1_GUIDE, nowMs);
}

export const KGU_PLUS_POINT_GUIDE = {
  period: kguPlusPointRules.application_period,
  how: kguPlusPointRules.notes.find((note) => note.startsWith("신청 방법")) ?? null,
  sourceUrl: kguPlusPointRules.source.url,
};

// ── 유형Ⅱ(KGU+ 포인트) ────────────────────────────────────────────────────

export const TYPE2_GUIDE = kguPlusType2Guide;
export const CONTEST_POINTS = kguPlusPointRules.contest_award_points;

type Grade = "A" | "B" | "C";
const RANK: Readonly<Record<Grade, number>> = { C: 1, B: 2, A: 3 };

export type Type2Tier = { readonly grade: Grade; readonly minPoints: number; readonly amount: number };

/** 낮은 등급부터 */
export const TYPE2_TIERS: readonly Type2Tier[] = [...kguPlusScholarship.tiers]
  .map((tier) => ({ grade: tier.grade, minPoints: tier.min_points, amount: tier.amount_krw }))
  .sort((a, b) => a.minPoints - b.minPoints);

export type Type2Estimate = {
  /** 포인트를 안 넣었으면 null */
  readonly points: number | null;
  /** 지금 포인트로 닿는 가장 높은 등급 */
  readonly reached: Type2Tier | null;
  readonly received: Type2Tier | null;
  /** 이번에 신청하면 받을 금액(차액 규칙 반영). 받을 게 없으면 0 */
  readonly payout: number;
  /** 다음에 노릴 등급과 남은 포인트. 이미 A면 null */
  readonly next: { readonly tier: Type2Tier; readonly need: number } | null;
  /** 내 자격증으로 신청할 수 있는 포인트(이미 신청했는지는 앱이 모른다). 어학은 포인트가 없다 */
  readonly certPoints: number;
  /** certPoints까지 받으면 새로 닿는 등급. 지금보다 높아지지 않으면 null */
  readonly withCerts: Type2Tier | null;
};

export function estimateType2(profile: ManagerProfile): Type2Estimate {
  const tierAt = (total: number): Type2Tier | null => [...TYPE2_TIERS].reverse().find((tier) => total >= tier.minPoints) ?? null;
  const points = /^\d+$/.test(profile.kguPoints) ? Number(profile.kguPoints) : null;
  const received = TYPE2_TIERS.find((tier) => tier.grade === profile.type2Received) ?? null;
  const reached = points === null ? null : tierAt(points);
  const receivedRank = received ? RANK[received.grade] : 0;
  const payout =
    reached && RANK[reached.grade] > receivedRank ? reached.amount - (received ? received.amount : 0) : 0;
  const floorRank = Math.max(receivedRank, reached ? RANK[reached.grade] : 0);
  const nextTier = TYPE2_TIERS.find((tier) => RANK[tier.grade] > floorRank) ?? null;
  const next = nextTier ? { tier: nextTier, need: Math.max(0, nextTier.minPoints - (points ?? 0)) } : null;
  const certPoints = estimateType1(profile).points;
  const better = points === null || certPoints === 0 ? null : tierAt(points + certPoints);
  const withCerts = better && RANK[better.grade] > floorRank ? better : null;
  return { points, reached, received, payout, next, certPoints, withCerts };
}
