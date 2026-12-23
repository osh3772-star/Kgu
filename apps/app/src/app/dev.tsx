import { AdminGate } from "@/components/site/admin-parts";
import { DevConsole } from "@/components/site/dev-console";
import { DocFrame } from "@/components/site/site-frame";
import { useAdminAccess } from "@/hooks/use-admin-access";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

/**
 * 개발자 대시보드(/dev). 관리자 중 owner만 본다. owner는 웹에서 만들 수 없고 데이터베이스에서만 정한다.
 * 공고를 등록하고 검수하는 일은 /admin에 있다. 여기는 사이트가 잘 돌아가는지 보고 고치는 곳이다.
 */
export default function DevScreen() {
  const access = useAdminAccess();
  return (
    <DocFrame id="dev" title="개발자 대시보드" lead="누가 와서 무엇에 관심을 두는지, 사이트가 잘 돌아가는지 한곳에서 봐요.">
      {access === "owner" ? <DevConsole /> : <AdminGate access={access} need="개발자" />}
    </DocFrame>
  );
}
