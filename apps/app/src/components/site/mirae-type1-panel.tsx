import { GuideDetails } from "@/components/site/guide-details";
import { MiraeSubmitHelper } from "@/components/site/mirae-submit-helper";
import { ExternalLink, NavLink } from "@/components/site/nav-link";
import { hasCertificate, withCertificate, type ManagerProfile, type VaultFileMeta } from "@/lib/manager-engine";
import {
  activeCerts,
  estimateType1,
  KGU_PLUS_POINT_GUIDE,
  languageResultText,
  man,
  TYPE1_GUIDE,
} from "@/lib/mirae-jobkki";
import { useManager } from "@/state/manager-store";

/** 받을 금액. 이미 받았거나 같은 종류로 받은 것이 있으면 그 까닭을 적는다 */
function payText(item: { readonly pay: number; readonly used: boolean }, amount: number): string {
  if (item.used) return "이미 받았어요";
  if (item.pay === amount) return man(amount);
  return item.pay > 0 ? `차액 ${man(item.pay)}` : "같은 종류라 한 번만 받아요";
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
  const { setProfile } = useManager();
  const estimate = estimateType1(profile);
  /** 서류함에는 있는데 내 정보에 없는 자격증. 따로 세면 카드의 판정과 이 금액이 달라진다 */
  const unlinked = [...new Set(files.filter((file) => file.cat === "cert" && file.certName).map((file) => file.certName))].filter(
    (name) => !activeCerts(profile).length || !hasCertificate(profile, name),
  );
  const hasInput = estimate.certs.length + estimate.unlisted.length + estimate.langs.length > 0;

  return (
    <div className="mj-panel">
      <h4>내 예상 금액 (목록표 기준)</h4>
      {hasInput ? (
        <>
          <ul className="mj-list">
            {estimate.certs.map((cert) => (
              <li key={cert.name}>
                <span>
                  {cert.label}
                  {cert.condition ? <span className="meta small"> ({cert.condition})</span> : null}
                </span>
                <span className={cert.pay > 0 ? "tag ok" : "tag gray"}>
                  자격증 {cert.grade}등급 · {payText(cert, cert.amount)}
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
                <span className={lang.pay > 0 ? "tag ok" : "tag gray"}>
                  {lang.result.status === "ok" && lang.pay !== lang.result.amount
                    ? `어학 ${lang.result.grade}등급 · ${payText(lang, lang.result.amount)}`
                    : languageResultText(lang.result)}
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

      {unlinked.length > 0 ? (
        <div className="row" style={{ marginTop: 10 }}>
          <span className="meta small">서류함에 있는 자격증도 넣어서 계산할까요?</span>
          {unlinked.map((name) => (
            <button key={name} type="button" className="btn sm" onClick={() => setProfile((now) => ({ hasCert: true, ...withCertificate(now, name) }))}>
              {name} 넣기
            </button>
          ))}
        </div>
      ) : null}

      <MiraeSubmitHelper profile={profile} files={files} nowMs={nowMs} />

      <GuideDetails guide={TYPE1_GUIDE} nowMs={nowMs} name="미래잡끼 유형 1" />
    </div>
  );
}
