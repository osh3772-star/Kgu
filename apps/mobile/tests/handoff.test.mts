import assert from "node:assert/strict";
import { test } from "node:test";

import "./setup.mts";

const { DEFAULT_STATE } = await import("../../app/src/lib/manager-engine.ts");
const { createHandoff } = await import("../src/lib/handoff.ts");
const { createSignal } = await import("../src/lib/store.ts");

type State = typeof DEFAULT_STATE;
const withProfile = (state: State, patch: Partial<State["profile"]>): State => ({ ...state, profile: { ...state.profile, ...patch } });
/** 웹뷰를 오가면 글로 바뀌었다가 새 물건이 된다 */
const copy = (state: State): State => JSON.parse(JSON.stringify(state)) as State;

test("웹 화면이 고친 것을 받는다", () => {
  const store = createSignal(DEFAULT_STATE);
  const { give, take } = createHandoff(store);
  const seen = give(store.get());
  take(withProfile(copy(store.get()), { gpa: "3.9" }), seen);
  assert.equal(store.get().profile.gpa, "3.9");
});

test("답이 오는 사이 앱에서 바뀐 것을 되돌리지 않는다", () => {
  const store = createSignal(DEFAULT_STATE);
  const { give, take } = createHandoff(store);
  const seen = give(store.get());
  // 웹 화면이 아직 모르는 사이 알림의 "신청했어요"를 눌렀다
  store.set((now) => withProfile({ ...now, received: ["nat1"] }, { region: "경기" }));
  give(store.get());
  take(withProfile(DEFAULT_STATE, { gpa: "3.9" }), seen);
  assert.deepEqual([store.get().received, store.get().profile.region, store.get().profile.gpa], [["nat1"], "경기", "3.9"]);
});

test("같은 정보를 다시 보내면 번호가 늘지 않고, 아주 늦은 답도 앱의 것을 지우지 않는다", () => {
  const store = createSignal(DEFAULT_STATE);
  const { give, take } = createHandoff(store);
  const first = give(store.get());
  assert.equal(give(store.get()), first);
  for (let at = 0; at < 60; at += 1) {
    store.set((now) => withProfile(now, { volunteer: String(at) }));
    give(store.get());
  }
  take(withProfile(DEFAULT_STATE, { gpa: "3.9" }), first);
  assert.deepEqual([store.get().profile.volunteer, store.get().profile.gpa], ["59", "3.9"]);
});
