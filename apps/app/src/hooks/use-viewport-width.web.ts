import { useSyncExternalStore } from "react";

/**
 * 웹에서 현재 창 너비.
 *
 * 정적 렌더링 뒤 react-native-web의 useWindowDimensions가 첫 너비를 붙잡는 경우가 있어
 * 실제 window.innerWidth를 구독한다. 서버 스냅샷은 모바일 기준(390px)으로 두어
 * 미리 그린 HTML이 좁은 화면에서도 넘치지 않게 하고, 넓은 화면은 하이드레이션 뒤 2단으로 펼친다.
 */
const SERVER_REFERENCE_WIDTH = 390;

function subscribe(onStoreChange: () => void): () => void {
  window.addEventListener("resize", onStoreChange);
  return () => window.removeEventListener("resize", onStoreChange);
}

function getSnapshot(): number {
  return window.innerWidth;
}

function getServerSnapshot(): number {
  return SERVER_REFERENCE_WIDTH;
}

export function useViewportWidth(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
