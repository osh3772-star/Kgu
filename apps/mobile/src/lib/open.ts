import { useNavigationContainerRef, usePathname, useRouter } from "expo-router";
import { useCallback } from "react";
import { Linking } from "react-native";

import { openLink } from "~/lib/phone";
import { targetOf, type AppPath } from "~/lib/web-routes";

/** 아래 탭에 있는 화면. 나머지는 그 위에 뜬다 */
const TABS: ReadonlySet<string> = new Set<AppPath>(["/", "/scholarships", "/calendar", "/files", "/me"]);

type Route = { readonly name: string; readonly state?: { readonly index?: number; readonly routes: readonly Route[] } | undefined };

/** 위에 뜬 화면 아래에서 보이던 탭 */
function tabUnder(routes: readonly Route[]): string | null {
  for (const { name, state } of routes) {
    if (!state) continue;
    if (name !== "(tabs)") {
      const found = tabUnder(state.routes);
      if (found) return found;
      continue;
    }
    const tab = state.routes[state.index ?? 0]?.name ?? "index";
    return tab === "index" ? "/" : `/${tab}`;
  }
  return null;
}

/**
 * 앱 안에서 옮기기. 탭에 있는 화면으로 갈 때는 위에 뜬 화면을 닫고 그 탭으로 간다.
 * 그냥 push하면 탭 전체가 한 벌 더 떠서, 오갈 때마다 화면과 웹뷰가 쌓인다.
 */
export function useGo(): (path: AppPath, params?: Readonly<Record<string, string>>) => void {
  const router = useRouter();
  const here = usePathname();
  const root = useNavigationContainerRef();
  return useCallback(
    (path, params = {}) => {
      if (!TABS.has(path)) return router.push({ pathname: path, params });
      // "나" 탭의 웹 화면을 바로 열었으면, 닫을 때 보던 자리(그 탭과 위에 떠 있던 화면)로 돌아간다
      const back = path === "/me" && params["screen"] && here !== "/me" ? { from: here, under: tabUnder(root.getRootState()?.routes ?? []) ?? "/" } : {};
      const target = { pathname: path, params: { ...params, ...back } };
      if (TABS.has(here)) router.navigate(target);
      else router.dismissTo(target);
    },
    [here, root, router],
  );
}

/** 웹의 주소를 앱의 화면으로 바꿔 연다. 바깥 사이트는 앱 안 브라우저로, 메일·전화는 그 앱으로 연다 */
export function useOpen(): (href: string) => void {
  const go = useGo();
  return useCallback(
    (href) => {
      const target = targetOf(href);
      if ("path" in target) go(target.path, target.params);
      else if (/^https?:/i.test(target.url)) openLink(target.url);
      else if (/^(mailto|tel):/i.test(target.url)) void Linking.openURL(target.url).catch(() => undefined);
    },
    [go],
  );
}
