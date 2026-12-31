import {
  extractStudentRegionKeys,
  formatYouthPolicyRegionLabel,
  rankYouthPolicies,
  studentSido,
  YOUTH_POLICY_CATEGORIES,
  type YouthPolicy,
} from "@kgu/shared";
import { useMemo, useState } from "react";

import { Dialog } from "@/components/site/dialog";
import { ExternalLink } from "@/components/site/nav-link";
import { useYouthPolicies } from "@/hooks/use-youth-policies";
import { youthPolicyToEntryDraft } from "@/lib/calendar-mine";
import { kstDate } from "@/lib/live-data";
import { ageRangeFromBirthYear, type ManagerProfile } from "@/lib/manager-engine";
import { screenText } from "@/lib/sentences";
import { youthCodesOf } from "@/lib/youth-student";

type YouthPoliciesSectionProps = {
  /** 내 정보를 다 읽었는지 */
  readonly ready: boolean;
  readonly profile: ManagerProfile;
  readonly existingRefs: ReadonlySet<string>;
  readonly onAddToCalendar: (policy: YouthPolicy, today: string) => void;
};

const INITIAL_COUNT = 8;
const YOUTH_CENTER_URL = "https://www.youthcenter.go.kr";

function ageText(policy: YouthPolicy): string | null {
  if (policy.minAge !== null && policy.maxAge !== null) {
    return `만 ${policy.minAge}~${policy.maxAge}세`;
  }
  if (policy.minAge !== null) return `만 ${policy.minAge}세 이상`;
  if (policy.maxAge !== null) return `만 ${policy.maxAge}세 이하`;
  return null;
}

function periodText(policy: YouthPolicy): string {
  if (policy.startDate && policy.endDate) {
    const prefix = policy.dateSource === "business" ? "사업기간 " : "";
    return `${prefix}${policy.startDate.replaceAll("-", ".")} ~ ${policy.endDate.replaceAll("-", ".")}`;
  }
  if (policy.endDate) {
    return policy.dateSource === "business"
      ? `사업기간 ~ ${policy.endDate.replaceAll("-", ".")}`
      : `~ ${policy.endDate.replaceAll("-", ".")} 마감`;
  }
  if (policy.applyPeriodRaw) return policy.applyPeriodRaw.slice(0, 60);
  return "상시 · 공고 확인";
}

function regionLabel(policy: YouthPolicy): string {
  return formatYouthPolicyRegionLabel(policy);
}

function shortSnippet(text: string, maxLen: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= maxLen) return flat;
  return `${flat.slice(0, maxLen).trim()}…`;
}

/** 온통청년 청년정책API 기반 맞춤 청년정책·지원금 추천 및 마감 알림 등록 섹션 */
export function YouthPoliciesSection({
  ready,
  profile,
  existingRefs,
  onAddToCalendar,
}: YouthPoliciesSectionProps) {
  /** 사는 곳을 알면 다른 지역 정책은 접어 둔다 */
  const [showOther, setShowOther] = useState(false);
  const state = useYouthPolicies(showOther ? null : studentSido(profile.region, profile.campus), ready);
  const [category, setCategory] = useState<string>("전체");
  const [query, setQuery] = useState("");
  const [onlyUrgent, setOnlyUrgent] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [detail, setDetail] = useState<YouthPolicy | null>(null);

  const today = useMemo(() => kstDate(new Date()), []);
  const studentAgeRange = useMemo(() => ageRangeFromBirthYear(profile.birthYear), [profile.birthYear]);
  const studentRegionKeys = useMemo(
    () => extractStudentRegionKeys(profile.region, profile.campus),
    [profile.region, profile.campus],
  );

  const items = state.status === "ready" ? state.data.items : [];
  const ranked = useMemo(
    () =>
      rankYouthPolicies(items, {
        region: profile.region,
        campus: profile.campus,
        ageRange: studentAgeRange,
        category,
        query,
        hideOtherRegions: !showOther,
        codes: showOther ? null : youthCodesOf(profile, Date.now()),
        onlyUrgent,
        today,
      }),
    [items, profile, studentAgeRange, category, query, showOther, onlyUrgent, today],
  );

  if (state.status === "off") return null;

  const visible = showAll ? ranked : ranked.slice(0, INITIAL_COUNT);
  // 새벽에 받는 자료라 세계 표준시로 자르면 하루 전 날짜가 된다. 한국 날짜로 적는다
  const syncedAt = state.status === "ready" && state.data.syncedAt ? new Date(state.data.syncedAt) : null;
  const syncedDate = syncedAt && !Number.isNaN(syncedAt.getTime()) ? kstDate(syncedAt) : null;

  return (
    <section className="card yp-section" aria-label="온통청년 맞춤 청년정책·지원금">
      <div className="yp-head">
        <div>
          <h2>온통청년 · 맞춤 청년정책·지원금</h2>
          <p className="meta small">
            국무조정실·한국고용정보원의 온통청년에서 받아온 전국·지자체 청년 지원금, 주거, 교육, 일자리 정책이에요.
          </p>
          <p className="meta small">
            {syncedDate ? `${syncedDate}에 받은 자료 · ` : ""}
            <ExternalLink href={YOUTH_CENTER_URL} label="온통청년 공식 사이트 열기 (새 탭)">
              온통청년 바로가기
            </ExternalLink>
          </p>
        </div>
        {state.status === "ready" ? (
          <span className="tag ok">진행·상시 {ranked.length}건</span>
        ) : null}
      </div>

      {studentRegionKeys.length > 0 || studentAgeRange !== null ? (
        <p className="yp-hint">
          {studentRegionKeys.length > 0 ? (
            <>
              <strong>{studentRegionKeys.join(" · ")}</strong> 정책과 전국 정책
              {showOther ? "을 먼저 보여 줘요." : "만 보여 줘요."} 시·군 정책은 그곳에 살 때 신청할 수 있어요.
            </>
          ) : null}
          {studentAgeRange !== null ? (
            <>
              {" "}
              <strong>
                {profile.birthYear}년생(만 {studentAgeRange[0]}~{studentAgeRange[1]}세)
              </strong>
              에 맞지 않는 정책은 뺐어요.
            </>
          ) : null}
        </p>
      ) : null}

      {state.status === "loading" ? (
        <p className="meta">청년정책 목록을 불러오고 있어요…</p>
      ) : null}

      {state.status === "failed" ? (
        <div className="row" style={{ gap: 10, alignItems: "center" }}>
          <p className="meta">청년정책 목록을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.</p>
          <button type="button" className="btn sm" onClick={() => state.retry()}>
            다시 불러오기
          </button>
        </div>
      ) : null}

      {state.status === "ready" ? (
        <>
          <div className="yp-controls">
            <div className="yp-pills" role="group" aria-label="정책 분야 필터">
              {(["전체", ...YOUTH_POLICY_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className="pill"
                  aria-pressed={category === cat}
                  onClick={() => {
                    setCategory(cat);
                    setShowAll(false);
                  }}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="yp-subfilters">
              <button
                type="button"
                className="pill"
                aria-pressed={showOther}
                onClick={() => {
                  setShowOther((prev) => !prev);
                  setShowAll(false);
                }}
              >
                {studentRegionKeys.length > 0 ? "다른 지역·대상도 보기" : "다른 대상도 보기"}
              </button>
              <button
                type="button"
                className="pill"
                aria-pressed={onlyUrgent}
                onClick={() => {
                  setOnlyUrgent((prev) => !prev);
                  setShowAll(false);
                }}
              >
                마감 임박 (14일 안)
              </button>
              <input
                type="search"
                className="yp-search"
                value={query}
                placeholder="월세, 장학, 교통비, 자격증 검색"
                aria-label="청년정책 검색"
                onChange={(event) => {
                  setQuery(event.target.value);
                  setShowAll(false);
                }}
              />
            </div>
          </div>

          {ranked.length === 0 ? (
            <div className="empty-box" style={{ marginTop: 12 }}>
              <p className="meta">
                {items.length === 0
                  ? "아직 받아온 청년정책이 없어요. 잠시 뒤 다시 확인해 주세요."
                  : "조건에 맞는 청년정책이 없어요. 필터를 넓히거나 검색어를 지워 보세요."}
              </p>
              {items.length > 0 ? (
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    setCategory("전체");
                    setQuery("");
                    setShowOther(true);
                    setOnlyUrgent(false);
                  }}
                >
                  필터 초기화
                </button>
              ) : null}
            </div>
          ) : (
            <>
              <ul className="yp-grid">
                {visible.map(({ policy, daysLeft, matchTags }) => {
                  const draft = youthPolicyToEntryDraft(policy, today);
                  const alreadyAdded = existingRefs.has(draft.ref);
                  const age = ageText(policy);
                  return (
                    <li key={policy.plcyNo} className="yp-card">
                      <div className="tags">
                        {policy.lclsfNm ? <span className="tag ok">{policy.lclsfNm}</span> : null}
                        <span className="tag gray">{regionLabel(policy)}</span>
                        {daysLeft !== null ? (
                          <span className={`tag ${daysLeft <= 7 ? "warn" : "gray"}`}>
                            {daysLeft === 0 ? "오늘 마감" : `${daysLeft}일 남음`}
                          </span>
                        ) : null}
                        {matchTags
                          .filter((t) => t !== "전국" && !t.startsWith("D-") && t !== "오늘 마감")
                          .map((tag) => (
                            <span key={tag} className="tag">
                              {tag}
                            </span>
                          ))}
                      </div>

                      <h3>{screenText(policy.title)}</h3>
                      <p className="meta small">
                        {periodText(policy)}
                        {age ? ` · ${age}` : ""}
                      </p>
                      {policy.support || policy.summary ? (
                        <p className="yp-desc">
                          {shortSnippet(policy.support || policy.summary, 110)}
                        </p>
                      ) : null}

                      <div className="row actions" style={{ marginTop: "auto", paddingTop: 10 }}>
                        <button
                          type="button"
                          className="btn sm primary"
                          onClick={() => onAddToCalendar(policy, today)}
                        >
                          {alreadyAdded ? "캘린더에서 수정" : "캘린더에 넣기"}
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => setDetail(policy)}
                        >
                          자세히 보기
                        </button>
                        <ExternalLink
                          href={policy.sourceUrl}
                          className="btn sm"
                          label={`${policy.title} 공식 원문 보기 (새 탭)`}
                        >
                          원문 보기
                        </ExternalLink>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {ranked.length > INITIAL_COUNT ? (
                <div style={{ marginTop: 14, textAlign: "center" }}>
                  <button
                    type="button"
                    className="btn sm"
                    aria-expanded={showAll}
                    onClick={() => setShowAll((prev) => !prev)}
                  >
                    {showAll ? "접기" : `전체 ${ranked.length}건 보기`}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </>
      ) : null}

      <Dialog
        open={detail !== null}
        title={detail?.title ?? "청년정책 상세"}
        onClose={() => setDetail(null)}
        wide
      >
        {detail ? (
          <div className="yp-detail">
            <div className="tags" style={{ marginBottom: 10 }}>
              {detail.lclsfNm ? <span className="tag ok">{detail.lclsfNm}</span> : null}
              {detail.mclsfNm ? <span className="tag gray">{detail.mclsfNm}</span> : null}
              <span className="tag gray">{regionLabel(detail)}</span>
              {ageText(detail) ? <span className="tag gray">{ageText(detail)}</span> : null}
            </div>
            <p className="meta">{periodText(detail)}</p>
            {detail.summary ? (
              <div className="yp-detail-block">
                <h3>정책 설명</h3>
                <p>{detail.summary}</p>
              </div>
            ) : null}
            {detail.support ? (
              <div className="yp-detail-block">
                <h3>지원 내용</h3>
                <p>{detail.support}</p>
              </div>
            ) : null}
            {detail.extraQual ? (
              <div className="yp-detail-block">
                <h3>추가 자격 조건</h3>
                <p>{detail.extraQual}</p>
              </div>
            ) : null}
            {detail.applyMethod ? (
              <div className="yp-detail-block">
                <h3>신청 방법</h3>
                <p>{detail.applyMethod}</p>
              </div>
            ) : null}
            {detail.documents ? (
              <div className="yp-detail-block">
                <h3>제출 서류</h3>
                <p>{detail.documents}</p>
              </div>
            ) : null}
            <p className="meta small" style={{ marginTop: 10 }}>
              온통청년 자료예요. 정확한 신청 자격과 마감 시각은 반드시 공식 원문에서 확인해 주세요.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn sm primary"
                onClick={() => {
                  const target = detail;
                  setDetail(null);
                  onAddToCalendar(target, today);
                }}
              >
                {existingRefs.has(youthPolicyToEntryDraft(detail, today).ref)
                  ? "캘린더에서 수정"
                  : "캘린더에 넣기"}
              </button>
              <ExternalLink
                href={detail.sourceUrl}
                className="btn sm"
                label={`${detail.title} 신청·원문 페이지 열기 (새 탭)`}
              >
                공식 원문 열기
              </ExternalLink>
              {detail.refUrl ? (
                <ExternalLink
                  href={detail.refUrl}
                  className="btn sm"
                  label={`${detail.title} 참고 페이지 열기 (새 탭)`}
                >
                  참고 링크
                </ExternalLink>
              ) : null}
              <span className="grow" />
              <button type="button" className="btn" onClick={() => setDetail(null)}>
                닫기
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}
