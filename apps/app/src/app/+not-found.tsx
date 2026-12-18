import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BrandMark } from "@/components/brand-mark";
import { ScreenHeading } from "@/components/screen-heading";
import { SkipLink } from "@/components/skip-link";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { useScreenTitle } from "@/hooks/use-screen-title";
import { colors, radii, spacing, touchTarget } from "@/theme/tokens";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function NotFoundScreen() {
  const router = useRouter();
  const [hovered, setHovered] = useState(false);
  const titleId = "screen-title-not-found";
  useScreenTitle("페이지를 찾을 수 없어요");
  useFocusTitleOnNavigate(titleId);

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={["top", "right", "bottom", "left"]}
    >
      <SkipLink />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View role="main" nativeID="main-content" tabIndex={-1} style={styles.content}>
          <View style={styles.brandRow}>
            <BrandMark />
            <Text style={styles.brandName}>KGU 캘린더</Text>
          </View>

          <View style={styles.codeBadge}>
            <Text style={styles.codeText}>404 · 페이지 없음</Text>
          </View>
          <ScreenHeading titleId={titleId} style={styles.title}>
            페이지를 찾을 수 없어요.
          </ScreenHeading>
          <Text style={styles.body}>
            주소가 바뀌었거나 아직 만들지 않은 화면이에요. 로그인 화면에서
            다시 시작해 주세요.
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="로그인 화면으로 이동"
            onPress={() => router.replace("/login")}
            onHoverIn={() => setHovered(true)}
            onHoverOut={() => setHovered(false)}
            style={({ pressed }) => [
              styles.button,
              hovered && styles.buttonHovered,
              pressed && styles.buttonPressed,
            ]}
          >
            <Text style={styles.buttonText}>로그인 화면으로</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  content: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  brandName: {
    color: colors.ink,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  codeBadge: {
    marginTop: 36,
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.primarySoft,
  },
  codeText: {
    color: colors.primary,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  title: {
    marginTop: 16,
    color: colors.ink,
    fontSize: 40,
    lineHeight: 50,
    fontWeight: "800",
    letterSpacing: -1,
  },
  body: {
    marginTop: 14,
    maxWidth: 460,
    color: colors.inkSoft,
    fontSize: 16,
    lineHeight: 27,
    fontWeight: "500",
  },
  button: {
    marginTop: spacing.xxl,
    alignSelf: "flex-start",
    minHeight: touchTarget + 4,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    borderRadius: radii.pill,
    backgroundColor: colors.ink,
  },
  buttonHovered: {
    backgroundColor: colors.primary,
  },
  buttonPressed: {
    backgroundColor: colors.primaryPressed,
  },
  buttonText: {
    color: colors.inverse,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
  },
});
