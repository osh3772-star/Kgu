import { useEffect } from "react";

/**
 * 다른 사이트(카카오·구글)로 떠났다가 뒤로 가기로 돌아와, 떠날 때 화면이 그대로 되살아났을 때(bfcache) 부른다.
 * 화면이 새로 뜨지 않아 "이동하는 중…"으로 잠근 버튼이 남기 때문에 여기서 풀어 준다.
 * 처음 받은 함수만 쓰므로 상태를 되돌리는 일(setState)에만 쓴다.
 */
export function usePageRestored(onRestore: () => void): void {
  useEffect(() => {
    const handle = (event: PageTransitionEvent) => {
      if (event.persisted) onRestore();
    };
    window.addEventListener("pageshow", handle);
    return () => window.removeEventListener("pageshow", handle);
  }, []);
}
