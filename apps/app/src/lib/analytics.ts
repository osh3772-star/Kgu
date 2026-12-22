/**
 * Google Analytics 4. 화면 조회만 보낸다.
 * 주소의 `?`·`#` 뒤에는 로그인 코드·토큰이 붙을 수 있어 항상 떼고 보낸다.
 *
 * 코드만으로는 막을 수 없어서 Google 태그(GTM-PTBJKPZD) 화면에서 꺼 둔 것. 다시 켜지 말 것:
 * - 태그 매개변수 `send_page_view=false` (켜면 `?` 뒤가 붙은 원래 주소로 조회를 하나 더 보낸다)
 * - 자동 이벤트 감지 전부 (링크 주소·내려받은 파일 이름이 나갈 수 있다)
 * - 사용자 제공 데이터 (화면의 이메일·전화번호·이름을 긁어 간다)
 */

export const GA_MEASUREMENT_ID = "G-MKNY8KB6HQ";

export interface AnalyticsWindow {
  location: { origin: string };
  dataLayer?: unknown[];
}

export interface AnalyticsDocument {
  referrer: string;
  head: { appendChild(node: never): unknown };
  createElement(tag: "script"): { async: boolean; src: string };
}

/** 다른 사이트에서 온 주소는 도메인만, 우리 사이트 주소는 경로까지만 남긴다. */
export function cleanReferrer(referrer: string, ownOrigin: string): string {
  if (!URL.canParse(referrer)) return "";
  const url = new URL(referrer);
  return url.origin === ownOrigin ? `${url.origin}${url.pathname}` : `${url.origin}/`;
}

function gtag(win: AnalyticsWindow): (...args: unknown[]) => void {
  return function push() {
    // gtag.js는 배열이 아니라 arguments 객체만 명령으로 읽는다.
    win.dataLayer?.push(arguments);
  };
}

/**
 * 지금 화면의 조회 1건을 보낸다. 처음 부를 때 태그를 불러온다.
 * 배포 주소(`siteOrigin`)가 아니면(로컬·미리보기) 아무것도 하지 않는다.
 * `pathname`은 라우터의 값을 받는다. 화면을 옮길 때 브라우저 주소는 이보다 늦게 바뀐다.
 */
export function trackPageView(
  win: AnalyticsWindow,
  doc: AnalyticsDocument,
  siteOrigin: string,
  pathname: string,
): void {
  if (win.location.origin !== siteOrigin) return;

  const send = gtag(win);
  const pageLocation = `${win.location.origin}${pathname}`;

  if (win.dataLayer === undefined) {
    win.dataLayer = [];
    send("js", new Date());
    // 태그가 자기 설정으로 먼저 시작해 아래 config는 중복으로 무시될 수 있어, 값은 set으로 넣는다.
    send("set", {
      page_referrer: cleanReferrer(doc.referrer, siteOrigin),
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    send("config", GA_MEASUREMENT_ID, { send_page_view: false, page_location: pageLocation });
    const script = doc.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
    doc.head.appendChild(script as never);
  }

  send("set", { page_location: pageLocation });
  send("event", "page_view", { page_location: pageLocation });
}
