import type { ExplainRequest } from "@kgu/shared";
import { useEffect, useState } from "react";

import { NavLink, Shape } from "@/components/site/nav-link";
import { requestAiExplanation, type AiExplainResult } from "@/lib/explain-client";
import { getSupabase } from "@/lib/supabase";

type ExplainSuccess = Extract<AiExplainResult, { readonly ok: true }>;

/** 같은 브라우저 세션에서 이미 분석한 공고는 다시 부르지 않는다(비용 절감). */
const sessionExplainCache = new Map<string, ExplainSuccess>();

/**
 * 신규 DB 공고 · 직접 추가 장학금 · 한국장학재단 공공데이터 공고용
 * 온디맨드 "AI 쉽게 보기(Gemini) + 내 조건 재확인(Jev)" 패널.
 * - 정적 설명이 있는 대표 카탈로그 18종은 이 컴포넌트 대신 0원 정적 설명을 보여 준다.
 * - 버튼을 눌러야만 API를 호출하며, 개인 식별 정보(이름·학번·연락처·캠퍼스)는 보내지 않는다.
 */
export function AiExplainPanel({
  cacheKey,
  payload,
  onCloseDialog,
}: {
  readonly cacheKey: string;
  readonly payload: ExplainRequest;
  readonly onCloseDialog?: () => void;
}) {
  const apiBase = process.env.EXPO_PUBLIC_API_URL?.trim();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ExplainSuccess | null>(
    () => sessionExplainCache.get(cacheKey) ?? null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setResult(sessionExplainCache.get(cacheKey) ?? null);
    setError(null);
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

  const handleRun = async () => {
    const cached = sessionExplainCache.get(cacheKey);
    if (cached) {
      setResult(cached);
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
    const res = await requestAiExplanation(apiBase, token, payload);
    setLoading(false);
    if (!res.ok) {
      if (res.reason === "unauthorized") setSignedIn(false);
      setError(res.message);
      return;
    }
    sessionExplainCache.set(cacheKey, res);
    setResult(res);
  };

  return (
    <section className="ai-box" aria-label="AI 쉽게 보기 및 내 조건 재확인">
      <div className="ai-title">
        <Shape kind="c" /> <b>AI 쉽게 보기 · Jev 재확인</b>
      </div>

      {result ? (
        <>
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
                도전 적합도 {Math.round(result.jevCheck.worthApplying * 100)}% · 원문 추가 확인 필요도{" "}
                {Math.round(result.jevCheck.needsExtraCheck * 100)}%
              </p>
              {result.jevCheck.cautionNote ? (
                <p className="ai-caution">{result.jevCheck.cautionNote}</p>
              ) : null}
            </div>
          ) : null}

          <p>{result.explanation.summary}</p>
          <ol className="ai-steps">
            {result.explanation.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {result.explanation.caution ? (
            <p className="ai-caution">{result.explanation.caution}</p>
          ) : null}
          <p className="meta small">
            공고 내용과 비식별 조건만 바탕으로 정리했어요
            {result.cached ? " (저장된 결과)" : ""}. 최종 자격과 일정은 공고 원문에서 꼭 확인하세요.
          </p>
        </>
      ) : (
        <>
          <p className="meta small">
            미리 써 둔 정적 설명이 없는 신규·외부 공고예요. AI(Gemini·Jev)가 공고 내용과 비식별
            조건만 바탕으로 쉬운 요약과 지원 포인트를 정리해 드려요.
          </p>
          <p className="meta small ai-privacy">
            이름·학번·연락처·캠퍼스·서류함 파일은 AI로 보내지 않아요.
          </p>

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
              disabled={loading || signedIn === null}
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
