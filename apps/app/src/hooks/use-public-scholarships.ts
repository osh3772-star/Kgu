import { useEffect, useState } from "react";

import { fetchPublicScholarships, type PublicScholarshipList } from "@/lib/live-data";

export type PublicScholarshipsState =
  | { readonly status: "off" }
  | { readonly status: "loading" }
  | { readonly status: "failed" }
  | { readonly status: "ready"; readonly list: PublicScholarshipList };

/** 한 화면에서 여러 곳이 써도 한 번만 부른다(탭이 열려 있는 동안). */
let shared: Promise<PublicScholarshipList | null> | null = null;

/** 한국장학재단 공공데이터(지금 모집 중인 장학금). 주소가 없으면 "off" */
export function usePublicScholarships(): PublicScholarshipsState {
  const url = process.env.EXPO_PUBLIC_KOSAF_URL?.trim();
  const [state, setState] = useState<PublicScholarshipsState>(url ? { status: "loading" } : { status: "off" });

  useEffect(() => {
    if (!url) return undefined;
    let cancelled = false;
    shared ??= fetchPublicScholarships(url).then((list) => {
      if (!list) shared = null; // 실패하면 다음에 다시 부른다
      return list;
    });
    void shared.then((list) => {
      if (!cancelled) setState(list ? { status: "ready", list } : { status: "failed" });
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return state;
}
