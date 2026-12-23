import { readNoticeFacts } from "@kgu/shared/notice-assist";

import { SAMPLE_STUDENTS } from "../content/demo-notice.ts";
import { extractNoticeDraftLocally, type CalendarScheduleItem } from "./calendar-engine.ts";
import { evaluateScholarship, evidenceOf, scheduleToScholarship } from "./manager-engine.ts";

/** 공지 글을 규칙으로 읽어 학생 화면과 같은 모양의 일정으로 바꾼다. 공지에 없는 값은 비워 둔다. */
export function noticeToItem(input: { readonly title: string; readonly text: string; readonly sourceUrl: string }): CalendarScheduleItem {
  const facts = readNoticeFacts(input.text);
  const local = extractNoticeDraftLocally({ title: input.title, rawText: input.text, sourceUrl: input.sourceUrl });
  return {
    ...local,
    startsAt: facts.startDate ? `${facts.startDate}T${facts.startTime ?? "09:00"}:00+09:00` : null,
    endsAt: facts.endDate ? `${facts.endDate}T${facts.endTime ?? "23:59"}:00+09:00` : null,
    amount: facts.amount,
    target: {
      ...(facts.grades.length > 0 ? { grades: [...facts.grades] } : {}),
      ...(facts.maxIncomeBand !== null ? { maxIncomeBand: facts.maxIncomeBand } : {}),
      ...(facts.minGpa !== null ? { minGpa: facts.minGpa } : {}),
      ...(facts.gpaScale !== null ? { gpaScale: facts.gpaScale } : {}),
      ...(facts.minCredits !== null ? { minCredits: facts.minCredits } : {}),
    },
    requiredDocuments: [...facts.docs],
    howToApply: facts.howToApply,
  };
}

export type StudentVerdict = {
  readonly name: string;
  readonly about: string;
  readonly label: "신청 가능" | "확인 필요" | "대상 아님";
  readonly tone: "ok" | "warn" | "no";
  readonly reason: string;
};

/** 학생 화면과 같은 판정 규칙으로 가상 학생 세 명을 판정한다. */
export function verdictsFor(item: CalendarScheduleItem): StudentVerdict[] {
  const scholarship = scheduleToScholarship(item);
  return SAMPLE_STUDENTS.map(({ name, about, profile }) => {
    const evaluation = evaluateScholarship(scholarship, profile);
    const gap = evaluation.gaps.find((check) => (evaluation.eligible ? check.tone === "need" : check.tone === "fail"));
    if (!evaluation.eligible) return { name, about, label: "대상 아님", tone: "no", reason: gap?.text ?? "" };
    if (gap) return { name, about, label: "확인 필요", tone: "warn", reason: gap.text };
    return { name, about, label: "신청 가능", tone: "ok", reason: evidenceOf(evaluation).met.join(", ") };
  });
}

/** 판정할 조건이 하나라도 있는가. 없으면 모두 "신청 가능"으로 보여 오해를 준다. */
export function hasCriteria(item: CalendarScheduleItem): boolean {
  const { note: _note, ...criteria } = item.target;
  return Object.keys(criteria).length > 0;
}
