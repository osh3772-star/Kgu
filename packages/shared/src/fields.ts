/** 학과 계열 이름. 학생의 계열(내 정보)과 공고의 대상 계열을 같은 말로 견준다 */
export const MAJOR_FIELDS = ["인문·사회", "이공·자연", "의약·보건", "예체능", "교육", "기타"] as const;
export type MajorField = (typeof MAJOR_FIELDS)[number];

const FIELD_WORDS: readonly (readonly [MajorField, RegExp])[] = [
  ["이공·자연", /이공|자연|공학|공과|이과|이학|소프트웨어|컴퓨터|STEM/i],
  ["인문·사회", /인문|사회|상경|경상|문과|어문|법정/],
  ["의약·보건", /의약|의학|약학|보건|간호|의료/],
  ["예체능", /예체능|예술|체육|디자인|음악|미술/],
  ["교육", /교육|사범|교대/],
];

export type WantedFields = {
  /** 알아본 계열 */
  readonly fields: readonly MajorField[];
  /** 알아보지 못한 말이 남아 있다. 남아 있으면 안 맞는다고 단정하지 않는다 */
  readonly unclear: boolean;
};

/**
 * 공고에 적힌 대상 계열("이공계열", "인문사회·예체능")을 앱의 계열 이름으로 바꾼다.
 * 글자가 똑같을 때만 맞춰 보면, 관리자가 "이공계열"이라고 적은 장학금이 모든 학생에게 숨는다.
 */
export function wantedFields(raw: readonly string[]): WantedFields {
  const found = new Set<MajorField>();
  let unclear = false;
  for (const text of raw.map((item) => item.trim()).filter(Boolean)) {
    const hits = /전\s*계열|모든|무관|전체/.test(text) ? MAJOR_FIELDS : FIELD_WORDS.filter(([, word]) => word.test(text)).map(([field]) => field);
    if (hits.length === 0) unclear = true;
    for (const field of hits) found.add(field);
  }
  return { fields: MAJOR_FIELDS.filter((field) => found.has(field)), unclear };
}
