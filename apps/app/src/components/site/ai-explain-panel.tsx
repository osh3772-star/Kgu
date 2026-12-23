import type { ExplainRequest } from "@kgu/shared";
import { useEffect, useState } from "react";

import { NavLink, Shape } from "@/components/site/nav-link";
import { Sentences, Units } from "@/components/site/readable-text";
import type { EasyExplanation } from "@/content/easy-explanations";
import { requestAiExplanation, type AiExplainResult } from "@/lib/explain-client";
import { getSupabase } from "@/lib/supabase";
import { useManager } from "@/state/manager-store";

type ExplainSuccess = Extract<AiExplainResult, { readonly ok: true }>;

/** 쉬운 설명 한 벌: 요약, 할 일, 놓치기 쉬운 점. 미리 써 둔 설명과 AI가 쓴 설명을 같은 모양으로 보여 준다. */
export function ExplainBody({ explanation }: { readonly explanation: EasyExplanation }) {
  return (
    <>
      <Sentences className="ai-sum" text={explanation.summary} />
      <div>
        <h3>할 일</h3>
        <ol className="ai-steps">
          {explanation.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>
      {explanation.caution ? (
        <div className="ai-caution ai-note">
          <h3>놓치기 쉬운 점</h3>
          <Sentences text={explanation.caution} />
        </div>
      ) : null}
    </>
  );
}

/** 같은 브라우저 세션에서 이미 분석한 공고는 다시 부르지 않는다(비용 절감). */
const sessionExplainCache = new Map<string, ExplainSuccess>();

/**
 * 신규 DB 공고 · 직접 추가 장학금 · 한국장학재단 공공데이터 공고용
 * 온디맨드 "AI 쉽게 보기(Gemini) + 내 조건 재확인(Jev)" 패널.
 * - 정적 설명이 있는 대표 카탈로그 18종은 이 컴포넌트 대신 0원 정적 설명을 보여 준다.
 * - 버튼을 눌러야만 API를 호출하며, 개인 식별 정보(이름·학번·연락처·캠퍼스)는 보내지 않는다.
 * - 최초 1회 외부 전송 고지 확인을 받고, 내 비식별 조건 요약 전송 여부를 선택할 수 있다.
 */
export function AiExplainPanel({
  cacheKey,
  payload,
  noticeOnlyPayload,
  onCloseDialog,
}: {
  readonly cacheKey: string;
  readonly payload: ExplainRequest;
  readonly noticeOnlyPayload?: ExplainRequest;
  readonly onCloseDialog?: () => void;
}) {
  const apiBase = process.env.EXPO_PUBLIC_API_URL?.trim();
  const { state, setProfile } = useManager();
  const savedConsent = state.profile.aiExplainConsent;

  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [includeProfile, setIncludeProfile] = useState<boolean>(() => savedConsent !== "notice_only");
  const [confirmed, setConfirmed] = useState<boolean>(() => savedConsent !== "");
  const effectiveMode = includeProfile ? "profile" : "notice";
  const effectiveCacheKey = `${cacheKey}:${effectiveMode}`;
  const [result, setResult] = useState<ExplainSuccess | null>(
    () => sessionExplainCache.get(effectiveCacheKey) ?? null,
  );
  const [resultUsedProfile, setResultUsedProfile] = useState<boolean>(includeProfile);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const nextInclude = savedConsent !== "notice_only";
    setIncludeProfile(nextInclude);
    setConfirmed(savedConsent !== "");
  }, [cacheKey, savedConsent]);

  useEffect(() => {
    const cached = sessionExplainCache.get(`${cacheKey}:${includeProfile ? "profile" : "notice"}`) ?? null;
    setResult(cached);
    setResultUsedProfile(includeProfile);
    setError(null);
  }, [cacheKey, includeProfile]);

  useEffect(() => {
    const client = getSupabase();
    if (!client) {
      setSignedIn(false);
      return;
    }
    let cancelled = false;
    void client.auth.getSession().then(
      ({ data }) => {
        if (!cancelled) setSignedIn(Boolean(data.session?.access_token));
      },
      () => {
        if (!cancelled) setSignedIn(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [cacheKey]);

  const needsConsentCheck = savedConsent === "" && !confirmed;

  const handleRun = async () => {
    if (needsConsentCheck) {
      setError("먼저 외부 AI 전송 안내를 확인해 주세요.");
      return;
    }
    const modeKey = `${cacheKey}:${includeProfile ? "profile" : "notice"}`;
    const cached = sessionExplainCache.get(modeKey);
    if (cached) {
      setProfile({ aiExplainConsent: includeProfile ? "with_profile" : "notice_only" });
      setResult(cached);
      setResultUsedProfile(includeProfile);
      return;
    }
    const client = getSupabase();
    const session = client
      ? ((await client.auth.getSession().catch(() => null))?.data.session ?? null)
      : null;
    const token = session?.access_token?.trim() ?? "";
    if (!token) {
      setSignedIn(false);
      setError("로그인하면 AI 쉽게 보기를 쓸 수 있어요.");
      return;
    }
    setLoading(true);
    setError(null);
    const activePayload = includeProfile ? payload : (noticeOnlyPayload ?? payload);
    const res = await requestAiExplanation(apiBase, token, activePayload);
    setLoading(false);
    if (!res.ok) {
      if (res.reason === "unauthorized") setSignedIn(false);
      setError(res.message);
      return;
    }
    setProfile({ aiExplainConsent: includeProfile ? "with_profile" : "notice_only" });
    sessionExplainCache.set(modeKey, res);
    setResult(res);
    setResultUsedProfile(includeProfile);
  };

  return (
    <section className="ai-box" aria-label="AI 쉽게 보기 및 내 조건 재확인">
      <div className="ai-title">
        <Shape kind="c" /> <b>AI 쉽게 보기 · Jev 재확인</b>
      </div>

      {result ? (
        <div className="ai-body">
          {result.jevCheck ? (
            <div
              className={`ai-jev${result.jevCheck.cautionNote ? " warn" : ""}`}
              aria-label="Jev 판정 요약"
            >
              <div className="ai-jev-head">
                <span className={`tag ${result.jevCheck.worthApplying >= 0.7 ? "ok" : "warn"}`}>
                  {result.jevCheck.verdictLabel}
                </span>
                {result.jevCheck.priority ? (
                  <span className="tag gray">우선 행동: {result.jevCheck.priority.choice}</span>
                ) : null}
              </div>
              <p className="meta small ai-jev-meta">
                <Units
                  text={`도전 적합도 ${Math.round(result.jevCheck.worthApplying * 100)}% · 원문 추가 확인 필요도 ${Math.round(result.jevCheck.needsExtraCheck * 100)}%`}
                />
              </p>
              {result.jevCheck.cautionNote ? (
                <p className="ai-caution">{result.jevCheck.cautionNote}</p>
              ) : null}
            </div>
          ) : null}

          <p>
            <span className="tag">AI로 생성됨</span>
          </p>
          <ExplainBody explanation={result.explanation} />
          <p className="meta small">
            {resultUsedProfile
              ? "공고 내용과 비식별 조건만 바탕으로 정리했어요"
              : "공고 내용만 바탕으로 정리했어요(내 조건 요약 미전송)"}
            {result.cached ? " (저장된 결과)" : ""}. 최종 자격과 일정은 공고 원문에서 꼭 확인하세요.
          </p>
        </div>
      ) : (
        <>
          <p className="meta small">
            미리 써 둔 정적 설명이 없는 신규·외부 공고예요. AI(Upstage Solar·Jev)가 공고 내용을 바탕으로 쉬운 요약과
            지원 포인트를 정리해 드려요.
          </p>
          <p className="meta small ai-privacy">
            이름·학번·연락처·캠퍼스·이메일·서류함 파일은 AI로 보내지 않아요.{" "}
            <NavLink href="/privacy" onClick={onCloseDialog}>
              개인정보처리방침
            </NavLink>
          </p>

          {signedIn ? (
            <div className="checks" style={{ marginTop: 8, marginBottom: 10 }}>
              {noticeOnlyPayload ? (
                <label className="chk">
                  <input
                    type="checkbox"
                    checked={includeProfile}
                    onChange={(event) => {
                      setIncludeProfile(event.target.checked);
                      if (savedConsent !== "") {
                        setProfile({ aiExplainConsent: event.target.checked ? "with_profile" : "notice_only" });
                      }
                    }}
                  />
                  내 비식별 조건 요약(학년·평점·소득구간·거주지)도 함께 보내 내 조건에 맞춰 정리하기
                </label>
              ) : null}
              {savedConsent === "" ? (
                <label className="chk">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(event) => {
                      setConfirmed(event.target.checked);
                      if (event.target.checked) setError(null);
                    }}
                  />
                  공고 내용을 외부 AI(Upstage Solar·TypeSafe Jev)로 보내는 내용을 확인했어요
                </label>
              ) : null}
            </div>
          ) : null}

          {error ? (
            <p className="ai-caution" role="alert">
              {error}
            </p>
          ) : null}

          {signedIn === false ? (
            <div className="row">
              <NavLink href="/login" className="btn sm primary" onClick={onCloseDialog}>
                로그인하고 AI 쉽게 보기
              </NavLink>
            </div>
          ) : (
            <button
              type="button"
              className="btn sm primary"
              disabled={loading || signedIn === null || needsConsentCheck}
              aria-live="polite"
              onClick={() => void handleRun()}
            >
              {loading ? "AI가 공고를 분석하고 있어요…" : error ? "다시 시도" : "AI로 쉽게 풀어 보기"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
