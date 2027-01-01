import FILE_NAMES from "~/dom/web-files.json";
import { API } from "~/lib/api";
import type { ApiAnswer, ApiRequest, PickedImage } from "~/lib/web-bridge";

/** 웹뷰 안에서 앱에 부탁하는 일. 화면이 그려질 때마다 최신 것으로 바꿔 둔다 */
type Host = {
  readonly ask: (request: ApiRequest) => Promise<ApiAnswer>;
  readonly go: (href: string) => Promise<void>;
  readonly pick: (max: number) => Promise<readonly PickedImage[]>;
};
let host: Host | null = null;
export const setHost = (next: Host): void => {
  host = next;
};

/** 웹에서는 사이트 맨 위 폴더에 있는 글꼴과 그림이, 앱에서는 앱 파일 안에 있다 */
const FILES = process.env.EXPO_BASE_URL ?? "/";
/** 저절로 업데이트된 앱이면 이 화면도 내려받은 폴더에서 열린다. 글꼴과 그림도 그 폴더에 지문 이름으로 있다(scripts/publish-update.mts) */
const updated = typeof location !== "undefined" && location.pathname.includes("/.expo-internal/");
const names: Readonly<Record<string, string>> = FILE_NAMES;
const fileUrl = (path: string): string => (updated && names[path] ? `./${names[path]}` : `${FILES}${path}`);
/** 한 번에 고를 수 있는 그림 수. 시간표는 학기마다 한 장이다 */
const PICK_MAX = 8;
/** 본문이 있으면 안 되는 답 */
const EMPTY = new Set([204, 205, 304]);

export const fileUrls = (css: string): string => css.replace(/url\('\/([^']+)/g, (_, path: string) => `url('${fileUrl(path)}`);

/** 안드로이드와 아이폰의 웹뷰 안인지. PC 미리보기에서는 보통 브라우저라 고칠 것이 없다 */
const inWebView = typeof window !== "undefined" && "ReactNativeWebView" in window;

if (typeof window !== "undefined") {
  // 링크를 그대로 두면 웹뷰가 통째로 그 사이트로 넘어가 돌아올 수 없다. 모두 앱이 연다
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const href = event.target.closest(".in-app a[href]")?.getAttribute("href");
    if (!href || href.startsWith("#")) return;
    event.preventDefault();
    void host?.go(href);
  });
}

if (inWebView) {
  window.open = (url) => {
    if (url) void host?.go(String(url));
    return null;
  };

  const send = window.fetch.bind(window);
  // 웹뷰의 요청은 출처가 없어 우리 API가 거절한다. 앱이 대신 묻는다
  window.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!host || !url.startsWith(`${API}/`)) return send(input, init);
    const request = new Request(input, init);
    const answer = await host.ask({
      method: request.method,
      path: url.slice(API.length),
      body: request.method === "GET" ? null : await request.text(),
      signedIn: request.headers.has("authorization"),
    });
    return new Response(EMPTY.has(answer.status) ? null : answer.body, { status: answer.status, headers: { "content-type": answer.type } });
  };

  // 안드로이드 웹뷰는 파일 고르기 창을 띄우지 않는다. 사진첩은 앱이 열고, 고른 그림을 그 칸에 넣어 준다
  document.addEventListener(
    "click",
    (event) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || input.type !== "file") return;
      event.preventDefault();
      void host?.pick(input.multiple ? PICK_MAX : 1).then(async (images) => {
        if (images.length === 0) return;
        const box = new DataTransfer();
        for (const { name, type, base64 } of images) {
          box.items.add(new File([await (await send(`data:${type};base64,${base64}`)).blob()], name, { type }));
        }
        input.files = box.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
    },
    true,
  );

  // React는 그림 주소를 속성으로 한 번, 값으로 한 번 넣는다. 둘 다 앱 파일의 자리로 바꾼다
  const image = HTMLImageElement.prototype;
  const inApp = (url: string): string => (url.startsWith("/") ? fileUrl(url.slice(1)) : url);
  const setAttribute = image.setAttribute;
  image.setAttribute = function setSource(name, value) {
    setAttribute.call(this, name, name === "src" ? inApp(value) : value);
  };
  const source = Object.getOwnPropertyDescriptor(image, "src");
  if (source) {
    Object.defineProperty(image, "src", {
      ...source,
      set(this: HTMLImageElement, url: string) {
        source.set?.call(this, inApp(url));
      },
    });
  }

  // 오래된 웹뷰에는 없다. 시간표 캡처의 이름표를 만들 때 쓴다
  crypto.randomUUID ??= () => {
    const hex = [...crypto.getRandomValues(new Uint8Array(16))].map((byte, at) => (at === 6 ? (byte & 15) | 64 : at === 8 ? (byte & 63) | 128 : byte).toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };
}

/** 열려 있는 창이 있으면 닫고 true. 휴대폰의 뒤로 단추는 화면보다 창을 먼저 닫아야 한다 */
export function closeTopDialog(): boolean {
  const dialog = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")].at(-1);
  if (dialog) {
    if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
    return true;
  }
  if (!document.querySelector('[role="dialog"][aria-modal="true"]')) return false;
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  return true;
}
