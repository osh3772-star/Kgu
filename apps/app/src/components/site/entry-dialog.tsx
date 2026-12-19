import { googleCalendarLink } from "@kgu/shared/ics";
import { useEffect, useState, type FormEvent } from "react";

import { Dialog } from "@/components/site/dialog";
import { ExternalLink } from "@/components/site/nav-link";
import { insertGoogleCalendarEvent } from "@/lib/google-calendar";
import {
  ddayLabel,
  ENTRY_MEMO_MAX,
  ENTRY_TITLE_MAX,
  entryDraftFor,
  type CalendarEntry,
  type Scholarship,
} from "@/lib/manager-engine";
import { todayKst } from "@/lib/month-grid";
import { useAppStore } from "@/state/app-store";
import { useManager } from "@/state/manager-store";

/** 다이얼로그에 미리 채울 값. id가 있으면 고치기 */
export type EntryDraft = {
  readonly id?: string;
  readonly title: string;
  readonly date: string | null;
  readonly end?: string | null;
  readonly memo: string;
  readonly url: string | null;
  readonly ref: string | null;
};

export function entryToDraft(entry: CalendarEntry): EntryDraft {
  return { ...entry };
}

/**
 * 내 캘린더에 일정·메모를 넣거나 고치는 창. 저장하면 내 정보처럼 이 브라우저(로그인하면 내 계정)에 남는다.
 * "구글 캘린더에도 넣기"는 지금 적은 값으로 구글 캘린더 일정 만들기 화면을 연다(로그인·권한 연결 없음).
 */
export function EntryDialog({ draft, onClose }: { readonly draft: EntryDraft | null; readonly onClose: () => void }) {
  const { addEntry, updateEntry, removeEntry, notify } = useManager();
  const { googleCalendarToken, clearGoogleCalendarToken } = useAppStore();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [end, setEnd] = useState("");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState("");
  const [pushingGoogle, setPushingGoogle] = useState(false);

  useEffect(() => {
    if (!draft) return;
    setTitle(draft.title);
    setDate(draft.date ?? todayKst(Date.now()));
    setEnd(draft.end ?? "");
    setMemo(draft.memo);
    setError("");
  }, [draft]);

  const editing = draft?.id !== undefined;
  const endValue = end && end > date ? end : null;
  const google = draft
    ? googleCalendarLink({ title: title.trim() || "메모", start: date, end: endValue, description: memo, url: draft.url })
    : null;

  const pushToGoogle = async () => {
    if (!draft || !googleCalendarToken) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError("날짜를 골라 주세요");
      return;
    }
    setError("");
    setPushingGoogle(true);
    const result = await insertGoogleCalendarEvent(googleCalendarToken, {
      uid: `${draft.id ?? `${date}-${title.trim() || "memo"}`}@jangak-mine`,
      title: title.trim() || "메모",
      start: date,
      end: endValue,
      description: memo.trim(),
      url: draft.url,
    });
    setPushingGoogle(false);
    if (result.status === "auth_required") {
      clearGoogleCalendarToken();
      setError(result.message);
      return;
    }
    if (result.status === "error") {
      setError(result.message);
      return;
    }
    notify("구글 캘린더에 바로 추가했어요");
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError("날짜를 골라 주세요");
      return;
    }
    if (!title.trim() && !memo.trim()) {
      setError("제목이나 메모 중 하나는 적어 주세요");
      return;
    }
    const value = { date, end: endValue, title: title.trim(), memo: memo.trim(), url: draft.url, ref: draft.ref };
    if (draft.id !== undefined) {
      if (!updateEntry({ ...value, id: draft.id })) {
        setError("저장하지 못했어요. 값을 확인해 주세요");
        return;
      }
      notify("캘린더 일정을 고쳤어요");
    } else {
      if (!addEntry(value)) {
        setError("더 넣을 수 없어요. 지난 일정을 지우고 다시 해 주세요");
        return;
      }
      notify(`${value.title || "메모"}을(를) 캘린더에 넣었어요. 일정 캘린더 달력에서 볼 수 있어요`);
    }
    onClose();
  };

  return (
    <Dialog open={draft !== null} title={editing ? "캘린더 일정 고치기" : "캘린더에 넣기"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="grid">
          <label className="field">
            <span>제목</span>
            <input
              type="text"
              value={title}
              maxLength={ENTRY_TITLE_MAX}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="예: 국가장학금 서류 내기"
            />
          </label>
          <label className="field">
            <span>
              날짜 <span className="req" aria-hidden="true">*</span>
            </span>
            <input type="date" value={date} required onChange={(event) => setDate(event.target.value)} />
          </label>
          <label className="field">
            <span>끝나는 날 (기간이면)</span>
            <input type="date" value={end} min={date} onChange={(event) => setEnd(event.target.value)} />
          </label>
        </div>
        <label className="field" style={{ marginTop: 14 }}>
          <span>메모</span>
          <textarea
            value={memo}
            maxLength={ENTRY_MEMO_MAX}
            onChange={(event) => setMemo(event.target.value)}
            placeholder="예: 가족관계증명서 떼기, 부모님 동의 받기"
          />
        </label>
        {error ? (
          <p className="ai-caution" role="alert" style={{ marginTop: 10 }}>
            {error}
          </p>
        ) : null}
        <div className="modal-actions">
          {editing && draft?.id ? (
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                if (draft.id) removeEntry(draft.id);
                notify("캘린더에서 지웠어요");
                onClose();
              }}
            >
              지우기
            </button>
          ) : null}
          <span className="grow" />
          {googleCalendarToken ? (
            <button type="button" className="btn" disabled={pushingGoogle} onClick={() => void pushToGoogle()}>
              {pushingGoogle ? "구글에 넣는 중…" : "구글 캘린더에 바로 추가"}
            </button>
          ) : google ? (
            <ExternalLink href={google} className="btn" label="구글 캘린더에도 넣기 (새 탭)">
              구글 캘린더에도 넣기
            </ExternalLink>
          ) : null}
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button type="submit" className="btn primary">
            {editing ? "저장" : "캘린더에 넣기"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** 고르기 쉬운 순서: 마감 안 지난 것(가까운 순) → 마감일 모름 → 마감 지남 */
function rank(item: Scholarship, today: string): number {
  if (!item.deadline) return 1;
  return item.deadline >= today ? 0 : 2;
}

/** 장학금 목록에서 골라 캘린더에 넣는 창. 고르면 onPick으로 미리 채운 값을 넘긴다. */
export function ScholarshipPicker({
  open,
  onClose,
  onPick,
  fallbackDate,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onPick: (draft: EntryDraft) => void;
  /** 마감일을 모르는 장학금에 쓸 날짜(달력에서 고른 날) */
  readonly fallbackDate: string;
}) {
  const { catalog, state } = useManager();
  const [query, setQuery] = useState("");
  const nowMs = Date.now();
  const today = todayKst(nowMs);
  const added = new Set(state.entries.map((entry) => entry.ref).filter(Boolean));
  const list = catalog
    .filter((item) => !state.received.includes(item.id))
    .filter((item) => !query.trim() || `${item.name} ${item.org}`.includes(query.trim()))
    .sort((a, b) => rank(a, today) - rank(b, today) || (a.deadline ?? "").localeCompare(b.deadline ?? "") || a.name.localeCompare(b.name));

  const pick = (item: Scholarship) => {
    const base = entryDraftFor(item);
    onPick({ ...base, date: base.date ?? fallbackDate });
  };

  return (
    <Dialog open={open} title="장학금을 캘린더에 넣기" onClose={onClose}>
      <p className="meta" style={{ marginBottom: 10 }}>
        마감일이 있는 장학금은 마감일로, 없는 장학금은 달력에서 고른 날로 넣어요. 넣기 전에 날짜와 메모를 고칠 수 있어요.
      </p>
      <label className="field">
        <span>찾기</span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="장학금 이름" />
      </label>
      <ul className="pick-list">
        {list.map((item) => {
          const dday = ddayLabel(item.deadline, nowMs);
          const inCalendar = added.has(`sch:${item.id}`);
          return (
            <li key={item.id}>
              <span className="t">
                <b>{item.name}</b>
                <span className="meta small">
                  {" "}
                  · {item.deadline ? `마감 ${item.deadline}${dday ? ` (${dday})` : ""}` : item.period || "기간 공고 확인"}
                </span>
              </span>
              <button type="button" className="btn sm" onClick={() => pick(item)}>
                {inCalendar ? "한 번 더 넣기" : "넣기"}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onClose}>
          닫기
        </button>
      </div>
    </Dialog>
  );
}
