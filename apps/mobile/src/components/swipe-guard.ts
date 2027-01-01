import { useMemo, useRef } from "react";

/** 민 지 이만큼 안에는 누른 것으로 치지 않는다 */
const JUST_MS = 500;

/**
 * 밀고 손을 뗄 때 누른 것으로도 치는 일이 있다(2027-01-01 가상 아이폰에서 밀어 담았는데 상세까지 열렸다).
 * swiping을 Swipeable에 넘기고, 누를 때 할 일은 press로 감싼다.
 */
export function useSwipeGuard() {
  const last = useRef(0);
  return useMemo(() => {
    const moved = (): void => {
      last.current = Date.now();
    };
    return {
      swiping: { onSwipeableOpenStartDrag: moved, onSwipeableWillOpen: moved, onSwipeableCloseStartDrag: moved, onSwipeableWillClose: moved },
      press: (run: () => void) => (): void => {
        if (Date.now() - last.current > JUST_MS) run();
      },
    };
  }, []);
}
