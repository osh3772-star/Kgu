import { AdminConsole } from "@/components/site/admin-console";
import { AdminGate } from "@/components/site/admin-parts";
import { NavLink } from "@/components/site/nav-link";
import { NoticeHelper } from "@/components/site/notice-helper";
import { DocFrame } from "@/components/site/site-frame";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { isAdminAccess } from "@/lib/admin-access";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

/**
 * 공고 관리(/admin). 장학팀(staff)과 개발자(owner)가 같이 쓴다. 개발자만 하는 일은 /dev에 있다.
 * 관리자가 아니면 가상 공지로 공지 도우미를 체험한다. 체험 화면은 서버를 부르지 않는다.
 * 메뉴에는 관리자에게만 보이고, 모든 API는 서버가 JWT + role로 따로 막는다.
 */
export default function AdminScreen() {
  const access = useAdminAccess();
  const visitor = access === "signed-out" || access === "denied";
  return (
    <DocFrame
      id="admin"
      title={visitor ? "장학팀 화면 체험" : "공고 관리"}
      lead="공지를 한 번 붙여 넣으면 빠진 내용을 찾고, 학생 화면과 안내 글까지 만들어요."
    >
      {isAdminAccess(access) ? (
        <AdminConsole role={access} />
      ) : visitor ? (
        <>
          <div className="demo-banner">
            <span>가상 공지로 체험하는 화면이에요. 저장되지 않고 학생에게 보이지도 않아요.</span>
            {access === "signed-out" ? (
              <NavLink href="/login" className="btn sm">
                장학팀 로그인
              </NavLink>
            ) : null}
          </div>
          <NoticeHelper />
        </>
      ) : (
        <AdminGate access={access} need="관리자" />
      )}
    </DocFrame>
  );
}
