import { SERVER_KEYS, type AiUsage, type FeedId, type FeedStatus, type OwnerOverview } from "@kgu/shared";
import type { CSSProperties, ReactNode } from "react";

import { NavLink } from "@/components/site/nav-link";
import { FEED_NAMES, FEED_STATES, feedLine, KEY_INFO } from "@/lib/dev-status";
import { monthDay } from "@/lib/visit-labels";

/** 정부·공공기관이 정리해 준 자료. 검수 없이 바로 보여 준다. */
const AUTO_FEEDS: readonly FeedId[] = ["youth", "alio", "kosaf", "saramin"];

/** 오래 걸리는 일을 하는 동안 단추에 보일 글 */
export type Working = { readonly id: FeedId; readonly text: string } | null;

function DataRow({
  name,
  state,
  line,
  children,
}: {
  readonly name: string;
  readonly state: { readonly label: string; readonly cls: string };
  readonly line: string;
  readonly children?: ReactNode;
}) {
  return (
    <tr>
      <th scope="row">{name}</th>
      <td>
        <span className={`tag ${state.cls}`}>{state.label}</span>
      </td>
      <td>{line}</td>
      <td>{children}</td>
    </tr>
  );
}

function reviewState(counts: { readonly draft: number } | null) {
  if (!counts) return { label: "모름", cls: "gray" };
  return counts.draft > 0 ? { label: `대기 ${counts.draft}건`, cls: "warn" } : { label: "대기 없음", cls: "ok" };
}

function AiUsageCard({ usage }: { readonly usage: AiUsage }) {
  const used = Math.min(1, usage.today / usage.limit);
  const parts = [
    ["장학금 설명", usage.explain],
    ["인턴·취업 추천", usage.jobs],
    ["시간표 읽기", usage.timetable],
    ["장학팀 안내 글", usage.notice],
    ["실패해서 돌려줌", usage.refunded],
  ] as const;
  return (
    <section className="card" aria-labelledby="ai-title">
      <h2 id="ai-title">오늘 AI 사용</h2>
      <div className="dv-figures">
        <p className="dv-hero">
          <strong>{usage.today}번</strong>
          <span>하루 한도 {usage.limit}번</span>
        </p>
        {parts.map(([name, count]) => (
          <p key={name}>
            <strong>{count}번</strong>
            <span>{name}</span>
          </p>
        ))}
      </div>
      <div
        className={`dv-meter${used >= 1 ? " full" : used >= 0.8 ? " high" : ""}`}
        style={{ "--v": used } as CSSProperties}
        aria-hidden="true"
      />
      {usage.chat ? <p className="meta small">기룡이 챗봇은 따로 세요. 오늘 AI에 {usage.chat.today}번 물었고, 하루 한도는 {usage.chat.limit}번이에요.</p> : null}
      <p className="meta small">지난 6일: {usage.days.slice(1).map((day) => `${monthDay(day.date)} ${day.count}번`).join(", ")}</p>
    </section>
  );
}

function KeysCard({ configured }: { readonly configured: readonly string[] }) {
  const missing = SERVER_KEYS.filter((name) => !configured.includes(name));
  return (
    <section className="card" aria-labelledby="keys-title">
      <h2 id="keys-title">서버 키</h2>
      <p className="card-sub">
        {missing.length === 0
          ? `${SERVER_KEYS.length}개가 모두 들어 있어요.`
          : `${SERVER_KEYS.length}개 중 ${missing.length}개가 없어요. 넣을 때는 터미널에서 wrangler secret put 뒤에 이름을 써요.`}
      </p>
      {missing.length > 0 ? (
        <ul className="admin-simple-list">
          {missing.map((name) => (
            <li key={name}>
              <div>
                <b>{KEY_INFO[name].use}</b>
                <div className="meta small">{KEY_INFO[name].missing?.detail ?? "없어도 다른 기능은 그대로예요."}</div>
              </div>
              <code>{name}</code>
            </li>
          ))}
        </ul>
      ) : null}
      <details className="dv-more">
        <summary>들어 있는 키 보기</summary>
        <ul className="admin-simple-list">
          {SERVER_KEYS.filter((name) => configured.includes(name)).map((name) => (
            <li key={name}>
              <span>{KEY_INFO[name].use}</span>
              <code>{name}</code>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/** 시스템: 학생에게 보이는 자료가 어디서 와서 어떻게 공개되는지, AI 사용량, 서버 키 */
export function DevSystem({
  overview,
  feeds,
  working,
  onRefreshYouth,
  onCrawl,
  onManage,
  children,
}: {
  readonly overview: OwnerOverview | null;
  readonly feeds: readonly FeedStatus[] | null;
  readonly working: Working;
  readonly onRefreshYouth: () => void;
  readonly onCrawl: () => void;
  readonly onManage: () => void;
  readonly children: ReactNode;
}) {
  const feedOf = (id: FeedId) => feeds?.find((feed) => feed.id === id);
  const notices = feedOf("notices");
  return (
    <section className="seg-panel" role="tabpanel" aria-label="시스템">
      <section className="card" aria-labelledby="data-title">
        <h2 id="data-title">학생에게 보이는 자료</h2>
        <table className="dv-table dv-data">
          <thead>
            <tr>
              <th scope="col">자료</th>
              <th scope="col">상태</th>
              <th scope="col">지금</th>
              <th scope="col">
                <span className="sr-only">할 일</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="dv-group">
              <th scope="colgroup" colSpan={4}>
                <b>자동으로 공개</b> 기관이 정리해 준 자료라 검수하지 않아요
              </th>
            </tr>
            {feeds ? null : (
              <tr>
                <td colSpan={4}>바깥 자료를 확인하는 중이에요…</td>
              </tr>
            )}
            {AUTO_FEEDS.map((id) => {
              const feed = feedOf(id);
              if (!feed) return null;
              return (
                <DataRow key={id} name={FEED_NAMES[id]} state={FEED_STATES[feed.state]} line={feedLine(feed)}>
                  {id === "youth" && feed.state !== "off" ? (
                    <button type="button" className="btn sm" disabled={working !== null} onClick={onRefreshYouth}>
                      {working?.id === "youth" ? working.text : "다시 받기"}
                    </button>
                  ) : null}
                </DataRow>
              );
            })}
            <tr className="dv-group">
              <th scope="colgroup" colSpan={4}>
                <b>사람이 확인한 뒤 공개</b> AI가 공지 글을 읽어 만든 초안이라 틀릴 수 있어요
              </th>
            </tr>
            {overview ? (
              <>
                <DataRow name="장학금 일정" state={reviewState(overview.counts)} line={`${overview.counts.verified}건 공개 중`}>
                  <NavLink href="/admin" className="btn sm" aria-label="공고 관리에서 장학금 일정 보기">
                    공고 관리
                  </NavLink>
                </DataRow>
                <DataRow
                  name="인턴·취업 공고 (직접 등록)"
                  state={reviewState(overview.jobs)}
                  line={overview.jobs ? `${overview.jobs.verified}건 공개 중` : "읽지 못했어요"}
                >
                  <NavLink href="/admin" className="btn sm" aria-label="공고 관리에서 인턴·취업 공고 보기">
                    공고 관리
                  </NavLink>
                </DataRow>
              </>
            ) : null}
            {notices ? (
              <DataRow name={FEED_NAMES.notices} state={FEED_STATES[notices.state]} line={feedLine(notices)}>
                {notices.state === "off" ? (
                  <button type="button" className="btn sm" onClick={onManage}>
                    출처 등록
                  </button>
                ) : (
                  <button type="button" className="btn sm" disabled={working !== null} onClick={onCrawl}>
                    {working?.id === "notices" ? working.text : "지금 수집하기"}
                  </button>
                )}
              </DataRow>
            ) : null}
          </tbody>
        </table>
      </section>

      {children}
      {overview?.aiUsage ? <AiUsageCard usage={overview.aiUsage} /> : null}
      {overview ? <KeysCard configured={overview.configuredKeys} /> : null}
    </section>
  );
}
