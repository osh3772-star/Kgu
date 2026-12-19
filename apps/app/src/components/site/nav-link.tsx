import { useRouter, type Href } from "expo-router";
import type { AnchorHTMLAttributes } from "react";

import type { ShapeKind } from "@/content/screens";

type NavLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { readonly href: string };

/**
 * 사이트 안 이동 링크. 정적 HTML에서는 그냥 <a href>라 JS 없이도 이동하고,
 * 앱이 뜬 뒤에는 새로고침 없이 화면만 바꾼다. 새 탭 열기(Ctrl·⌘ 클릭)는 그대로 둔다.
 */
export function NavLink({ href, onClick, ...rest }: NavLinkProps) {
  const router = useRouter();
  return (
    <a
      {...rest}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        router.push(href as Href);
      }}
    />
  );
}

/** 받은 디자인의 원·삼각·사각 도형. 꾸밈이라 스크린리더는 읽지 않는다. */
export function Shape({ kind, className }: { readonly kind: ShapeKind; readonly className?: string }) {
  return <span className={`shape ${kind}${className ? ` ${className}` : ""}`} aria-hidden="true" />;
}

/** 새 탭으로 여는 바깥 링크 */
export function ExternalLink({
  href,
  children,
  className,
  label,
}: {
  readonly href: string;
  readonly children: string;
  readonly className?: string;
  /** 스크린리더용 이름(화면 글자를 포함해야 한다) */
  readonly label?: string;
}) {
  return (
    <a
      href={href}
      className={className}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label ?? `${children} (새 탭)`}
    >
      {children}
    </a>
  );
}
