import { useEffect } from "react";
import { AppState } from "react-native";

import { say } from "~/components/toast";
import { applyUpdate, askForUpdate, useNewVersion } from "~/lib/updates";

/** 받아 둔 새 버전으로 바로 바꾼다. 못 바꿔도 다음에 켤 때 바뀐다 */
export const changeNow = (): void => void applyUpdate().catch(() => say("지금은 못 바꿨어요. 앱을 껐다가 켜면 바뀌어요"));

/** 새 버전을 받아 두고 알려 준다. 쓰던 것이 끊기지 않게 학생이 누를 때만 바로 바꾼다. 안내를 놓쳐도 "나" 탭에 단추가 남아 있다 */
export function UpdateKeeper(): null {
  const ready = useNewVersion();
  useEffect(() => {
    if (ready) say("새 버전을 받았어요", changeNow, "지금 바꾸기");
  }, [ready]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (status) => {
      if (status === "active") void askForUpdate().catch(() => undefined);
    });
    return () => listener.remove();
  }, []);
  return null;
}
