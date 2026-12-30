import { useCallback, useEffect, useState } from "react";
import type { YouthPolicyListResponse } from "@kgu/shared";

import { fetchYouthPolicies } from "@/lib/youth-policies-client";

export type YouthPoliciesState =
  | { readonly status: "off"; readonly retry: () => void }
  | { readonly status: "loading"; readonly retry: () => void }
  | { readonly status: "failed"; readonly retry: () => void }
  | { readonly status: "ready"; readonly data: YouthPolicyListResponse; readonly retry: () => void };

/** 지역마다 한 번만 받는다. 열쇠는 시·도 이름, 전체는 빈 글자 */
const requests = new Map<string, Promise<YouthPolicyListResponse | null>>();

/** 온통청년 청년정책API 목록(Workers /api/youth-policies). region은 시·도 이름, null이면 전체. API 주소가 없으면 "off". */
export function useYouthPolicies(region: string | null): YouthPoliciesState {
  const apiBase = process.env.EXPO_PUBLIC_API_URL?.trim();
  const [tick, setTick] = useState(0);
  const [view, setView] = useState<
    | { readonly status: "off" }
    | { readonly status: "loading" }
    | { readonly status: "failed" }
    | { readonly status: "ready"; readonly data: YouthPolicyListResponse }
  >(apiBase ? { status: "loading" } : { status: "off" });

  const key = region ?? "";
  const retry = useCallback(() => {
    requests.delete(key);
    if (apiBase) {
      setView({ status: "loading" });
      setTick((prev) => prev + 1);
    }
  }, [apiBase, key]);

  useEffect(() => {
    if (!apiBase) return undefined;
    let cancelled = false;
    let request = requests.get(key);
    if (!request) {
      setView({ status: "loading" });
      request = fetchYouthPolicies(apiBase, key || null).then((res) => {
        if (!res) requests.delete(key);
        return res;
      });
      requests.set(key, request);
    }
    void request.then((res) => {
      if (!cancelled) setView(res ? { status: "ready", data: res } : { status: "failed" });
    });
    return () => {
      cancelled = true;
    };
  }, [apiBase, key, tick]);

  return { ...view, retry };
}
