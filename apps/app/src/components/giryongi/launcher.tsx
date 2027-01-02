import { usePathname } from "expo-router";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { GR_OPEN_CSS } from "@/theme/giryongi-css";

/** 대화창은 처음 누를 때 받는다. 모든 화면이 처음에 받는 양을 늘리지 않는다 */
const loadPanel = () => import("./chat-panel");
const ChatPanel = lazy(loadPanel);

/** 처음 질문을 채우는 화면과 로그인·관리 화면에서는 방해하지 않는다 */
const HIDDEN = /^\/(?:admin|dev|login|start)(?:\/|$)/;
/** 휴대폰에서 아래쪽에 탭이나 큰 단추가 붙는 화면 */
const LIFTED = /^\/(?:my)?$/;

/** 모든 웹 화면의 오른쪽 아래에 있는 기룡이. 휴대폰 앱은 이 틀을 쓰지 않아 나오지 않는다 */
export function GiryongiLauncher() {
  const pathname = usePathname();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  /** 한 번 열면 닫아도 이야기를 남겨 둔다 */
  const [loaded, setLoaded] = useState(false);
  const [duck, setDuck] = useState(false);
  /** 첫 화면을 한 화면쯤 내렸는지 */
  const [past, setPast] = useState(false);
  const hidden = HIDDEN.test(pathname);

  // 정적 HTML에는 없다가 화면이 뜬 뒤에 나온다
  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (hidden) setOpen(false);
  }, [hidden]);

  // 읽으려고 내리면 단추 뒤로 숨고, 올리면 다시 나온다
  useEffect(() => {
    let before = window.scrollY;
    const onScroll = () => {
      const now = window.scrollY;
      setPast(now > window.innerHeight * 0.9);
      if (Math.abs(now - before) < 12) return;
      setDuck(now > before && now > 160);
      before = now;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!ready || hidden) return null;
  return (
    <>
      <style>{GR_OPEN_CSS}</style>
      <button
        ref={buttonRef}
        type="button"
        className="gr-open"
        hidden={open}
        data-lift={LIFTED.test(pathname) ? "" : undefined}
        data-duck={duck ? "" : undefined}
        // 휴대폰 첫 화면의 큰 단추("내 정보 넣고 결과 보기")를 가리지 않게, 내린 뒤에 나온다
        data-wait={pathname === "/" && !past ? "" : undefined}
        aria-haspopup="dialog"
        aria-label="기룡이에게 물어보기"
        onPointerEnter={() => void loadPanel().catch(() => undefined)}
        onClick={() => {
          setLoaded(true);
          setOpen(true);
        }}
      >
        <img src="/giryongi/lean.webp" alt="" width={104} height={92} />
        <span>
          <i>기룡이에게&nbsp;</i>물어보기
        </span>
      </button>
      {loaded ? (
        <Suspense fallback={null}>
          <ChatPanel
            open={open}
            onClose={() => {
              setOpen(false);
              // 숨겨 둔 단추가 다시 그려진 뒤에 초점을 돌려준다
              requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }));
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
