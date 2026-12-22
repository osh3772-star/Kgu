import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { usePageRestored } from "@/hooks/use-page-restored";
import { deleteMyAccount } from "@/lib/account-api";
import {
  signInWithGoogle,
  signInWithKakao,
  type OAuthSignInResult,
} from "@/lib/kakao-auth";
import { consumeReturnTo, saveReturnTo } from "@/lib/return-to";
import { getSupabase } from "@/lib/supabase";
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
  const {
    state,
    signedIn,
    isDemoPreset,
    hasUserData,
    loadDemoStudent,
    clearAllLocalData,
  } = useManager();
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();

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
  const [confirmDemoOverwrite, setConfirmDemoOverwrite] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteWord, setDeleteWord] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteDone, setDeleteDone] = useState(false);
  const kakaoPending = pending === "kakao";
  const googlePending = pending === "google";
  const isRealAccount = Boolean(user && user.provider !== "demo" && signedIn);
  usePageRestored(() => setPending(null));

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

  const applyDemoPreset = async () => {
    setDemoLoading(true);
    setConfirmDemoOverwrite(false);
    await loadDemoStudent();
    setDemoLoading(false);
    router.push("/my" as Href);
  };

  const handleDemoPresetClick = () => {
    if (signedIn) return;
    if (hasUserData && !isDemoPreset) {
      setConfirmDemoOverwrite(true);
      return;
    }
    void applyDemoPreset();
  };

  const handleDeleteAccount = async () => {
    if (deleteWord.trim() !== "탈퇴" || deleting) return;
    setDeleteError(null);
    setDeleting(true);
    const client = getSupabase();
    if (!client) {
      setDeleting(false);
      setDeleteError("로그인 연결을 확인하지 못했어요.");
      return;
    }
    const { data } = await client.auth.getSession();
    const token = data.session?.access_token?.trim() ?? "";
    if (!token) {
      setDeleting(false);
      setDeleteError("로그인이 끝났어요. 다시 로그인한 뒤 시도해 주세요.");
      return;
    }
    const result = await deleteMyAccount(apiUrl, token);
    if (!result.ok) {
      setDeleting(false);
      setDeleteError(result.message);
      return;
    }
    await clearAllLocalData();
    signOut();
    setDeleting(false);
    setDeleteOpen(false);
    setDeleteWord("");
    setDeleteDone(true);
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
        주민번호·포털 계정은 받지 않아요. 학번은 제출 서류를 쓸 때만 골라서 넣어요. 로그인 후 내 학년과 아르바이트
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

        {signedIn ? null : confirmDemoOverwrite ? (
          <View style={styles.confirmBox}>
            <Text style={styles.confirmText}>
              현재 입력된 정보를 경기대 3학년 데모 학생 예시로 바꿀까요?
            </Text>
            <View style={styles.confirmActions}>
              <Pressable
                role="button"
                accessibilityLabel="데모 학생 예시로 바꾸기"
                disabled={demoLoading}
                onPress={() => void applyDemoPreset()}
                style={({ pressed }) => [
                  styles.smallPrimaryButton,
                  pressed && styles.secondaryButtonPressed,
                ]}
              >
                <Text style={styles.smallPrimaryButtonText}>
                  {demoLoading ? "불러오는 중…" : "바꾸기"}
                </Text>
              </Pressable>
              <Pressable
                role="button"
                accessibilityLabel="취소"
                onPress={() => setConfirmDemoOverwrite(false)}
                style={styles.smallGhostButton}
              >
                <Text style={styles.mutedButtonText}>취소</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable
            role="button"
            accessibilityLabel="데모 학생 프로필과 서류 한 번에 체험하기"
            disabled={demoLoading}
            onPress={handleDemoPresetClick}
            style={({ pressed }) => [
              styles.ghostButton,
              pressed && styles.secondaryButtonPressed,
            ]}
          >
            <Text style={styles.ghostButtonText}>
              {demoLoading ? "불러오는 중…" : "데모 학생 프로필·서류까지 한 번에 체험하기"}
            </Text>
          </Pressable>
        )}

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

        {deleteDone ? (
          <Text role="status" style={styles.doneText}>
            계정과 저장된 모든 데이터를 삭제했어요.
          </Text>
        ) : null}

        {isRealAccount ? (
          <View style={styles.dangerBox}>
            {!deleteOpen ? (
              <Pressable
                role="button"
                accessibilityLabel="회원 탈퇴 열기"
                onPress={() => {
                  setDeleteOpen(true);
                  setDeleteError(null);
                  setDeleteWord("");
                }}
                style={({ pressed }) => [
                  styles.dangerOutlineButton,
                  pressed && styles.dangerButtonPressed,
                ]}
              >
                <Text style={styles.dangerOutlineText}>
                  회원 탈퇴 (계정·저장 데이터 삭제)
                </Text>
              </Pressable>
            ) : (
              <View style={styles.dangerInner}>
                <Text style={styles.dangerTitle}>회원 탈퇴 전 꼭 확인해 주세요</Text>
                <Text style={styles.dangerDesc}>
                  계정과 내 정보, 내 대학생활·인턴 저장 목록, 신청 준비함, 서류함 파일이 즉시 영구 삭제돼요. 되돌릴 수 없어요.
                </Text>
                <TextInput
                  accessibilityLabel="탈퇴 확인어 입력"
                  value={deleteWord}
                  onChangeText={setDeleteWord}
                  placeholder="확인을 위해 '탈퇴'를 입력하세요"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.confirmInput}
                />
                {deleteError ? (
                  <Text role="alert" style={styles.dangerError}>
                    {deleteError}
                  </Text>
                ) : null}
                <View style={styles.confirmActions}>
                  <Pressable
                    role="button"
                    accessibilityLabel="영구 탈퇴하기"
                    accessibilityState={{ disabled: deleteWord.trim() !== "탈퇴" || deleting }}
                    disabled={deleteWord.trim() !== "탈퇴" || deleting}
                    onPress={() => void handleDeleteAccount()}
                    style={({ pressed }) => [
                      styles.dangerFillButton,
                      (deleteWord.trim() !== "탈퇴" || deleting) && styles.buttonDisabled,
                      pressed && styles.dangerButtonPressed,
                    ]}
                  >
                    <Text style={styles.dangerFillText}>
                      {deleting ? "삭제하는 중…" : "영구 탈퇴하기"}
                    </Text>
                  </Pressable>
                  <Pressable
                    role="button"
                    accessibilityLabel="탈퇴 취소"
                    disabled={deleting}
                    onPress={() => {
                      setDeleteOpen(false);
                      setDeleteWord("");
                      setDeleteError(null);
                    }}
                    style={styles.smallGhostButton}
                  >
                    <Text style={styles.mutedButtonText}>취소</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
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
  confirmBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    gap: spacing.sm,
  },
  confirmText: {
    color: colors.accentInk,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
  confirmActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  smallPrimaryButton: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.sm,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  smallPrimaryButtonText: {
    color: colors.inverse,
    fontSize: 14,
    fontWeight: "700",
  },
  smallGhostButton: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  doneText: {
    color: colors.ok,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
  dangerBox: {
    marginTop: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  dangerOutlineButton: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.no,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  dangerOutlineText: {
    color: colors.no,
    fontSize: 14,
    fontWeight: "700",
  },
  dangerInner: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.noSoft,
    borderWidth: 1,
    borderColor: colors.no,
    gap: spacing.sm,
  },
  dangerTitle: {
    color: colors.no,
    fontSize: 15,
    fontWeight: "800",
  },
  dangerDesc: {
    color: colors.ink,
    fontSize: 13,
    lineHeight: 20,
  },
  confirmInput: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.no,
    backgroundColor: colors.surface,
    color: colors.ink,
    fontSize: 16,
  },
  dangerError: {
    color: colors.no,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "700",
  },
  dangerFillButton: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.sm,
    backgroundColor: colors.no,
    alignItems: "center",
    justifyContent: "center",
  },
  dangerFillText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  dangerButtonPressed: {
    opacity: 0.85,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
});
