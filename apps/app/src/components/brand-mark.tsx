import { StyleSheet, Text, View } from "react-native";

import { colors, radii } from "@/theme/tokens";

type BrandMarkProps = {
  size?: "md" | "lg";
};

/** 앱 아이콘과 같은 결의 K 모노그램. 앰버 점은 아이콘의 포인트와 맞춘다. */
export function BrandMark({ size = "md" }: BrandMarkProps) {
  const large = size === "lg";

  return (
    <View style={[styles.mark, large && styles.markLarge]}>
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[styles.letter, large && styles.letterLarge]}
      >
        K
      </Text>
      <View style={[styles.spark, large && styles.sparkLarge]} />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  markLarge: {
    width: 104,
    height: 104,
    borderRadius: 30,
  },
  letter: {
    marginRight: 2,
    color: colors.inverse,
    fontSize: 23,
    lineHeight: 28,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  letterLarge: {
    marginRight: 5,
    fontSize: 56,
    lineHeight: 66,
    letterSpacing: -1.4,
  },
  spark: {
    position: "absolute",
    top: 7,
    right: 7,
    width: 7,
    height: 7,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
  },
  sparkLarge: {
    top: 15,
    right: 15,
    width: 16,
    height: 16,
  },
});
