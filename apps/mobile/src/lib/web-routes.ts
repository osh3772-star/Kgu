/** "나" 탭의 웹뷰가 보여 주는 화면과 그 제목 */
export const WEB_SCREENS = {
  info: "내 정보",
  my: "학점과 필수과목",
  timetable: "시간표",
  jobs: "인턴·취업",
  more: "더 찾아보기",
  contact: "문의하기",
  privacy: "개인정보처리방침",
  terms: "이용약관",
} as const;
export type WebScreen = keyof typeof WEB_SCREENS;
export const isWebScreen = (name: unknown): name is WebScreen => typeof name === "string" && Object.hasOwn(WEB_SCREENS, name);

/** 웹뷰에서 열 자리. tab과 field는 그 화면 안에서 바로 펼칠 곳이다 */
export type WebSpot = { readonly screen: WebScreen; readonly tab?: string; readonly field?: string };
/** 연 화면. at이 다르면 같은 자리라도 새로 연 것이다(두 번째로 "소득분위 넣기"를 눌러도 그 칸에 커서가 간다) */
export type OpenSpot = WebSpot & { readonly at: number };

type Params = Readonly<Record<string, string>>;
export type AppPath = "/" | "/scholarships" | "/calendar" | "/files" | "/me" | "/alerts" | "/start" | "/login" | "/account" | "/entry" | "/scan" | "/submit" | "/scholarship/[id]";
export type Target = { readonly path: AppPath; readonly params: Params } | { readonly url: string };

export const SITE = "https://kgu-calendar.pages.dev";
const app = (path: AppPath, params: Params = {}): Target => ({ path, params });
const web = (screen: WebScreen, params: Params = {}): Target => app("/me", { ...params, screen });

/** 내 대학생활(/my)의 칸 → 앱의 자리. 할 일의 단추는 "#credits"처럼 칸만 적어 보낸다 */
const MY: Readonly<Record<string, Target>> = {
  "#credits": web("my", { tab: "credits" }),
  "#plan": web("my", { tab: "plan" }),
  "#money": web("info", { tab: "family", field: "bracket" }),
  "#jobs": web("jobs"),
  "#days": app("/calendar"),
};

/** 웹의 주소를 앱의 자리로 바꾼다. 앱에 없는 화면과 바깥 사이트는 주소 그대로 연다 */
export function targetOf(href: string): Target {
  let url: URL;
  try {
    url = new URL(href.startsWith("#") ? `/my${href}` : href, SITE);
  } catch {
    return app("/");
  }
  if (url.origin !== SITE) return { url: href };
  const query = Object.fromEntries(url.searchParams);
  const name = url.pathname.replace(/^\/|\/$/g, "");
  // 웹의 /my는 할 일이 먼저 나오는 화면이고, 앱에서는 할 일이 첫 탭이다
  if (name === "my") return MY[url.hash] ?? app("/");
  if (isWebScreen(name)) return web(name, query);
  switch (name) {
    case "":
      return app("/");
    case "me":
      return app("/me", query);
    case "calendar":
      return url.hash === "#alerts" ? app("/alerts") : app("/calendar");
    case "recommend":
      return query["open"] ? app("/scholarship/[id]", { id: query["open"] }) : app("/scholarships");
    case "prepare":
    case "vault":
      return app("/files");
    case "start":
    case "login":
      return app(`/${name}`);
    default:
      return { url: url.href };
  }
}

/** 앱 안 웹 화면이 부를 수 있는 우리 API. 여기 없으면 보내지 않는다 */
const ALLOWED: Readonly<Record<string, "GET" | "POST">> = {
  "/api/schedules": "GET",
  "/api/jobs": "GET",
  "/api/kosaf": "GET",
  "/api/youth-policies": "GET",
  "/api/jobs/recommend": "POST",
  "/api/timetable/read": "POST",
  "/api/contact": "POST",
};

/** 허락한 요청이면 물음표 뒤를 뺀 경로, 아니면 null */
export function allowedPath(method: string, path: string): string | null {
  const [name = ""] = path.split("?");
  return Object.hasOwn(ALLOWED, name) && ALLOWED[name] === method ? name : null;
}
