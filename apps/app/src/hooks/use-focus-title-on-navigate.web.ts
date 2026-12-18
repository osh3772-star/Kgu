import { useEffect } from "react";

/**
 * 첫 화면 로딩 뒤 내비게이션으로 화면이 바뀌면 새 화면의 h1으로 포커스를 옮긴다.
 * 스크린리더가 새 화면 제목을 바로 읽도록 돕고, 스크롤은 건드리지 않는다.
 *
 * 가장 최근에 본 제목 id를 기억해 두고, 제목이 실제로 달라졌을 때만 포커스를 옮긴다.
 * 그래서 첫 화면을 다시 그리는 경우(개발 모드 StrictMode의 효과 두 번 실행 포함)에는
 * 포커스를 빼앗지 않는다.
 */
let lastTitleId: string | null = null;

export function useFocusTitleOnNavigate(titleId: string): void {
  useEffect(() => {
    const previousTitleId = lastTitleId;
    lastTitleId = titleId;
    if (previousTitleId === null || previousTitleId === titleId) {
      return;
    }

    const frame = requestAnimationFrame(() => {
      const title = document.getElementById(titleId);
      if (title instanceof HTMLElement) {
        title.focus({ preventScroll: true });
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [titleId]);
}
