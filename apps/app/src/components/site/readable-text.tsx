import { Fragment } from "react";

import { screenText, splitSentences, splitUnits } from "@/lib/sentences";

/** 여러 문장으로 된 글을 문장마다 한 문단으로 보여 준다. 휴대폰에서 글이 한 덩어리로 뭉치지 않게 한다. */
export function Sentences({ text, className }: { readonly text: string; readonly className?: string }) {
  return (
    <div className={className ? `lines ${className}` : "lines"}>
      {splitSentences(text).map((sentence, index) => (
        <p key={index}>{screenText(sentence)}</p>
      ))}
    </div>
  );
}

/** 한 줄에 다 들어가지 않는 긴 항목은 묶지 않는다. 묶으면 앞줄이 빈 채로 넘어간다 */
const UNIT_MAX = 28;

/** " · "로 이어 붙인 짧은 항목들. 금액이나 날짜 중간에서 줄이 바뀌지 않게 항목을 통째로 다음 줄로 넘긴다. */
export function Units({ text }: { readonly text: string }) {
  return splitUnits(text).map((unit, index) => (
    <Fragment key={index}>
      {index > 0 ? " " : null}
      {unit.length > UNIT_MAX ? screenText(unit) : <span className="unit">{screenText(unit)}</span>}
    </Fragment>
  ));
}
