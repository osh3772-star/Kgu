import "./setup.mts";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

const { SCHOLARSHIP_CATALOG } = await import("../../app/src/content/scholarship-catalog.ts");
const { DEFAULT_PROFILE, DEFAULT_STATE } = await import("../../app/src/lib/manager-engine.ts");
const { markApplied, togglePrepared } = await import("../src/lib/actions.ts");
const { matchCalendar, clearCalendar, planEvents } = await import("../src/lib/calendar-plan.ts");
type Port = import("../src/lib/calendar-plan.ts").CalendarPort;
type Saved = import("../src/lib/calendar-plan.ts").PhoneCalendar;
type State = typeof DEFAULT_STATE;

const NOW = Date.parse("2026-12-20T10:00:00+09:00");
const base = SCHOLARSHIP_CATALOG.find((item) => item.id === "nat1");
assert.ok(base);
const card = { ...base, deadline: "2027-01-07", deadlineTime: "18:00" };
const exam = { id: "e1", date: "2027-01-10", end: null, title: "토익 시험", memo: "", url: null, ref: null };
const state = (patch: Partial<State> = {}): State => ({ ...DEFAULT_STATE, profile: { ...DEFAULT_PROFILE, major: "컴퓨터공학부", year: "3", semesters: "5", gpa: "3.6", credits: "18", bracket: "4" }, entries: [exam], ...patch });

/** 가짜 캘린더 앱. 학생이 직접 적은 일정도 하나 들어 있다 */
let app: Map<string, { calendar: string; title: string; day: string }>;
let place: { id: string; google: boolean };
let saved: Saved;
let failAfter = Infinity;
const store = { get: () => saved, set: (change: (now: Saved) => Saved) => void (saved = change(saved)) };
const port: Port = {
  place: async () => place,
  create: async (calendar, { title, day }) => {
    if ((failAfter -= 1) < 0) throw new Error("캘린더가 답하지 않음");
    const id = `n${app.size + Math.random()}`;
    app.set(id, { calendar, title, day });
    return id;
  },
  update: async (id, { title, day }) => {
    const old = app.get(id);
    if (!old) throw new Error("없는 일정");
    app.set(id, { ...old, title, day });
  },
  remove: async (id) => void app.delete(id),
};
const fit = (now: State, cards = [card], nowMs = NOW) => matchCalendar(port, store, (google) => planEvents(now, cards, nowMs, google), nowMs);
const shown = (): string[] => [...app.values()].map(({ title, day }) => `${day.slice(5)} ${title}`).sort();

beforeEach(() => {
  app = new Map([["mine", { calendar: "c1", title: "학생이 적은 약속", day: "2027-01-07" }]]);
  place = { id: "c1", google: false };
  saved = { on: true, calendarId: null, made: {} };
  failAfter = Infinity;
});

test("마감과 내 일정이 들어가고, 몇 번을 맞춰도 한 번씩만 있다", async () => {
  await fit(state());
  const once = shown();
  assert.equal(once.length, 3);
  assert.ok(once.some((line) => /^01-07 국가장학금.* 마감 18시$/.test(line)), JSON.stringify(once));
  assert.ok(once.includes("01-10 토익 시험"), "내 일정에는 마감이라고 붙이지 않는다");
  await fit(state());
  await fit(state());
  assert.deepEqual(shown(), once);
});

test("신청을 마치면 빠지고, 되돌리면 다시 들어간다. 일정을 고치면 같이 바뀐다", async () => {
  await fit(state());
  await fit(markApplied(state(), card, true, NOW));
  assert.deepEqual(shown(), ["01-07 학생이 적은 약속", "01-10 토익 시험"]);
  await fit(markApplied(markApplied(state(), card, true, NOW), card, false, NOW));
  assert.equal(shown().length, 3);
  await fit(state({ entries: [{ ...exam, date: "2027-01-12", title: "토익 시험(오전)" }] }));
  assert.ok(shown().includes("01-12 토익 시험(오전)") && !shown().some((line) => line.startsWith("01-10")));
  await fit(state(), [{ ...card, deadlineTime: "17:00" }]);
  assert.ok(shown().some((line) => line.endsWith("마감 17시")) && !shown().some((line) => line.endsWith("18시")), "마감 시각이 바뀌면 고친다");
});

test("지난 날의 일정은 학생의 기록이니 남기고, 끄면 넣은 것만 모두 지운다", async () => {
  await fit(state());
  await fit(state(), [card], Date.parse("2027-01-09T10:00:00+09:00"));
  assert.equal(shown().length, 3, "1월 7일이 지나도 남아 있다");
  await clearCalendar(port, store);
  assert.deepEqual(shown(), ["01-07 학생이 적은 약속"]);
  assert.deepEqual(saved.made, {});
});

test("넣다가 멈춰도, 다시 맞추면 빠진 것만 들어간다", async () => {
  failAfter = 1;
  await assert.rejects(fit(state()));
  assert.equal(app.size, 2);
  failAfter = Infinity;
  await fit(state());
  assert.equal(shown().length, 3);
});

test("캘린더 앱에서 학생이 지운 것은 되살리지 않고, 마감이 바뀌면 그때 다시 넣는다", async () => {
  await fit(state());
  for (const [id, { title }] of app) if (title.startsWith("국가장학금")) app.delete(id);
  await fit(state());
  assert.equal(shown().length, 2);
  await fit(state(), [{ ...card, deadlineTime: "17:00" }]);
  assert.ok(shown().some((line) => line.endsWith("마감 17시")));
});

test("웹에서 구글 캘린더에 이미 넣은 일정은 구글 달력에 또 넣지 않는다", async () => {
  const entries = [{ ...exam, googleEventId: "g1", googleSync: "synced" as const }, { ...exam, id: "e2", date: "2027-01-07", title: "국가장학금", ref: "sch:nat1", googleEventId: "g2", googleSync: "synced" as const }];
  place = { id: "google", google: true };
  await fit(state({ entries }));
  assert.deepEqual(shown(), ["01-07 학생이 적은 약속"]);
  place = { id: "own", google: false };
  await fit(state({ entries }));
  assert.equal(shown().length, 3, "휴대폰 안의 우리 달력에는 넣는다");
});

test("앱이 자격을 판정하지 못하는 공고는 담았을 때만 들어가고, 담은 것을 빼면 같이 빠진다", () => {
  const notice = { ...card, id: "notice-1", name: "지역 장학생 선발", rules: { ...card.rules, unverifiedCriteria: true } };
  const has = (now: State): boolean => planEvents(now, [card, notice], NOW, false).some(({ title }) => title.startsWith("지역 장학생 선발"));
  assert.equal(has(state()), false);
  const boxed = togglePrepared(state(), notice, () => "p1", []);
  assert.equal(has(boxed), true);
  assert.equal(has(togglePrepared(boxed, notice, () => "p2", [])), false);
});
