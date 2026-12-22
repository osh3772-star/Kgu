import { NavLink } from "@/components/site/nav-link";
import type { AdminAccess } from "@/lib/admin-access";

/** 관리자 화면 두 곳(/admin 공고 관리, /dev 개발자 대시보드)이 같이 쓰는 조각. */

export type Notice = { readonly tone: "ok" | "err"; readonly text: string };

export function AdminNotice({ notice, onClose }: { readonly notice: Notice | null; readonly onClose: () => void }) {
  if (!notice) return null;
  return (
    <div className={`card admin-msg ${notice.tone}`} role={notice.tone === "err" ? "alert" : "status"}>
      <span>{notice.text}</span>
      <button type="button" className="btn sm" onClick={onClose}>
        닫기
      </button>
    </div>
  );
}

/** 권한을 확인하는 중이거나 볼 수 없는 계정일 때의 안내 */
export function AdminGate({ access, need }: { readonly access: AdminAccess; readonly need: "관리자" | "개발자" }) {
  if (access === "checking") {
    return (
      <p className="meta" aria-live="polite">
        권한을 확인하는 중이에요…
      </p>
    );
  }
  const hint =
    access === "signed-out"
      ? `${need} 계정으로 로그인하면 볼 수 있어요.`
      : access === "staff"
        ? "장학팀 계정은 공고 관리 화면을 쓰면 돼요."
        : "이 계정은 관리자 목록에 없어요.";
  return (
    <section className="card" aria-labelledby="admin-denied">
      <h2 id="admin-denied">{need}만 볼 수 있는 화면이에요</h2>
      <p className="card-sub">{hint}</p>
      <div className="row" style={{ marginTop: 16 }}>
        {access === "staff" ? (
          <NavLink href="/admin" className="btn primary">
            공고 관리로
          </NavLink>
        ) : (
          <NavLink href="/" className="btn primary">
            처음 화면으로
          </NavLink>
        )}
        {access === "signed-out" ? (
          <NavLink href="/login" className="btn">
            로그인
          </NavLink>
        ) : null}
      </div>
    </section>
  );
}
