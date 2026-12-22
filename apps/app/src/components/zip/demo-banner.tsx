import { useState } from "react";

import { useManager } from "@/state/manager-store";

/** 데모 학생으로 보고 있다는 띠와 끝내기 단추. 데모가 아니면 아무것도 그리지 않는다 */
export function DemoBanner({ note, onCleared }: { readonly note?: string; readonly onCleared?: () => void }) {
  const { isDemoPreset, clearDemoStudent } = useManager();
  const [busy, setBusy] = useState(false);
  if (!isDemoPreset) return null;
  return (
    <div className="z-demobar" role="status">
      <span>
        데모 학생(경기대 3학년 예시)으로 체험 중이에요.{note ? ` ${note}` : ""}
      </span>
      <button
        type="button"
        className="z-did"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void clearDemoStudent()
            .then(onCleared)
            .finally(() => setBusy(false));
        }}
      >
        {busy ? "초기화 중…" : "데모 초기화"}
      </button>
    </div>
  );
}
