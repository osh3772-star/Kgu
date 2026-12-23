import { termLabel } from "@kgu/shared";
import { useState } from "react";

import { knowsEarned, leftText } from "@/lib/campus";
import type { ManagerProfile } from "@/lib/manager-engine";
import { heardCredits, type HeardAnswer, type HeardCourse } from "@/lib/timetable-plan";

/** 시간표에서 찾은 필수과목에 대한 학생의 답. 모두 체크된 채로, 학점은 "이미 들어 있다"로 시작한다(두 번 더하지 않게). */
export function useHeardAnswer(found: readonly HeardCourse[], profile: ManagerProfile) {
  const [off, setOff] = useState<readonly string[]>([]);
  const [adding, setAdding] = useState(false);
  const courses = found.filter((course) => !off.includes(course.name));
  const credits = heardCredits(courses);
  /** 학생이 들은 학점을 직접 넣었을 때만, 찾은 과목이 그 안에 들어 있는지 묻는다 */
  const askCredits = knowsEarned(profile) && credits > 0;
  const answer: HeardAnswer = { courses, skipped: found.filter((course) => off.includes(course.name)), addCredits: askCredits && adding };
  return {
    answer,
    credits,
    askCredits,
    setAdding,
    toggle: (name: string) => setOff((prev) => (prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name])),
    reset: () => {
      setOff([]);
      setAdding(false);
    },
  };
}

/** 찾은 필수과목을 체크하고, 들은 학점에 더할지 고르는 칸. 캡처 확인 화면과 시간표 화면의 카드가 같이 쓴다. */
export function HeardCourses({
  id,
  found,
  choice,
  profile,
}: {
  readonly id: string;
  readonly found: readonly HeardCourse[];
  readonly choice: ReturnType<typeof useHeardAnswer>;
  readonly profile: ManagerProfile;
}) {
  const { answer, credits, askCredits } = choice;
  const unknown = answer.courses.filter((course) => course.credits === null).map((course) => course.name);
  const earned = profile.plan.earned ?? 0;
  const after = leftText({ ...profile, plan: { ...profile.plan, earned: earned + (answer.addCredits ? credits : 0) } });
  return (
    <>
      <h3 id={id}>{answer.courses.length > 0 ? `필수과목 ${answer.courses.length}개를 들은 과목으로 표시할게요` : "들은 과목으로 표시하지 않을게요"}</h3>
      <p className="z-sub">지난 학기 시간표에 있어요. F를 받았거나 끝까지 듣지 않은 과목은 눌러서 빼 주세요.</p>
      <ul className="z-heard-list" aria-labelledby={id}>
        {found.map((course) => {
          const on = answer.courses.includes(course);
          return (
            <li key={course.name}>
              <button type="button" aria-pressed={on} onClick={() => choice.toggle(course.name)}>
                <span className="z-check-box" aria-hidden="true">{on ? "✓" : ""}</span>
                <span>
                  <strong>{course.name}</strong>
                  {[...course.heardAs, course.kind, ...course.terms.map(termLabel)].join(" · ")}
                  {course.credits !== null ? ` · ${course.credits}학점` : ""}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {askCredits ? (
        <div className="z-heard-ask" role="group" aria-labelledby={`${id}-ask`}>
          <p id={`${id}-ask`}>
            내가 넣은 들은 학점 {earned}학점에 이 과목들({credits}학점)이 이미 들어 있나요?
            {unknown.length > 0 ? ` 학점을 모르는 과목(${unknown.join(", ")})은 뺐어요.` : ""}
          </p>
          <div>
            <button type="button" aria-pressed={!answer.addCredits} onClick={() => choice.setAdding(false)}>
              이미 들어 있어요
            </button>
            <button type="button" aria-pressed={answer.addCredits} onClick={() => choice.setAdding(true)}>
              아니요, {credits}학점 더할게요
            </button>
          </div>
          <p className="z-field-note" role="status">
            {after === "0학점" ? "저장하면 졸업 학점을 다 채워요." : `저장하면 졸업까지 ${after} 남아요.`}
          </p>
        </div>
      ) : null}
    </>
  );
}
