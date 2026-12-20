import { usePathname } from "expo-router";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { Dialog } from "@/components/site/dialog";
import { NavLink, Shape } from "@/components/site/nav-link";
import { SCREEN_ORDER, SCREENS, SITE_NAME, type ScreenKey } from "@/content/screens";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { isAdminAccess } from "@/lib/admin-access";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { useScreenTitle } from "@/hooks/use-screen-title";
import { missingFields } from "@/lib/manager-engine";
import { animateScreenText, finishMorphIntoPage, morphToHome } from "@/lib/page-motion";
import { useManager } from "@/state/manager-store";

type Deco = { readonly cls: string; readonly style: CSSProperties };

/** 배경 도형(받은 디자인의 원·삼각·사각). 화면 가장자리에만 둔다. */
const DECO: readonly Deco[] = [
  { cls: "c", style: { width: 260, height: 260, top: -90, right: -70 } },
  { cls: "t w", style: { width: 170, height: 150, top: "42%", left: -60, transform: "rotate(-12deg)" } },
  { cls: "s", style: { width: 120, height: 120, bottom: 90, right: "6%", transform: "rotate(14deg)" } },
  { cls: "c w", style: { width: 96, height: 96, bottom: -24, left: "18%" } },
];

export function BackgroundShapes() {
  return (
    <div className="bgdeco" aria-hidden="true">
      {DECO.map((item, index) => (
        <i key={index} className={item.cls} style={item.style} />
      ))}
    </div>
  );
}

export function Toast() {
  const { toast } = useManager();
  return (
    <div className="toast" role="status" aria-live="polite">
      {toast}
    </div>
  );
}

/** 지금 어디에 저장되는지. 정적 HTML(로그인 전)과 첫 화면이 같게, 로그인이 확인된 뒤에만 바뀐다. */
export function StorageNote() {
  const { signedIn } = useManager();
  return <span>{signedIn ? "내 정보와 서류는 내 계정에 저장돼요" : "로그인 전에는 이 브라우저에만 저장돼요"}</span>;
}

export function SiteNav({ active }: { readonly active: ScreenKey | null }) {
  const pathname = usePathname();
  const { ready, files, state } = useManager();
  // 관리자 화면 링크는 관리자 목록에 있는 사람에게만 보인다(정적 HTML에는 없다).
  const adminAccess = useAdminAccess();
  const isAdmin = isAdminAccess(adminAccess);
  const listRef = useRef<HTMLUListElement>(null);

  // 좁은 화면에서는 메뉴가 가로로 넘친다. 지금 화면 탭이 보이도록 메뉴만 옆으로 민다(페이지는 그대로).
  useEffect(() => {
    const list = listRef.current;
    const current = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !current || list.scrollWidth <= list.clientWidth) return;
    list.scrollLeft = Math.max(0, current.offsetLeft - (list.clientWidth - current.offsetWidth) / 2);
  }, [active, pathname]);

  return (
    <nav aria-label="주요 화면">
      <ul className="tabs" ref={listRef}>
        {SCREEN_ORDER.map((key) => {
          const spec = SCREENS[key];
          const current = active === key || (active === null && pathname === spec.path);
          const count =
            !ready ? null : key === "prepare" ? state.prepared.length : key === "vault" ? files.length : null;
          return (
            <li key={key}>
              <NavLink
                href={spec.path}
                className={`tab${key === "login" ? " side" : ""}`}
                aria-current={current ? "page" : undefined}
              >
                {spec.step !== null ? (
                  <span className="num" aria-hidden="true">
                    {spec.step}
                  </span>
                ) : (
                  <Shape kind={spec.shape} />
                )}
                {spec.navLabel}
                {count !== null && count > 0 ? (
                  <span className="count">
                    <span className="sr-only">, </span>
                    {count}
                    <span className="sr-only">개</span>
                  </span>
                ) : null}
              </NavLink>
            </li>
          );
        })}
        {isAdmin ? (
          <li>
            <NavLink href="/admin" className="tab" aria-current={pathname === "/admin" ? "page" : undefined}>
              <Shape kind="s" />
              {adminAccess === "owner" ? "총괄 관리" : "장학팀 관리"}
            </NavLink>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}

/**
 * 장학닷컴 화면 공통 틀: 건너뛰기 링크 · 머리말(로고·내비게이션) · 단일 h1 · 본문 · 꼬리말.
 */
export function SiteFrame({
  screen,
  children,
  lead,
}: {
  readonly screen: ScreenKey;
  readonly children: ReactNode;
  /** 기본 안내 문구 대신 쓸 문구 */
  readonly lead?: ReactNode;
}) {
  const spec = SCREENS[screen];
  const titleId = `screen-title-${screen}`;
  useScreenTitle(spec.title);
  useFocusTitleOnNavigate(titleId);
  const mainRef = useRef<HTMLElement>(null);
  const { ready, state, saveError, retrySave, pendingMerge, resolveMerge, isDemoPreset, clearDemoStudent } = useManager();
  const [retrying, setRetrying] = useState(false);
  const [merging, setMerging] = useState(false);
  const [clearingDemo, setClearingDemo] = useState(false);

  const handleClearDemo = async () => {
    setClearingDemo(true);
    await clearDemoStudent();
    setClearingDemo(false);
  };

  const handleRetrySave = async () => {
    setRetrying(true);
    await retrySave();
    setRetrying(false);
  };

  const handleResolveMerge = async (choice: "merge" | "keep-account") => {
    setMerging(true);
    await resolveMerge(choice);
    setMerging(false);
  };

  // 첫 그림 전에: 시작 화면에서 넘어왔으면 버튼을 첫 카드로 늘리고, 탭을 옮겼으면 글자를 차례로 보여 준다.
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const morphed = finishMorphIntoPage(main);
    animateScreenText(main, screen, morphed);
  }, [screen]);

  return (
    <div className="site">
      <BackgroundShapes />
      <a className="skip" href="#main-content">
        본문으로 건너뛰기
      </a>
      <header className="site-header wrap">
        <div className="top">
          <NavLink
            href="/scholarship"
            className="logo-link"
            aria-label={`${SITE_NAME} 처음 화면`}
            onClick={(event) => {
              if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              const toVault = screen === "vault";
              const filled = ready && missingFields(state.profile).length === 0;
              morphToHome(mainRef.current, toVault ? "vault" : "start", toVault ? "서류함" : filled ? "이어서 하기" : "시작하기");
            }}
          >
            <img className="logo" src="/brand/jangak-logo.png" alt={SITE_NAME} width={119} height={34} />
          </NavLink>
          <nav className="hub-links" aria-label="통합 허브 이동">
            <NavLink href="/">← 대학생zip</NavLink>
            <NavLink href="/my">내 대학생활</NavLink>
            <NavLink href="/jobs">인턴·취업 AI</NavLink>
          </nav>
        </div>
        <SiteNav active={screen} />
      </header>
      <main id="main-content" className="main wrap" tabIndex={-1} ref={mainRef}>
        <div className="page-head">
          <h1 id={titleId} tabIndex={-1}>
            {spec.title}
          </h1>
          <p className="lead">{lead ?? spec.lead}</p>
        </div>
        {isDemoPreset ? (
          <div className="demo-banner" role="status">
            <span>데모 학생(경기대 3학년 예시)으로 체험 중이에요.</span>
            <button
              type="button"
              className="btn sm"
              disabled={clearingDemo}
              onClick={() => void handleClearDemo()}
            >
              {clearingDemo ? "초기화 중…" : "데모 초기화"}
            </button>
          </div>
        ) : null}
        {saveError ? (
          <div className="save-err-bar" role="alert">
            <span>내 계정에 저장하지 못했어요. 네트워크 연결을 확인한 뒤 다시 저장해 주세요.</span>
            <button
              type="button"
              className="btn sm danger"
              disabled={retrying}
              onClick={() => void handleRetrySave()}
            >
              {retrying ? "저장하는 중…" : "다시 저장"}
            </button>
          </div>
        ) : null}
        {children}
      </main>
      <Dialog
        open={pendingMerge !== null}
        title="이 브라우저에 저장된 정보가 있어요"
        onClose={() => {
          if (!merging) void handleResolveMerge("keep-account");
        }}
      >
        <p className="meta">
          로그인하기 전에 이 브라우저에서 입력한 정보
          {pendingMerge && pendingMerge.localFileCount > 0 ? `와 서류 ${pendingMerge.localFileCount}개` : ""}가 있어요. 기존 계정 데이터와 어떻게 할까요?
        </p>
        <p className="note">
          합치기를 고르면 계정 값을 우선으로 유지하고, 비어 있는 칸과 새로 추가한 일정·준비함·서류만 중복 없이 더해요.
        </p>
        <div className="modal-actions">
          <button
            type="button"
            className="btn"
            disabled={merging}
            onClick={() => void handleResolveMerge("keep-account")}
          >
            계정 데이터만 유지
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={merging}
            onClick={() => void handleResolveMerge("merge")}
          >
            {merging ? "합치는 중…" : "이 브라우저의 정보 합치기"}
          </button>
        </div>
      </Dialog>
      <SiteFooter />
      <Toast />
    </div>
  );
}

/** 모든 화면 공통 꼬리말: 사이트 이름 · 저장 위치 · 개인정보처리방침·이용약관 */
export function SiteFooter() {
  return (
    <footer className="site-footer wrap">
      <span>{SITE_NAME} · 경기대학교 학생을 위한 장학금 매니저</span>
      <span className="legal-links">
        <NavLink href="/">대학생zip</NavLink>
        <span aria-hidden="true"> · </span>
        <NavLink href="/my">내 대학생활</NavLink>
      </span>
      <StorageNote />
      <span className="legal-links">
        <NavLink href="/privacy">개인정보처리방침</NavLink>
        <span aria-hidden="true"> · </span>
        <NavLink href="/terms">이용약관</NavLink>
      </span>
    </footer>
  );
}

/** 화면 순서에 없는 안내 문서(개인정보처리방침·이용약관)용 틀. 머리말·꼬리말은 다른 화면과 같다. */
export function DocFrame({
  id,
  title,
  lead,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly lead: string;
  readonly children: ReactNode;
}) {
  const titleId = `screen-title-${id}`;
  useScreenTitle(title);
  useFocusTitleOnNavigate(titleId);
  return (
    <div className="site">
      <BackgroundShapes />
      <a className="skip" href="#main-content">
        본문으로 건너뛰기
      </a>
      <header className="site-header wrap">
        <div className="top">
          <NavLink href="/scholarship" className="logo-link" aria-label={`${SITE_NAME} 처음 화면`}>
            <img className="logo" src="/brand/jangak-logo.png" alt={SITE_NAME} width={119} height={34} />
          </NavLink>
          <nav className="hub-links" aria-label="통합 허브 이동">
            <NavLink href="/">← 대학생zip</NavLink>
            <NavLink href="/my">내 대학생활</NavLink>
            <NavLink href="/jobs">인턴·취업 AI</NavLink>
          </nav>
        </div>
        <SiteNav active={null} />
      </header>
      <main id="main-content" className="main wrap" tabIndex={-1}>
        <div className="page-head">
          <h1 id={titleId} tabIndex={-1}>
            {title}
          </h1>
          <p className="lead">{lead}</p>
        </div>
        {children}
      </main>
      <SiteFooter />
      <Toast />
    </div>
  );
}
