import {
  CLASS_NAME_MAX,
  CLASS_ROOM_MAX,
  TIMETABLE_DAYS,
  type ReadClass,
  type TimetableClass,
  type Weekday,
} from "@kgu/shared";
import { useEffect, useState, type FormEvent } from "react";

import { Dialog } from "@/components/site/dialog";

export type ClassDraft = {
  /** 고칠 수업. 새로 넣을 때는 null */
  readonly item: ReadClass | null;
  /** 같은 시간표의 다른 수업(겹치는지 알려 주는 데 쓴다) */
  readonly others: readonly TimetableClass[];
};

type Problem = { readonly field: "name" | "days" | "time"; readonly text: string };

/** 수업 하나를 고치거나, 새 수업을 여러 요일에 한 번에 넣는다. */
export function ClassDialog({
  draft,
  shot,
  onSave,
  onDelete,
  onClose,
}: {
  readonly draft: ClassDraft | null;
  /** 캡처에서 오려 낸 그 칸. 보면서 옮겨 적게 띄운다 */
  readonly shot?: string | undefined;
  readonly onSave: (classes: readonly TimetableClass[]) => void;
  readonly onDelete: () => void;
  readonly onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [room, setRoom] = useState("");
  const [days, setDays] = useState<readonly Weekday[]>([]);
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("10:15");
  const [problem, setProblem] = useState<Problem | null>(null);

  const item = draft?.item ?? null;
  /** 연 수업. 뒤 화면은 1분마다 다시 그려지며 draft를 새로 만든다. 같은 수업이면 적던 것을 지우지 않는다 */
  const opened = draft ? JSON.stringify(item) : "";
  useEffect(() => {
    if (!opened) return;
    const item = JSON.parse(opened) as ReadClass | null;
    setName(item?.name ?? "");
    setRoom(item?.room ?? "");
    setDays(item ? [item.day] : []);
    setStart(item?.start ?? "09:00");
    setEnd(item?.end ?? "10:15");
    setProblem(null);
  }, [opened]);

  const clash = draft?.others.find((other) => days.includes(other.day) && other.start < end && start < other.end) ?? null;
  const error = (field: Problem["field"]) =>
    problem?.field === field ? (
      <p className="z-field-err" id={`class-${field}-err`} role="alert">
        {problem.text}
      </p>
    ) : null;

  /** 문제가 있는 칸 옆에 알리고, 그 칸으로 초점을 옮긴다 */
  const fail = (field: Problem["field"], text: string, inputId: string): void => {
    setProblem({ field, text });
    document.getElementById(inputId)?.focus();
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (name.trim() === "") return fail("name", "강의명을 적어 주세요.", "class-name");
    if (days.length === 0) return fail("days", "요일을 골라 주세요.", "class-day-0");
    if (!start || !end || end <= start) return fail("time", "끝나는 시각을 시작보다 늦게 골라 주세요.", "class-end");
    onSave([...days].sort().map((day) => ({ name: name.trim(), room: room.trim(), day, start, end })));
  };

  return (
    <Dialog open={draft !== null} title={item ? "수업 고치기" : "수업 넣기"} onClose={onClose}>
      <button type="button" className="z-modal-x" aria-label="닫기" onClick={onClose}>
        <svg viewBox="0 0 24 24" width={22} height={22} aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <form className="z-classform" onSubmit={submit} noValidate>
        {shot ? <img className="z-shot" src={shot} alt="캡처에서 오려 낸 이 수업 칸" /> : null}
        <div className="z-field">
          <label htmlFor="class-name">강의명</label>
          <input
            id="class-name"
            value={name}
            maxLength={CLASS_NAME_MAX}
            autoComplete="off"
            aria-invalid={problem?.field === "name"}
            aria-describedby={problem?.field === "name" ? "class-name-err" : undefined}
            onChange={(event) => setName(event.target.value)}
          />
          {error("name")}
          {item?.otherName ? <OtherReading value={item.otherName} current={name} onPick={setName} /> : null}
        </div>
        <div className="z-field">
          <label htmlFor="class-room">강의실</label>
          <input id="class-room" value={room} maxLength={CLASS_ROOM_MAX} autoComplete="off" onChange={(event) => setRoom(event.target.value)} />
          {item?.otherRoom ? <OtherReading value={item.otherRoom} current={room} onPick={setRoom} /> : null}
        </div>
        <fieldset className="z-field" aria-describedby={problem?.field === "days" ? "class-days-err" : undefined}>
          <legend>{item ? "요일" : "요일 (여러 날이면 모두 고르기)"}</legend>
          <div className="z-daypick">
            {TIMETABLE_DAYS.map((label, index) => {
              const day = index as Weekday;
              const on = days.includes(day);
              return (
                <button
                  key={label}
                  id={`class-day-${index}`}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${label}요일`}
                  onClick={() => setDays((prev) => (item ? [day] : prev.includes(day) ? prev.filter((value) => value !== day) : [...prev, day]))}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {error("days")}
        </fieldset>
        <div className="z-field">
          <div className="z-times">
            <span>
              <label htmlFor="class-start">시작</label>
              <input id="class-start" type="time" step={300} value={start} onChange={(event) => setStart(event.target.value)} />
            </span>
            <span>
              <label htmlFor="class-end">끝</label>
              <input
                id="class-end"
                type="time"
                step={300}
                value={end}
                aria-invalid={problem?.field === "time"}
                aria-describedby={problem?.field === "time" ? "class-time-err" : undefined}
                onChange={(event) => setEnd(event.target.value)}
              />
            </span>
          </div>
          {error("time")}
          {clash && !problem ? (
            <p className="z-field-note">
              {TIMETABLE_DAYS[clash.day]}요일 {clash.start} {clash.name} 수업과 시간이 겹쳐요.
            </p>
          ) : null}
        </div>
        <div className="z-classform-foot">
          {item ? (
            <button type="button" className="z-quiet" onClick={onDelete}>
              이 수업 지우기
            </button>
          ) : null}
          <button type="submit" className="z-btn z-n">
            {item ? "고친 내용 저장" : "시간표에 넣기"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** 두 번 읽은 결과가 갈렸을 때, 다른 쪽 글자를 한 번에 고르게 한다 */
function OtherReading({ value, current, onPick }: { readonly value: string; readonly current: string; readonly onPick: (value: string) => void }) {
  if (value === current) return null;
  return (
    <p className="z-field-note">
      이렇게도 읽혔어요:{" "}
      <button type="button" className="z-quiet" onClick={() => onPick(value)}>
        {value}
      </button>
    </p>
  );
}
