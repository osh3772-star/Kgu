import {
  CHAT_FLAG_REASONS,
  maskPersonal,
  mayBeUrgent,
  soundsUrgent,
  URGENT_TEXT,
  wikiExcerpt,
  WORRIED_TEXT,
  type ChatFlagReason,
  type ChatFlagRequest,
  type ChatPiece,
  type ChatReply,
} from "@kgu/shared";
import { Fragment, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent } from "react";

import { ExternalLink, NavLink } from "@/components/site/nav-link";
import { WikiText } from "@/components/site/wiki-text";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { readChatConsent, requestChat, sendChatFlag, writeChatConsent } from "@/lib/chat-client";
import {
  answerOf,
  askBack,
  choicesOf,
  factsForMe,
  failed,
  FIRST_QUESTIONS,
  flagTarget,
  grContext,
  labelOf,
  limited,
  notFound,
  peekOf,
  sensitive,
  sharpen,
  type GrAnswer,
  type GrAsk,
  type GrContext,
  type GrFact,
  type GrId,
  type GrLink,
  type GrMood,
  type GrNext,
  type GrRow,
} from "@/lib/giryongi";
import { keptHere, readByWords } from "@/lib/giryongi-words";
import { polite } from "@/lib/polite";
import { screenText } from "@/lib/sentences";
import { readAccessToken } from "@/lib/supabase";
import { useAppStore } from "@/state/app-store";
import { useManager } from "@/state/manager-store";
import { GR_PANEL_CSS } from "@/theme/giryongi-css";

type Wiki = Extract<ChatReply, { kind: "wiki" }>;
type Said =
  | { readonly kind: "answer"; readonly answer: GrAnswer; readonly worried: boolean }
  | { readonly kind: "wiki"; readonly reply: Wiki; readonly drafts: boolean; readonly mine: readonly GrFact[] }
  | { readonly kind: "urgent" };
type Turn = {
  readonly id: number;
  readonly question: string;
  readonly ask: GrAsk;
  readonly near: readonly GrId[];
  /** 무엇을 답했는지. "그럼 얼마야?"처럼 이어서 물을 때 쓴다 */
  readonly about: GrId | null;
  /** consent는 AI에 보내도 되는지 묻는 중, thinking은 AI가 읽는 중 */
  readonly said: Said | "consent" | "thinking";
};

/** 지금 하는 일에 맞는 공식 그림. 번호와 이름은 docs/giryongi.md에 있다 */
const POSES: Readonly<Record<GrMood | "seek", string>> = {
  hello: "wave",
  seek: "seek",
  found: "read",
  great: "thumb",
  none: "sign",
  sad: "sad",
  phone: "phone",
  rest: "sleep",
};
const poseSrc = (mood: GrMood | "seek"): string => `/giryongi/${POSES[mood]}.webp`;
const PHONE = "(max-width:599px)";

/** 화면에 그릴 글. "26일(금)"과 "(내 5구간"이 두 줄로 갈리지 않게 묶는다 */
const flow = (text: string): string => screenText(text).replace(/일\(/g, "일\u2060(").replace(/\(내 /g, "(내\u00a0");

const isOutside = (href: string): boolean => /^(?:https?:|tel:)/.test(href);

function Links({ links, onGo }: { readonly links: readonly GrLink[]; readonly onGo: () => void }) {
  if (links.length === 0) return null;
  return (
    <div className="gr-links">
      {links.map(({ label, href }) =>
        href.startsWith("tel:") ? (
          <a key={href} className="gr-btn fill" href={href}>
            {label}
          </a>
        ) : isOutside(href) ? (
          <ExternalLink key={href} href={href} className="gr-btn">
            {label}
          </ExternalLink>
        ) : (
          <NavLink key={href} href={href} className="gr-btn" onClick={onGo}>
            {label}
          </NavLink>
        ),
      )}
    </div>
  );
}

function Row({ row, onGo }: { readonly row: GrRow; readonly onGo: () => void }) {
  const body = (
    <>
      <b>{screenText(row.title)}</b>
      <small>{flow(row.sub)}</small>
      {row.right ? <em className={row.hot ? "hot" : undefined}>{row.right}</em> : null}
    </>
  );
  return (
    <li className="gr-row">
      {row.href === null ? (
        <div>{body}</div>
      ) : isOutside(row.href) ? (
        <a href={row.href} target="_blank" rel="noopener noreferrer" aria-label={`${row.title}, ${row.sub}, ${row.right} (원문, 새 탭)`}>
          {body}
        </a>
      ) : (
        <NavLink href={row.href} onClick={onGo}>
          {body}
        </NavLink>
      )}
    </li>
  );
}

function Facts({ facts }: { readonly facts: readonly GrFact[] }) {
  return (
    <dl className="gr-facts">
      {facts.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{flow(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Answer({ answer, worried, onGo }: { readonly answer: GrAnswer; readonly worried: boolean; readonly onGo: () => void }) {
  return (
    <>
      {answer.mine ? <p className="gr-for">내 정보에 맞춘 답</p> : null}
      <p className="gr-say">{flow(answer.text)}</p>
      {answer.facts ? <Facts facts={answer.facts} /> : null}
      {answer.list ? (
        answer.list.kind === "steps" ? (
          <ol className="gr-steps">
            {answer.list.items.map((item) => (
              <li key={item}>{flow(item)}</li>
            ))}
          </ol>
        ) : (
          <ul className="gr-steps">
            {answer.list.items.map((item) => (
              <li key={item}>{flow(item)}</li>
            ))}
          </ul>
        )
      ) : null}
      {answer.rows && answer.rows.length > 0 ? (
        <ul className="gr-list">
          {answer.rows.map((row) => (
            <Row key={row.id} row={row} onGo={onGo} />
          ))}
        </ul>
      ) : null}
      {answer.check ? (
        <p className="gr-check">
          <img src="/giryongi/pearl.webp" alt="" width={40} height={35} />
          <span>{flow(answer.check)}</span>
        </p>
      ) : null}
      {worried ? <p className="gr-care">{WORRIED_TEXT}</p> : null}
      <Links links={answer.links} onGo={onGo} />
      {answer.note ? <p className="gr-made">{flow(answer.note)}</p> : null}
    </>
  );
}

const titleOf = ({ title, heading }: ChatPiece): string => screenText(heading ? `${title}, ${heading}` : title);

/** 안내 글 하나. 검수한 글자 그대로이고 끝말만 "~해요"로 바꿔 보여 준다 */
function Piece({ piece }: { readonly piece: ChatPiece }) {
  return (
    <section>
      <h3>{titleOf(piece)}</h3>
      <WikiText text={polite(piece.body)} />
      <p className="gr-made">이 글이 맞는 학생: {screenText(piece.appliesTo)}</p>
    </section>
  );
}

const squash = (text: string): string => text.replace(/\s/g, "");

/** 위키에서 찾은 답. AI는 줄을 고르기만 하고, 읽는 글자는 검수한 그대로다(끝말만 바꾼다). 글 전체와 원문을 늘 같이 둔다 */
function WikiAnswer({ reply, drafts, mine }: { readonly reply: Wiki; readonly drafts: boolean; readonly mine: readonly GrFact[] }) {
  const { pieces } = reply;
  const picked = pieces.flatMap((piece) => {
    const text = piece.lines ? wikiExcerpt(piece.body, piece.lines) : null;
    return text === null ? [] : [{ piece, text }];
  });
  const [first, ...others] = picked;
  // 고른 줄이 글의 전부면 같은 글을 두 번 보여 주지 않는다
  const whole = picked.length === pieces.length && picked.every(({ piece, text }) => squash(text) === squash(piece.body));
  const sources = [...new Map(pieces.flatMap((piece) => piece.sources).flatMap((one) => (one.url ? [[one.url, one] as const] : []))).values()];
  return (
    <>
      <p className="gr-for all">모두에게 같은 안내</p>
      {first ? (
        <div className="gr-say gr-found">
          <h3>{others.length > 0 ? screenText(first.piece.title) : titleOf(first.piece)}</h3>
          {picked.map(({ piece, text }) => (
            <Fragment key={piece.id}>
              {others.length > 0 && piece.heading ? <h4>{screenText(piece.heading)}</h4> : null}
              <WikiText text={polite(text)} />
            </Fragment>
          ))}
        </div>
      ) : (
        <p className="gr-say">{flow(reply.text)}</p>
      )}
      {reply.missing ? <p className="gr-made">아직 확인하지 못한 것: {reply.missing}</p> : null}
      {mine.length > 0 ? (
        <>
          <p className="gr-for">내 정보로 보면</p>
          <Facts facts={mine} />
        </>
      ) : null}
      {reply.worried ? <p className="gr-care">{WORRIED_TEXT}</p> : null}
      {whole ? null : (
        <details className="gr-more" open={!reply.written && !first}>
          <summary>{first ? "글 전체 보기" : "근거가 된 글 보기"}</summary>
          {pieces.map((piece) => (
            <Piece key={piece.id} piece={piece} />
          ))}
        </details>
      )}
      <Links links={sources.slice(0, 2).map((one) => ({ label: sources.length === 1 ? "원문 보기" : one.title, href: one.url ?? "" }))} onGo={() => undefined} />
      <p className="gr-made">
        {reply.written ? "AI로 생성됨. 중요한 것은 원문에서 확인하세요." : first ? "AI가 안내 글에서 고른 부분이에요. 중요한 것은 원문에서 확인하세요." : ""}
        {drafts ? " 검수 전 글이라 총괄에게만 보여요." : ""}
      </p>
    </>
  );
}

const REASON_LABEL: Readonly<Record<ChatFlagReason, string>> = { date: "날짜나 시간", amount: "금액", off: "물은 것과 달라요", other: "다른 내용" };

/** 답마다 붙는 "틀렸어요". 잘못 눌렀을 때 바로 나가지 않게 무엇이 틀렸는지 한 번 더 고른다 */
function Flag({ about }: { readonly about: Omit<ChatFlagRequest, "reason"> }) {
  const [step, setStep] = useState<"idle" | "choosing" | "sending" | "sent" | "failed">("idle");
  const boxRef = useRef<HTMLDivElement>(null);
  // 마지막 답이면 고르는 칸이 창 아래로 잘린다
  useEffect(() => {
    if (step === "choosing") boxRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [step]);
  const send = async (reason: ChatFlagReason): Promise<void> => {
    setStep("sending");
    setStep((await sendChatFlag({ ...about, reason }, process.env.EXPO_PUBLIC_API_URL)) ? "sent" : "failed");
  };
  if (step === "sent") return <p className="gr-made">알려 줘서 고마워요. 확인하고 고칠게요.</p>;
  if (step === "idle") {
    return (
      <button type="button" className="gr-flag" onClick={() => setStep("choosing")}>
        틀렸어요
      </button>
    );
  }
  return (
    <div ref={boxRef} className="gr-wrong" role="group" aria-label="무엇이 틀렸는지 고르기">
      <p>무엇이 틀렸어요?</p>
      <div>
        {CHAT_FLAG_REASONS.map((reason) => (
          <button key={reason} type="button" disabled={step === "sending"} onClick={() => void send(reason)}>
            {REASON_LABEL[reason]}
          </button>
        ))}
        <button type="button" className="gr-flag" disabled={step === "sending"} onClick={() => setStep("idle")}>
          취소
        </button>
      </div>
      <p className="gr-made">{step === "failed" ? "보내지 못했어요. 한 번 더 눌러 주세요." : "어떤 안내였는지만 보내요. 적은 질문은 보내지 않아요."}</p>
    </div>
  );
}

/** 위급할 때. 캐릭터 그림과 말투를 쓰지 않는다 */
function Urgent() {
  return (
    <>
      <p className="gr-care" style={{ whiteSpace: "pre-line" }}>
        {URGENT_TEXT}
      </p>
      <Links
        links={[
          { label: "109에 전화하기", href: "tel:109" },
          { label: "119에 전화하기", href: "tel:119" },
          { label: "학생상담센터에 전화하기", href: "tel:031-249-9573" },
        ]}
        onGo={() => undefined}
      />
    </>
  );
}

/** 글자판이 올라오면 창을 그 위에 맞춘다. 휴대폰에서는 글자판이 화면 아래를 덮기만 하고 창 크기는 그대로라서 직접 재야 한다 */
function useKeyboardFit(ref: { readonly current: HTMLDialogElement | null }, open: boolean): void {
  useEffect(() => {
    const view = window.visualViewport;
    const panel = ref.current;
    if (!open || !view || !panel || !window.matchMedia(PHONE).matches) return undefined;
    const fit = () => {
      const covered = window.innerHeight - view.height - view.offsetTop;
      panel.style.setProperty("--gr-h", `${Math.round(view.height)}px`);
      panel.style.setProperty("--gr-gap", `${Math.max(0, Math.round(covered))}px`);
      panel.toggleAttribute("data-typing", view.height < 430);
    };
    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
    };
  }, [ref, open]);
}

/**
 * 기룡이 대화창. 넓은 화면에서는 읽던 화면 옆에 띄우고(뒤를 그대로 쓸 수 있다), 휴대폰에서는 화면을 거의 채운다.
 * 질문과 답은 이 화면에만 있고 어디에도 저장하지 않는다. 새로고침하면 사라진다.
 */
export default function ChatPanel({ open, onClose }: { readonly open: boolean; readonly onClose: () => void }) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const count = useRef(0);
  const [turns, setTurns] = useState<readonly Turn[]>([]);
  const [text, setText] = useState("");
  const [agreed, setAgreed] = useState(readChatConsent);
  const [nowMs, setNowMs] = useState(() => Date.now());
  /** 처음 나타날 때 한 바퀴 돈다 */
  const [turned, setTurned] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const { state, catalog } = useManager();
  const { schedules, scheduleSource } = useAppStore();
  const drafts = useAdminAccess() === "owner";
  const api = process.env.EXPO_PUBLIC_API_URL;

  const ctx = useMemo<GrContext>(
    // 서버에서 받은 일정만 쓴다. 못 받았을 때 화면에 대신 나오는 예시 일정으로 답하지 않는다
    () => grContext({ state, catalog, schedules: scheduleSource === "live" ? schedules : [], nowMs }),
    [state, catalog, schedules, scheduleSource, nowMs],
  );
  const last = turns.at(-1);
  const waiting = last?.said === "thinking";

  useKeyboardFit(dialogRef, open);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setNowMs(Date.now());
      if (window.matchMedia(PHONE).matches) {
        dialog.showModal();
        // 입력 칸에 바로 들어가면 글자판이 올라와 질문 단추를 가린다
        logRef.current?.focus({ preventScroll: true });
      } else {
        dialog.show();
        inputRef.current?.focus({ preventScroll: true });
      }
      // 답과 함께 바로 보이게 그림을 미리 받는다
      for (const pose of [...Object.values(POSES), "pearl", "think"]) new Image().src = `/giryongi/${pose}.webp`;
    } else if (!open && dialog.open) dialog.close();
  }, [open]);

  // 새 질문이 생기면 그 질문이 위에 오게 내린다. 답의 첫 줄부터 읽을 수 있다
  const lastId = last?.id;
  useEffect(() => {
    const log = logRef.current;
    const question = [...(log?.querySelectorAll<HTMLElement>(".gr-q") ?? [])].at(-1);
    if (log && question) log.scrollTo({ top: question.offsetTop - log.offsetTop - 14, behavior: "smooth" });
  }, [lastId, last?.said]);

  const answerLast = (turnId: number, said: Turn["said"], about: GrId | null = null): void =>
    setTurns((now) => now.map((turn) => (turn.id === turnId ? { ...turn, said, about } : turn)));
  const say = (answer: GrAnswer, worried = false): Said => ({ kind: "answer", answer, worried });

  const send = async (turn: Turn): Promise<void> => {
    answerLast(turn.id, "thinking");
    const choices = choicesOf(ctx);
    const known = new Set<string>(choices.map((choice) => choice.id));
    const result = await requestChat({ question: turn.question, choices, drafts }, api, await readAccessToken());
    if (!result.ok) {
      answerLast(turn.id, say(result.limited ? limited(result.message) : failed()));
      return;
    }
    const { reply } = result;
    if (reply.kind === "urgent") answerLast(turn.id, { kind: "urgent" });
    else if (reply.kind === "wiki") {
      // 학생이 장학금 이름을 적었으면 내 조건과 금액도 붙이고, "그럼 언제까지야?"로 이어서 물을 수 있게 한다
      const named = reply.pieces[0]?.slug.startsWith("scholarship/") ? turn.near.find((one) => /^(?:card|date):/.test(one)) : undefined;
      const about = [reply.choice, named].find((one): one is GrId => Boolean(one && known.has(one))) ?? null;
      answerLast(turn.id, { kind: "wiki", reply, drafts, mine: about ? factsForMe(about, ctx) : [] }, about);
    }
    else if (reply.kind === "choice" && known.has(reply.id)) {
      const about = sharpen(reply.id as GrId, turn.near);
      answerLast(turn.id, say(answerOf(about, ctx, turn.ask) ?? notFound(turn.near), reply.worried), about);
    } else {
      const near = reply.kind === "none" ? reply.near.filter((one) => known.has(one)) : [];
      answerLast(turn.id, say(notFound([...new Set([...(near as GrId[]), ...turn.near])].slice(0, 3)), reply.worried));
    }
  };

  /** 단추로 고른 질문은 바로 답한다 */
  const pick = (chosen: GrNext): void => {
    const { id: about, ask, label } = typeof chosen === "string" ? { id: chosen, ask: "what" as const, label: labelOf(chosen, ctx) } : chosen;
    const answer = answerOf(about, ctx, ask);
    if (!answer) return;
    setTurns((now) => [...now, { id: (count.current += 1), question: label, ask, near: [], about, said: say(answer) }]);
  };

  const askText = (): void => {
    const question = text.trim();
    if (waiting) return;
    if (!question) {
      inputRef.current?.focus();
      return;
    }
    setText("");
    const heard = readByWords(question, ctx.catalog, last?.about);
    const answer = heard.id ? answerOf(heard.id, ctx, heard.ask) : null;
    const turn: Turn = { id: (count.current += 1), question: maskPersonal(question), ask: heard.ask, near: heard.near, about: answer ? heard.id : null, said: "thinking" };
    const kept = keptHere(question);
    // 위급한 말, 낱말로 알아들은 것, 민감한 이야기는 AI를 부르지 않고 여기서 답한다
    const said: Turn["said"] | null = soundsUrgent(question) || mayBeUrgent(question)
      ? { kind: "urgent" }
      : answer
        ? say(answer)
        : kept
          ? say(sensitive(kept === "health"))
          : heard.vague
            ? say(askBack())
            : question.length < 2 || !api
              ? say(notFound(heard.near))
              : agreed
                ? null
                : "consent";
    setTurns((now) => [...now, { ...turn, said: said ?? "thinking" }]);
    if (said === null) void send(turn);
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    askText();
  };

  const agree = (turn: Turn): void => {
    writeChatConsent(true);
    setAgreed(true);
    void send(turn);
  };

  /** 이 답이 틀렸다고 알릴 때 보낼 것. 모른다고 한 답이나 인사에는 단추를 붙이지 않는다 */
  const flagOf = ({ said, about, ask }: Turn): Omit<ChatFlagRequest, "reason"> | null => {
    if (typeof said !== "object" || said.kind === "urgent" || !api) return null;
    if (said.kind === "wiki") return { blocks: said.reply.pieces.slice(0, 4).map((piece) => piece.id), written: said.reply.written };
    return about && said.answer.mood !== "none" ? flagTarget(about, ask, ctx) : null;
  };

  const close = (): void => dialogRef.current?.close();
  /** 휴대폰에서는 창이 화면을 덮으니 다른 화면으로 갈 때 닫는다 */
  const onGo = (): void => {
    if (window.matchMedia(PHONE).matches) close();
  };
  const reset = (): void => {
    setTurns([]);
    logRef.current?.scrollTo({ top: 0 });
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      close();
    }
  };
  const onBackdrop = (event: MouseEvent): void => {
    if (event.target === dialogRef.current) close();
  };

  const mood: GrMood | "seek" | null = !last
    ? "hello"
    : last.said === "thinking"
      ? "seek"
      : last.said === "consent"
        ? "hello"
        : last.said.kind === "urgent"
          ? null
          : last.said.kind === "wiki"
            ? "found"
            : last.said.worried
              ? null
              : last.said.answer.mood;
  // 위키로 답했어도 날짜나 화면처럼 함께 볼 만한 것이 있으면 이어서 묻게 한다
  const next: readonly GrNext[] = !last || typeof last.said !== "object" || last.said.kind === "urgent" ? [] : last.said.kind === "answer" ? last.said.answer.next : last.about ? [last.about] : [];

  return (
    <dialog ref={dialogRef} className="gr-panel" aria-labelledby={`${id}-name`} onClose={onClose} onKeyDown={onKeyDown} onClick={onBackdrop}>
      <style>{GR_PANEL_CSS}</style>
      <div className="gr-box">
        <header className="gr-head">
          {mood === null ? null : !turned ? (
            <div className="gr-me" aria-hidden="true">
              <div className="gr-turn" onAnimationEnd={() => setTurned(true)} />
            </div>
          ) : (
            <div key={`${mood}-${lastId ?? 0}`} className={`gr-me ${mood === "hello" && !last ? "sway" : "hop"}`} aria-hidden="true">
              <img src={poseSrc(mood)} alt="" />
            </div>
          )}
          <h2 id={`${id}-name`} className="gr-name">
            기룡이
          </h2>
          <span className="gr-ai">AI 챗봇</span>
          {turns.length > 0 ? (
            <button type="button" onClick={reset}>
              처음으로
            </button>
          ) : null}
          <button type="button" onClick={close}>
            닫기
          </button>
          <p>학교가 아니라 대학생zip이 만들었어요.</p>
        </header>

        <div ref={logRef} className="gr-log" role="log" aria-live="polite" aria-label="기룡이와 나눈 이야기" tabIndex={-1}>
          <div className="gr-a">
            <p className="gr-say">안녕하세요, 기룡이예룡! 무엇이 궁금해요? 학식, 통학버스, 재수강 같은 학교생활도 물어보세요.</p>
            <ul className="gr-list">
              {FIRST_QUESTIONS.map((one) => (
                <li key={one}>
                  <button type="button" className="gr-ask" disabled={waiting} onClick={() => pick(one)}>
                    {labelOf(one, ctx)}
                    <small>{screenText(peekOf(one, ctx))}</small>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {turns.map((turn) => ({ turn, flag: flagOf(turn) })).map(({ turn, flag }) => (
            <div key={turn.id} style={{ display: "contents" }}>
              <p className="gr-q">{turn.question}</p>
              <div className="gr-a">
                {turn.said === "thinking" ? (
                  <p className="gr-say gr-wait">
                    <i aria-hidden="true" />
                    찾고 있어요
                  </p>
                ) : turn.said === "consent" ? (
                  <>
                    <p className="gr-say">
                      이 질문은 AI가 읽어야 알아들을 수 있어요. 질문 글만 보내고, 내 정보와 서류는 보내지 않아요. 구글(Gemini)과 업스테이지(Solar)로 보내고, 구글은 질문 글을 서비스 개선에 쓸 수 있어요. 이름이나 개인적인 이야기는 적지 마세요.
                    </p>
                    <div className="gr-links">
                      <button type="button" className="gr-btn fill" onClick={() => agree(turn)}>
                        AI에 보내기
                      </button>
                      <button type="button" className="gr-btn" onClick={() => answerLast(turn.id, say(notFound(turn.near)))}>
                        보내지 않기
                      </button>
                      <NavLink href="/privacy" className="gr-btn" onClick={onGo}>
                        처리방침 보기
                      </NavLink>
                    </div>
                  </>
                ) : turn.said.kind === "urgent" ? (
                  <Urgent />
                ) : turn.said.kind === "wiki" ? (
                  <WikiAnswer reply={turn.said.reply} drafts={turn.said.drafts} mine={turn.said.mine} />
                ) : (
                  <Answer answer={turn.said.answer} worried={turn.said.worried} onGo={onGo} />
                )}
                {flag ? <Flag about={flag} /> : null}
              </div>
            </div>
          ))}

          {next.length > 0 ? (
            <div className="gr-next">
              {next.map((one) => {
                const label = typeof one === "string" ? labelOf(one, ctx) : one.label;
                return (
                  <button key={label} type="button" onClick={() => pick(one)}>
                    {screenText(label)}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        <form className="gr-form" onSubmit={submit}>
          <input
            ref={inputRef}
            type="text"
            aria-label="기룡이에게 물어볼 말"
            placeholder="궁금한 것을 적어 주세요"
            autoComplete="off"
            enterKeyHint="send"
            maxLength={200}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <button type="submit" disabled={waiting}>
            보내기
          </button>
          {agreed ? (
            <p>
              못 알아들은 질문은 AI에 보내요.{" "}
              <button
                type="button"
                onClick={() => {
                  writeChatConsent(false);
                  setAgreed(false);
                }}
              >
                보내지 않기
              </button>
            </p>
          ) : null}
        </form>
      </div>
    </dialog>
  );
}
