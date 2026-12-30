/**
 * 채용공고의 어학 기준 글("TOEIC: 700점 이상 / TOEIC-S: IM2 이상")을 학생의 점수와 견준다.
 * 이름과 점수가 붙어 있는 시험만 읽고, 읽지 못하면 판단하지 않는다(null). 여러 시험이 적혀 있으면 하나만 넘어도 된다.
 */

/** 말하기 시험 등급(낮음 → 높음) */
const LEVELS = ["NL", "NM", "NH", "IL", "IM1", "IM2", "IM3", "IH", "AL", "AM", "AH"];
const LEVEL = "(NL|NM|NH|IL|IM ?[123]|IH|AL|AM|AH)";
const GAP = "[^0-9A-Za-z가-힣]{0,8}";

type Exam = { readonly keys: readonly string[]; readonly label: string; readonly pattern: RegExp };

const EXAMS: readonly Exam[] = [
  { keys: ["toeic_speaking_after_2022_06_04"], label: "TOEIC Speaking", pattern: new RegExp(`(?:TOEIC[\\s-]*(?:SPEAKING|S)|토익\\s*스피킹|토스)${GAP}${LEVEL}`, "i") },
  { keys: ["opic"], label: "OPIc", pattern: new RegExp(`(?:OPIC|오픽)${GAP}${LEVEL}`, "i") },
  { keys: ["new_teps"], label: "NEW TEPS", pattern: new RegExp(`(?:NEW\\s*TEPS|뉴\\s*텝스)${GAP}(\\d{3})`, "i") },
  { keys: ["toeic"], label: "TOEIC", pattern: new RegExp(`(?:TOEIC|토익)(?![\\s-]*(?:SPEAKING|S\\b|스피킹))${GAP}(\\d{3})`, "i") },
  { keys: ["toefl_ibt"], label: "TOEFL iBT", pattern: new RegExp(`(?:TOEFL|토플)(?:\\s*IBT)?${GAP}(\\d{2,3})`, "i") },
  { keys: ["jpt"], label: "JPT", pattern: new RegExp(`JPT${GAP}(\\d{3})`, "i") },
];

function rank(value: string): number | null {
  const level = LEVELS.indexOf(value.trim().toUpperCase().replace(/\s/g, ""));
  if (level >= 0) return level;
  const digits = /\d+/.exec(value)?.[0];
  return digits ? Number(digits) : null;
}

export type LanguageVerdict = {
  readonly met: boolean;
  /** 공고가 찾는 점수. 예: "TOEIC 700점" */
  readonly need: string;
  /** 견준 내 점수. 예: "650점" */
  readonly mine: string;
};

const withUnit = (score: string): string => (/^\d+$/.test(score.trim()) ? `${score.trim()}점` : score.trim().toUpperCase());

/** 내 점수 중 공고가 찾는 시험이 있으면 넘는지 알려 준다. 견줄 점수가 없거나 글을 못 읽으면 null */
export function judgeLanguage(
  required: string,
  scores: readonly { readonly test: string; readonly score: string }[],
): LanguageVerdict | null {
  let below: LanguageVerdict | null = null;
  for (const exam of EXAMS) {
    const wanted = exam.pattern.exec(required)?.[1];
    const need = wanted ? rank(wanted) : null;
    if (!wanted || need === null) continue;
    for (const { test, score } of scores) {
      const mine = exam.keys.includes(test) ? rank(score) : null;
      if (mine === null) continue;
      const verdict = { met: mine >= need, need: `${exam.label} ${withUnit(wanted)}`, mine: withUnit(score) };
      if (verdict.met) return verdict;
      below ??= verdict;
    }
  }
  return below;
}
