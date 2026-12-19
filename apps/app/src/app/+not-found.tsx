import { BackgroundShapes } from "@/components/site/site-frame";
import { NavLink } from "@/components/site/nav-link";
import { SITE_NAME } from "@/content/screens";
import { useFocusTitleOnNavigate } from "@/hooks/use-focus-title-on-navigate";
import { useScreenTitle } from "@/hooks/use-screen-title";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

export default function NotFoundScreen() {
  const titleId = "screen-title-not-found";
  useScreenTitle("페이지를 찾을 수 없어요");
  useFocusTitleOnNavigate(titleId);

  return (
    <div className="site">
      <BackgroundShapes />
      <a className="skip" href="#main-content">
        본문으로 건너뛰기
      </a>
      <main id="main-content" className="home" tabIndex={-1}>
        <div className="home-in">
          <img className="home-logo" src="/brand/jangak-logo.png" alt={SITE_NAME} width={800} height={229} />
          <h1 id={titleId} tabIndex={-1}>
            페이지를 찾을 수 없어요
          </h1>
          <p className="lead">주소가 바뀌었거나 없는 화면이에요. 처음 화면에서 다시 시작해 주세요.</p>
          <div className="home-actions">
            <NavLink href="/" className="start">
              처음 화면으로
            </NavLink>
          </div>
        </div>
      </main>
    </div>
  );
}