import type { WikiChatReply } from "@kgu/shared";
import { useId, useRef, useState, type FormEvent } from "react";

import type { Notice } from "@/components/site/admin-parts";
import { DevChatFlags } from "@/components/site/dev-chat-flags";
import { ExternalLink, NavLink } from "@/components/site/nav-link";
import { WikiText } from "@/components/site/wiki-text";
import type { DevApi } from "@/lib/dev-api";
import { adminFailureMessage } from "@/lib/live-data";

type Turn = { readonly id: number; readonly question: string; readonly reply: WikiChatReply | "waiting" | { readonly failed: string } };
type Piece = WikiChatReply["pieces"][number];

const EXAMPLES = ["국장 언제까지 신청해야 돼?", "C+ 받았는데 재수강 돼?", "긱사 통금 있어?", "세탁기 한 번에 얼마야?"] as const;

const STATUS: Readonly<Record<WikiChatReply["status"], { readonly label: string; readonly cls: string }>> = {
  answered: { label: "답함", cls: "ok" },
  related: { label: "글로 대신함", cls: "warn" },
  unknown: { label: "모름", cls: "gray" },
  screen: { label: "앱 화면으로 보냄", cls: "gray" },
  urgent: { label: "상담 전화 안내", cls: "no" },
};

/** 답의 근거가 된 글 하나. 사람이 볼 것은 이 글이 원문과 맞는지다 */
function PieceCard({ piece }: { readonly piece: Piece }) {
  const official = piece.sources.every((source) => source.kind === "official");
  const guessed = piece.sources.some((source) => source.seen === "search");
  return (
    <article className="wc-piece">
      <div className="sch-head">
        <span className={`tag ${piece.status === "verified" ? "ok" : "warn"}`}>{piece.status === "verified" ? "검수함" : "검수 전"}</span>
        <span className="tag gray">{official ? "학교 안내" : "학생 팁"}</span>
        {guessed ? <span className="tag no">원문을 아직 안 열어 봄</span> : null}
      </div>
      <h4>
        {piece.title}
        {piece.heading ? ` › ${piece.heading}` : ""}
      </h4>
      <WikiText text={piece.body} />
      <p className="meta small">이 글이 맞는 학생: {piece.appliesTo}</p>
      <ul className="wc-sources">
        {piece.sources.map((source) => (
          <li key={source.url ?? source.title}>
            {source.url ? <ExternalLink href={source.url}>{source.title}</ExternalLink> : source.title}
            <span className="meta small"> {source.checkedOn} {source.seen === "search" ? "검색 요약으로만 봄" : "확인"}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

function Reply({ reply }: { readonly reply: WikiChatReply }) {
  const { trace } = reply;
  return (
    <>
      <p className="wc-answer">{reply.text}</p>
      {reply.missing ? <p className="meta small">아직 확인하지 못한 것: {reply.missing}</p> : null}
      {reply.screens.map((screen) => (
        <NavLink key={screen.path} href={screen.path} className="btn sm">
          {`${screen.label} 열기`}
        </NavLink>
      ))}
      {reply.pieces.length > 0 ? (
        <section className="wc-pieces" aria-label="근거가 된 글">
          {reply.pieces.map((piece) => (
            <PieceCard key={piece.id} piece={piece} />
          ))}
        </section>
      ) : null}
      <details className="dv-more">
        <summary>어떻게 골랐나</summary>
        <ul className="wc-sources">
          <li>
            {(trace.ms / 1000).toFixed(1)}초{trace.picker === "text" ? ", 판정 AI가 멈춰 글자로 골랐어요" : ""}
          </li>
          {trace.topics.map((topic) => (
            <li key={topic.slug}>
              {topic.title} {Math.round(topic.p * 100)}%
            </li>
          ))}
          {trace.rejected.map((reason) => (
            <li key={reason}>내보내지 않은 답: {reason}</li>
          ))}
        </ul>
      </details>
    </>
  );
}

/** 학생이 틀렸다고 한 답을 모아 보고, 검수 전 글까지 읽는 챗봇을 시험해 본다. 여기서 물은 질문과 답은 이 화면을 떠나면 사라진다. */
export function DevChat({ api, onNotice, onChanged }: { readonly api: DevApi; readonly onNotice: (notice: Notice) => void; readonly onChanged: () => void }) {
  const id = useId();
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<readonly Turn[]>([]);
  const count = useRef(0);
  const waiting = turns.some((turn) => turn.reply === "waiting");

  const ask = async (text: string) => {
    const asked = text.trim();
    if (waiting || asked.length < 2) return;
    const turn = { id: (count.current += 1), question: asked };
    setQuestion("");
    setTurns((prev) => [{ ...turn, reply: "waiting" }, ...prev]);
    const result = await api.askWiki(asked);
    const reply = result.ok ? result.value : { failed: adminFailureMessage(result.reason, result.message) };
    setTurns((prev) => prev.map((one) => (one.id === turn.id ? { ...turn, reply } : one)));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void ask(question);
  };

  return (
    <section className="seg-panel admin-list" role="tabpanel" aria-label="챗봇">
      <DevChatFlags api={api} onNotice={onNotice} onChanged={onChanged} />
      <div className="card">
        <h2>챗봇 시험</h2>
        <p className="card-sub">학생이 쓰는 기룡이와 달리 검수 전 글까지 읽고 답해요. 질문과 답은 저장하지 않아요.</p>
        <form className="wc-form" onSubmit={submit}>
          <label className="field" htmlFor={`${id}-question`}>
            <span>학생처럼 물어보세요</span>
            <input id={`${id}-question`} type="text" autoComplete="off" maxLength={300} value={question} onChange={(event) => setQuestion(event.target.value)} />
          </label>
          <button type="submit" className="btn primary" disabled={waiting || question.trim().length < 2}>
            {waiting ? "찾는 중이에요…" : "물어보기"}
          </button>
        </form>
        <div className="row">
          {EXAMPLES.map((example) => (
            <button key={example} type="button" className="pill" disabled={waiting} onClick={() => void ask(example)}>
              {example}
            </button>
          ))}
        </div>
      </div>

      <div className="admin-list" aria-live="polite">
        {turns.map(({ id: turnId, question: asked, reply }) => (
          <article key={turnId} className="card admin-card">
            <div className="sch-head">
              <h3>{asked}</h3>
              {typeof reply === "object" && "status" in reply ? <span className={`tag ${STATUS[reply.status].cls}`}>{STATUS[reply.status].label}</span> : null}
            </div>
            {reply === "waiting" ? <p className="meta">글을 찾고 있어요…</p> : "failed" in reply ? <p role="alert">{reply.failed}</p> : <Reply reply={reply} />}
          </article>
        ))}
      </div>
    </section>
  );
}
