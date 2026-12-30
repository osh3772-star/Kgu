import {
  isSubmitted,
  parseReceived,
  receivedKey,
  type ManagerState,
  type Prepared,
  type PrepStatus,
  type Scholarship,
} from "./manager-engine.ts";
import { withType1Received } from "./mirae-jobkki.ts";
import { applyTerm } from "./school-term.ts";

/**
 * "이미 받았어요"(received)와 신청 준비함의 "제출 완료"는 같은 신청을 두 곳에서 말하는 것이라 같이 움직인다.
 * 둘 다 그 회차의 이야기다. 1월에 낸 국가장학금 때문에 6월의 새 신청이 할 일에서 빠지면 안 된다.
 */

function kstDay(nowMs: number): string {
  return new Date(nowMs + 9 * 3_600_000).toISOString().slice(0, 10);
}

/** 준비함 진행 상태를 바꾼다. 냈으면 어느 학기 신청인지 같이 적어 둔다 */
export function withPrepStatus(item: Prepared, status: PrepStatus, nowMs: number): Prepared {
  const { sentTerm: _sent, statusBefore: _before, ...rest } = item;
  return status === "제출 완료"
    ? { ...rest, status, sentTerm: applyTerm(item.deadline || kstDay(nowMs)) }
    : { ...rest, status };
}

/** 지난 회차에 낸 장학금을 이번 회차 준비로 되돌린다. 고른 서류와 메모는 그대로 둔다 */
export function forNewRound(item: Prepared, scholarship: Pick<Scholarship, "deadline">, nowMs: number): Prepared {
  return { ...withPrepStatus(item, "준비중", nowMs), deadline: scholarship.deadline ?? "" };
}

/** "이미 받았어요"를 켜거나 되돌린다. 켤 때 제출 완료로 바꾼 준비함은 되돌릴 때 원래 상태로 돌아간다 */
export function withReceived(state: ManagerState, scholarship: Scholarship, received: boolean, nowMs: number): ManagerState {
  const { id } = scholarship;
  const profile = id === "mj1" ? withType1Received(state.profile, received) : state.profile;
  const others = state.received.filter((key) => key !== id && !key.startsWith(`${id}__`));
  const prepared = state.prepared.map((item): Prepared => {
    if (item.sid !== id) return item;
    if (received) {
      return isSubmitted(item, scholarship)
        ? item
        : { ...withPrepStatus(item, "제출 완료", nowMs), statusBefore: item.status };
    }
    return item.statusBefore ? withPrepStatus(item, item.statusBefore, nowMs) : item;
  });
  return {
    ...state,
    profile,
    prepared,
    received: received ? parseReceived([receivedKey(scholarship, nowMs), ...others]) : others,
  };
}
