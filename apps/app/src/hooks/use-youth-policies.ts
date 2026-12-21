import { useCallback, useEffect, useState } from "react";
import type { YouthPolicyListResponse } from "@kgu/shared";

import { fetchYouthPolicies } from "@/lib/youth-policies-client";

export type YouthPoliciesState =
  | { readonly status: "off"; readonly retry: () => void }
  | { readonly status: "loading"; readonly retry: () => void }
  | { readonly status: "failed"; readonly retry: () => void }
  | { readonly status: "ready"; readonly data: YouthPolicyListResponse; readonly retry: () => void };

let sharedRequest: Promise<YouthPolicyListResponse | null> | null = null;

/** 온통청년 청년정책API 목록(Workers /api/youth-policies). API 주소가 없으면 "off". */
export function useYouthPolicies(): YouthPoliciesState {
  const apiBase = process.env.EXPO_PUBLIC_API_URL?.trim();
  const [tick, setTick] = useState(0);
  const [view, setView] = useState<
    | { readonly status: "off" }
    | { readonly status: "loading" }
    | { readonly status: "failed" }
    | { readonly status: "ready"; readonly data: YouthPolicyListResponse }
  >(apiBase ? { status: "loading" } : { status: "off" });

  const retry = useCallback(() => {
    sharedRequest = null;
    if (apiBase) {
      setView({ status: "loading" });
      setTick((prev) => prev + 1);
    }
  }, [apiBase]);

  useEffect(() => {
    if (!apiBase) return undefined;
    let cancelled = false;
    sharedRequest ??= fetchYouthPolicies(apiBase).then((res) => {
      if (!res) sharedRequest = null;
      return res;
    });
    void sharedRequest.then((res) => {
      if (!cancelled) setView(res ? { status: "ready", data: res } : { status: "failed" });
    });
    return () => {
      cancelled = true;
    };
  }, [apiBase, tick]);

  return { ...view, retry };
}
