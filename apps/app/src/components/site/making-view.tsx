import { NavLink } from "@/components/site/nav-link";
import { DocFrame } from "@/components/site/site-frame";
import {
  AI_JOBS,
  BUILD_LOG,
  COMPARE,
  CORE_FEATURES,
  ETHICS,
  MAKING_META,
  MEASURED,
  NEXT_STEPS,
  NOT_AI,
  PROBLEM,
} from "@/content/making";
import { TIME_AFTER, TIME_BEFORE, TIME_ROWS } from "@/content/zip";
import { screenText } from "@/lib/sentences";

/** 표 한 칸. 좁은 화면에서는 줄마다 쌓이므로 칸 이름을 같이 적어 둔다 */
function Cell({ label, children }: { readonly label: string; readonly children: string }) {
  return <td data-label={label}>{screenText(children)}</td>;
}

function Head({ names }: { readonly names: readonly string[] }) {
  return (
    <thead>
      <tr>
        {names.map((name) => (
          <th key={name} scope="col">
            {name}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** 만든 과정: 문제, 핵심 기능, 전후 비교, AI를 쓰는 방법, 빌드로그, AI 윤리 점검. 글은 content/making.ts에만 둔다. */
export function MakingView() {
  return (
    <DocFrame id="making" title={MAKING_META.title} lead={MAKING_META.lead}>
      <section className="card mk" aria-labelledby="mk-problem">
        <h2 id="mk-problem">풀고 싶은 문제</h2>
        <p className="mk-lead">{PROBLEM.sentence}</p>
        <p>{PROBLEM.answer}</p>
        <p>{PROBLEM.staff}</p>
        <h3>핵심 기능 3개</h3>
        <ol className="mk-core">
          {CORE_FEATURES.map((item) => (
            <li key={item.name}>
              <strong>{item.name}</strong>
              <span>{screenText(item.what)}</span>
              <NavLink href={item.href}>{item.open}</NavLink>
            </li>
          ))}
        </ol>
        <p className="meta small">
          로그인 없이 보려면 <NavLink href="/">처음 화면</NavLink>에서 ‘데모 학생으로 바로 보기’를 눌러 주세요.
        </p>
      </section>

      <section className="card mk" id="time" aria-labelledby="mk-compare">
        <h2 id="mk-compare">기존엔 이랬고, 지금은 이래요</h2>
        <table className="mk-table">
          <Head names={["비교할 것", "기존엔", "대학생zip은"]} />
          <tbody>
            {COMPARE.map((row) => (
              <tr key={row.point}>
                <th scope="row">{row.point}</th>
                <Cell label="기존엔">{row.before}</Cell>
                <Cell label="대학생zip은">{row.after}</Cell>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>
          직접 재 보니 {TIME_BEFORE}분이 {TIME_AFTER}분으로 줄었어요
        </h3>
        <table className="mk-table mk-num">
          <Head names={["할 일", "직접 할 때", "대학생zip", "한 일"]} />
          <tbody>
            {TIME_ROWS.map((row) => (
              <tr key={row.task}>
                <th scope="row">{row.task}</th>
                <Cell label="직접 할 때">{`${row.before}분`}</Cell>
                <Cell label="대학생zip">{`${row.after}분`}</Cell>
                <Cell label="한 일">{row.did}</Cell>
              </tr>
            ))}
            <tr className="mk-sum">
              <th scope="row">모두 더하면</th>
              <Cell label="직접 할 때">{`${TIME_BEFORE}분`}</Cell>
              <Cell label="대학생zip">{`${TIME_AFTER}분`}</Cell>
              <Cell label="차이">{`${TIME_BEFORE - TIME_AFTER}분 줄었어요`}</Cell>
            </tr>
          </tbody>
        </table>
        <p className="meta small">
          <NavLink href="/start">질문 3개</NavLink>를 끝내면 내가 걸린 시간도 바로 알려 줘요.
        </p>
      </section>

      <section className="card mk" aria-labelledby="mk-ai">
        <h2 id="mk-ai">AI는 이렇게 써요</h2>
        <p>{screenText(NOT_AI)}</p>
        <table className="mk-table">
          <Head names={["어디에", "넣는 것", "AI가 하는 일", "틀리거나 멈추면"]} />
          <tbody>
            {AI_JOBS.map((row) => (
              <tr key={row.where}>
                <th scope="row">{screenText(row.where)}</th>
                <Cell label="넣는 것">{row.give}</Cell>
                <Cell label="AI가 하는 일">{row.does}</Cell>
                <Cell label="틀리거나 멈추면">{row.fail}</Cell>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>직접 재 본 결과</h3>
        <ul className="mk-measured">
          {MEASURED.map((item) => (
            <li key={item.result}>
              <strong>{item.result}</strong>
              <p>{screenText(item.what)}</p>
              <span className="meta small">{item.when}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card mk" id="log" aria-labelledby="mk-log">
        <h2 id="mk-log">빌드로그</h2>
        <p>AI와 대화하며 만든 7일을 날짜대로 적었어요. 전체 고친 기록에서 하루에 하나씩 골랐어요.</p>
        <table className="mk-table mk-log">
          <Head names={["날짜", "요청한 것", "나온 것", "막힌 것", "푼 방법"]} />
          <tbody>
            {BUILD_LOG.map((row) => (
              <tr key={row.date}>
                <th scope="row">{row.date}</th>
                <Cell label="요청한 것">{row.asked}</Cell>
                <Cell label="나온 것">{row.made}</Cell>
                <Cell label="막힌 것">{row.stuck}</Cell>
                <Cell label="푼 방법">{row.fixed}</Cell>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>앞으로 넓힐 것</h3>
        <ol className="mk-list">
          {NEXT_STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>

      <section className="card mk" aria-labelledby="mk-ethics">
        <h2 id="mk-ethics">AI 윤리 점검</h2>
        <dl className="mk-ethics">
          {ETHICS.map((item) => (
            <div key={item.name}>
              <dt>{item.name}</dt>
              <dd>{item.text}</dd>
            </div>
          ))}
        </dl>
      </section>
    </DocFrame>
  );
}
