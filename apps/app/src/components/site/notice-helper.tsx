import {
  checkNotice,
  periodText,
  readNoticeFacts,
  targetText,
  writeNoticeCopy,
  type NoticeCopy,
  type NoticeItem,
  type NoticeItemKey,
} from "@kgu/shared/notice-assist";
import { useId, useMemo, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";

import { Dropdown } from "@/components/site/dropdown";
import { applyDemoFix, DEMO_FIXES, DEMO_NOTICE_TITLE, demoNotice } from "@/content/demo-notice";
import { DEMO_NOTICE_AI } from "@/content/demo-notice-ai";
import { CATALOG_LINK_OPTIONS } from "@/content/scholarship-catalog";
import type { NoticeCopyResult } from "@/lib/admin-api";
import type { CalendarScheduleItem } from "@/lib/calendar-engine";
import { hasCriteria, noticeToItem, verdictsFor } from "@/lib/notice-preview";
import { screenText } from "@/lib/sentences";
import { useManager } from "@/state/manager-store";

export type NoticeInput = { readonly title: string; readonly text: string; readonly sourceUrl: string; readonly catalogKey: string | null };
export type RegisterResult =
  | { readonly ok: true; readonly item: CalendarScheduleItem; readonly duplicate: boolean }
  | { readonly ok: false; readonly message: string };

/** 장학팀 계정으로 쓸 때 서버에 하는 일. 체험 화면에는 없다. */
export type NoticeActions = {
  readonly register: (input: NoticeInput) => Promise<RegisterResult>;
  readonly write: (input: NoticeInput) => Promise<NoticeCopyResult | null>;
  readonly publish: (item: CalendarScheduleItem) => Promise<string | null>;
  readonly openDrafts: () => void;
};

type Work =
  | { readonly step: "idle" }
  | { readonly step: "working" }
  | { readonly step: "failed"; readonly message: string }
  | { readonly step: "ready" | "publishing" | "published"; readonly item: CalendarScheduleItem; readonly duplicate: boolean; readonly seconds: number; readonly message?: string };

/**
 * 공지 하나를 붙여 넣으면 ① 학생이 물어볼 내용이 빠졌는지 보고 ② 학생 화면을 미리 보여 주고 ③ 안내 글과 질문 답을 쓴다.
 * actions가 없으면 체험 화면이다. 가상 공지로 같은 규칙을 돌리고 서버에는 아무것도 보내지 않는다.
 */
export function NoticeHelper({ actions }: { readonly actions?: NoticeActions }) {
  const demo = actions === undefined;
  const id = useId();
  const [title, setTitle] = useState(demo ? DEMO_NOTICE_TITLE : "");
  const [sourceUrl, setSourceUrl] = useState("");
  const [catalogKey, setCatalogKey] = useState("");
  const [text, setText] = useState(() => (demo ? demoNotice(new Set()) : ""));
  const [fixed, setFixed] = useState<ReadonlySet<NoticeItemKey>>(() => new Set());
  const [work, setWork] = useState<Work>({ step: "idle" });
  const [written, setWritten] = useState<NoticeCopyResult | null>(null);
  const [demoPublished, setDemoPublished] = useState(false);

  const items = useMemo(() => checkNotice(text), [text]);
  const started = text.trim().length >= 10;
  const rules = useMemo(() => writeNoticeCopy({ title, text, ...(sourceUrl ? { sourceUrl } : {}) }), [title, text, sourceUrl]);
  const saved = demo && title === DEMO_NOTICE_TITLE ? DEMO_NOTICE_AI?.copies.find((entry) => entry.text === text) : undefined;
  const copy: NoticeCopy = saved?.copy ?? written?.copy ?? rules;
  const model = saved ? DEMO_NOTICE_AI?.model : written?.engine === "ai" ? written.model : null;
  const registered = work.step === "ready" || work.step === "publishing" || work.step === "published" ? work : null;
  const item = useMemo(() => registered?.item ?? noticeToItem({ title, text, sourceUrl }), [registered?.item, title, text, sourceUrl]);
  const published = demo ? demoPublished : work.step === "published" || registered?.item.status === "verified";

  // 글을 고치면 앞서 만든 초안과 AI 글은 옛 글의 것이다. 새 글과 섞여 보이지 않게 비운다
  const change = (apply: () => void) => {
    apply();
    setWork({ step: "idle" });
    setWritten(null);
    setDemoPublished(false);
  };

  const fill = (entry: NoticeItem) =>
    change(() => {
      if (!demo) {
        setText((prev) => `${prev.trimEnd()}\n${entry.template}`);
        return;
      }
      const next = new Set(fixed).add(entry.key);
      // 손으로 고치지 않은 글이면 늘 같은 자리에 넣고, 고친 글이면 그 글을 살려서 넣는다
      setText(text === demoNotice(fixed) ? demoNotice(next) : applyDemoFix(text, entry.key));
      setFixed(next);
    });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!actions) return;
    const input: NoticeInput = { title: title.trim(), text: text.trim(), sourceUrl: sourceUrl.trim(), catalogKey: catalogKey || null };
    const startedAt = Date.now();
    setWork({ step: "working" });
    setWritten(null);
    const [result, copyResult] = await Promise.all([actions.register(input), actions.write(input)]);
    setWritten(copyResult);
    setWork(
      result.ok
        ? { step: "ready", item: result.item, duplicate: result.duplicate, seconds: Math.max(1, Math.round((Date.now() - startedAt) / 1000)) }
        : { step: "failed", message: result.message },
    );
  };

  const publish = async () => {
    if (!actions || !registered) return;
    setWork({ ...registered, step: "publishing" });
    const problem = await actions.publish(registered.item);
    setWork(problem ? { ...registered, step: "ready", message: problem } : { ...registered, step: "published", message: undefined });
  };

  const absent = items.filter((entry) => entry.state !== "ok");

  return (
    <div className="nh">
      <div className="nh-col">
        <section className="card" aria-labelledby={`${id}-notice`}>
          <h2 id={`${id}-notice`}>공지 글</h2>
          <p className="card-sub">
            {demo ? "직접 고쳐 보세요. 고칠 때마다 결과가 바로 바뀌어요." : "공지를 올리기 전에 붙여 넣으면 빠진 내용을 먼저 찾아 줘요."}
          </p>
          <form className="admin-form-stack nh-form" onSubmit={(event) => void submit(event)}>
            <label className="field" htmlFor={`${id}-title`}>
              <span>제목</span>
              <input id={`${id}-title`} type="text" required maxLength={200} value={title} onChange={(event) => change(() => setTitle(event.target.value))} />
            </label>
            {demo ? null : (
              <div className="grid">
                <label className="field" htmlFor={`${id}-url`}>
                  <span>공지 주소</span>
                  <input
                    id={`${id}-url`}
                    type="url"
                    required
                    pattern="https?://.+"
                    placeholder="https://www.kyonggi.ac.kr/..."
                    value={sourceUrl}
                    onChange={(event) => change(() => setSourceUrl(event.target.value))}
                  />
                </label>
                <label className="field" htmlFor={`${id}-card`}>
                  <span>학생 화면의 어느 장학금인가요?</span>
                  <Dropdown id={`${id}-card`} value={catalogKey} onChange={(value) => change(() => setCatalogKey(value))} options={CATALOG_LINK_OPTIONS} />
                </label>
              </div>
            )}
            <label className="field" htmlFor={`${id}-text`}>
              <span>본문</span>
              <textarea
                id={`${id}-text`}
                className="nh-text"
                rows={demo ? 7 : 10}
                required
                minLength={10}
                maxLength={15000}
                value={text}
                onChange={(event) => change(() => setText(event.target.value))}
              />
            </label>
            {demo ? null : (
              <button type="submit" className="btn primary" disabled={work.step === "working"}>
                {work.step === "working" ? "AI가 읽고 쓰는 중이에요…" : "AI로 초안과 안내 글 만들기"}
              </button>
            )}
          </form>
          {work.step === "failed" ? (
            <div className="admin-msg err nh-msg" role="alert">
              {work.message}
            </div>
          ) : null}
        </section>

        <CheckCard items={items} started={started} demo={demo} onFill={fill} onFillAll={() => change(() => {
          const all = new Set(DEMO_FIXES.map((fix) => fix.key));
          setText(text === demoNotice(fixed) ? demoNotice(all) : absent.reduce((prev, entry) => applyDemoFix(prev, entry.key), text));
          setFixed(all);
        })} />
      </div>

      <div className="nh-col">
        {started ? (
          <>
            <StudentCard item={item} text={text} exact={registered !== null} published={published}>
              {demo ? (
                <PublishRow
                  published={demoPublished}
                  note={demoPublished ? "체험이라 실제로 공개되지는 않아요. 장학팀 계정이면 지금 학생 화면과 캘린더에 올라가요." : absent.length > 0 ? `아직 ${absent.length}가지가 빠져 있어요. 그대로 공개할 수도 있어요.` : "빠진 내용이 없어요."}
                >
                  <button type="button" className="btn primary" disabled={demoPublished} onClick={() => setDemoPublished(true)}>
                    {demoPublished ? "공개했어요" : "원문과 맞아요, 공개하기"}
                  </button>
                </PublishRow>
              ) : registered ? (
                <PublishRow
                  published={published}
                  note={
                    registered.message ??
                    (published
                      ? "공개했어요. 학생 화면과 캘린더에 1분 안에 보여요."
                      : registered.duplicate
                        ? "같은 공지로 이미 만든 초안이에요. 왼쪽 원문과 맞는지 보고 공개해 주세요."
                        : `초안과 안내 글을 만드는 데 ${registered.seconds}초 걸렸어요. 왼쪽 원문과 맞는지 보고 공개해 주세요.`)
                  }
                >
                  <button type="button" className="btn primary" disabled={published || work.step === "publishing"} onClick={() => void publish()}>
                    {published ? "공개했어요" : work.step === "publishing" ? "공개하는 중…" : "원문과 맞아요, 공개하기"}
                  </button>
                  {published ? null : (
                    <button type="button" className="btn" onClick={actions?.openDrafts}>
                      내용 고치기
                    </button>
                  )}
                </PublishRow>
              ) : null}
            </StudentCard>
            <CopyCard copy={copy} model={model ?? null} waiting={work.step === "working"} demo={demo} />
          </>
        ) : (
          <section className="card">
            <h2>결과</h2>
            <p className="card-sub">공지를 붙여 넣으면 학생 화면 미리보기, 학생에게 보낼 안내 글, 자주 묻는 질문의 답이 여기에 나와요.</p>
          </section>
        )}
      </div>
    </div>
  );
}

function CheckCard({
  items,
  started,
  demo,
  onFill,
  onFillAll,
}: {
  readonly items: readonly NoticeItem[];
  readonly started: boolean;
  readonly demo: boolean;
  readonly onFill: (item: NoticeItem) => void;
  readonly onFillAll: () => void;
}) {
  const id = useId();
  const absent = items.filter((item) => item.state !== "ok");
  const present = items.filter((item) => item.state === "ok");
  return (
    <section className="card" aria-labelledby={id}>
      <h2 id={id}>학생이 다시 물어볼 내용</h2>
      {started ? (
        <>
          <p className="card-sub" role="status">
            {absent.length === 0 ? `${items.length}가지가 모두 적혀 있어요.` : `${items.length}가지 중 ${absent.length}가지가 없거나 모자라요.`}
          </p>
          <div className="nh-meter" aria-hidden="true" style={{ "--v": present.length / items.length } as CSSProperties} />
          {absent.length > 0 ? (
            <ul className="nh-asks">
              {absent.map((item) => (
                <li key={item.key}>
                  <div>
                    <strong>{item.ask}</strong>
                    <span className="meta small">
                      {item.label}: {item.tip}
                    </span>
                  </div>
                  {item.key === "dates" ? null : (
                    <button type="button" className="btn sm" aria-label={`${item.label} ${demo ? "예시 문장 넣기" : "문장 틀 넣기"}`} onClick={() => onFill(item)}>
                      {demo ? "예시 문장 넣기" : "문장 틀 넣기"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          {demo && absent.length > 1 ? (
            <button type="button" className="btn sm nh-all" onClick={onFillAll}>
              한 번에 모두 넣기
            </button>
          ) : null}
          {present.length > 0 ? (
            <details className="dv-more">
              <summary>적혀 있는 내용 {present.length}가지 보기</summary>
              <ul className="nh-found">
                {present.map((item) => (
                  <li key={item.key}>
                    <b>{item.label}</b>
                    <span>{item.quote}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : (
        <p className="card-sub">신청 기간, 마감 시각, 문의처처럼 자주 빠지는 {items.length}가지를 확인해요.</p>
      )}
    </section>
  );
}

function StudentCard({
  item,
  text,
  exact,
  published,
  children,
}: {
  readonly item: CalendarScheduleItem;
  readonly text: string;
  /** 서버에 저장된 초안을 보여 주는가. 아니면 규칙으로 읽은 값이다 */
  readonly exact: boolean;
  readonly published: boolean;
  readonly children: ReactNode;
}) {
  const id = useId();
  const facts = useMemo(() => readNoticeFacts(text), [text]);
  const period = periodText(
    exact
      ? {
          ...facts,
          startDate: item.startsAt?.slice(0, 10) ?? null,
          startTime: item.startsAt?.slice(11, 16) ?? null,
          endDate: item.endsAt?.slice(0, 10) ?? null,
          endTime: item.endsAt?.slice(11, 16) ?? null,
        }
      : facts,
  );
  const verdicts = useMemo(() => verdictsFor(item), [item]);
  const target = targetText({
    ...facts,
    grades: item.target.grades ?? [],
    maxIncomeBand: item.target.maxIncomeBand ?? null,
    minGpa: item.target.minGpa ?? null,
    gpaScale: item.target.gpaScale ?? null,
    minCredits: item.target.minCredits ?? null,
  });
  const rows: readonly (readonly [string, string | null])[] = [
    ["신청", period],
    ["대상", target],
    ["금액", item.amount],
    ["서류", item.requiredDocuments?.length ? item.requiredDocuments.join(", ") : null],
  ];
  return (
    <section className="card" aria-labelledby={id}>
      <h2 id={id}>학생 화면 미리보기</h2>
      <p className="card-sub">학생은 자기 정보와 맞춰 본 결과를 봐요.</p>
      <div className="nh-preview">
        <div className="sch-head">
          <span className={`tag ${published ? "ok" : "warn"}`}>{published ? "공개 중" : "공개 전"}</span>
        </div>
        <h3>{item.title || "제목 없음"}</h3>
        <dl>
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={value ? undefined : "none"}>{value ?? "공지에 없음"}</dd>
            </div>
          ))}
        </dl>
      </div>
      {hasCriteria(item) ? (
        <ul className="nh-students">
          {verdicts.map((verdict) => (
            <li key={verdict.name}>
              <div>
                <b>{verdict.name}</b> <span className="meta small">{screenText(verdict.about)}</span>
                <p>{screenText(verdict.reason)}</p>
              </div>
              <span className={`tag ${verdict.tone}`}>{verdict.label}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="note">대상이나 성적 기준을 적으면 어떤 학생이 신청할 수 있는지 보여 줘요.</p>
      )}
      {children}
    </section>
  );
}

function PublishRow({ published, note, children }: { readonly published: boolean; readonly note: string; readonly children: ReactNode }) {
  return (
    <div className="nh-publish">
      <p className={published ? "nh-done" : "meta"} role="status">
        {note}
      </p>
      <div className="row">{children}</div>
    </div>
  );
}

function CopyCard({ copy, model, waiting, demo }: { readonly copy: NoticeCopy; readonly model: string | null; readonly waiting: boolean; readonly demo: boolean }) {
  const id = useId();
  const how = model
    ? `AI로 생성됨 (${model}). 없는 숫자를 지어내거나 조건을 빠뜨리지 않았는지 확인한 글이에요. 보내기 전에 한 번 읽어 주세요.`
    : waiting
      ? "AI가 다시 쓰는 중이에요. 그동안은 공지에서 뽑은 내용이에요."
      : demo
        ? "공지에 적힌 내용만 뽑아 쓴 글이에요. 장학팀 계정에서는 AI가 읽기 좋게 다시 써요."
        : "공지에 적힌 내용만 뽑아 쓴 글이에요.";
  return (
    <section className="card" aria-labelledby={id} aria-busy={waiting}>
      <div className="admin-card-head">
        <h2 id={id}>학생에게 보낼 안내 글</h2>
        <CopyButton label="안내 글" text={copy.message} />
      </div>
      <p className="card-sub">{how}</p>
      <p className="nh-message">{copy.message}</p>
      {copy.faqs.length > 0 ? (
        <>
          <div className="admin-card-head nh-faq-head">
            <h3>자주 묻는 질문의 답 {copy.faqs.length}개</h3>
            <CopyButton label="질문과 답" text={copy.faqs.map((faq) => `Q. ${faq.question}\nA. ${faq.answer}`).join("\n\n")} />
          </div>
          <dl className="nh-faqs">
            {copy.faqs.map((faq) => (
              <div key={faq.question}>
                <dt>{faq.question}</dt>
                <dd>{faq.answer}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
    </section>
  );
}

function CopyButton({ label, text }: { readonly label: string; readonly text: string }) {
  const { notify } = useManager();
  return (
    <button
      type="button"
      className="btn sm"
      aria-label={`${label} 복사`}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(
          () => notify(`${label}을 복사했어요`),
          () => notify("복사하지 못했어요. 글자를 직접 골라 복사해 주세요"),
        );
      }}
    >
      복사
    </button>
  );
}
