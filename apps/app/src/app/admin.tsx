import { CalendarView } from "@/components/calendar-view";
import { NavLink } from "@/components/site/nav-link";
import { DocFrame } from "@/components/site/site-frame";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { useViewportWidth } from "@/hooks/use-viewport-width";
import { layout } from "@/theme/tokens";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

/**
 * 관리자 · AI 공지 검수 화면. 내비게이션에는 관리자에게만 보이고,
 * 관리자 목록(public.admins)에 없는 사람에게는 내용을 그리지 않는다.
 * 검수 API는 서버가 관리자 키로 따로 막는다(화면을 숨기는 것만으로 막지 않는다).
 */
export default function AdminScreen() {
  const access = useAdminAccess();
  const width = useViewportWidth();

  return (
    <DocFrame id="admin" title="관리자 검수" lead="공지 원문으로 AI 초안을 만들고, 원문과 대조해 승인하거나 반려해요.">
      {access === "admin" ? (
        <CalendarView mode="admin" compact={width < layout.compactBreakpoint} width={Math.min(width, layout.maxWidth)} />
      ) : access === "checking" ? (
        <p className="meta" aria-live="polite">
          권한을 확인하는 중이에요…
        </p>
      ) : (
        <section className="card" aria-labelledby="admin-denied">
          <h2 id="admin-denied">관리자만 볼 수 있는 화면이에요</h2>
          <p className="card-sub">
            {access === "signed-out"
              ? "관리자 계정으로 로그인하면 볼 수 있어요."
              : "이 계정은 관리자 목록에 없어요."}
          </p>
          <div className="row" style={{ marginTop: 16 }}>
            <NavLink href="/" className="btn primary">
              처음 화면으로
            </NavLink>
            {access === "signed-out" ? (
              <NavLink href="/login" className="btn">
                로그인
              </NavLink>
            ) : null}
          </div>
        </section>
      )}
    </DocFrame>
  );
}
