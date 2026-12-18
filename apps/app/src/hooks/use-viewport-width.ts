import { useWindowDimensions } from "react-native";

/** 네이티브(안드로이드)에서 현재 창 너비. 웹은 use-viewport-width.web.ts가 담당한다. */
export function useViewportWidth(): number {
  return useWindowDimensions().width;
}
