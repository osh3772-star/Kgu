import assert from "node:assert/strict";
import { test } from "node:test";

import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import { DEFAULT_PROFILE, DEFAULT_STATE, isReceivedActive, isSubmitted, parseManagerState, type ManagerState, type Prepared, type Scholarship } from "../src/lib/manager-engine.ts";
import { forNewRound, withPrepStatus, withReceived } from "../src/lib/received-state.ts";

const at = (day: string): number => Date.parse(`${day}T12:00:00+09:00`);
const NOW = at("2026-12-30");
const card = (id: string): Scholarship => SCHOLARSHIP_CATALOG.find((item) => item.id === id)!;
const nat1: Scholarship = { ...card("nat1"), deadline: "2027-01-07" };
const nextRound: Scholarship = { ...nat1, deadline: "2027-06-20" };
const box = (over: Partial<Prepared> = {}): Prepared => ({ id: "p1", sid: "nat1", status: "준비중", memo: "", deadline: "2027-01-07", docs: [], ...over });

test("1월에 낸 신청은 6월의 새 신청을 낸 것이 아니다", () => {
  const sent = withPrepStatus(box(), "제출 완료", NOW);
  assert.equal(sent.sentTerm, "2027-1");
  assert.equal(isSubmitted(sent, nat1), true);
  // 같은 학기의 2차 신청은 다시 내지 않아도 된다
  assert.equal(isSubmitted(sent, { ...nat1, deadline: "2027-02-25" }), true);
  assert.equal(isSubmitted(sent, nextRound), false);
  // 어느 학기 것인지 적지 않던 예전 준비함은 마감일로 안다
  assert.equal(isSubmitted(box({ status: "제출 완료" }), nextRound), false);
  // 한 번만 받는 공고는 회차가 없다
  assert.equal(isSubmitted(sent, { ...nextRound, recurring: "once" }), true);
  const again = forNewRound(sent, nextRound, at("2027-06-01"));
  assert.deepEqual([again.status, again.deadline, again.sentTerm], ["준비중", "2027-06-20", undefined]);
});

test("\"이미 받았어요\"를 되돌리면 준비함도 원래 상태로 돌아간다", () => {
  const start: ManagerState = { ...DEFAULT_STATE, prepared: [box({ status: "서류 완료" })] };
  const got = withReceived(start, nat1, true, NOW);
  assert.equal(got.prepared[0]?.status, "제출 완료");
  assert.equal(isReceivedActive(nat1, got.received, NOW), true);
  // 저장했다가 다시 읽어도 되돌릴 수 있다
  const read = parseManagerState(JSON.parse(JSON.stringify(got)));
  const undone = withReceived(read, nat1, false, NOW);
  assert.equal(undone.prepared[0]?.status, "서류 완료");
  assert.deepEqual(undone.received, []);
  // 학생이 직접 제출 완료로 바꾼 것은 되돌려도 그대로다
  const own: ManagerState = { ...DEFAULT_STATE, prepared: [withPrepStatus(box(), "제출 완료", NOW)] };
  assert.equal(withReceived(withReceived(own, nat1, true, NOW), nat1, false, NOW).prepared[0]?.status, "제출 완료");
});

test("재학 중 한 번만 받는 장학금은 다음 해에도 받은 것으로 남는다", () => {
  const got = withReceived(DEFAULT_STATE, card("cserve"), true, NOW).received;
  assert.equal(isReceivedActive(card("cserve"), got, at("2028-03-02")), true);
  // 해마다 풀리던 예전 표시도 받은 것으로 읽는다
  assert.equal(isReceivedActive(card("cserve"), ["cserve__2026-12-31"], at("2027-03-02")), true);
  const yearly = withReceived(DEFAULT_STATE, card("nat1"), true, NOW).received;
  assert.equal(isReceivedActive(card("nat1"), yearly, at("2027-05-20")), false);
});

test("유형 2는 받은 등급으로만 적고, 유형 1은 방금 적은 것만 되돌린다", () => {
  assert.deepEqual(parseManagerState({ received: ["mj2__2026-12-31", "mj1__2026-12-31"] }).received, ["mj1__2026-12-31"]);
  const profile = { ...DEFAULT_PROFILE, hasCert: true, certs: ["정보처리기사", "컴퓨터활용능력 1급"], type1Used: ["정보처리기사"] };
  const got = withReceived({ ...DEFAULT_STATE, profile }, card("mj1"), true, NOW);
  assert.deepEqual(got.profile.type1Used, ["정보처리기사", "컴퓨터활용능력 1급"]);
  const undone = withReceived(got, card("mj1"), false, NOW);
  assert.deepEqual(undone.profile.type1Used, ["정보처리기사"], "지난 학기에 받은 것은 남는다");
});
