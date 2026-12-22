import { useEffect, useState, type CSSProperties } from "react";

import { AI_SLOW_AFTER_MS, aiProgressLabel, aiProgressPercent, type AiRun } from "@/lib/ai-progress";

const TICK_MS = 400;

/** AI 분석이 얼마나 왔는지 보여 주는 지퍼 막대. 분석이 도는 동안만 화면에 둔다. */
export function AiProgress({ run }: { readonly run: AiRun }) {
  const [percent, setPercent] = useState(0);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const stageAt = Date.now();
    // 단계가 바뀌어도 막대가 뒤로 가지 않게 한다
    const tick = () => setPercent((prev) => Math.max(prev, aiProgressPercent(run, Date.now() - stageAt)));
    tick();
    if (run.done) return undefined;
    const timer = setInterval(tick, TICK_MS);
    return () => clearInterval(timer);
  }, [run]);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), AI_SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  const label = aiProgressLabel(run);
  return (
    <div className="z-jprog">
      <p className="z-jprog-top">
        <span role="status">{label}</span>
        <b aria-hidden="true">{percent}%</b>
      </p>
      <div
        className="z-jbar"
        role="progressbar"
        aria-label="AI 분석 진행률"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        style={{ "--p": percent / 100 } as CSSProperties}
      >
        <i />
        <em />
      </div>
      {slow && !run.done ? <p className="z-jhint">조금 더 걸리고 있어요. 이 화면을 그대로 두면 결과가 나와요.</p> : null}
    </div>
  );
}
