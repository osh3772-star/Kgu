import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import "./setup.mts";

/** 날짜가 넘어가거나 값이 이상해도 앱의 계산이 멈추지 않고, 화면들이 서로 같은 말을 하는지 본다 */
const { buildOverview } = await import("../src/lib/build-overview.ts");
const { cardsOf, dayItems, docChoices, missingDocs, upcoming } = await import("../src/lib/cards.ts");
const { planAlarms } = await import("../src/lib/alarms.ts");
const { dayOf } = await import("../src/lib/today.ts");
const { nextDateResult } = await import("../../app/src/lib/campus.ts");
const { DEFAULT_PROFILE, DEFAULT_STATE, parseManagerState, REGIONS, STATUSES } = await import("../../app/src/lib/manager-engine.ts");
const { buildReminders } = await import("../../app/src/lib/reminders.ts");

type State = typeof DEFAULT_STATE;
const notices: unknown = JSON.parse(readFileSync(new URL("../e2e/schedules.json", import.meta.url), "utf8"));
const HOUR_MS = 3_600_000;
const FIRST = Date.parse("2026-12-31T00:00:00+09:00");
/** 화면에 나오면 안 되는 글 */
const BROKEN = /undefined|NaN|null|Invalid|\[object|-\d+일/;

/** 한 순간의 화면들이 서로 맞는지. 어긋난 것을 글로 돌려준다 */
function faults(state: State, raw: unknown, nowMs: number): string[] {
  const overview = buildOverview(state, raw, nowMs);
  const { catalog, dates, todos } = overview;
  const cards = cardsOf(overview);
  const items = dayItems(overview);
  const alarms = planAlarms(state, catalog, 9, nowMs);
  const all = Object.values(todos).flat();
  missingDocs(state, catalog, []);
  docChoices(state, catalog, []);
  const next = nextDateResult(dates, dayOf(nowMs), nowMs);
  const texts = [
    ...all.flatMap(({ title, headline, sub, more, right }) => [title, headline, sub, more, right]),
    ...cards.flatMap(({ name, amount, amountNote, dday, met, left }) => [name, amount, amountNote ?? "", dday ?? "", ...met, ...left]),
    ...items.flatMap(({ title, when }) => [title, when]),
    ...alarms.flatMap(({ title, body }) => [title, body]),
    ...buildReminders(state, catalog, nowMs).map(({ title }) => title),
    next.value,
    next.detail,
  ];
  const twice = (what: string, ids: readonly string[]): string[] => (new Set(ids).size === ids.length ? [] : [`${what} 번호가 겹침: ${ids.join(", ")}`]);
  const boxed = new Set(state.prepared.map(({ sid }) => sid));
  return [
    ...texts.filter((text) => BROKEN.test(text)).map((text) => `이상한 글: ${text}`),
    ...twice("할 일", all.map(({ id }) => id)),
    ...twice("장학금", cards.map(({ id }) => id)),
    ...twice("달력", items.map(({ id }) => id)),
    ...twice("알림", alarms.map(({ id }) => id)),
    ...alarms.filter(({ at }) => at <= nowMs).map(({ id }) => `이미 지난 알림: ${id}`),
    ...upcoming(items, nowMs, 99).filter(({ item, days }) => days < 0 || (item.closes ?? nowMs) < nowMs).map(({ item }) => `끝난 것이 다가오는 날에: ${item.title}`),
    // 지금 신청할 수 있다고 한 장학금은 할 일에도, 달력에도 있어야 한다
    ...cards.flatMap(({ id, place, item }) => {
      if (place !== "now" || !item.deadline || boxed.has(id)) return [];
      const ids = [id, ...(item.appliedWith ? [item.appliedWith] : [])];
      const keys = catalog.filter((card) => ids.includes(card.id)).flatMap((card) => [`card:${card.id}@`, ...(card.scheduleIds ?? [card.id.replace("sched_", "")])]);
      return [
        ...(all.some((todo) => keys.some((key) => todo.id.startsWith(key))) ? [] : [`지금 신청인데 할 일에 없음: ${id}`]),
        ...(items.some(({ sid }) => sid && ids.includes(sid)) ? [] : [`지금 신청인데 달력에 없음: ${id}`]),
      ];
    }),
  ];
}

test("앞으로 2년 동안 어느 날 어느 때 열어도 멈추지 않고, 할 일·장학금·달력·알림이 같은 말을 한다", () => {
  const profile = { ...DEFAULT_PROFILE, major: "컴퓨터공학부", year: "3", semesters: "5", gpa: "3.6", credits: "18", bracket: "4", certs: ["정보처리기사"], hasCert: true };
  const state = parseManagerState({ ...DEFAULT_STATE, profile: { ...profile, plan: { ...profile.plan, answered: true } } });
  for (let day = 0; day < 731; day += 1) {
    // 자정 직후, 알림 시각, 저녁 6시 마감 앞뒤, 자정 직전
    for (const hour of day < 45 ? [0.01, 9, 17.99, 18.01, 23.99] : [0.01, 18.01]) {
      const nowMs = FIRST + (day * 24 + hour) * HOUR_MS;
      assert.deepEqual(faults(state, notices, nowMs), [], new Date(nowMs).toISOString());
    }
  }
});

test("깨진 저장값과 서버 답이 와도 멈추지 않고, 한 번 읽은 것을 다시 읽어도 그대로다", () => {
  let seed = 20261231;
  const random = (): number => (seed = (seed * 1_664_525 + 1_013_904_223) >>> 0) / 2 ** 32;
  const pick = (list: readonly unknown[]): unknown => list[Math.floor(random() * list.length)];
  const junk = ["", null, undefined, 0, -1, "0", "-3", "abc", "9999", {}, [], true, "2027-02-30", "2027-13-45", "9999-99-99", "0000-00-00", "2028-02-29", "가".repeat(200), "Ⅱ", "1e309"];
  const some = (...good: readonly unknown[]): unknown => pick(random() < 0.15 ? junk : good);
  const many = (max: number, make: () => unknown): unknown => (random() < 0.1 ? pick(junk) : Array.from({ length: Math.floor(random() * max) }, make));
  const day = (): unknown => pick([...junk, "2027-01-07", "2027-01-08", "2026-12-31", "2027-06-02"]);
  const sid = (): unknown => some("nat1", "nat3", "natwork", "mj1", "mj2", "cneed", "c_a", "sched_219f75c5-25ae-4d37-a6b1-610eb0d150bd");
  const make = (): unknown => ({
    profile: {
      major: some("컴퓨터공학부", "경영학과", "건축학과", "없는학과", ""), major2: some("경영학과", ""), doubleMajor: some(true, false), year: some("1", "2", "3", "4", "6"), semesters: some("1", "5", "8", "9"),
      status: some(...STATUSES), firstSem: some(true, false), gpa: some("3.6", "0", "1.7", ""), gpaMax: some("4.5", "4.3"), credits: some("18", "0", ""), admissionYear: some("2024", "2027", "2012", ""), birthYear: some("2005", ""),
      certs: many(4, () => some("정보처리기사", "SQLD")), langScores: many(3, () => ({ test: some("TOEIC"), score: some("850") })), kguPoints: some("140", ""), partTime: some("yes", "no", ""), bracket: some("0", "4", "10", ""),
      region: some(...REGIONS), children: some("1", "3", ""), basic: some(true, false), disabled: some(true, false), sibling: some(true, false),
      plan: random() < 0.1 ? pick(junk) : { answered: some(true, false), earned: some(0, 60, 200, null), load: some(18, 0), done: many(4, () => some("nat1", "card:natwork@2027-1")), required: many(3, () => some({ name: "졸업논문", credits: 3 })), savedJobs: many(3, () => ({ id: some("j1", "j2"), title: "공고", company: "회사", sourceUrl: some("https://example.kr/1"), deadline: day(), stage: some("saved", "applied"), savedAt: some("2026-12-30T00:00:00.000Z") })) },
    },
    custom: many(3, () => ({ id: some("c_a", "c_b"), name: some("동문 장학금"), deadline: day(), sourceUrl: some("https://example.kr"), rules: { minGpa: some(3) }, docs: many(3, () => ({ name: some("등본") })) })),
    prepared: many(4, () => ({ id: some("p1", "p2"), sid: sid(), status: some("준비중", "제출 완료"), deadline: day(), docs: many(3, () => ({ id: "d", name: some("등본"), fileId: some("f1", "") })), sentTerm: some("2027-1") })),
    received: many(4, sid),
    entries: many(6, () => ({ id: some("e1", "e2", "e3"), date: day(), end: day(), title: some("시험"), memo: some("", "메모"), url: some("https://example.kr"), ref: some("sch:nat1", "job:j1"), reminderDays: some([1], [], [7, 3]) })),
  });
  for (let count = 0; count < 1_500; count += 1) {
    const input = random() < 0.02 ? pick(junk) : make();
    const nowMs = FIRST + Math.floor(random() * 500 * 24) * HOUR_MS;
    const state = parseManagerState(input);
    assert.deepEqual(parseManagerState(JSON.parse(JSON.stringify(state))), state);
    assert.deepEqual(faults(state, random() < 0.1 ? pick(junk) : notices, nowMs), [], JSON.stringify(input));
  }
});
