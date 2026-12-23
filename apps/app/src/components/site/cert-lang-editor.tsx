import { useState } from "react";

import { findKguDepartment, inferLangGroupForDepartment } from "@kgu/scholarship-data/departments";
import { LANGUAGE_TESTS, languageTestInfo } from "@kgu/scholarship-data/language-match";

import { Dropdown } from "@/components/site/dropdown";
import { ExternalLink } from "@/components/site/nav-link";
import { graduationCertsOf, pickCertificates } from "@/lib/cert-guide";
import { CERTIFICATE_NAMES, CERTIFICATE_SOURCE_URL, findCertificate, suggestCertificates } from "@/lib/certificates";
import { LANG_SCORES_MAX, withCertificate, withoutCertificate, type ManagerProfile } from "@/lib/manager-engine";
import { estimateLanguage, estimateType1, langGroupOptions, languageResultText, man, TYPE1_GUIDE } from "@/lib/mirae-jobkki";

/**
 * 기본정보(성적·활동 탭)의 보유 자격증·어학 성적 입력.
 * 넣은 값으로 미래잡끼 유형Ⅰ 목록표 등급과 예상 금액을 바로 보여 준다.
 */
export function CertLangEditor({
  profile,
  setProfile,
}: {
  readonly profile: ManagerProfile;
  readonly setProfile: (patch: Partial<ManagerProfile>) => void;
}) {
  const [certName, setCertName] = useState("");
  const [test, setTest] = useState<string>(LANGUAGE_TESTS[0]?.key ?? "toeic");
  const [score, setScore] = useState("");
  const groups = langGroupOptions(profile.admissionYear);
  const dept = findKguDepartment(profile.major);
  const suggestedGroup = dept ? inferLangGroupForDepartment(dept, profile.admissionYear) : null;

  const addCert = (name: string = certName) => {
    if (!name.trim()) return;
    setProfile(withCertificate(profile, name));
    setCertName("");
  };

  const addScore = () => {
    const value = score.trim();
    if (!value || profile.langScores.length >= LANG_SCORES_MAX) return;
    setProfile({ langScores: [...profile.langScores, { test, score: value }], hasLang: true });
    setScore("");
  };
  const removeScore = (index: number) => {
    const langScores = profile.langScores.filter((_, at) => at !== index);
    setProfile({ langScores, ...(langScores.length === 0 ? { hasLang: false } : {}) });
  };

  const typed = certName.trim();
  const certPreview = typed ? findCertificate(typed) : null;
  const similar = suggestCertificates(typed);
  const near = typed ? [] : pickCertificates(profile, 6).filter((cert) => !cert.owned);
  const uses = new Map(graduationCertsOf(profile).map((item) => [item.label, item.use]));
  const points = new Map(estimateType1(profile).certs.map((cert) => [cert.name, cert.points]));

  return (
    <div className="mj-edit">
      <h3>보유 자격증</h3>
      <div className="mj-add">
        <label className="field grow">
          <span>자격증 이름</span>
          <input
            type="text"
            list="mj-cert-names"
            placeholder="예: 정보처리기사"
            value={certName}
            onChange={(event) => setCertName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addCert();
              }
            }}
          />
        </label>
        <button type="button" className="btn sm" onClick={() => addCert()} disabled={!typed}>
          추가
        </button>
      </div>
      <datalist id="mj-cert-names">
        {CERTIFICATE_NAMES.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {certPreview ? (
        <p className="meta small">
          미래잡끼 목록표 {certPreview.grade}등급 · {man(certPreview.amount)}
          {certPreview.condition ? ` (${certPreview.condition})` : ""}
        </p>
      ) : similar.length > 0 ? (
        <div className="mj-similar" role="group" aria-label="비슷한 자격증 이름">
          <span className="meta small">이 중에 있나요?</span>
          {similar.map((name) => (
            <button key={name} type="button" className="pill" onClick={() => addCert(name)}>
              {name}
            </button>
          ))}
        </div>
      ) : typed.length >= 2 ? (
        <p className="meta small">미래잡끼 목록표에는 없는 이름이에요. 넣어 두면 취업 추천에는 쓰여요</p>
      ) : near.length > 0 ? (
        <div className="mj-similar" role="group" aria-label="추천 자격증">
          <span className="meta small">{near.some((cert) => cert.near) ? `${profile.major}에 가까운 자격증` : "많이 따는 자격증"}이에요. 딴 것을 누르면 들어가요</span>
          {near.map((cert) => (
            <button key={cert.label} type="button" className="pill" onClick={() => addCert(cert.label)}>
              {cert.label} {man(cert.amount)}
            </button>
          ))}
        </div>
      ) : null}
      {profile.certs.length > 0 ? (
        <ul className="mj-list">
          {profile.certs.map((name) => {
            const hit = findCertificate(name);
            return (
              <li key={name}>
                <span>{name}</span>
                {hit && !profile.hasCert ? (
                  <span className="tag gray">꺼 둬서 안 세요</span>
                ) : hit ? (
                  <span className="mj-worth">
                    <span className="tag ok">
                      {hit.grade}등급 · {man(hit.amount)}
                      {hit.needsCheck ? " (원문 확인)" : ""}
                    </span>
                    <span className="tag">KGU+ {points.get(hit.name) ?? 0}점</span>
                    {uses.has(hit.label) ? <span className="tag prep">{uses.get(hit.label)}</span> : null}
                  </span>
                ) : (
                  <span className="tag gray">목록표에 없음</span>
                )}
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => setProfile(withoutCertificate(profile, name))}
                  aria-label={`${name} 빼기`}
                >
                  빼기
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <p className="meta small">
        입학 이후에 딴 자격증만 인정돼요 ·{" "}
        <ExternalLink href={CERTIFICATE_SOURCE_URL} label="미래잡끼 자격증 목록표 공지 열기 (새 탭)">
          목록표 공지
        </ExternalLink>
      </p>

      <h3>공인 어학 성적</h3>
      {groups ? (
        <label className="field">
          <span>어학 계열 그룹 ({profile.admissionYear}학번 표)</span>
          <Dropdown
            value={profile.langGroup}
            onChange={(value) => setProfile({ langGroup: value })}
            options={[
              { value: "", label: "선택 안 함" },
              ...groups.map((label, index) => ({ value: String(index + 1), label: `${index + 1}그룹: ${label}` })),
            ]}
          />
          {dept?.langGroupNote ? (
            <span className="small">{dept.langGroupNote}</span>
          ) : dept && suggestedGroup ? (
            <span className="small">
              {dept.name}({dept.college}) 기준 {suggestedGroup}그룹으로 자동 추천돼요. 필요하면 바꿀 수 있어요.
            </span>
          ) : null}
        </label>
      ) : (
        <p className="meta small">
          학적 탭에 입학년도를 넣으면 학번에 맞는 어학 표로 등급을 계산해요(2026학번 이후 표는 아직 없어요).
        </p>
      )}
      <div className="mj-add">
        <label className="field">
          <span>시험</span>
          <Dropdown
            value={test}
            onChange={setTest}
            options={LANGUAGE_TESTS.map((item) => ({ value: item.key, label: item.label }))}
          />
        </label>
        <label className="field grow">
          <span>점수·등급</span>
          <input
            type="text"
            placeholder={languageTestInfo(test)?.placeholder ?? "점수"}
            value={score}
            onChange={(event) => setScore(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addScore();
              }
            }}
          />
        </label>
        <button type="button" className="btn sm" onClick={addScore} disabled={!score.trim()}>
          추가
        </button>
      </div>
      {profile.langScores.length > 0 ? (
        <ul className="mj-list">
          {profile.langScores.map((item, index) => {
            const estimate = estimateLanguage(profile, item);
            const ok = estimate.result.status === "ok";
            return (
              <li key={`${item.test}-${item.score}-${index}`}>
                <span>
                  {estimate.label} {item.score}
                </span>
                <span className={ok ? "tag ok" : "tag gray"}>{languageResultText(estimate.result)}</span>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => removeScore(index)}
                  aria-label={`${estimate.label} ${item.score} 빼기`}
                >
                  빼기
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <p className="meta small">
        유효기간 안의 성적만 인정돼요 ·{" "}
        <ExternalLink href={TYPE1_GUIDE.source.url} label="미래잡끼 유형 1 공지 열기 (새 탭)">
          어학 지급 목록표 공지
        </ExternalLink>
      </p>
    </div>
  );
}
