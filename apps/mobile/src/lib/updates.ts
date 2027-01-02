import * as Updates from "expo-updates";

/** 이 시간이 지나면 앱으로 돌아올 때 새 버전이 있는지 다시 묻는다. 켤 때는 휴대폰이 스스로 묻는다 */
const AGAIN_MS = 60 * 60_000;
let askedAt = Date.now();

/** 새 버전을 받아 두었는지. 다음에 켤 때 저절로 바뀌고, applyUpdate로 바로 바꿀 수도 있다 */
export const useNewVersion = (): boolean => Updates.useUpdates().isUpdatePending;
export const applyUpdate = (): void => void Updates.reloadAsync().catch(() => undefined);

/** 앱을 끄지 않고 며칠씩 쓰는 학생도 새 버전을 받게 한다. 인터넷이 없거나 서버가 답하지 않으면 다음에 다시 묻는다 */
export async function askForUpdate(): Promise<void> {
  if (!Updates.isEnabled || Date.now() - askedAt < AGAIN_MS) return;
  askedAt = Date.now();
  if ((await Updates.checkForUpdateAsync()).isAvailable) await Updates.fetchUpdateAsync();
}

/** 저절로 바뀐 버전이면 그것을 만든 날. 깔 때 들어 있던 것이면 null */
export const updatedOn = (): Date | null => (Updates.isEnabled && !Updates.isEmbeddedLaunch ? Updates.createdAt : null);

/**
 * 업데이트된 앱에서 웹 화면을 여는 주소. Expo는 처음 찾은 파일의 폴더에서 열려고 하는데, 아이폰은 앱에 원래 든 파일의 자리를 섞어서 준다.
 * 그 폴더에는 웹 화면이 없어 하얗게 나오므로, 내려받은 웹 화면의 자리를 직접 짚는다.
 */
export const webScreenUri = (): string | undefined => (updatedOn() ? Object.values(Updates.localAssets).find((uri) => uri.includes("/.expo-internal/") && uri.endsWith(".html")) : undefined);
