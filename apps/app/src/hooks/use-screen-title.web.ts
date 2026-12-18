import { useEffect } from "react";

/** 웹 브라우저 탭 제목을 화면 이름으로 바꾼다. */
export function useScreenTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · KGU 캘린더`;
  }, [title]);
}
