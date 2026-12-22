import { usePathname } from "expo-router";
import { useEffect, useId, useRef, useState } from "react";

import { NavLink } from "@/components/site/nav-link";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { isAdminAccess } from "@/lib/admin-access";
import { useManager } from "@/state/manager-store";

/** 오른쪽 위 메뉴. 모든 화면이 같은 항목·같은 순서·같은 모양을 쓴다. */
export const TOP_MENU: readonly { readonly href: string; readonly label: string; readonly also?: readonly string[] }[] = [
  { href: "/my", label: "내 대학생활", also: ["/info"] },
  { href: "/recommend", label: "장학·지원금", also: ["/prepare", "/vault"] },
  { href: "/jobs", label: "인턴·취업" },
  { href: "/timetable", label: "시간표" },
  { href: "/calendar", label: "캘린더" },
];

function AdminItems() {
  const pathname = usePathname();
  const access = useAdminAccess();
  if (!isAdminAccess(access)) return null;
  const items = [{ href: "/admin", label: "공고 관리" }, ...(access === "owner" ? [{ href: "/dev", label: "개발자" }] : [])];
  return items.map((item) => (
    <li key={item.href}>
      <NavLink href={item.href} aria-current={pathname === item.href ? "page" : undefined}>
        {item.label}
      </NavLink>
    </li>
  ));
}

/**
 * 넓은 화면에서는 글자 메뉴 한 줄, 좁은 화면에서는 "메뉴" 단추 하나로 접는다.
 * 지금 화면은 aria-current="page", 그 화면이 속한 묶음(장학·지원금 아래 준비함 등)은 "true"로 밑줄만 같게 보인다.
 */
export function TopMenu({ withAdmin = false }: { readonly withAdmin?: boolean }) {
  const pathname = usePathname();
  const { signedIn } = useManager();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !navRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const onLogin = pathname === "/login";
  const loginHref = onLogin || pathname === "/" ? "/login" : `/login?next=${pathname}`;
  // 로그인하면 "내 계정"을 따로 두지 않는다. 내 대학생활 하나로 들어가고, 계정 관리는 그 화면 아래에 있다.
  const currentOf = (item: (typeof TOP_MENU)[number]) => {
    // 내 정보(/info)는 내 대학생활 안의 "정보 넣기"라 내 대학생활 밑줄만 같이 켠다.
    // 장학·지원금은 아래 줄(찾기·준비함·서류함)이 "page"를 갖고, 위 메뉴는 묶음 표시만 한다.
    if (pathname === item.href && item.href !== "/recommend") return "page" as const;
    if (pathname === item.href || item.also?.includes(pathname)) return "true" as const;
    if (signedIn && onLogin && item.href === "/my") return "true" as const;
    return undefined;
  };

  return (
    <nav className="tmenu" aria-label="주요 화면" ref={navRef}>
      <button
        type="button"
        className="tmenu-btn"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
      >
        메뉴
      </button>
      <ul id={listId} className={open ? "tmenu-open" : undefined}>
        {TOP_MENU.map((item) => (
          <li key={item.href}>
            <NavLink
              href={item.href}
              aria-current={currentOf(item)}
            >
              {item.label}
            </NavLink>
          </li>
        ))}
        {withAdmin ? <AdminItems /> : null}
        {signedIn ? null : (
          <li className="tmenu-login">
            <NavLink href={loginHref} aria-current={onLogin ? "page" : undefined}>
              로그인
            </NavLink>
          </li>
        )}
      </ul>
    </nav>
  );
}
