import { AdminConsole } from "@/components/site/admin-console";
import { AdminGate } from "@/components/site/admin-parts";
import { DocFrame } from "@/components/site/site-frame";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { isAdminAccess } from "@/lib/admin-access";

export { AppErrorBoundary as ErrorBoundary } from "@/components/app-error-boundary";

/**
 * 공고 관리(/admin). 장학팀(staff)과 개발자(owner)가 같이 쓴다. 개발자만 하는 일은 /dev에 있다.
 * 메뉴에는 관리자에게만 보이고, 모든 API는 서버가 JWT + role로 따로 막는다.
 */
export default function AdminScreen() {
  const access = useAdminAccess();
  return (
    <DocFrame
      id="admin"
      title="공고 관리"
      lead="공고를 등록하고, 원문과 맞는지 확인한 것만 학생에게 공개해요."
    >
      {isAdminAccess(access) ? <AdminConsole role={access} /> : <AdminGate access={access} need="관리자" />}
    </DocFrame>
  );
}
