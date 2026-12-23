import { GuideDetails } from "@/components/site/guide-details";
import { NavLink } from "@/components/site/nav-link";
import type { ManagerProfile, VaultFileMeta } from "@/lib/manager-engine";
import { CONTEST_POINTS, estimateType1, estimateType2, TYPE2_GUIDE, TYPE2_TIERS } from "@/lib/mirae-jobkki";

function man(won: number): string {
  return `${(won / 10_000).toLocaleString("ko-KR")}만원`;
}

/**
 * 미래잡끼 유형Ⅱ 카드 안: 내 KGU+ 포인트로 닿는 등급·받을 금액(차액 규칙), 다음 등급까지 남은 점수,
 * 포인트를 더 모으는 방법(자격증·공모전), 받는 법.
 */
export function MiraeType2Panel({
  profile,
  files,
  nowMs,
}: {
  readonly profile: ManagerProfile;
  readonly files: readonly VaultFileMeta[];
  readonly nowMs: number;
}) {
  const estimate = estimateType2(profile);
  const vaultCerts = files.filter((file) => file.cat === "cert" && file.certName).map((file) => file.certName);
  const certPoints = estimateType1(profile, vaultCerts).points;
  const semesters = Number(profile.semesters);
  const semesterNote =
    Number.isFinite(semesters) && semesters > 0 && semesters < 7
      ? `지금 ${semesters}학기라 신청은 7학기부터 할 수 있어요. 그때까지 포인트를 모아 두세요.`
      : null;

  return (
    <div className="mj-panel">
      <h4>내 KGU+ 포인트로 보면</h4>
      {estimate.points === null ? (
        <p className="meta small">
          BARUN에서 확인한 포인트를 넣으면 받을 수 있는 등급과 다음 등급까지 남은 점수를 계산해 드려요.{" "}
          <NavLink href="/info?tab=grades">내 정보에서 넣기</NavLink>
        </p>
      ) : (
        <>
          <p className="mj-total">
            지금 <b>{estimate.points.toLocaleString("ko-KR")}점</b>
            {estimate.reached ? ` · ${estimate.reached.grade}등급(${estimate.reached.minPoints}점 이상)까지 닿아요` : " · 아직 C등급(300점) 전이에요"}
          </p>
          {estimate.payout > 0 ? (
            <p>
              이번에 신청하면 <b>{man(estimate.payout)}</b>
              {estimate.received ? (
                <span className="meta small">
                  {" "}
                  ({estimate.received.grade}등급을 이미 받아서 {estimate.reached ? man(estimate.reached.amount) : ""}에서 차액만)
                </span>
              ) : null}
            </p>
          ) : estimate.reached && estimate.received ? (
            <p className="meta small">이미 {estimate.received.grade}등급을 받아서, 더 높은 등급에 닿아야 받을 수 있어요.</p>
          ) : null}
        </>
      )}
      {estimate.next ? (
        <p className="meta small">
          다음 목표: {estimate.next.tier.grade}등급({estimate.next.tier.minPoints}점, {man(estimate.next.tier.amount)})까지{" "}
          <b>{estimate.next.need}점</b> 남았어요
        </p>
      ) : estimate.received?.grade === "A" ? (
        <p className="meta small">가장 높은 A등급까지 받았어요.</p>
      ) : null}
      {semesterNote ? <p className="meta small">{semesterNote}</p> : null}

      <h5>포인트 모으는 방법</h5>
      <ul className="mj-ways">
        <li>
          미래잡끼 목록표 자격증: A 30 · B 20 · C 10점
          {certPoints > 0 ? ` (내 자격증으로 ${certPoints}점, 아직 포인트로 신청 안 했다면)` : ""}
        </li>
        <li>대·내외 공모전 수상: 상 종류와 상관없이 1건에 {CONTEST_POINTS}점</li>
        <li>교내 비교과 프로그램 이수: 프로그램마다 달라요(각 프로그램 공지 확인)</li>
      </ul>
      <p className="meta small">
        등급표: {TYPE2_TIERS.map((tier) => `${tier.grade} ${tier.minPoints}점 ${man(tier.amount)}`).join(" · ")}
      </p>

      <GuideDetails guide={TYPE2_GUIDE} nowMs={nowMs} name="미래잡끼 유형 2" />
    </div>
  );
}
