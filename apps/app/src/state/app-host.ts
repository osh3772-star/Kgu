import { useRouter, type Href } from "expo-router";
import { createContext, useCallback, useContext } from "react";

/** 앱(apps/mobile) 안에 넣은 웹 화면에서 앱이 대신해 주는 것(docs/app-plan.md). 웹사이트에서는 늘 null이다 */
export type AppHost = {
  /** 사이트 안의 주소로 옮긴다. 앱 안의 웹 화면에는 주소가 없어 앱이 화면을 바꾼다 */
  readonly go: (href: string) => void;
};

export const AppHostContext = createContext<AppHost | null>(null);

export const useAppHost = (): AppHost | null => useContext(AppHostContext);

/** 사이트 안에서 옮기기. 웹에서는 주소를 바꾸고, 앱 안에서는 앱에 맡긴다 */
export function useGo(): (href: string) => void {
  const router = useRouter();
  const host = useAppHost();
  return useCallback((href) => (host ? host.go(href) : router.push(href as Href)), [host, router]);
}
