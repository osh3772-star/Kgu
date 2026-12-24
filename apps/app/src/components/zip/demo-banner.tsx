import { useState, type ReactNode } from "react";

import { DEMO_NOTE } from "@/content/zip";
import { useManager } from "@/state/manager-store";

/** 데모 학생으로 보고 있다는 띠와 끝내기 단추. 데모가 아니면 아무것도 그리지 않는다 */
export function DemoBanner({ note, onCleared }: { readonly note?: ReactNode; readonly onCleared?: () => void }) {
  const { isDemoPreset, clearDemoStudent } = useManager();
  const [busy, setBusy] = useState(false);
  if (!isDemoPreset) return null;
  return (
    <div className="z-demobar" role="status">
      <span>
        {DEMO_NOTE} {note}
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
        {busy ? "끝내는 중…" : "끝내기"}
      </button>
    </div>
  );
}
