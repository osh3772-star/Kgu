import type { Inquiry, InquiryStatus } from "@kgu/shared";
import { useCallback, useEffect, useState } from "react";

import type { Notice } from "@/components/site/admin-parts";
import { formatKstShort } from "@/lib/admin-api";
import type { DevApi } from "@/lib/dev-api";
import { adminFailureMessage } from "@/lib/live-data";
import { pageName } from "@/lib/visit-labels";

const STATUS_TAGS: Readonly<Record<InquiryStatus, { readonly label: string; readonly cls: string }>> = {
  new: { label: "새 문의", cls: "warn" },
  answered: { label: "답장함", cls: "ok" },
  closed: { label: "닫음", cls: "gray" },
};

const FILTERS = [
  { key: "new", label: "새 문의" },
  { key: "all", label: "전체" },
] as const;

function replyLink(email: string): string {
  return `mailto:${encodeURIComponent(email).replace("%40", "@")}?subject=${encodeURIComponent("[대학생zip] 문의에 답장드려요")}`;
}

/** 문의함: 학생이 /contact로 보낸 글을 읽고 처리한다. 답장은 개발자의 메일 앱에서 보낸다. */
export function DevInquiries({
  api,
  onNotice,
  onChanged,
}: {
  readonly api: DevApi;
  readonly onNotice: (notice: Notice) => void;
  /** 처리하면 위쪽 건수를 다시 센다 */
  readonly onChanged: () => void;
}) {
  const [filter, setFilter] = useState<"new" | "all">("new");
  const [items, setItems] = useState<Inquiry[] | "loading" | "failed">("loading");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await api.inquiries(filter);
    setItems(result.ok ? result.value : "failed");
  }, [api, filter]);

  useEffect(() => {
    setItems("loading");
    void load();
  }, [load]);

  const mark = async (item: Inquiry, status: InquiryStatus) => {
    setBusyId(item.id);
    const result = await api.setInquiryStatus(item.id, status);
    setBusyId(null);
    if (!result.ok) {
      onNotice({ tone: "err", text: adminFailureMessage(result.reason, result.message) });
      return;
    }
    await load();
    onChanged();
  };

  return (
    <section className="seg-panel admin-list" role="tabpanel" aria-label="문의함">
      <div className="row">
        {FILTERS.map(({ key, label }) => (
          <button key={key} type="button" className="pill" aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label}
          </button>
        ))}
        <span className="meta small">답장은 내 메일 앱에서 보내고, 보낸 뒤에 "답장했어요"를 눌러 주세요.</span>
      </div>

      {items === "loading" ? (
        <p className="meta" aria-live="polite">
          문의를 불러오는 중이에요…
        </p>
      ) : items === "failed" ? (
        <div className="card empty-box" role="alert">
          <p className="meta">문의를 불러오지 못했어요.</p>
          <button type="button" className="btn sm" onClick={() => void load()}>
            다시 불러오기
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="card empty-box">
          <p className="meta">{filter === "new" ? "답하지 않은 문의가 없어요." : "받은 문의가 없어요."}</p>
        </div>
      ) : (
        items.map((item) => {
          const tag = STATUS_TAGS[item.status];
          const busy = busyId === item.id;
          return (
            <article key={item.id} className="card admin-card">
              <div className="sch-head">
                <span className={`tag ${tag.cls}`}>{tag.label}</span>
                <span className="meta small">
                  {formatKstShort(item.createdAt)}
                  {item.page ? ` · 보낸 화면: ${pageName(item.page)}` : ""}
                </span>
              </div>
              <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{item.message}</p>
              <p className="meta small">{item.replyEmail ? `답장 받을 메일: ${item.replyEmail}` : "답장 받을 메일을 적지 않았어요."}</p>
              <div className="row actions">
                {item.replyEmail ? (
                  <a className="btn sm primary" href={replyLink(item.replyEmail)}>
                    메일로 답하기
                  </a>
                ) : null}
                {item.status === "new" ? (
                  <>
                    {item.replyEmail ? (
                      <button type="button" className="btn sm" disabled={busy} onClick={() => void mark(item, "answered")}>
                        답장했어요
                      </button>
                    ) : null}
                    <button type="button" className="btn sm" disabled={busy} onClick={() => void mark(item, "closed")}>
                      답장 없이 닫기
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn sm" disabled={busy} onClick={() => void mark(item, "new")}>
                    새 문의로 되돌리기
                  </button>
                )}
              </div>
            </article>
          );
        })
      )}
    </section>
  );
}
