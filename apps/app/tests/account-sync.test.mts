import assert from "node:assert/strict";
import { test } from "node:test";

import { createAccountSync, type Synced } from "../src/lib/account-sync.ts";
import { DEFAULT_STATE, parseManagerState, type ManagerState } from "../src/lib/manager-engine.ts";
import { OWNERLESS_COPY_KEY, readPending, writePending, type PendingCopy } from "../src/lib/pending-copy.ts";
import { applyProfilePatch } from "../src/lib/profile-rules.ts";
import { rebaseState } from "../src/lib/state-rebase.ts";

const NOW = Date.parse("2026-12-30T12:00:00+09:00");

function edit(state: ManagerState, patch: Parameters<typeof applyProfilePatch>[1]): ManagerState {
  return { ...state, profile: applyProfilePatch(state.profile, patch, NOW) };
}

/** 계정 서버를 흉내 낸다. 저장할 때마다 version이 바뀐다 */
function fakeAccount(start: ManagerState | null) {
  let row: Synced | null = start ? { state: start, version: "v0" } : null;
  let count = 0;
  const account = {
    down: false,
    get row() {
      return row;
    },
    load: async () => {
      if (account.down) throw new Error("offline");
      return row;
    },
    save: async (state: ManagerState, version: string | null) => {
      if (account.down) throw new Error("offline");
      if ((row?.version ?? null) !== version) return null;
      count += 1;
      row = { state: parseManagerState(JSON.parse(JSON.stringify(state))), version: `v${count}` };
      return row.version;
    },
  };
  return account;
}

/** 휴대폰이나 PC 한 대 */
async function device(account: ReturnType<typeof fakeAccount>) {
  const start = (await account.load()) ?? { state: DEFAULT_STATE, version: null };
  const screen = { state: start.state, kept: null as PendingCopy | null };
  const sync = createAccountSync(start, {
    load: account.load,
    save: account.save,
    read: () => screen.state,
    replace: (next) => {
      screen.state = next;
    },
    keep: (copy) => {
      screen.kept = copy;
    },
  });
  const change = (patch: Parameters<typeof applyProfilePatch>[1]): void => {
    screen.state = edit(screen.state, patch);
    sync.stash();
  };
  return { screen, sync, change };
}

const start = edit(DEFAULT_STATE, { major: "컴퓨터공학전공", year: "3", gpa: "3.5", credits: "18", region: "경기" });

test("두 기기에서 다른 칸을 고치면 둘 다 남는다", async () => {
  const account = fakeAccount(start);
  const [phone, pc] = [await device(account), await device(account)];
  phone.change({ gpa: "3.9" });
  await phone.sync.push();
  pc.change({ region: "서울" });
  await pc.sync.push();
  assert.equal(account.row?.state.profile.gpa, "3.9");
  assert.equal(account.row?.state.profile.region, "서울");
  // 늦게 저장한 PC 화면에도 휴대폰에서 고친 것이 보인다
  assert.equal(pc.screen.state.profile.gpa, "3.9");
  // 휴대폰을 다시 켜면 PC에서 고친 것이 들어온다
  await phone.sync.pull();
  assert.equal(phone.screen.state.profile.region, "서울");
  assert.equal(phone.sync.dirty(), false);
});

test("두 기기에서 담은 장학금과 저장한 공고가 모두 남고, 한쪽에서 뺀 것은 빠진다", async () => {
  const job = (id: string) => ({ id, company: "회사", title: id, sourceUrl: "https://a.kr", deadline: null, stage: "saved" as const, savedAt: "2026-12-30" });
  const withJobs = edit(start, { plan: { ...start.profile.plan, savedJobs: [job("a"), job("b")] } });
  const account = fakeAccount(withJobs);
  const [phone, pc] = [await device(account), await device(account)];
  const plan = phone.screen.state.profile.plan;
  phone.change({ plan: { ...plan, savedJobs: [job("c"), ...plan.savedJobs] } });
  pc.change({ plan: { ...plan, savedJobs: plan.savedJobs.filter((item) => item.id !== "a") } });
  await phone.sync.push();
  await pc.sync.push();
  assert.deepEqual(account.row?.state.profile.plan.savedJobs.map((item) => item.id).sort(), ["b", "c"]);
});

test("인터넷이 끊긴 사이 고친 값이 다시 열어도 이긴다", async () => {
  const account = fakeAccount(start);
  const pc = await device(account);
  account.down = true;
  pc.change({ gpa: "3.9" });
  await assert.rejects(pc.sync.push());
  const kept = pc.screen.kept;
  assert.ok(kept, "저장하지 못한 수정은 이 브라우저에 남는다");

  account.down = false;
  const phone = await device(account);
  phone.change({ credits: "15" });
  await phone.sync.push();

  const reopened = rebaseState(kept.base, kept.mine, account.row!.state);
  assert.equal(reopened.profile.gpa, "3.9");
  assert.equal(reopened.profile.credits, "15");
});

test("저장이 끝나면 사본을 지우고, 저장하는 사이 고친 것도 이어서 저장한다", async () => {
  const account = fakeAccount(start);
  const pc = await device(account);
  pc.change({ gpa: "3.6" });
  const saving = pc.sync.push();
  pc.change({ region: "인천" });
  await saving;
  assert.equal(account.row?.state.profile.region, "인천");
  assert.equal(pc.screen.kept, null);
});

test("처음 만든 계정에도 저장하고, 로그아웃한 뒤 온 답은 화면을 건드리지 않는다", async () => {
  const account = fakeAccount(null);
  const pc = await device(account);
  pc.change({ year: "2" });
  await pc.sync.push();
  assert.equal(account.row?.state.profile.year, "2");

  const phone = await device(account);
  phone.change({ year: "4" });
  await phone.sync.push();
  const late = pc.sync.pull();
  pc.sync.stop();
  await late;
  assert.equal(pc.screen.state.profile.year, "2");
});

test("저장하지 못한 사본은 그 계정에서만 다시 열린다", () => {
  const items = new Map<string, string>();
  const store = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
  writePending(store, "user-a", { base: start, mine: edit(start, { realName: "김에이" }) });
  assert.equal(readPending(store, "user-a")?.mine.profile.realName, "김에이");
  assert.equal(readPending(store, "user-b"), null);
  writePending(store, "user-a", null);
  assert.equal(readPending(store, "user-a"), null);
  // 누구의 것인지 모르는 예전 사본은 저절로 읽지 않는다
  items.set(OWNERLESS_COPY_KEY, JSON.stringify(start));
  assert.equal(readPending(store, "user-a"), null);
  items.set("kgu-manager-pending-v2:user-a", "{깨짐");
  assert.equal(readPending(store, "user-a"), null);
});

test("같은 장학금을 두 기기에서 따로 담아도 준비함과 달력에 한 번만 남는다", () => {
  const box = (id: string) => ({ id, sid: "nat1", status: "준비중", memo: "", deadline: "2027-01-07", docs: [] });
  const mark = (id: string) => ({ id, date: "2027-01-07", end: null, title: "국가장학금 마감", memo: "", url: null, ref: "sch:nat1" });
  const mine = parseManagerState({ prepared: [box("p1")], entries: [mark("e1")] });
  const theirs = parseManagerState({ prepared: [box("p2")], entries: [mark("e2")] });
  const merged = rebaseState(DEFAULT_STATE, mine, theirs);
  assert.deepEqual(merged.prepared.map((item) => item.id), ["p2"]);
  assert.deepEqual(merged.entries.map((item) => item.id), ["e2"]);
});
