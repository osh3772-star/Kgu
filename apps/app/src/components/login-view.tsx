import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useEffect, useState } from "react";

import { GoogleMark, KakaoMark } from "@/components/site/brand-marks";
import { NavLink } from "@/components/site/nav-link";
import { OpenOutside, useEmbeddedBrowser } from "@/components/site/open-outside";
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
import { forgetAlertsHere, turnOffAlerts } from "@/state/deadline-alerts";
import { useManager } from "@/state/manager-store";

const SIGN_OUT_WAIT_MS = 4000;

/** 로그인. 버튼 두 개와 "로그인 없이 보기" 하나만 둔다. 설명은 왜 로그인하는지와 무엇을 받지 않는지 한 줄씩만 쓴다 */
export function LoginView() {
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
    saveNow,
    notify,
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
  const [leaving, setLeaving] = useState(false);
  const kakaoPending = pending === "kakao";
  const googlePending = pending === "google";
  const isRealAccount = Boolean(user && user.provider !== "demo" && signedIn);
  const embedded = useEmbeddedBrowser();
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

  /** 방금 고친 것까지 계정에 저장하고, 이 기기의 마감 알림을 끄고 나간다. 연결이 안 되면 오래 붙잡지 않는다 */
  const handleSignOut = async () => {
    setLeaving(true);
    const saved = await Promise.race([
      Promise.all([saveNow(), turnOffAlerts()]).then(([done]) => done),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), SIGN_OUT_WAIT_MS)),
    ]);
    signOut();
    setLeaving(false);
    if (!saved) notify("마지막에 고친 내용은 이 브라우저에 두었어요. 다시 로그인하면 이어서 저장해요");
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
    void forgetAlertsHere();
    signOut();
    setDeleting(false);
    setDeleteOpen(false);
    setDeleteWord("");
    setDeleteDone(true);
  };

  return (
    <div className="lg">
      <img className="lg-art" src="/zip/login.webp" alt="" width={383} height={383} />
      <h2>{isRealAccount && user ? `${user.label}으로 로그인했어요` : "카카오·구글로 바로 시작해요"}</h2>
      <p className="lg-lead">휴대폰과 PC 어디서든 내 일정과 서류가 이어져요.</p>

      {isRealAccount ? (
        <NavLink href="/my" className="btn primary lg-btn">
          내 대학생활 보기
        </NavLink>
      ) : (
        <>
          <button type="button" className="lg-btn lg-kakao" disabled={pending !== null} aria-busy={kakaoPending} onClick={() => void handleKakao()}>
            <KakaoMark />
            <span>{kakaoPending ? "카카오로 이동하는 중…" : "카카오 로그인"}</span>
          </button>
          {embedded ? (
            <OpenOutside>
              카카오톡 같은 앱 안에서는 구글 로그인이 막혀요.{hasUserData && !isDemoPreset ? " 지금 넣은 정보를 이어 가려면 카카오로 로그인해 주세요." : ""} 구글로 하려면
            </OpenOutside>
          ) : (
            <button type="button" className="lg-btn lg-google" disabled={pending !== null} aria-busy={googlePending} onClick={() => void handleGoogle()}>
              <GoogleMark />
              <span>{googlePending ? "구글로 이동하는 중…" : "Google 계정으로 로그인"}</span>
            </button>
          )}
          <p className="lg-safe">학교 포털 비밀번호와 주민번호는 받지 않아요.</p>
          <p className="lg-safe">
            로그인하면 카카오·구글이 주는 이름과 메일 주소를 내 계정에 저장해요. <NavLink href="/privacy">개인정보처리방침</NavLink> · <NavLink href="/terms">이용약관</NavLink>
          </p>
        </>
      )}
      {authError ? (
        <p className="lg-error" role="alert">
          {authError}
        </p>
      ) : null}
      {supabaseUrl ? null : <p className="lg-safe">지금은 예시로만 볼 수 있어요.</p>}

      {signedIn ? null : confirmDemoOverwrite ? (
        <div className="lg-confirm">
          <p>지금 넣은 정보를 예시 학생 정보로 바꿀까요?</p>
          <div className="lg-row">
            <button type="button" className="btn primary" disabled={demoLoading} onClick={() => void applyDemoPreset()}>
              {demoLoading ? "불러오는 중…" : "바꾸기"}
            </button>
            <button type="button" className="btn" onClick={() => setConfirmDemoOverwrite(false)}>
              취소
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="lg-or">
            <span>또는</span>
          </p>
          <button type="button" className="lg-btn lg-look" disabled={demoLoading} onClick={handleDemoPresetClick}>
            {demoLoading ? "불러오는 중…" : "로그인 없이 예시로 보기"}
          </button>
        </>
      )}

      {user ? (
        <button type="button" className="cs-link lg-out" disabled={leaving} onClick={() => void handleSignOut()}>
          {leaving ? "저장하고 나가는 중…" : "로그아웃"}
        </button>
      ) : null}
      {deleteDone ? (
        <p className="lg-done" role="status">
          계정과 저장된 모든 데이터를 삭제했어요.
        </p>
      ) : null}

      {isRealAccount ? (
        !deleteOpen ? (
          <button
            type="button"
            className="cs-link lg-leave"
            onClick={() => {
              setDeleteOpen(true);
              setDeleteError(null);
              setDeleteWord("");
            }}
          >
            회원 탈퇴
          </button>
        ) : (
          <div className="lg-delete">
            <h3>탈퇴하기 전에 꼭 확인해 주세요</h3>
            <p>
              계정과 내 정보, 내 대학생활·인턴 저장 목록, 신청 준비함, 서류함 파일이 바로 영구 삭제돼요. 되돌릴 수 없어요. 사고에 대비한 백업에는 최대 14일 남았다가 지워지고, 서류함 파일은 백업에 없어요.
            </p>
            <label className="field">
              <span>확인을 위해 "탈퇴"라고 적어 주세요</span>
              <input type="text" value={deleteWord} autoCapitalize="none" autoCorrect="off" onChange={(event) => setDeleteWord(event.target.value)} />
            </label>
            {deleteError ? <p role="alert">{deleteError}</p> : null}
            <div className="lg-row">
              <button
                type="button"
                className="btn danger"
                disabled={deleteWord.trim() !== "탈퇴" || deleting}
                onClick={() => void handleDeleteAccount()}
              >
                {deleting ? "삭제하는 중…" : "영구 탈퇴하기"}
              </button>
              <button type="button" className="btn" disabled={deleting} onClick={() => setDeleteOpen(false)}>
                취소
              </button>
            </div>
          </div>
        )
      ) : null}
    </div>
  );
}
