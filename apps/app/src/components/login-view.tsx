import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import {
  signInWithGoogle,
  signInWithKakao,
  type OAuthSignInResult,
} from "@/lib/kakao-auth";
import { consumeReturnTo, saveReturnTo } from "@/lib/return-to";
import { useAppStore } from "@/state/app-store";
import { useManager } from "@/state/manager-store";
import { colors, radii, spacing, touchTarget } from "@/theme/tokens";

type LoginViewProps = {
  compact: boolean;
};

export function LoginView({ compact }: LoginViewProps) {
  const router = useRouter();
  const params = useLocalSearchParams<{ next?: string }>();
  const { user, signIn, signOut } = useAppStore();
  const { state } = useManager();
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();

  useEffect(() => {
    if (typeof params.next === "string" && params.next.trim()) {
      saveReturnTo(params.next);
    }
  }, [params.next]);

  const navigateAfterDemoLogin = () => {
    const target = consumeReturnTo() ?? (state.profile.plan.answered ? "/my" : "/calendar");
    router.push(target as Href);
  };

  const [pending, setPending] = useState<"kakao" | "google" | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const kakaoPending = pending === "kakao";
  const googlePending = pending === "google";

  const startOAuth = async (
    provider: "kakao" | "google",
    start: () => Promise<OAuthSignInResult>,
  ) => {
    setAuthError(null);
    setPending(provider);
    const result = await start();
    if (result.status === "unavailable") {
      // Supabase 설정이 없으면 데모 로그인으로 둘러본다.
      setPending(null);
      signIn(provider);
      navigateAfterDemoLogin();
      return;
    }
    if (result.status === "error") {
      setPending(null);
      setAuthError(result.message);
    }
    // redirecting: 제공자 화면으로 넘어가는 중이라 버튼을 그대로 잠가 둔다.
  };

  const handleKakao = () => startOAuth("kakao", signInWithKakao);
  const handleGoogle = () => startOAuth("google", signInWithGoogle);

  const handleDemoStart = () => {
    signIn("demo");
    navigateAfterDemoLogin();
  };

  return (
    <View style={[styles.card, compact && styles.cardCompact]}>
      <View style={styles.badgeRow}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>포털 계정 미수집</Text>
        </View>
        <Text style={styles.badgeHint}>
          {supabaseUrl ? "Supabase OAuth 연결됨" : "데모 세션 즉시 체험 가능"}
        </Text>
      </View>

      <Text role="heading" aria-level={2} style={[styles.heading, compact && styles.headingCompact]}>
        {user
          ? `${user.label}으로 로그인되어 있어요.`
          : "학교 포털 비밀번호 없이 3초 만에 시작해요."}
      </Text>
      <Text style={styles.body}>
        학번·주민번호·포털 계정은 받지 않아요. 로그인 후 내 학년과 아르바이트
        여부만 선택하면 놓치기 쉬운 장학금과 세금 일정을 바로 골라 드려요.
      </Text>

      <View style={styles.actions}>
        <Pressable
          role="button"
          accessibilityLabel="카카오톡으로 시작하기"
          accessibilityState={{ disabled: pending !== null, busy: kakaoPending }}
          disabled={pending !== null}
          onPress={() => void handleKakao()}
          style={({ pressed }) => [
            styles.kakaoButton,
            (pressed || kakaoPending) && styles.kakaoButtonPressed,
          ]}
        >
          <Text style={styles.kakaoButtonText}>
            {kakaoPending ? "카카오로 이동하는 중…" : "카카오톡으로 시작하기"}
          </Text>
        </Pressable>
        {authError ? (
          <Text role="alert" style={styles.errorText}>
            {authError}
          </Text>
        ) : null}

        <Pressable
          role="button"
          accessibilityLabel="구글 계정으로 시작하기"
          accessibilityState={{ disabled: pending !== null, busy: googlePending }}
          disabled={pending !== null}
          onPress={() => void handleGoogle()}
          style={({ pressed }) => [
            styles.secondaryButton,
            (pressed || googlePending) && styles.secondaryButtonPressed,
          ]}
        >
          <Text style={styles.secondaryButtonText}>
            {googlePending ? "구글로 이동하는 중…" : "Google 계정으로 시작하기"}
          </Text>
        </Pressable>

        <Pressable
          role="button"
          accessibilityLabel="데모 계정으로 바로 체험하기"
          onPress={handleDemoStart}
          style={({ pressed }) => [
            styles.ghostButton,
            pressed && styles.secondaryButtonPressed,
          ]}
        >
          <Text style={styles.ghostButtonText}>
            데모 계정으로 캘린더·AI 검수 바로 보기
          </Text>
        </Pressable>

        {user ? (
          <Pressable
            role="button"
            accessibilityLabel="로그아웃"
            onPress={signOut}
            style={({ pressed }) => [
              styles.ghostButton,
              pressed && styles.secondaryButtonPressed,
            ]}
          >
            <Text style={styles.mutedButtonText}>로그아웃</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.trustGrid, compact && styles.trustGridCompact]}>
        <View style={[styles.trustItem, compact && styles.trustItemCompact]}>
          <Text style={styles.trustTitle}>공식 원문 링크 필수</Text>
          <Text style={styles.trustDetail}>
            모든 일정은 공식 공지 주소가 있어야만 DB에 저장돼요.
          </Text>
        </View>
        <View style={[styles.trustItem, compact && styles.trustItemCompact]}>
          <Text style={styles.trustTitle}>AI 초안 + 사람 검수</Text>
          <Text style={styles.trustDetail}>
            AI가 뽑은 초안은 관리자가 원문과 대조해 승인해야 공개돼요.
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: spacing.xxl,
    padding: spacing.xxl,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  cardCompact: {
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  badge: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  badgeText: {
    color: colors.accentInk,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
  },
  badgeHint: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  heading: {
    marginTop: spacing.lg,
    color: colors.ink,
    fontSize: 24,
    lineHeight: 34,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  headingCompact: {
    fontSize: 20,
    lineHeight: 28,
  },
  body: {
    marginTop: spacing.sm,
    color: colors.inkSoft,
    fontSize: 15,
    lineHeight: 24,
    fontWeight: "500",
  },
  actions: {
    marginTop: spacing.xl,
    gap: spacing.md,
    maxWidth: 460,
  },
  // 카카오 로그인 버튼 디자인 가이드: 노란색 배경(#FEE500), 검정 85% 글자.
  kakaoButton: {
    minHeight: 48,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    backgroundColor: "#FEE500",
    alignItems: "center",
    justifyContent: "center",
  },
  kakaoButtonPressed: {
    backgroundColor: "#F0D800",
  },
  kakaoButtonText: {
    color: "rgba(0, 0, 0, 0.85)",
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "800",
  },
  errorText: {
    color: colors.inkSoft,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
  },
  secondaryButton: {
    minHeight: 48,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButtonPressed: {
    backgroundColor: colors.primarySoft,
  },
  secondaryButtonText: {
    color: colors.ink,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "700",
  },
  ghostButton: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  ghostButtonText: {
    color: colors.primary,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
  mutedButtonText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
  trustGrid: {
    marginTop: spacing.xl,
    paddingTop: spacing.xl,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  trustGridCompact: {
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    flexDirection: "column",
  },
  trustItem: {
    flex: 1,
    minWidth: 220,
    padding: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.line,
  },
  trustItemCompact: {
    minWidth: 0,
    width: "100%",
    padding: spacing.md,
  },
  trustTitle: {
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
  },
  trustDetail: {
    marginTop: spacing.xs,
    color: colors.inkSoft,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "500",
  },
});
