import { useEffect, useRef, useState } from "react";

import { ExternalLink, NavLink } from "@/components/site/nav-link";
import { pickCertificates } from "@/lib/cert-guide";
import { certPath, type PathStep } from "@/lib/cert-path";
import { CERTIFICATE_SOURCE_URL } from "@/lib/certificates";
import { withCertificate, withoutCertificate, type ManagerProfile } from "@/lib/manager-engine";
import { man } from "@/lib/mirae-jobkki";
import { screenText } from "@/lib/sentences";
import type { ProfilePatch } from "@/state/manager-store";

/** 처음에 보여 줄 전공 자격증 개수. 나머지는 내 정보의 자격증 칸에서 찾는다 */
const PICKS = 5;

function StepLink({ link }: { readonly link: NonNullable<PathStep["link"]> }) {
  // "#credits"처럼 이 화면 안의 탭은 새로 이동하지 않고 바로 연다
  return link.href.startsWith("#") ? <a href={link.href}>{link.label}</a> : <NavLink href={link.href}>{link.label}</NavLink>;
}

/** 이어진 칸 사이를 주황 실로 꿰맨 목록. 아직인 칸은 빈 단추로 남는다. brief는 이름과 값만(첫 화면 예시) */
export function CertThread({ steps, brief = false }: { readonly steps: readonly PathStep[]; readonly brief?: boolean }) {
  // 처음 그릴 때는 가만히 두고, 값이 바뀌면 실을 다시 꿰맨다
  const values = steps.map((step) => step.value).join("|");
  const before = useRef(values);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (before.current !== values) setChanged(true);
    before.current = values;
  }, [values]);
  return (
    <ol aria-live="polite" className={changed ? "z-resew" : undefined}>
      {steps.map((step, index) => (
        <li key={step.key} className={`${step.on ? "z-sewn" : ""}${step.on && steps[index + 1]?.on ? " z-thread" : ""}`}>
          <p>
            <span>{screenText(brief ? step.plain : step.name)}</span>
            {step.link && !brief ? <StepLink link={step.link} /> : null}
          </p>
          <strong>{screenText(step.value)}</strong>
          {brief ? null : step.notes.map((note) => <em key={note}>{screenText(note)}</em>)}
        </li>
      ))}
    </ol>
  );
}

/**
 * 내 자격증 → 장학금 → KGU+ 포인트 → 다음 등급 장학금 → 졸업이 한 줄로 이어져 보이는 판.
 * 아래 전공 자격증을 체크하면 내 정보에 들어가고, 위 금액과 등급이 바로 바뀐다.
 */
export function CertPath({
  profile,
  setProfile,
}: {
  readonly profile: ManagerProfile;
  readonly setProfile: (patch: ProfilePatch) => void;
}) {
  const steps = certPath(profile);
  const certs = pickCertificates(profile, PICKS);
  const near = certs.some((cert) => cert.near);
  return (
    <section className="z-path" aria-labelledby="cert-path-title">
      <h3 id="cert-path-title">{steps[0]?.on ? "내 자격증이 여기까지 이어져요" : "자격증 하나가 여기까지 이어져요"}</h3>
      <CertThread steps={steps} />
      <h4>{near ? `${profile.major}에 가까운 자격증` : "많이 따는 자격증"}</h4>
      <p className="z-path-how">입학 후 딴 것을 체크하면 금액이 바뀌어요.</p>
      <ul>
        {certs.map((cert) => (
          <li key={cert.label}>
            <button
              type="button"
              aria-pressed={cert.owned}
              onClick={() => setProfile((now) => (cert.owned ? withoutCertificate(now, cert.label) : withCertificate(now, cert.label)))}
            >
              <span className="z-check-box" aria-hidden="true">
                {cert.owned ? "✓" : ""}
              </span>
              <span>
                <strong>{cert.label}</strong>
                <em>
                  {screenText(`${man(cert.amount)} · KGU+ ${cert.points}점`)}
                  {cert.graduation ? <b> {cert.graduation}</b> : null}
                </em>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <ExternalLink className="z-src" href={CERTIFICATE_SOURCE_URL} label="미래잡끼 자격증 목록표 원문 보기 (새 탭)">
        학교 목록표 원문 보기
      </ExternalLink>
    </section>
  );
}
