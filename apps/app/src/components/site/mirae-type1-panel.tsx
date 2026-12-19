import { MiraeSubmitHelper } from "@/components/site/mirae-submit-helper";
import { ExternalLink, NavLink } from "@/components/site/nav-link";
import { formatKstPeriod } from "@/lib/calendar-engine";
import type { ManagerProfile, VaultFileMeta } from "@/lib/manager-engine";
import {
  estimateType1,
  KGU_PLUS_POINT_GUIDE,
  languageResultText,
  TYPE1_GUIDE,
  type1WindowState,
} from "@/lib/mirae-jobkki";

function man(won: number): string {
  return `${(won / 10_000).toLocaleString("ko-KR")}만원`;
}

/**
 * 미래잡끼 유형Ⅰ 카드 안: 내 자격증·어학 성적으로 본 예상 금액과 받는 법.
 * 금액은 목록표 칸 기준 예상이고, 공지에 없는 규칙은 "원문 확인"으로 남긴다.
 */
export function MiraeType1Panel({
  profile,
  files,
  nowMs,
}: {
  readonly profile: ManagerProfile;
  readonly files: readonly VaultFileMeta[];
  readonly nowMs: number;
}) {
  const vaultCerts = files.filter((file) => file.cat === "cert" && file.certName).map((file) => file.certName);
  const estimate = estimateType1(profile, vaultCerts);
  const hasInput = estimate.certs.length + estimate.unlisted.length + estimate.langs.length > 0;
  const windowState = type1WindowState(nowMs);
  const guide = TYPE1_GUIDE;

  return (
    <div className="mj-panel">
      <h4>내 예상 금액 (목록표 기준)</h4>
      {hasInput ? (
        <>
          <ul className="mj-list">
            {estimate.certs.map((cert) => (
              <li key={cert.name}>
                <span>{cert.name}</span>
                <span className="tag ok">
                  자격증 {cert.grade}등급 · {man(cert.amount)}
                  {cert.needsCheck ? " (원문 확인)" : ""}
                </span>
              </li>
            ))}
            {estimate.unlisted.map((name) => (
              <li key={name}>
                <span>{name}</span>
                <span className="tag gray">목록표에 없는 이름</span>
              </li>
            ))}
            {estimate.langs.map((lang, index) => (
              <li key={`${lang.test}-${index}`}>
                <span>
                  {lang.label} {lang.score}
                </span>
                <span className={lang.result.status === "ok" ? "tag ok" : "tag gray"}>
                  {languageResultText(lang.result)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mj-total">
            합계 <b>{man(estimate.total)}</b>
            <span className="meta small">
              {" "}
              (자격증 {man(estimate.certTotal)} + 어학 {man(estimate.langTotal)}, 등록금 범위 안에서 지급)
            </span>
          </p>
          {estimate.points > 0 ? (
            <p className="meta small">
              같은 자격증으로 KGU+ 포인트 {estimate.points}점도 따로 신청할 수 있어요
              {KGU_PLUS_POINT_GUIDE.how ? ` · ${KGU_PLUS_POINT_GUIDE.how}` : ""} ·{" "}
              <ExternalLink href={KGU_PLUS_POINT_GUIDE.sourceUrl} label="KGU+ 포인트 신청 공지 열기 (새 탭)">
                포인트 공지
              </ExternalLink>
            </p>
          ) : null}
        </>
      ) : (
        <p className="meta small">
          자격증이나 어학 점수를 넣으면 등급과 예상 금액을 계산해 드려요.{" "}
          <NavLink href="/info?tab=grades">내 정보에서 넣기</NavLink>
        </p>
      )}

      <MiraeSubmitHelper profile={profile} files={files} nowMs={nowMs} />

      <details className="mj-guide">
        <summary>받는 법 ({guide.term} 공지 기준)</summary>
        <h5>신청 기간 {windowState === "open" ? "· 지금 신청 기간이에요" : windowState === "closed" ? "· 이번 학기는 끝났어요" : ""}</h5>
        <ul>
          {guide.windows.map((window) => (
            <li key={window.who}>
              {window.who}: {formatKstPeriod(window.starts_at, window.ends_at)}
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
        <p className="meta small">
          지급: {guide.payment} · 문의: {guide.contact}
        </p>
        {guide.unknowns.length > 0 ? (
          <ul className="mj-unknown">
            {guide.unknowns.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
        <p className="meta small">
          <ExternalLink href={guide.source.url} label="미래잡끼 유형Ⅰ 신청 공지 원문 열기 (새 탭)">
            공지 원문 보기
          </ExternalLink>{" "}
          · 공지 원문을 옮긴 내용이에요. 신청 전에 원문을 꼭 확인하세요.
        </p>
      </details>
    </div>
  );
}
