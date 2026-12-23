import type { ScholarshipGuide } from "@kgu/scholarship-data/kgu-plus";

import { ExternalLink } from "@/components/site/nav-link";
import { Units } from "@/components/site/readable-text";
import { formatKstPeriod } from "@/lib/calendar-engine";
import { guideWindowState } from "@/lib/mirae-jobkki";

/** 장학금 받는 법(신청 기간·순서·자격·규칙·서류·지급·문의·원문 링크). 공지에서 옮긴 데이터만 보여 준다. */
export function GuideDetails({
  guide,
  nowMs,
  name,
}: {
  readonly guide: ScholarshipGuide;
  readonly nowMs: number;
  /** 원문 링크 읽기용 이름, 예: 미래잡끼 유형Ⅰ */
  readonly name: string;
}) {
  const windowState = guideWindowState(guide, nowMs);
  return (
    <details className="mj-guide">
      <summary>받는 법 ({guide.term} 공지 기준)</summary>
      <h5>
        신청 기간{" "}
        {windowState === "open" ? "· 지금 신청 기간이에요" : windowState === "closed" ? "· 이번 학기는 끝났어요" : ""}
      </h5>
      <ul>
        {guide.windows.map((window) => (
          <li key={window.who}>
            {window.who}: <Units text={formatKstPeriod(window.starts_at, window.ends_at)} />
          </li>
        ))}
      </ul>
      <h5>신청 순서</h5>
      <ol>
        {guide.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <h5>신청 자격</h5>
      <ul>
        {guide.eligibility.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <h5>금액·중복 규칙</h5>
      <ul>
        {guide.rules.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <h5>서류</h5>
      <ul>
        {guide.documents.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <h5>지급·문의</h5>
      <ul>
        <li>지급: {guide.payment}</li>
        <li>문의: {guide.contact}</li>
      </ul>
      {guide.unknowns.length > 0 ? (
        <>
          <h5>아직 확인하지 못한 것</h5>
          <ul className="mj-unknown">
            {guide.unknowns.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="meta small">
        <ExternalLink href={guide.source.url} label={`${name} 신청 공지 원문 열기 (새 탭)`}>
          공지 원문 보기
        </ExternalLink>{" "}
        · 공지 원문을 옮긴 내용이에요. 신청 전에 원문을 꼭 확인하세요.
      </p>
    </details>
  );
}
