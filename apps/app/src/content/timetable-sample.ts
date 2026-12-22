import type { Timetable, TimetableClass } from "@kgu/shared";

/**
 * 예시 시간표(가상 과목·강의실 조합). 빈 화면의 예시, 예시 캡처를 읽은 결과, 데모 학생의 시간표가 같이 쓴다.
 * 예시 캡처는 서버와 같은 순서(픽셀 재기 → DeepSeek V4.1 Flash 두 번 → Jev)로 SAMPLE_READ_AT에 읽어 둔 결과를 보여 준다.
 * 캡처를 바꾸면 다시 읽혀 결과도 바꾼다(docs/timetable.md).
 */
export const SAMPLE_CAPTURE_URL = "/zip/timetable-sample.webp";
export const SAMPLE_READ_AT = "2026-12-22";

const twice = (days: readonly [TimetableClass["day"], TimetableClass["day"]], item: Omit<TimetableClass, "day">): TimetableClass[] =>
  days.map((day) => ({ ...item, day }));

export const SAMPLE_CLASSES: readonly TimetableClass[] = [
  ...twice([0, 2], { name: "데이터베이스", room: "8206 강의실", start: "10:30", end: "11:45" }),
  ...twice([0, 2], { name: "컴퓨터네트워크", room: "8311 강의실", start: "13:30", end: "14:45" }),
  ...twice([1, 3], { name: "영어회화", room: "종합102호", start: "09:00", end: "10:15" }),
  ...twice([1, 3], { name: "소프트웨어공학", room: "8206 강의실", start: "15:00", end: "16:15" }),
  { name: "웹프로그래밍", room: "7205 실습실", day: 4, start: "10:00", end: "12:50" },
];

export const SAMPLE_TIMETABLE: Timetable = {
  year: 2026,
  term: "2",
  from: "2026-09-01",
  to: "2026-12-14",
  classes: SAMPLE_CLASSES,
};
