import { createHash } from "node:crypto";

import { miraeJobkkiCertificates } from "./mirae-jobkki-certificates.ts";
import { miraeJobkkiLanguage } from "./mirae-jobkki-language.ts";
import { kguPlusPointRules, kguPlusScholarship, kguPlusType2Guide } from "./kgu-plus.ts";
import { nationalScholarshipType1 } from "./national.ts";
import { miraeJobkkiType1Guide } from "./mirae-jobkki-type1.ts";

/** `public.scholarship_rules`에 넣을 한 행(자동 컬럼 제외). */
export type ScholarshipRuleSeedRow = {
  id: string;
  school: string;
  program: string;
  title: string;
  body_md: string;
  conditions: Record<string, unknown>;
  source_url: string;
  verified_at: null;
};

const KGU = "경기대학교";

/** 같은 키는 늘 같은 UUID가 나오도록 SHA-1에서 v5 모양 UUID를 만든다. 시드를 여러 번 돌려도 행이 늘지 않는다. */
export function stableUuid(key: string): string {
  const hex = createHash("sha1").update(`kgu-scholarship-data:${key}`).digest("hex");
  const variant = ((Number.parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `${variant}${hex.slice(18, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

const DRAFT_LINE =
  "> 공식 공지 첨부를 사람이 옮긴 값입니다. 관리자 검수 전이며(`verified_at` 없음), 신청 전 원문을 꼭 확인하세요.";

function won(amount: number): string {
  return `${(amount / 10_000).toLocaleString("ko-KR")}만 원`;
}

export function buildSeedRows(): ScholarshipRuleSeedRow[] {
  const cert = miraeJobkkiCertificates;
  const certRow: ScholarshipRuleSeedRow = {
    id: stableUuid("mirae-jobkki/type1/certificate/2026-2"),
    school: KGU,
    program: "미래잡끼 장학금 유형Ⅰ",
    title: "2026-2 미래잡끼 유형Ⅰ 자격증 등급표",
    body_md: [
      `자격증 등급별 장학금: A ${won(cert.amount_krw.A)}, B ${won(cert.amount_krw.B)}, C ${won(cert.amount_krw.C)} (등록금 범위 내).`,
      `등급표 ${cert.entries.length}개 항목은 conditions.entries에 있습니다.`,
      DRAFT_LINE,
    ].join("\n\n"),
    conditions: {
      kind: "mirae_jobkki_type1_certificate",
      term: "2026-2",
      amount_krw: cert.amount_krw,
      source: cert.source,
      entries: cert.entries,
    },
    source_url: cert.source.url,
    verified_at: null,
  };

  const lang = miraeJobkkiLanguage;
  const langRows = lang.tables.map<ScholarshipRuleSeedRow>((table) => ({
    id: stableUuid(`mirae-jobkki/type1/language/2026-2/${table.cohort_label}`),
    school: KGU,
    program: "미래잡끼 장학금 유형Ⅰ",
    title: `2026-2 미래잡끼 유형Ⅰ 어학 등급표 (${table.cohort_label})`,
    body_md: [
      `어학 등급별 장학금: A ${won(lang.amount_krw.A)}, B ${won(lang.amount_krw.B)}, C ${won(lang.amount_krw.C)} (등록금 범위 내).`,
      `계열 그룹별 기준 점수는 conditions.groups에 있습니다(PDF ${table.page}쪽).`,
      DRAFT_LINE,
    ].join("\n\n"),
    conditions: {
      kind: "mirae_jobkki_type1_language",
      term: "2026-2",
      amount_krw: lang.amount_krw,
      source: lang.source,
      ...table,
    },
    source_url: lang.source.url,
    verified_at: null,
  }));

  const points = kguPlusPointRules;
  const pointsRow: ScholarshipRuleSeedRow = {
    id: stableUuid("kgu-plus/points/certificate-contest/2026-2"),
    school: KGU,
    program: "KGU+ 포인트",
    title: "2026-2 자격증·공모전 수상 KGU+ 포인트",
    body_md: [
      `자격증(유형Ⅰ 등급표 기준) A ${points.certificate_points.A}점, B ${points.certificate_points.B}점, C ${points.certificate_points.C}점. 공모전 수상은 상훈과 관계없이 ${points.contest_award_points}점.`,
      "어학 성적은 포인트 대상이 아닙니다.",
      DRAFT_LINE,
    ].join("\n\n"),
    conditions: { kind: "kgu_plus_points_certificate_contest", term: "2026-2", ...points },
    source_url: points.source.url,
    verified_at: null,
  };

  const type2 = kguPlusScholarship;
  const firstType2Source = type2.sources[0];
  if (firstType2Source === undefined) {
    throw new Error("유형Ⅱ 출처가 없습니다.");
  }
  const type2Row: ScholarshipRuleSeedRow = {
    id: stableUuid("mirae-jobkki/type2/2026-2"),
    school: KGU,
    program: "미래잡끼 장학금 유형Ⅱ",
    title: "2026-2 미래잡끼 유형Ⅱ (KGU+ 포인트) 등급",
    body_md: [
      type2.tiers.map((tier) => `${tier.grade} ${tier.min_points}점 이상 ${won(tier.amount_krw)}`).join(", ") + ".",
      "정규학기 7학기 이상 재학생만 신청할 수 있습니다.",
      DRAFT_LINE,
    ].join("\n\n"),
    conditions: { kind: "mirae_jobkki_type2", term: "2026-2", ...type2 },
    source_url: firstType2Source.url,
    verified_at: null,
  };

  const national = nationalScholarshipType1;
  const nationalRow: ScholarshipRuleSeedRow = {
    id: stableUuid("kosaf/national-scholarship/type1/2027-budget-draft"),
    school: "한국장학재단(전국 공통)",
    program: "국가장학금 I유형",
    title: "국가장학금 I유형 구간별 지원금액 (2027 정부예산안 기준)",
    body_md: [
      national.bands.map((band) => `${band.band}: ${band.raw_text}`).join("\n"),
      `${national.basis}.`,
      "> 확인 필요: 원본 페이지를 화면으로 직접 대조하지 못했습니다. 학생에게 보여 주기 전에 원문을 확인하세요.",
    ].join("\n\n"),
    conditions: { kind: "national_scholarship_type1_amounts", ...national },
    source_url: national.source.url,
    verified_at: null,
  };

  const guide = miraeJobkkiType1Guide;
  const guideRow: ScholarshipRuleSeedRow = {
    id: stableUuid(`mirae-jobkki/type1/guide/${guide.term}`),
    school: KGU,
    program: "미래잡끼 장학금 유형Ⅰ",
    title: `${guide.term} 미래잡끼 유형Ⅰ 신청 방법`,
    body_md: [
      guide.windows.map((window) => `- ${window.who}: ${window.starts_at} ~ ${window.ends_at}`).join("\n"),
      guide.steps.map((step, index) => `${index + 1}. ${step}`).join("\n"),
      guide.rules.map((rule) => `- ${rule}`).join("\n"),
      DRAFT_LINE,
    ].join("\n\n"),
    conditions: { kind: "mirae_jobkki_type1_guide", ...guide },
    source_url: guide.source.url,
    verified_at: null,
  };

  const guide2 = kguPlusType2Guide;
  const guide2Row: ScholarshipRuleSeedRow = {
    id: stableUuid(`mirae-jobkki/type2/guide/${guide2.term}`),
    school: KGU,
    program: "미래잡끼 장학금 유형Ⅱ",
    title: `${guide2.term} 미래잡끼 유형Ⅱ 신청 방법`,
    body_md: [
      guide2.windows.map((window) => `- ${window.who}: ${window.starts_at} ~ ${window.ends_at}`).join("\n"),
      guide2.steps.map((step, index) => `${index + 1}. ${step}`).join("\n"),
      guide2.rules.map((rule) => `- ${rule}`).join("\n"),
      DRAFT_LINE,
    ].join("\n\n"),
    conditions: { kind: "mirae_jobkki_type2_guide", ...guide2 },
    source_url: guide2.source.url,
    verified_at: null,
  };

  return [certRow, ...langRows, guideRow, pointsRow, type2Row, guide2Row, nationalRow];
}

function sqlText(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/** `supabase/seed.sql` 전체 내용. 테스트가 커밋된 파일과 같은지 확인한다. */
export function buildSeedSql(rows: readonly ScholarshipRuleSeedRow[] = buildSeedRows()): string {
  const values = rows
    .map((row) =>
      [
        "  (",
        `    ${sqlText(row.id)}::uuid,`,
        `    ${sqlText(row.school)},`,
        `    ${sqlText(row.program)},`,
        `    ${sqlText(row.title)},`,
        `    ${sqlText(row.body_md)},`,
        `    ${sqlText(JSON.stringify(row.conditions))}::jsonb,`,
        `    ${sqlText(row.source_url)},`,
        "    null",
        "  )",
      ].join("\n"),
    )
    .join(",\n");
  return [
    "-- 자동 생성 파일입니다. 직접 고치지 말고 packages/scholarship-data를 고친 뒤",
    "--   pnpm --filter @kgu/scholarship-data gen:seed",
    "-- 로 다시 만드세요. `supabase db reset` 때 마이그레이션 다음에 실행됩니다.",
    "--",
    "-- 공식 공지·첨부 PDF를 사람이 옮긴 장학금 기준입니다. 관리자 검수 전이라 verified_at은 비워 둡니다.",
    "-- id가 고정이라 여러 번 실행해도 행이 늘지 않고 내용만 갱신됩니다.",
    "",
    "insert into public.scholarship_rules",
    "  (id, school, program, title, body_md, conditions, source_url, verified_at)",
    "values",
    values,
    "on conflict (id) do update set",
    "  school = excluded.school,",
    "  program = excluded.program,",
    "  title = excluded.title,",
    "  body_md = excluded.body_md,",
    "  conditions = excluded.conditions,",
    "  source_url = excluded.source_url,",
    "  updated_at = now();",
    "",
  ].join("\n");
}
