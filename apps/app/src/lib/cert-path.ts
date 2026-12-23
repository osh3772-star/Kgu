import { findMajorGraduation } from "@kgu/scholarship-data/graduation";

import { gradCertCheck } from "./campus.ts";
import { graduationCertsOf } from "./cert-guide.ts";
import { findCertificate } from "./certificates.ts";
import type { ManagerProfile } from "./manager-engine.ts";
import {
  activeCerts,
  estimateType1,
  estimateType2,
  man,
  MIRAE_TYPE1_HREF,
  MIRAE_TYPE2_HREF,
  type1Check,
  type1Items,
  type1UsedNames,
  TYPE2_TIERS,
} from "./mirae-jobkki.ts";

/**
 * 내 자격증이 이어지는 길: 내 자격증·어학 → 미래잡끼 유형Ⅰ 장학금 → KGU+ 포인트 → 유형Ⅱ 장학금 → 졸업.
 * 장학금 목록·상세 창과 같은 계산(estimateType1·estimateType2)을 쓰고, 여기서 새로 판정하지 않는다.
 * 아직 이어지지 않은 칸은 비워 두지 않고 무엇을 하면 이어지는지 적는다.
 */
export type PathStep = {
  readonly key: "mine" | "type1" | "points" | "type2" | "graduation";
  readonly name: string;
  /** 처음 보는 사람도 알 말로 줄인 이름(첫 화면 예시) */
  readonly plain: string;
  readonly value: string;
  /** 값 아래 한 줄씩 적는 설명 */
  readonly notes: readonly string[];
  /** 내 정보로 이미 이어진 칸 */
  readonly on: boolean;
  readonly link: { readonly label: string; readonly href: string } | null;
};

/** 내 정보의 자격증·어학 칸과 KGU+ 포인트 칸 */
export const CERT_INPUT_HREF = "/info?tab=grades&field=certs";
export const POINT_INPUT_HREF = "/info?tab=grades&field=kguPoints";

export function certPath(profile: ManagerProfile): readonly PathStep[] {
  const type1 = estimateType1(profile);
  const scores = type1.langs.map((lang) => `${lang.label} ${lang.score}`);
  const mine = [...activeCerts(profile).map((name) => findCertificate(name)?.label ?? name), ...scores];
  return [
    {
      key: "mine",
      name: "내 자격증·어학",
      plain: "자격증",
      value: mine.length === 0 ? "아직 없어요" : mine.length > 3 ? `${mine.slice(0, 2).join(", ")} 외 ${mine.length - 2}개` : mine.join(", "),
      notes: mine.length === 0 ? ["아래에서 딴 것을 체크하거나 어학 점수를 넣으면 금액이 나와요"] : [],
      on: mine.length > 0,
      link: { label: "어학·다른 자격증 넣기", href: CERT_INPUT_HREF },
    },
    type1Step(profile, type1, mine.length > 0),
    pointStep(profile),
    type2Step(profile),
    graduationStep(profile),
  ];
}

function type1Step(profile: ManagerProfile, type1: ReturnType<typeof estimateType1>, typed: boolean): PathStep {
  const paid = type1Items(type1);
  const base = { key: "type1", name: "미래잡끼 유형 1 장학금", plain: "학교 장학금", link: { label: "받는 법 보기", href: MIRAE_TYPE1_HREF } } as const;
  const when = "신청은 보통 6월, 12월 첫째 주예요";
  if (paid.length === 0 && type1UsedNames(type1).length > 0) {
    return { ...base, value: "이미 받았어요", notes: ["새로 딴 자격증·어학으로 또 신청해요", when], on: true };
  }
  if (paid.length === 0) {
    return typed
      ? { ...base, value: "아직 금액이 안 나와요", notes: [type1Check(profile).text], on: false }
      : { ...base, value: "10~30만원", notes: ["학교 목록표에 있는 자격증마다 받아요", when], on: false };
  }
  const items = paid.length === 1 ? [] : paid.slice(0, 3).map((item) => `${item.name} ${man(item.amount)}`);
  return { ...base, value: `예상 ${man(type1.total)}`, notes: [...items, ...(paid.length > 3 ? [`외 ${paid.length - 3}개`] : []), when], on: true };
}

function pointStep(profile: ManagerProfile): PathStep {
  const { points, certPoints } = estimateType2(profile);
  const base = { key: "points", name: "KGU+ 포인트", plain: "KGU+ 포인트", on: certPoints > 0 || points !== null } as const;
  const fill = { label: "지금 포인트 넣기", href: POINT_INPUT_HREF };
  const only = "어학은 포인트가 없어요";
  if (certPoints > 0) {
    return points === null
      ? { ...base, value: `+${certPoints}점`, notes: ["같은 자격증으로 BARUN에서 따로 신청해요", only], link: fill }
      : { ...base, value: `${points}점 + ${certPoints}점`, notes: [`${certPoints}점은 BARUN에서 따로 신청해요`, `이미 받았다면 ${points}점에 들어 있어요`], link: null };
  }
  return points === null
    ? { ...base, value: "+10~30점", notes: ["같은 자격증으로 포인트도 신청해요", only], link: fill }
    : { ...base, value: `${points}점`, notes: ["자격증을 따면 10~30점이 더해져요"], link: null };
}

function type2Step(profile: ManagerProfile): PathStep {
  const { points, reached, received, payout, next, certPoints, withCerts } = estimateType2(profile);
  const base = { key: "type2", name: "미래잡끼 유형 2 장학금", plain: "포인트 장학금", link: { label: "모으는 법 보기", href: MIRAE_TYPE2_HREF } } as const;
  const semesters = Number(profile.semesters);
  const who = semesters >= 7 ? [] : ["7학기부터 신청해요"];
  /** 이미 받은 등급이 있으면 차액만 받는다 */
  const left = (amount: number): string => man(amount - (received?.amount ?? 0));
  if (points === null && next) {
    const [first, ...rest] = TYPE2_TIERS.filter((tier) => tier.minPoints > (received?.minPoints ?? 0));
    return {
      ...base,
      value: first ? `${first.minPoints}점부터 ${left(first.amount)}` : "",
      notes: [...(rest.length > 0 ? [`${rest.map((tier) => `${tier.minPoints}점은 ${left(tier.amount)}`).join(", ")}이에요`] : []), ...who],
      on: false,
    };
  }
  if (withCerts && points !== null) {
    return { ...base, value: `예상 ${left(withCerts.amount)}`, notes: [`${points + certPoints}점이면 ${withCerts.grade}등급이에요`, ...who], on: true };
  }
  if (payout > 0 && reached) {
    return { ...base, value: `예상 ${man(payout)}`, notes: [`${points}점으로 ${reached.grade}등급이에요`, ...who], on: true };
  }
  if (!next || points === null) return { ...base, value: "A등급까지 받았어요", notes: ["가장 높은 등급이에요"], on: true };
  return {
    ...base,
    value: `${next.tier.minPoints - points - certPoints}점 더 모으면 ${left(next.tier.amount)}`,
    notes: [`${next.tier.minPoints}점부터 ${next.tier.grade}등급이에요`, ...who],
    on: false,
  };
}

function graduationStep(profile: ManagerProfile): PathStep {
  const base = { key: "graduation", name: "졸업", plain: "졸업", link: { label: "졸업요건 보기", href: "#credits" } } as const;
  const areas = [
    gradCertCheck("language", profile)?.met ? "외국어" : "",
    gradCertCheck("kguPlus", profile)?.met ? "KGU+" : "",
  ].filter(Boolean);
  const used = graduationCertsOf(profile)[0];
  const filled = areas.length > 0 ? [`졸업인증제 ${areas.join("·")} 영역도 채웠어요`] : [];
  if (used) return { ...base, value: used.use, notes: [`${used.label}, 학과 졸업 기준에 있어요`, ...filled], on: true };
  const rule = findMajorGraduation(profile.major)?.assessmentCerts;
  const chance = rule ? [`${rule.names.slice(0, 2).join(", ")}${rule.names.length > 2 ? " 등" : ""}: ${rule.use}`] : [];
  if (areas.length > 0) {
    return { ...base, value: `졸업인증제 ${areas.length}영역`, notes: [`${areas.join("·")} 기준을 넘었어요`, ...chance], on: true };
  }
  return rule
    ? { ...base, value: rule.use, notes: [`${rule.names.slice(0, 2).join(", ")}${rule.names.length > 2 ? " 등" : ""} 자격증을 써요`], on: false }
    : { ...base, value: "졸업인증제 1영역", notes: ["KGU+ 140점을 모으거나 어학 기준을 넘으면 채워져요"], on: false };
}
