import { useEffect } from "react";
import { AppState } from "react-native";

import { say } from "~/components/toast";
import { applyUpdate, askForUpdate, useNewVersion } from "~/lib/updates";

/** 새 버전을 받아 두고 알려 준다. 쓰던 것이 끊기지 않게 학생이 누를 때만 바로 바꾸고, 아니면 다음에 켤 때 바뀐다 */
export function UpdateKeeper(): null {
  const ready = useNewVersion();
  useEffect(() => {
    if (ready) say("새 버전을 받았어요", applyUpdate, "지금 바꾸기");
  }, [ready]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (status) => {
      if (status === "active") void askForUpdate().catch(() => undefined);
    });
    return () => listener.remove();
  }, []);
  return null;
}
