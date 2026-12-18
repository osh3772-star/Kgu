import type { ReactNode } from "react";
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
} from "react-native";

type ScreenHeadingProps = {
  titleId: string;
  style: StyleProp<TextStyle>;
  children: ReactNode;
};

/**
 * 화면의 첫 제목(h1).
 * 안드로이드에서는 header 역할의 View로 감싸고, 웹(`.web.tsx`)에서는 실제 h1으로 그린다.
 */
export function ScreenHeading({ titleId, style, children }: ScreenHeadingProps) {
  return (
    <View
      accessibilityRole="header"
      aria-level={1}
      nativeID={titleId}
      tabIndex={-1}
      style={styles.wrapper}
    >
      <Text style={style}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignSelf: "stretch",
  },
});
