import { useCallback, useEffect, useState } from "react";

import { fetchPublicScholarships, type PublicScholarshipList } from "@/lib/live-data";

export type PublicScholarshipsState =
  | { readonly status: "off"; readonly retry: () => void }
  | { readonly status: "loading"; readonly retry: () => void }
  | { readonly status: "failed"; readonly retry: () => void }
  | { readonly status: "ready"; readonly list: PublicScholarshipList; readonly retry: () => void };

let shared: Promise<PublicScholarshipList | null> | null = null;

/** 한국장학재단 공공데이터(지금 모집 중인 장학금). 주소가 없으면 "off". */
export function usePublicScholarships(): PublicScholarshipsState {
  const url = process.env.EXPO_PUBLIC_KOSAF_URL?.trim();
  const [tick, setTick] = useState(0);
  const [view, setView] = useState<
    | { readonly status: "off" }
    | { readonly status: "loading" }
    | { readonly status: "failed" }
    | { readonly status: "ready"; readonly list: PublicScholarshipList }
  >(url ? { status: "loading" } : { status: "off" });

  const retry = useCallback(() => {
    shared = null;
    if (url) {
      setView({ status: "loading" });
      setTick((prev) => prev + 1);
    }
  }, [url]);

  useEffect(() => {
    if (!url) return undefined;
    let cancelled = false;
    shared ??= fetchPublicScholarships(url).then((list) => {
      if (!list) shared = null;
      return list;
    });
    void shared.then((list) => {
      if (!cancelled) setView(list ? { status: "ready", list } : { status: "failed" });
    });
    return () => {
      cancelled = true;
    };
  }, [url, tick]);

  return { ...view, retry };
}
