import type { ComponentType, ReactNode } from "react";
import {
  Text,
  type StyleProp,
  type TextProps,
  type TextStyle,
} from "react-native";

type ScreenHeadingProps = {
  titleId: string;
  style: StyleProp<TextStyle>;
  children: ReactNode;
};

type HeadingTextProps = TextProps & {
  tabIndex?: number;
};

// react-native-web의 Text는 role="heading" + aria-level=1이면 실제 <h1>을 그린다.
// RN 타입에는 Text의 tabIndex가 없어서 웹 전용으로 그 부분만 넓혀 받는다.
const HeadingText = Text as unknown as ComponentType<HeadingTextProps>;

/**
 * 화면의 첫 제목(h1). 웹에서는 안쪽 div 없이 실제 <h1>텍스트로 렌더링한다.
 */
export function ScreenHeading({ titleId, style, children }: ScreenHeadingProps) {
  return (
    <HeadingText
      accessibilityRole="header"
      aria-level={1}
      nativeID={titleId}
      tabIndex={-1}
      style={style}
    >
      {children}
    </HeadingText>
  );
}
