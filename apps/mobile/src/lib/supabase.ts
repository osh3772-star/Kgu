import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import * as Crypto from "expo-crypto";
import { AppState } from "react-native";

import { forgetOldInstall, sessionStorage } from "~/lib/session-storage";

export const SESSION_KEY = "kgu-auth";

/** 답이 오지 않는 요청이 다음 저장을 계속 막지 않게 끊는다. 서류는 커서 더 기다린다 */
const WAIT_MS = 15_000;
const FILE_WAIT_MS = 90_000;

/**
 * 휴대폰의 자바스크립트에는 웹의 crypto가 없다. 없으면 로그인 라이브러리가 짐작하기 쉬운 난수와
 * 해시하지 않은 확인 값을 쓰므로(PKCE plain), 휴대폰의 것으로 채운다.
 */
function fillCrypto(): void {
  if (globalThis.crypto?.subtle) return;
  const digest = (name: AlgorithmIdentifier, data: BufferSource): Promise<ArrayBuffer> =>
    name === "SHA-256" ? Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data) : Promise.reject(new Error("SHA-256만 할 수 있어요"));
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: { getRandomValues: Crypto.getRandomValues, randomUUID: Crypto.randomUUID, subtle: { digest } } });
}

function connect(): SupabaseClient | null {
  // 웹과 같은 공개 값이다. 묶을 때 환경 변수로 넣고, 저장소에는 적지 않는다
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;
  fillCrypto();
  forgetOldInstall(SESSION_KEY);
  const client = createClient(url, key, {
    auth: { flowType: "pkce", storage: sessionStorage, storageKey: SESSION_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    global: {
      fetch: (input, init) => {
        const address = input instanceof Request ? input.url : String(input);
        return fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(address.includes("/storage/v1/") ? FILE_WAIT_MS : WAIT_MS) });
      },
    },
  });
  // 뒤에 있는 동안에는 열쇠를 새로 받지 않는다. 휴대폰이 앱을 멈추면 받다 만 열쇠가 버려진다
  AppState.addEventListener("change", (status) => void (status === "active" ? client.auth.startAutoRefresh() : client.auth.stopAutoRefresh()));
  return client;
}

/** 주소나 공개 키가 없으면 null이고, 앱은 로그인 없이 그대로 돈다 */
export const supabase = connect();
