import type { VisitShare, VisitStats } from "@kgu/shared";
import type { CSSProperties } from "react";

import { ExternalLink } from "@/components/site/nav-link";
import {
  ageName,
  deviceName,
  duration,
  genderName,
  monthDay,
  namedShares,
  pageName,
  people,
  regionName,
  sourceName,
} from "@/lib/visit-labels";

export type VisitsState =
  | { readonly kind: "loading" }
  /** 읽는 키를 아직 넣지 않았다 */
  | { readonly kind: "off" }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "ok"; readonly stats: VisitStats };

const ANALYTICS_URL = "https://analytics.google.com/analytics/web/";
const PAGE_ROWS = 10;

function ratio(value: number, max: number): CSSProperties {
  return { "--v": max > 0 ? value / max : 0 } as CSSProperties;
}

/** 막대와 그 끝의 숫자. 길이는 가장 큰 값을 1로 본 비율이다. */
function Bar({ value, max }: { readonly value: number; readonly max: number }) {
  return (
    <span className="dv-bar" style={ratio(value, max)}>
      <i aria-hidden="true" />
      <b>{people(value)}</b>
    </span>
  );
}

/** 최근 14일 방문자. 오늘은 아직 끝나지 않은 날이라 속을 비워 그린다. */
function DayColumns({ days }: { readonly days: VisitStats["days"] }) {
  const max = Math.max(...days.map((day) => day.people));
  const peak = days.findIndex((day) => day.people === max);
  const last = days.length - 1;
  return (
    <>
      <ol className="dv-days" aria-hidden="true">
        {days.map((day, index) => (
          <li
            key={day.date}
            className={index === last ? "today" : undefined}
            data-tip={`${monthDay(day.date)} ${people(day.people)}`}
            style={ratio(day.people, max)}
          >
            {day.people > 0 && (index === peak || index === last) ? <b>{day.people}</b> : null}
            <i />
            {index === last ? <span>오늘</span> : index % 5 === 0 ? <span>{monthDay(day.date)}</span> : null}
          </li>
        ))}
      </ol>
      <details className="dv-more">
        <summary>날짜별 숫자 보기</summary>
        <table className="dv-table">
          <thead>
            <tr>
              <th scope="col">날짜</th>
              <th scope="col">방문자</th>
            </tr>
          </thead>
          <tbody>
            {[...days].reverse().map((day) => (
              <tr key={day.date}>
                <th scope="row">{monthDay(day.date)}</th>
                <td>{people(day.people)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

function ShareList({ title, shares }: { readonly title: string; readonly shares: readonly VisitShare[] }) {
  const max = Math.max(0, ...shares.map((share) => share.people));
  return (
    <section>
      <h3>{title}</h3>
      {shares.length === 0 ? (
        <p className="meta small">아직 모인 것이 없어요.</p>
      ) : (
        <ul className="dv-shares">
          {shares.map((share) => (
            <li key={share.name}>
              <span>{share.name}</span>
              <Bar value={share.people} max={max} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function VisitorsBody({ state, onRetry }: { readonly state: VisitsState; readonly onRetry: () => void }) {
  if (state.kind === "loading") {
    return (
      <p className="meta" aria-live="polite">
        구글에서 불러오는 중이에요…
      </p>
    );
  }
  if (state.kind === "off") {
    return (
      <>
        <p>방문 통계를 아직 연결하지 않았어요.</p>
        <p className="meta">
          서버에 GA4_SERVICE_ACCOUNT_KEY를 넣으면 방문자 수, 많이 본 화면, 지역과 기기가 여기에 나와요. 그 전에는 구글 애널리틱스에서 직접
          볼 수 있어요.
        </p>
      </>
    );
  }
  if (state.kind === "failed") {
    return (
      <>
        <p role="alert">{state.message}</p>
        <button type="button" className="btn sm" onClick={onRetry} style={{ marginTop: 12 }}>
          다시 불러오기
        </button>
      </>
    );
  }
  const { now, today, week, month, days } = state.stats;
  if (month.people === 0) {
    return (
      <>
        <p>{now > 0 ? `최근 30분 동안 ${people(now)}이 들어왔어요.` : "아직 모인 방문이 없어요."}</p>
        <p className="meta">구글이 방문을 정리하는 데 하루쯤 걸려요. 최근 30분 방문은 바로 세요.</p>
      </>
    );
  }
  return (
    <>
      <div className="dv-figures">
        <p className="dv-hero">
          <strong>{people(today.people)}</strong>
          <span>오늘</span>
        </p>
        <p>
          <strong>{people(week.people)}</strong>
          <span>최근 7일</span>
        </p>
        <p>
          <strong>{people(month.people)}</strong>
          <span>최근 28일 · 처음 온 사람 {people(month.newPeople)}</span>
        </p>
      </div>
      <p className="meta small">최근 30분에는 {people(now)}이 들어왔어요. 오늘 숫자는 구글이 정리하면서 더 늘 수 있어요.</p>
      <DayColumns days={days} />
    </>
  );
}

/** 몇 명이 왔나. 숫자는 모두 구글이 준 합계다. */
export function VisitorsCard(props: { readonly state: VisitsState; readonly onRetry: () => void }) {
  return (
    <section className="card dv-visitors" aria-labelledby="visitors-title">
      <div className="admin-card-head">
        <h2 id="visitors-title">방문자</h2>
        <ExternalLink href={ANALYTICS_URL} className="btn sm" label="구글 애널리틱스에서 자세히 보기 (새 탭)">
          구글에서 자세히 보기
        </ExternalLink>
      </div>
      <VisitorsBody {...props} />
    </section>
  );
}

/** 어디에 관심이 있나: 화면마다 온 사람 수와 머문 시간 */
export function InterestCard({ stats }: { readonly stats: VisitStats }) {
  const pages = stats.pages.slice(0, PAGE_ROWS);
  const max = Math.max(...pages.map((page) => page.people));
  return (
    <section className="card dv-interest" aria-labelledby="interest-title">
      <h2 id="interest-title">관심을 많이 받은 화면</h2>
      <p className="card-sub">최근 28일 동안 방문자가 많은 순서예요. 머문 시간은 한 사람 평균이에요.</p>
      <table className="dv-table">
        <thead>
          <tr>
            <th scope="col">화면</th>
            <th scope="col">방문자</th>
            <th scope="col">머문 시간</th>
          </tr>
        </thead>
        <tbody>
          {pages.map((page) => (
            <tr key={page.path}>
              <th scope="row">{pageName(page.path)}</th>
              <td>
                <Bar value={page.people} max={max} />
              </td>
              <td>{duration(page.seconds)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** 어떤 사람들이 왔나. 성별·나이는 구글 신호를 켜서 값이 오기 시작하면 저절로 나온다. */
export function PeopleCard({ stats }: { readonly stats: VisitStats }) {
  const ages = [...stats.ages].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <section className="card dv-who" aria-labelledby="who-title">
      <h2 id="who-title">어떤 사람들이 왔나</h2>
      <p className="card-sub">최근 28일 합계예요. 누구인지는 알 수 없어요.</p>
      <ShareList title="들어온 곳" shares={namedShares(stats.sources, sourceName)} />
      <ShareList title="지역" shares={namedShares(stats.regions, regionName)} />
      <ShareList title="기기" shares={namedShares(stats.devices, deviceName)} />
      {stats.genders.length > 0 || ages.length > 0 ? (
        <>
          <ShareList title="성별" shares={namedShares(stats.genders, genderName)} />
          <ShareList title="나이" shares={ages.map((share) => ({ ...share, name: ageName(share.name) }))} />
        </>
      ) : (
        <section>
          <h3>성별·나이</h3>
          <p className="meta small">
            지금은 모으지 않아요. 구글이 광고 정보로 짐작하는 값이라 구글 신호를 켜고 개인정보처리방침도 고쳐야 볼 수 있어요.
          </p>
        </section>
      )}
    </section>
  );
}
