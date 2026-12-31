import { Dimensions, useWindowDimensions } from "react-native";

import { sizeOf, type Size } from "~/lib/size";

export const useSize = (): Size => sizeOf(useWindowDimensions());

/** 태블릿이나 펼친 접는 폰인지. 안드로이드가 큰 화면이라고 부르는 기준(짧은 쪽 600)과 같다 */
export function isBigScreen(): boolean {
  const { width, height } = Dimensions.get("screen");
  return Math.min(width, height) >= 600;
}

/** 문구에 쓰는 이름. 태블릿에서 "이 휴대폰"이라고 하면 다른 기기를 말하는 줄 안다 */
export const DEVICE = isBigScreen() ? "기기" : "휴대폰";
