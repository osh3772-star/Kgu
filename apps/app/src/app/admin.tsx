import { AdminConsole } from "@/components/site/admin-console";
import { NavLink } from "@/components/site/nav-link";
import { DocFrame } from "@/components/site/site-frame";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { isAdminAccess } from "@/lib/admin-access";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

/**
 * 관리자 콘솔 화면(owner: 웹 총괄 / staff: 학교 장학팀).
 * 내비게이션에는 관리자에게만 보이고, 모든 API는 서버가 JWT + role로 따로 막는다.
 */
export default function AdminScreen() {
  const access = useAdminAccess();
  const allowed = isAdminAccess(access);

  return (
    <DocFrame
      id="admin"
      title={access === "owner" ? "총괄 관리" : "장학팀 관리"}
      lead={
        access === "owner"
          ? "장학금 공고·익명 제보와 장학팀 권한, 수집 출처를 총괄 관리해요."
          : "공고 원문으로 AI 초안을 만들거나 직접 등록하고, 익명 제보를 처리해요."
      }
    >
      {allowed ? (
        <AdminConsole role={access} />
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
