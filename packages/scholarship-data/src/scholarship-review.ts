import {
  countStates,
  FIELD_STATES,
  SCHOLARSHIP_FIELD_KEYS,
  SCHOLARSHIP_FIELDS,
  type FieldState,
  type ScholarshipValue,
  type SchoolScholarship,
  type SchoolScholarshipSet,
} from "./school-scholarship.ts";

/** 사람이 원문과 맞춰 볼 확인표(마크다운). 자료에서 뽑으므로 손으로 고치지 않는다 */

const GROUPS: readonly { readonly key: SchoolScholarship["group"]; readonly title: string; readonly lead: string }[] = [
  { key: "enrolled", title: "재학생 장학금", lead: "조건과 금액은 장학지원팀 안내(2023학년도 기준), 신청 시기와 서류는 2026학년도 공지에서 옮겼다." },
  { key: "freshman", title: "신입생 장학금", lead: "2027학년도 정시 모집요강에서 옮겼다. 교직원자녀·보훈·새터민은 재학생도 받고, 신청 시기와 서류는 2026학년도 공지에서 봤다." },
  { key: "past", title: "지난 모집요강에만 있는 장학금", lead: "2027학년도 요강에는 없다." },
  { key: "office", title: "부서나 대상이 따로 있는 장학금", lead: "부서마다 내규로 정해 빈칸이 많다." },
];

/** 비어 있지만 채울 것이 아닌 칸. 표에서 한 줄로 모은다 */
const QUIET: readonly FieldState[] = ["not_stated", "not_applicable"];
const cell = (text: string) => text.replaceAll("|", "\\|");

function sourceLinks(set: SchoolScholarshipSet, value: ScholarshipValue): string {
  return value.sources.map((id) => `[${set.sources[id]?.title ?? id}](${set.sources[id]?.url ?? ""})`).join(", ");
}

function fieldRows(set: SchoolScholarshipSet, item: SchoolScholarship): string[] {
  const shown = SCHOLARSHIP_FIELD_KEYS.filter((key) => !QUIET.includes(item.fields[key].state));
  return shown.map((key) => {
    const field = item.fields[key];
    const body = field.value === null ? (field.note ?? "") : [field.value, field.note && `(${field.note})`].filter(Boolean).join(" ");
    return `| ${SCHOLARSHIP_FIELDS[key]} | ${cell(body)} | ${FIELD_STATES[field.state]} | ${cell(sourceLinks(set, field))} |`;
  });
}

/** 같은 공지로 함께 받는 장학금은 한 줄로 모은다 */
function periodRows(set: SchoolScholarshipSet): string[] {
  const rows = new Map<string, { start: string; end: string; label: string; source: string; names: string[] }>();
  for (const item of set.scholarships) {
    for (const { label, starts_on, ends_on, source } of item.periods) {
      const key = [ends_on, starts_on, source].join("|");
      const row = rows.get(key) ?? { start: starts_on ?? "적혀 있지 않음", end: ends_on, label, source, names: [] };
      row.names.push(item.name.replace(/\(.*\)$/, ""));
      rows.set(key, row);
    }
  }
  return [...rows.values()]
    .sort((a, b) => a.end.localeCompare(b.end))
    .map(({ start, end, label, source, names }) => `| ${start} | ${end} | ${names.join(", ")} | ${label} | [원문](${set.sources[source]?.url ?? ""}) |`);
}

export function buildScholarshipReview(set: SchoolScholarshipSet): string {
  const states = countStates(set.scholarships);
  const all = Object.values(states).reduce((sum, count) => sum + count, 0);
  const of = (key: SchoolScholarship["group"]) => set.scholarships.filter((item) => item.group === key);
  const open = (state: FieldState) =>
    set.scholarships.flatMap((item) =>
      SCHOLARSHIP_FIELD_KEYS.filter((key) => item.fields[key].state === state).map((key) => ({ item, key, field: item.fields[key] })),
    );
  const lines = [
    `# ${set.school} 교내장학금 확인표`,
    "",
    `${set.collected_on}에 모은 **초안**이다. 사람이 원문과 맞춰 보기 전이라 학생 화면에는 쓰지 않는다.`,
    "이 문서는 자료에서 뽑았다. 고칠 때는 `packages/scholarship-data/src/kgu-school-scholarships.ts`를 고치고 `pnpm --filter @kgu/scholarship-data gen:review`를 돌린다.",
    "",
    "## 얼마나 찼나",
    "",
    `장학금 ${set.scholarships.length}가지: ${GROUPS.map(({ key, title }) => `${title} ${of(key).length}`).join(", ")}.`,
    "",
    "세지 않은 것:",
    "",
    ...set.not_counted.map((each) => `- ${each}`),
    "",
    "| 칸의 상태 | 재학생 | 신입생 | 나머지 | 모두 |",
    "| --- | --- | --- | --- | --- |",
    ...(Object.keys(FIELD_STATES) as FieldState[]).map((state) => {
      const [enrolled, freshman] = [countStates(of("enrolled"))[state], countStates(of("freshman"))[state]];
      return `| ${FIELD_STATES[state]} | ${enrolled} | ${freshman} | ${states[state] - enrolled - freshman} | ${states[state]} |`;
    }),
    `| 모두 | ${of("enrolled").length * SCHOLARSHIP_FIELD_KEYS.length} | ${of("freshman").length * SCHOLARSHIP_FIELD_KEYS.length} | ${(of("past").length + of("office").length) * SCHOLARSHIP_FIELD_KEYS.length} | ${all} |`,
    "",
    "## 재학생 장학금을 언제 신청하나",
    "",
    "| 장학금 | 신청 시기 | 상태 |",
    "| --- | --- | --- |",
    ...of("enrolled").map(({ name, fields: { when } }) => `| ${name} | ${cell(when.value ?? when.note ?? "")} | ${FIELD_STATES[when.state]} |`),
    "",
    "## 원문에서 본 신청 기간",
    "",
    "지난 학기의 실제 기간이다. 다음 학기는 새 공지를 봐야 한다.",
    "",
    "| 시작 | 마감 | 장학금 | 몇 차 | 출처 |",
    "| --- | --- | --- | --- | --- |",
    ...periodRows(set),
    "",
    "## 출처가 서로 다른 것",
    "",
    "| 장학금 | 칸 | 적어 둔 값 | 다른 점 |",
    "| --- | --- | --- | --- |",
    ...open("conflict").map(({ item, key, field }) => `| ${item.name} | ${SCHOLARSHIP_FIELDS[key]} | ${cell(field.value ?? "")} | ${cell(field.note ?? "")} |`),
    "",
    "## 모든 교내장학금에 걸리는 규칙",
    "",
    ...set.common.map((rule) => `- ${rule.value}${rule.note ? ` (${rule.note})` : ""}. ${FIELD_STATES[rule.state]}: ${sourceLinks(set, rule)}`),
  ];
  for (const { key, title, lead } of GROUPS) {
    lines.push("", `## ${title}`, "", lead);
    for (const item of of(key)) {
      const quiet = SCHOLARSHIP_FIELD_KEYS.filter((each) => item.fields[each].state === "not_stated").map((each) => SCHOLARSHIP_FIELDS[each]);
      lines.push("", `### ${item.name}`, "");
      if (item.tiers.length > 0) {
        lines.push("| 나눔 | 조건 | 금액 | 기간 |", "| --- | --- | --- | --- |");
        lines.push(...item.tiers.map((tier) => `| ${tier.name} | ${cell(tier.condition)} | ${tier.amount ?? "-"} | ${tier.duration ?? "-"} |`), "");
      }
      lines.push("| 칸 | 값 | 상태 | 출처 |", "| --- | --- | --- | --- |", ...fieldRows(set, item));
      if (quiet.length > 0) lines.push("", `기준표에 적혀 있지 않은 것: ${quiet.join(", ")}`);
    }
  }
  lines.push("", "## 출처", "", "| 출처 | 기준 | 읽은 방법 | 본 날 |", "| --- | --- | --- | --- |");
  const how = { original: "원문을 직접 읽음", archive: "웹 아카이브에 저장된 원문", record: "전에 원문을 열어 본 기록", search: "검색 결과", article: "학교신문 기사" } as const;
  lines.push(...Object.values(set.sources).map((each) => `| [${cell(each.title)}](${each.url}) | ${each.basis ?? "적혀 있지 않음"} | ${how[each.how]} | ${each.checked_on} |`));
  return `${lines.join("\n")}\n`;
}
