import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text } from "react-native";

import { colors, radii, spacing, touchTarget } from "@/theme/tokens";

/**
 * 키보드 사용자가 내비게이션을 건너뛰고 본문으로 바로 갈 수 있는 링크.
 * 평소에는 화면 밖에 있다가 포커스를 받으면 보인다. 웹에서만 렌더링한다.
 */
export function SkipLink() {
  const [focused, setFocused] = useState(false);

  if (Platform.OS !== "web") {
    return null;
  }

  // 웹에서는 href가 실제 <a>로 렌더링되어 Enter·클릭 이동을 브라우저가 처리한다.
  const webLinkProps = { href: "#main-content" };

  return (
    <Pressable
      {...webLinkProps}
      accessibilityRole="link"
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[styles.link, focused && styles.linkFocused]}
    >
      <Text style={styles.label}>본문으로 건너뛰기</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: {
    position: "absolute",
    top: -100,
    left: spacing.lg,
    zIndex: 100,
    minHeight: touchTarget,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
  },
  linkFocused: {
    top: spacing.md,
  },
  label: {
    color: colors.inverse,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
});
