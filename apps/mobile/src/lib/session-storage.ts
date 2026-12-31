import * as SecureStore from "expo-secure-store";

import { inPieces } from "~/lib/chunks";
import { readText, writeText } from "~/lib/storage";

/** 잠금을 한 번 푼 뒤로는 읽힌다(화면이 꺼진 채 알림 단추를 눌러도 저장할 수 있게). 다른 휴대폰으로 옮겨지지는 않는다 */
const options: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

/** 로그인 열쇠를 두는 곳. 아이폰은 키체인, 안드로이드는 키스토어로 잠근다 */
export const sessionStorage = inPieces({
  getItem: (key) => SecureStore.getItemAsync(key, options),
  setItem: (key, value) => SecureStore.setItemAsync(key, value, options),
  removeItem: (key) => SecureStore.deleteItemAsync(key, options),
});

const INSTALLED_KEY = "account-installed-v1";
/**
 * 아이폰은 앱을 지워도 키체인에 열쇠를 남긴다. 앱을 새로 깔고 처음 켠 것이면 남은 열쇠를 버린다.
 * 버리지 않으면 앱을 지운 사람은 로그아웃한 줄 아는데, 다시 깐 사람에게 그 계정이 열린다.
 */
export function forgetOldInstall(key: string): void {
  if (readText(INSTALLED_KEY) !== null) return;
  try {
    SecureStore.setItem(key, "", options);
    writeText(INSTALLED_KEY, "1");
  } catch {
    // 지금 보안 저장소를 쓸 수 없으면 다음에 켤 때 다시 한다
  }
}
