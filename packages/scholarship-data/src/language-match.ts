import { findLanguageTable } from "./mirae-jobkki-language.ts";
import type { LanguageTable, LanguageTestKey, LetterGrade } from "./schema.ts";

/**
 * 어학 점수를 미래잡끼 유형Ⅰ 어학 지급 목록표에 맞춰 등급을 찾는다.
 * 표 칸 글자를 그대로 기준으로 쓰고, 해석할 수 없는 칸은 등급을 정하지 않는다(추측 금지).
 */

type ScoreKind = "number" | "level" | "grade" | "tsc";

export type LanguageTestInfo = {
  readonly key: LanguageTestKey;
  readonly label: string;
  readonly kind: ScoreKind | "manual";
  readonly placeholder: string;
};

/** 점수 입력을 받는 시험. manual은 표가 복잡해 원문 확인으로 안내한다. */
export const LANGUAGE_TESTS: readonly LanguageTestInfo[] = [
  { key: "toeic", label: "TOEIC", kind: "number", placeholder: "예: 850" },
  { key: "teps", label: "TEPS", kind: "number", placeholder: "예: 760" },
  { key: "new_teps", label: "NEW TEPS", kind: "number", placeholder: "예: 426" },
  { key: "toefl_ibt", label: "TOEFL iBT", kind: "number", placeholder: "예: 100" },
  { key: "toeic_speaking_after_2022_06_04", label: "TOEIC Speaking (2022.6.4. 이후)", kind: "level", placeholder: "예: IH" },
  { key: "toeic_speaking_before_2022_06_04", label: "TOEIC Speaking (2022.6.4. 이전)", kind: "number", placeholder: "예: 170" },
  { key: "opic", label: "OPIc", kind: "level", placeholder: "예: IM3" },
  { key: "jpt", label: "JPT", kind: "number", placeholder: "예: 850" },
  { key: "hsk", label: "HSK", kind: "grade", placeholder: "급수, 예: 5" },
  { key: "tsc", label: "TSC", kind: "tsc", placeholder: "레벨, 예: 6" },
  { key: "jlpt", label: "JLPT", kind: "manual", placeholder: "예: N1 150" },
  { key: "delf", label: "DELF", kind: "manual", placeholder: "예: B2" },
  { key: "torfl", label: "TORFL", kind: "manual", placeholder: "예: 1급" },
  { key: "zd_goethe", label: "ZD/Goethe-Zertifikat", kind: "manual", placeholder: "예: B1 280" },
  { key: "test_daf", label: "Test-DaF", kind: "manual", placeholder: "예: 등급3" },
  { key: "hanja", label: "한자(국가공인)", kind: "manual", placeholder: "예: 1급" },
];

export function languageTestInfo(key: string): LanguageTestInfo | undefined {
  return LANGUAGE_TESTS.find((test) => test.key === key);
}

/** OPIc·TOEIC Speaking 레벨 순서(낮음 → 높음) */
const LEVELS = ["NL", "NM", "NH", "IL", "IM1", "IM2", "IM3", "IH", "AL", "AM", "AH"] as const;

function levelRank(value: string): number {
  return LEVELS.indexOf(value.trim().toUpperCase() as (typeof LEVELS)[number]);
}

/** 학생 입력을 비교용 숫자로. 못 읽으면 null */
function parseInput(kind: ScoreKind, raw: string): number | null {
  const value = raw.trim();
  if (kind === "level") {
    const rank = levelRank(value);
    return rank >= 0 ? rank : null;
  }
  const digits = value.replace(/[^0-9.]/g, "");
  if (!/^\d+(\.\d+)?$/.test(digits)) return null;
  const number = Number(digits);
  return Number.isFinite(number) ? number : null;
}

/** 표 칸을 기준 숫자로. 해석할 수 없으면 null(그 등급은 판정하지 않음) */
function parseCell(kind: ScoreKind, cell: string): number | null {
  const value = cell.trim();
  if (kind === "number") return /^\d+$/.test(value) ? Number(value) : null;
  if (kind === "level") {
    const rank = levelRank(value);
    return rank >= 0 ? rank : null;
  }
  if (kind === "grade") {
    const match = value.match(/^(\d+)급$/);
    return match ? Number(match[1]) : null;
  }
  const match = value.match(/^Lv\.(\d+)~\d+$/);
  return match ? Number(match[1]) : null;
}

export type LanguageMatch =
  | {
      readonly status: "ok";
      readonly grade: LetterGrade;
      readonly amount: number;
      /** 기준이 된 표 칸 글자 */
      readonly cell: string;
      readonly cohortLabel: string;
      /** 표에 확인 필요 표시가 있는 줄 */
      readonly needsCheck: boolean;
    }
  | { readonly status: "below"; readonly cohortLabel: string }
  | { readonly status: "no_table" }
  | { readonly status: "no_group" }
  | { readonly status: "manual" }
  | { readonly status: "invalid" };

/** 입학년도에 맞는 표의 계열 그룹 3개 이름(표 칸 그대로) */
export function languageGroupsFor(admissionYear: number): readonly string[] | null {
  const table = findLanguageTable(admissionYear);
  return table ? table.groups.map((group) => group.departments.join(", ")) : null;
}

export type LanguageGradeNeed = { readonly grade: LetterGrade; readonly amount: number; /** 표 칸 글자 그대로 */ readonly cell: string; readonly needsCheck: boolean };

/** 그 학번과 계열에서, 이 시험으로 등급마다 몇 점이 필요한지. 표에 없는 시험이면 빈 목록 */
export function languageGradeNeeds(admissionYear: number | null, groupIndex: number | null, test: string): readonly LanguageGradeNeed[] {
  const info = languageTestInfo(test);
  const group = info && admissionYear !== null && groupIndex !== null ? findLanguageTable(admissionYear)?.groups[groupIndex] : undefined;
  if (!info || !group) return [];
  return group.rows.flatMap((row) => {
    const cell = row.scores[info.key];
    return cell === null ? [] : [{ grade: row.grade, amount: row.amount_krw, cell, needsCheck: row.needs_check }];
  });
}

export function matchLanguageScore(
  admissionYear: number | null,
  groupIndex: number | null,
  test: string,
  score: string,
): LanguageMatch {
  const info = languageTestInfo(test);
  if (!info) return { status: "invalid" };
  if (info.kind === "manual") return { status: "manual" };
  const table: LanguageTable | undefined =
    admissionYear === null ? undefined : findLanguageTable(admissionYear);
  if (!table) return { status: "no_table" };
  const group = groupIndex === null ? undefined : table.groups[groupIndex];
  if (!group) return { status: "no_group" };
  const mine = parseInput(info.kind, score);
  if (mine === null) return { status: "invalid" };
  for (const row of group.rows) {
    const cell = row.scores[info.key];
    if (cell === null) continue;
    const need = parseCell(info.kind, cell);
    if (need === null) continue;
    if (mine >= need) {
      return {
        status: "ok",
        grade: row.grade,
        amount: row.amount_krw,
        cell,
        cohortLabel: table.cohort_label,
        needsCheck: row.needs_check,
      };
    }
  }
  return { status: "below", cohortLabel: table.cohort_label };
}
