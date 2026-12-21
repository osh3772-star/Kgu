import { useRouter, type Href } from "expo-router";
import { useLayoutEffect, useRef, type MouseEvent } from "react";

import { BackgroundShapes, Toast } from "@/components/site/site-frame";
import { NavLink, Shape } from "@/components/site/nav-link";
import { HOME_META, SITE_NAME } from "@/content/screens";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { useScreenTitle } from "@/hooks/use-screen-title";
import { missingFields } from "@/lib/manager-engine";
import { finishMorphIntoHome, morphFromButton } from "@/lib/page-motion";
import { useManager } from "@/state/manager-store";

/** 처음 화면: 무엇을 하는 곳인지와 다음 행동(시작하기)을 3초 안에 보여 준다. */
export function HomeView() {
  const { ready, signedIn, state, files, loadDemoStudent } = useManager();
  useScreenTitle(HOME_META.title, { full: true });
  useFocusTitleOnNavigate("screen-title-home");

  const filled = ready && missingFields(state.profile).length === 0;
  const startHref = filled ? "/recommend" : "/info";
  const router = useRouter();
  const siteRef = useRef<HTMLDivElement>(null);
  const homeRef = useRef<HTMLElement>(null);

  // 카드에서 로고를 눌러 돌아온 중이면, 첫 그림 전에 겉 상자를 버튼 자리로 줄인다.
  useLayoutEffect(() => {
    const site = siteRef.current;
    const home = homeRef.current;
    if (!site || !home) return;
    const returning = document.querySelector(".morph.go") !== null;
    if (returning) site.classList.add("returning");
    finishMorphIntoHome(home);
  }, []);

  /** 받은 디자인처럼 버튼이 다음 화면 카드로 늘어나며 넘어간다. */
  const morphOut = (event: MouseEvent<HTMLAnchorElement>, href: string, label: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!morphFromButton(event.currentTarget, label)) {
      router.push(href as Href);
      return;
    }
    homeRef.current?.classList.add("leaving");
    window.setTimeout(() => {
      window.scrollTo(0, 0);
      router.push(href as Href);
    }, 300);
  };

  return (
    <div className="site" ref={siteRef}>
      <BackgroundShapes />
      <main id="main-content" className="home" tabIndex={-1} ref={homeRef}>
        <div className="home-in">
          <img
            className="home-logo enter"
            src="/brand/jangak-logo.png"
            alt={SITE_NAME}
            width={800}
            height={229}
          />
          <h1 id="screen-title-home" tabIndex={-1} className="enter-late">
            내 조건에 맞는 장학금을 찾고, 서류까지 한 번에 준비해요
          </h1>
          <div className="home-actions enter-late">
            <NavLink
              href={startHref}
              className="start"
              data-morph="start"
              onClick={(event) => morphOut(event, startHref, filled ? "이어서 하기" : "시작하기")}
            >
              {filled ? "이어서 하기" : "시작하기"}
              <small>{filled ? "내 추천 장학금 보기" : "내 정보 입력부터"}</small>
            </NavLink>
            <NavLink
              href="/vault"
              className="start alt"
              data-morph="vault"
              onClick={(event) => morphOut(event, "/vault", "서류함")}
            >
              서류함
              <small>{ready && files.length > 0 ? `서류 ${files.length}개 보관 중` : "서류 모아 두기"}</small>
            </NavLink>
          </div>
          <p className="home-note">
            {signedIn
              ? "내 계정에 저장하고 있어요. 다른 기기에서 로그인해도 이어져요."
              : "로그인 없이 바로 써요. 로그인하면 정보와 서류가 내 계정에 저장돼요."}
          </p>
          {ready && !filled && !signedIn ? (
            <p style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  void loadDemoStudent().then(() => {
                    router.push("/recommend" as Href);
                  });
                }}
              >
                입력 없이 데모 학생으로 먼저 둘러보기
              </button>
            </p>
          ) : null}

          <ol className="home-steps" aria-label="이용 순서">
            <li>
              <Shape kind="c" />
              <span>
                <strong>1 · 내 정보</strong>
                학년·성적·소득분위를 넣어요
              </span>
            </li>
            <li>
              <Shape kind="t" />
              <span>
                <strong>2 · 장학금 추천</strong>
                못 받는 건 빼고 상·중·하로 보여 줘요
              </span>
            </li>
            <li>
              <Shape kind="s" />
              <span>
                <strong>3 · 신청 준비함</strong>
                서류와 마감일을 한곳에서 챙겨요
              </span>
            </li>
          </ol>

          <nav className="home-links" aria-label="다른 화면">
            <NavLink href="/">대학생zip</NavLink>
            <NavLink href="/my">내 대학생활</NavLink>
            <NavLink href="/jobs">인턴·취업 AI</NavLink>
            <NavLink href="/calendar">일정 캘린더</NavLink>
            <NavLink href="/login">로그인</NavLink>
            <NavLink href="/privacy">개인정보처리방침</NavLink>
            <NavLink href="/terms">이용약관</NavLink>
          </nav>
        </div>
      </main>
      <Toast />
    </div>
  );
}
