import { useEffect } from "react";

import { SITE_NAME } from "@/content/screens";

/** 웹 브라우저 탭 제목을 화면 이름으로 바꾼다. full이면 제목을 그대로 쓴다. */
export function useScreenTitle(title: string, options?: { readonly full?: boolean }): void {
  const full = options?.full ?? false;
  useEffect(() => {
    document.title = full ? title : `${title} · ${SITE_NAME}`;
  }, [title, full]);
}
