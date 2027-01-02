import { findMajorGraduation } from "@kgu/scholarship-data/graduation";
import { kguPlusPointRules } from "@kgu/scholarship-data/kgu-plus";

import { CERT_FIELDS, MAJOR_CERT_FIELDS } from "../content/cert-fields.jev.ts";
import { CERTIFICATE_NAMES, findCertificate, type CertificateMatch } from "./certificates.ts";
import type { ManagerProfile } from "./manager-engine.ts";
import { activeCerts } from "./mirae-jobkki.ts";
import { secondMajorOf } from "./profile-rules.ts";

/**
 * 전공과 가까운 자격증 안내: 따면 받는 미래잡끼 유형Ⅰ 금액, KGU+ 포인트, 학과 졸업요건에 쓰이는지.
 * 금액·포인트·졸업요건은 학교 공지 표 그대로이고, 어느 자격증이 전공과 가까운지만 Jev가 미리 나눠 둔 표(cert-fields.jev.ts)를 쓴다.
 */
export type GuideCert = CertificateMatch & {
  /** 같은 자격증으로 받는 KGU+ 포인트 */
  readonly points: number;
  /** 내 학과 졸업요건에 적힌 자격증이면 쓰임(예: 졸업논문 면제). 아니면 null */
  readonly graduation: string | null;
  /** 내 정보에 이미 넣은 자격증 */
  readonly owned: boolean;
  /** 내 전공과 가까운 분야. 누구나 많이 따는 것으로 채운 칸은 false */
  readonly near: boolean;
};

/** 전공과 상관없이 많이 따는 것. 목록표에 있고 응시 자격 제한이 없다 */
const FOR_ANYONE = ["한국사능력검정시험 1급", "한국사능력검정시험 2급", "컴퓨터활용능력 1급"];
/** 몇 해씩 준비하는 전문 자격. 장학금 때문에 따는 것이 아니라 뒤에 둔다 */
const PROFESSIONAL = /공인회계사|세무사|감정평가사|노무사|관세사|손해사정사|경영지도사|가맹거래사/;

const describe = (hit: CertificateMatch, profile: ManagerProfile, graduation: string | null, near: boolean): GuideCert => ({
  ...hit,
  points: kguPlusPointRules.certificate_points[hit.grade],
  graduation,
  owned: activeCerts(profile).some((mine) => findCertificate(mine)?.label === hit.label),
  near,
});

function toGuide(name: string, profile: ManagerProfile, graduation: string | null, near: boolean): GuideCert | null {
  const hit = findCertificate(name);
  // 목록표 글자가 오타로 보이는 칸(승강기가사 등)은 권하지 않는다
  return hit && !hit.needsCheck ? describe(hit, profile, graduation, near) : null;
}

/** 학과 졸업요건에 적힌 자격증과 그 쓰임. 복수전공 학과도 본다 */
function graduationUses(profile: ManagerProfile): Map<string, string> {
  const uses = new Map<string, string>();
  for (const major of [profile.major, secondMajorOf(profile)]) {
    const rule = major ? findMajorGraduation(major)?.assessmentCerts : undefined;
    for (const name of rule?.names ?? []) {
      const label = findCertificate(name)?.label;
      if (rule && label && !uses.has(label)) uses.set(label, rule.use);
    }
  }
  return uses;
}

/** 전공과 가까운 자격증. 졸업요건에 쓰이는 것, 받는 금액이 큰 것 순서이고, 관련 분야가 여럿이면 분야마다 번갈아 놓는다. 모르는 학과면 빈 목록 */
export function certificatesForMajor(profile: ManagerProfile): GuideCert[] {
  const uses = graduationUses(profile);
  const own = [profile.major, secondMajorOf(profile)].flatMap((major) => MAJOR_CERT_FIELDS[major.trim()] ?? []);
  // 데이터베이스는 컴퓨터 계열에서 배우는 과목이라 SQLD 같은 데이터 자격증도 같이 보여 준다
  const fields = own.includes("it") ? [...own, "data" as const] : own;
  const nearest = (name: string): number => Math.min(...(CERT_FIELDS[name] ?? []).map((field) => fields.indexOf(field)).filter((at) => at >= 0), 9);
  const labels = new Set([...uses.keys(), ...CERTIFICATE_NAMES.filter((label) => nearest(findCertificate(label)?.name ?? "") < 9)]);
  const certs = [...labels].flatMap((label) => toGuide(label, profile, uses.get(label) ?? null, true) ?? []);
  // 몇 번째로 나온 같은 등급·같은 분야인지. 첫 분야만 줄줄이 나오면 둘째 분야(컴퓨터공학의 SQLD 등)가 묻힌다
  const seen = new Map<string, number>();
  const turn = new Map(
    certs.map((cert) => {
      const key = `${cert.grade}${nearest(cert.name)}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
      return [cert.label, seen.get(key) ?? 0];
    }),
  );
  const order = (cert: GuideCert): number =>
    (cert.graduation ? 0 : 10_000) +
    (PROFESSIONAL.test(cert.name) ? 5_000 : 0) +
    "ABC".indexOf(cert.grade) * 1_000 +
    (cert.category === "외국자격/국제자격" ? 500 : 0) +
    (turn.get(cert.label) ?? 0) * 10 +
    nearest(cert.name);
  return certs.sort((a, b) => order(a) - order(b));
}

/** 처음에 보여 줄 몇 개. 전공과 가까운 것이 모자라면 누구나 많이 따는 것으로 채운다 */
export function pickCertificates(profile: ManagerProfile, limit: number): GuideCert[] {
  const near = certificatesForMajor(profile);
  const more = certificatesForAnyone(profile).filter((cert) => !near.some((item) => item.label === cert.label));
  return [...near, ...more].slice(0, limit);
}

/** 전공과 상관없이 딸 만한 자격증 */
export function certificatesForAnyone(profile: ManagerProfile): GuideCert[] {
  const uses = graduationUses(profile);
  return FOR_ANYONE.flatMap((name) => toGuide(name, profile, uses.get(name) ?? null, false) ?? []);
}

/** 이름을 대고 물은 자격증. 권하는 것이 아니라서 확인이 필요한 칸도 뺀 것 없이 보여 준다 */
export function certificatesNamed(found: readonly CertificateMatch[], profile: ManagerProfile): GuideCert[] {
  const uses = graduationUses(profile);
  return found.map((hit) => describe(hit, profile, uses.get(hit.label) ?? null, false));
}

/** 내 자격증 중 학과 졸업요건에 쓰이는 것. 예: 전산세무 1급 → 졸업논문 면제 */
export function graduationCertsOf(profile: ManagerProfile): readonly { readonly label: string; readonly use: string }[] {
  const uses = graduationUses(profile);
  return activeCerts(profile).flatMap((name) => {
    const label = findCertificate(name)?.label;
    const use = label ? uses.get(label) : undefined;
    return label && use ? [{ label, use }] : [];
  });
}
