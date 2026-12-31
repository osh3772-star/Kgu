import { colors } from "@/theme/tokens";
import type { ViewStyle } from "react-native";

/** 색은 웹과 같은 것을 쓴다. 제목 글꼴만 넣고, 본문은 휴대폰의 글꼴을 써서 글자 크기 설정을 따른다 */
export const c = { ...colors, night: "#0F2B49", sky: "#C9DCF0" };
export const DISPLAY = "BRR";

export const card: ViewStyle = {
  padding: 18,
  gap: 6,
  borderRadius: 22,
  borderCurve: "continuous",
  backgroundColor: c.surface,
  boxShadow: "0 2px 0 rgba(22, 59, 99, 0.08)",
};
