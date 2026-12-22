import { usePathname } from "expo-router";
import { useEffect } from "react";

import { SITE_ORIGIN } from "@/content/zip";
import { trackPageView } from "@/lib/analytics";

/** 관리자가 드나든 화면은 학생이 무엇에 관심 있는지와 상관없어 세지 않는다. */
const NOT_COUNTED: ReadonlySet<string> = new Set(["/admin", "/dev"]);

/** 화면 주소(경로)가 바뀔 때마다 조회를 보낸다. 그리는 것은 없다. */
export function PageAnalytics() {
  const pathname = usePathname();

  useEffect(() => {
    if (!NOT_COUNTED.has(pathname)) trackPageView(window, document, SITE_ORIGIN, pathname);
  }, [pathname]);

  return null;
}
