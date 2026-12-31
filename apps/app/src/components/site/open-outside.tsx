import { useEffect, useState, type ReactNode } from "react";

import { isEmbeddedBrowser, kakaoOutsideUrl } from "@/lib/google-calendar-connect";
import { useAppHost } from "@/state/app-host";

/** 카카오톡·인스타그램 같은 다른 앱 안에서 열었는지. 우리 앱 안은 아니다. 미리 만들어 둔 화면과 어긋나지 않게 뜬 뒤에 정한다 */
export function useEmbeddedBrowser(): boolean {
  const ourApp = useAppHost() !== null;
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => setEmbedded(!ourApp && isEmbeddedBrowser(window.navigator.userAgent)), [ourApp]);
  return embedded;
}

/**
 * 다른 앱 안에서는 막히는 일 옆에 두는 안내. useEmbeddedBrowser가 참일 때만 그린다.
 * 카카오톡이면 단추로 바로 연다. 카카오가 약속한 길은 아니라서, 손으로 여는 방법을 늘 같이 적는다.
 */
export function OpenOutside({ children }: { readonly children: ReactNode }) {
  // 누를 때의 주소를 쓴다. 그사이 화면 안에서 자리를 옮겼을 수 있다
  const outside = (): string | null => kakaoOutsideUrl(window.navigator.userAgent, window.location.href);
  return (
    <div className="cs-note out">
      <p>{children} 메뉴에서 "다른 브라우저로 열기"를 눌러 주세요.</p>
      {outside() ? (
        <button type="button" className="btn sm" onClick={() => window.location.assign(outside() ?? window.location.href)}>
          다른 브라우저로 열기
        </button>
      ) : null}
    </div>
  );
}
