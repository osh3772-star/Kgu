import type { ChatFlagAction, ChatFlagItem, ChatFlagReason } from "@kgu/shared";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { Notice } from "@/components/site/admin-parts";
import { ExternalLink } from "@/components/site/nav-link";
import { WikiText } from "@/components/site/wiki-text";
import { formatKstShort } from "@/lib/admin-api";
import type { DevApi } from "@/lib/dev-api";
import { grContext, labelOf, type GrAsk, type GrId } from "@/lib/giryongi";
import { adminFailureMessage, type AdminResult } from "@/lib/live-data";
import { screenText } from "@/lib/sentences";
import { useManager } from "@/state/manager-store";

const REASONS: Readonly<Record<ChatFlagReason, string>> = { date: "날짜·시간", amount: "금액", off: "물은 것과 다름", other: "그 밖" };
const ASKS: Readonly<Record<GrAsk, string>> = { when: "날짜", amount: "금액", can: "조건", how: "방법", where: "어디서", docs: "서류", what: "설명" };
const DONE: Readonly<Record<ChatFlagAction, string>> = {
  close: "확인했다고 적었어요.",
  hide: "학생에게 숨겼어요. 챗봇은 5분 안에 이 글을 쓰지 않아요.",
  show: "다시 보이게 했어요. 5분 안에 챗봇이 다시 써요.",
};

/** 학생이 "틀렸어요"를 누른 답. 질문은 저장하지 않으므로 어떤 안내였는지와 까닭만 보인다 */
export function DevChatFlags({ api, onNotice, onChanged }: { readonly api: DevApi; readonly onNotice: (notice: Notice) => void; readonly onChanged: () => void }) {
  const { state, catalog } = useManager();
  const ctx = useMemo(() => grContext({ state, catalog, schedules: [], nowMs: Date.now() }), [state, catalog]);
  const [flags, setFlags] = useState<ChatFlagItem[] | "loading" | "failed">("loading");
  const [busy, setBusy] = useState<string | null>(null);

  const take = useCallback((result: AdminResult<ChatFlagItem[]>) => setFlags(result.ok ? result.value : "failed"), []);
  const load = useCallback(async () => take(await api.chatFlags()), [api, take]);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (flag: ChatFlagItem, action: ChatFlagAction): Promise<void> => {
    setBusy(flag.target);
    const result = await api.actOnChatFlag(flag.target, action);
    setBusy(null);
    if (!result.ok) {
      onNotice({ tone: "err", text: adminFailureMessage(result.reason, result.message) });
      void load();
      return;
    }
    take(result);
    onNotice({ tone: "ok", text: DONE[action] });
    onChanged();
  };

  return (
    <section className="admin-list" aria-labelledby="chat-flags-title">
      <div className="admin-card-head">
        <h2 id="chat-flags-title">{typeof flags === "object" && flags.length > 0 ? `학생이 틀렸다고 한 답 ${flags.length}가지` : "학생이 틀렸다고 한 답"}</h2>
        <button type="button" className="btn sm" disabled={flags === "loading"} onClick={() => void load()}>
          새로고침
        </button>
      </div>
      {flags === "loading" ? (
        <p className="meta" aria-live="polite">
          불러오는 중이에요…
        </p>
      ) : flags === "failed" ? (
        <p className="meta" role="alert">
          불러오지 못했어요. 잠시 뒤 새로고침해 주세요.
        </p>
      ) : flags.length === 0 ? (
        <p className="meta">확인할 것이 없어요. 학생이 답 아래의 "틀렸어요"를 누르면 여기에 모여요.</p>
      ) : (
        flags.map((flag) => {
          const { block } = flag;
          const hidden = block?.status === "hidden";
          return (
            <article key={flag.target} className="card admin-card">
              <div className="sch-head">
                <span className="tag warn">{flag.count}번</span>
                {flag.reasons.map(({ reason, count }) => (
                  <span key={reason} className="tag gray">
                    {REASONS[reason]}
                    {flag.reasons.length > 1 ? ` ${count}` : ""}
                  </span>
                ))}
                {hidden ? <span className="tag no">학생에게 숨김</span> : null}
                <span className="meta small">마지막 {formatKstShort(flag.lastAt)}</span>
              </div>
              <h3>{screenText(block ? `${block.title}${block.heading ? ` › ${block.heading}` : ""}` : labelOf(flag.target as GrId, ctx))}</h3>
              {block ? (
                <>
                  <WikiText text={block.body} />
                  <ul className="wc-sources">
                    {block.sources.map((source) => (
                      <li key={source.url ?? source.title}>{source.url ? <ExternalLink href={source.url}>{source.title}</ExternalLink> : source.title}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="meta small">
                  사이트 자료로 답한 것이에요{flag.asks.length > 0 ? `(물은 것: ${flag.asks.map((ask) => ASKS[ask]).join(", ")})` : ""}. 달력이나 장학금 화면에도 같은 내용이 나오니 원문과 맞춰 보세요.
                </p>
              )}
              {flag.written > 0 ? (
                <p className="meta small">{flag.written === flag.count ? "모두" : `그중 ${flag.written}번은`} AI가 이 글을 보고 쓴 문장이었어요. 글이 맞다면 문장이 틀렸을 수 있어요.</p>
              ) : null}
              <div className="row actions">
                <button type="button" className="btn sm primary" disabled={busy !== null} onClick={() => void act(flag, "close")}>
                  확인했어요
                </button>
                {block && block.status !== "draft" ? (
                  <button type="button" className="btn sm" disabled={busy !== null} onClick={() => void act(flag, hidden ? "show" : "hide")}>
                    {hidden ? "다시 보이기" : "학생에게 숨기기"}
                  </button>
                ) : null}
              </div>
            </article>
          );
        })
      )}
    </section>
  );
}
