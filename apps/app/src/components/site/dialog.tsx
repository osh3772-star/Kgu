import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * 브라우저 기본 <dialog>(showModal). 포커스 가두기·Esc 닫기·배경 비활성은 브라우저가 맡는다.
 * 닫히면 열었던 버튼으로 포커스가 돌아간다.
 */
export function Dialog({
  open,
  title,
  onClose,
  children,
  wide,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const titleId = useId();

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (open && !element.open) {
      opener.current = document.activeElement;
      element.showModal();
    } else if (!open && element.open) {
      element.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      style={wide ? { width: "min(960px, calc(100vw - 32px))" } : undefined}
      onCancel={(event) => {
        if (ref.current?.querySelector(".dd.open")) {
          event.preventDefault();
        }
      }}
      onClose={() => {
        if (opener.current instanceof HTMLElement) {
          opener.current.focus();
        }
        onClose();
      }}
      onClick={(event) => {
        // 바깥(배경)을 누르면 닫는다.
        if (event.target === ref.current) {
          ref.current?.close();
        }
      }}
    >
      {open ? (
        <>
          <h2 id={titleId}>{title}</h2>
          {children}
        </>
      ) : null}
    </dialog>
  );
}
