"use dom";

import { ContactView } from "@/components/site/contact-view";
import { InfoView } from "@/components/site/info-view";
import { LegalView } from "@/components/site/legal-view";
import { Toast } from "@/components/site/site-frame";
import { JobsView } from "@/components/zip/jobs-view";
import { TimetableView } from "@/components/zip/timetable-view";
import { PRIVACY, TERMS } from "@/content/legal";
import type { ManagerState, VaultFileMeta } from "@/lib/manager-engine";
import { setAppSession } from "@/lib/supabase";
import { AppHostContext } from "@/state/app-host";
import { AppStoreProvider, useAppStore } from "@/state/app-store";
import { ManagerStoreProvider } from "@/state/manager-store";
import { SITE_CSS } from "@/theme/site-css";
import { useDOMImperativeHandle, type DOMImperativeFactory, type DOMProps } from "expo/dom";
import { Component, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode, type Ref } from "react";

import { APP_CSS } from "~/dom/app-css";
import { closeTopDialog, fileUrls, setHost } from "~/dom/host";
import { MoreScreen } from "~/dom/more-screen";
import { MyScreen } from "~/dom/my-screen";
import type { ApiAnswer, ApiRequest, PickedImage } from "~/lib/web-bridge";
import type { OpenSpot, WebScreen, WebSpot } from "~/lib/web-routes";

export type WebHandle = DOMImperativeFactory & {
  /** 휴대폰의 뒤로 단추: 열린 창이 있으면 닫고, 없으면 화면을 닫아 달라고 앱에 알린다 */
  readonly back: () => void;
};

/** 웹의 글꼴 규칙은 문서 전체에 걸린다. 이 칸 안으로 좁혀, PC 미리보기에서 앱 화면의 아이콘까지 바꾸지 않게 한다 */
const CSS = fileUrls(SITE_CSS).replace("html body, html body * {", ".in-app, .in-app * {") + APP_CSS;

const SCREENS: Readonly<Record<WebScreen, (spot: WebSpot) => ReactNode>> = {
  info: ({ tab, field }) => (
    <Page>
      <InfoView {...(tab ? { open: { tab, field: field ?? "" } } : {})} />
    </Page>
  ),
  my: ({ tab }) => <MyScreen tab={tab} />,
  timetable: () => <TimetableView />,
  jobs: () => <JobsView />,
  more: () => (
    <Page>
      <MoreScreen />
    </Page>
  ),
  contact: () => <ContactView />,
  privacy: () => <LegalView doc={PRIVACY} />,
  terms: () => <LegalView doc={TERMS} />,
};

function Page({ children }: { readonly children: ReactNode }) {
  return (
    <div className="site">
      <main className="main wrap">{children}</main>
      <Toast />
    </div>
  );
}

/** 앱이 새 공고를 받으면 웹 화면도 다시 읽는다 */
function FreshNotices({ at }: { readonly at: number | null }) {
  const { reloadSchedules } = useAppStore();
  const seen = useRef(at);
  useEffect(() => {
    if (seen.current === at) return;
    seen.current = at;
    reloadSchedules();
  }, [at, reloadSchedules]);
  return null;
}

/** 화면 하나가 고장 나도 웹뷰 전체가 하얗게 되지 않게 한다 */
class Guard extends Component<{ readonly children: ReactNode }, { readonly failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true };
  }
  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="app-failed" role="alert">
        <h2>화면을 열지 못했어요</h2>
        <p className="meta">넣은 정보는 그대로 있어요.</p>
        <button type="button" className="btn primary" onClick={() => this.setState({ failed: false })}>
          다시 열기
        </button>
      </div>
    );
  }
}

type Props = {
  readonly ref?: Ref<WebHandle>;
  readonly dom?: DOMProps;
  /** 보여 줄 화면. null이면 미리 떠서 기다린다 */
  readonly spot: OpenSpot | null;
  readonly state: ManagerState;
  /** state가 몇 번째로 보낸 정보인지(lib/handoff) */
  readonly version: number;
  readonly files: readonly VaultFileMeta[];
  readonly signedIn: boolean;
  readonly noticesAt: number | null;
  readonly save: (state: ManagerState, version: number) => Promise<void>;
  readonly ask: (request: ApiRequest) => Promise<ApiAnswer>;
  readonly go: (href: string) => Promise<void>;
  readonly pick: (max: number) => Promise<PickedImage[]>;
  readonly leave: () => Promise<void>;
  /** 화면을 다 그렸다. 미리 뜬 것이면 빈 글 */
  readonly shown: (screen: WebScreen | "") => Promise<void>;
};

/** 웹의 화면들을 앱 안에서 보여 주는 하나뿐인 웹뷰. 정보는 앱이 들고 있고, 여기서는 보여 주고 고친 것을 돌려준다 */
export default function WebDom({ ref, spot, state, version, files, signedIn, noticesAt, save, ask, go, pick, leave, shown }: Props) {
  setHost({ ask, go, pick });
  setAppSession(signedIn);
  // 앱이 정보를 보낼 때마다 함수가 새것으로 바뀐다. 의존성에 넣으면 끝없이 다시 부른다
  const native = useRef({ go, leave, shown });
  native.current = { go, leave, shown };
  const appHost = useMemo(() => ({ go: (href: string) => void native.current.go(href) }), []);

  const screen = spot?.screen ?? "";
  const at = spot?.at;
  const top = useRef<HTMLDivElement>(null);
  // 새 크롬은 스크롤 함수가 값을 돌려준다. 그대로 넘기면 React가 정리 함수로 알고 부르니 꼭 중괄호로 감싼다
  useLayoutEffect(() => {
    // 웹뷰에서는 문서가, PC 미리보기에서는 감싼 칸이 스크롤된다
    window.scrollTo(0, 0);
    top.current?.parentElement?.scrollTo(0, 0);
  }, [at]);
  useEffect(() => void native.current.shown(screen), [at, screen]);
  useDOMImperativeHandle(
    ref ?? null,
    (): WebHandle => ({
      back: () => {
        if (!closeTopDialog()) void native.current.leave();
      },
    }),
    [],
  );

  return (
    <div className="in-app" ref={top}>
      <style>{CSS}</style>
      <AppHostContext.Provider value={appHost}>
        <AppStoreProvider>
          <FreshNotices at={noticesAt} />
          <ManagerStoreProvider host={{ state, files, signedIn, save: (next) => void save(next, version) }}>
            {spot ? <Guard key={spot.at}>{SCREENS[spot.screen](spot)}</Guard> : null}
          </ManagerStoreProvider>
        </AppStoreProvider>
      </AppHostContext.Provider>
    </div>
  );
}
