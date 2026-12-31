import type { ManagerState } from "@/lib/manager-engine.ts";
import { rebaseState } from "@/lib/state-rebase.ts";

import type { Store } from "~/lib/store.ts";

/** 이만큼 지난 정보까지 기억한다. 바뀐 칸만 새로 생기므로 많이 들고 있어도 가볍다 */
const KEEP = 500;

/**
 * 앱의 정보를 웹 화면과 주고받는다. 보낼 때마다 번호를 붙이고, 답에는 몇 번을 보고 고쳤는지가 온다.
 * 그사이 앱에서 바뀐 것(알림의 "신청했어요")이 있으면 그 위에 고친 것만 얹는다. 통째로 받으면 늦은 답이 방금 바뀐 것을 되돌린다.
 */
export function createHandoff(store: Store<ManagerState>): {
  readonly give: (state: ManagerState) => number;
  readonly take: (edited: ManagerState, seen: number) => void;
} {
  const sent = new Map<number, ManagerState>();
  let last = 0;
  return {
    give: (state) => {
      if (sent.get(last) === state) return last;
      last += 1;
      sent.set(last, state);
      sent.delete(last - KEEP);
      return last;
    },
    take: (edited, seen) =>
      store.set((now) => {
        const base = sent.get(seen);
        // 무엇을 보고 고쳤는지 모르면 앱의 것을 지킨다
        return !base ? now : base === now ? edited : rebaseState(base, edited, now);
      }),
  };
}
