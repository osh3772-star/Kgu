import { DEFAULT_REMINDER_DAYS, normalizeReminderDays } from "@kgu/shared/ics";
import { usePathname, useRouter, type Href } from "expo-router";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";

import { Dialog } from "@/components/site/dialog";
import { entryTitle, entryToExport } from "@/lib/calendar-mine";
import { deleteGoogleCalendarEvent, upsertGoogleCalendarEvent } from "@/lib/google-calendar";
import {
  ddayLabel,
  ENTRY_MEMO_MAX,
  ENTRY_TITLE_MAX,
  entryDraftFor,
  findLinkedEntry,
  isReceivedActive,
  type CalendarEntry,
  type GoogleSyncState,
  type Scholarship,
} from "@/lib/manager-engine";
import { todayKst } from "@/lib/month-grid";
import { withObject } from "@/lib/particle";
import { periodText, plainNumerals, screenText } from "@/lib/sentences";
import { useAppStore } from "@/state/app-store";
import { useAppHost } from "@/state/app-host";
import { useManager } from "@/state/manager-store";

const REMINDER_OPTIONS: readonly { readonly day: number; readonly label: string }[] = [
  { day: 7, label: "7일 전" },
  { day: 3, label: "3일 전" },
  { day: 1, label: "하루 전" },
  { day: 0, label: "당일" },
];

/** 다이얼로그에 미리 채울 값. id가 있으면 고치기 */
export type EntryDraft = {
  readonly id?: string;
  readonly title: string;
  readonly date: string | null;
  readonly end?: string | null;
  readonly memo: string;
  readonly url: string | null;
  readonly ref: string | null;
  readonly reminderDays?: readonly number[];
  readonly googleEventId?: string | null;
  readonly googleSync?: GoogleSyncState | null;
};

export function entryToDraft(entry: CalendarEntry): EntryDraft {
  return { ...entry };
}

/**
 * 내 캘린더에 일정·메모를 넣거나 고치는 창.
 * 저장하면 내 정보처럼 이 브라우저(로그인하면 내 계정)에 남고, 구글 캘린더가 연결되어 있으면 원스톱으로 함께 등록/수정한다.
 * 연결하지 않은 채 구글에도 넣겠다고 고르면, 저장한 뒤 캘린더 화면의 연결 단추로 데려간다(연결되면 저절로 들어간다).
 */
export function EntryDialog({ draft, onClose }: { readonly draft: EntryDraft | null; readonly onClose: () => void }) {
  const { state, catalog, addEntry, updateEntry, markEntrySynced, queueEntryDelete, removeEntry, notify } = useManager();
  const { googleCalendarToken, clearGoogleCalendarToken, askGoogleCalendar } = useAppStore();
  const router = useRouter();
  const pathname = usePathname();
  /** 앱에는 휴대폰 캘린더가 있어 구글 연결을 두지 않는다 */
  const inApp = useAppHost() !== null;
  /** 창이 닫힌 뒤 구글 캘린더를 연결하러 갈 일정 이름 */
  const connectFor = useRef<string | null>(null);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [end, setEnd] = useState("");
  const [memo, setMemo] = useState("");
  const [reminderDays, setReminderDays] = useState<number[]>([...DEFAULT_REMINDER_DAYS]);
  const [syncGoogle, setSyncGoogle] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // 창이 그려지기 전에 채운다. 뒤늦게 채우면 구글 체크와 저장 단추 글자가 열릴 때 번쩍인다
  useLayoutEffect(() => {
    if (!draft) return;
    setTitle(plainNumerals(draft.title));
    setDate(draft.date ?? todayKst(Date.now()));
    setEnd(draft.end ?? "");
    setMemo(draft.memo);
    setReminderDays(normalizeReminderDays(draft.reminderDays ?? DEFAULT_REMINDER_DAYS));
    setSyncGoogle(Boolean(googleCalendarToken) && draft.googleSync !== "off");
    setError("");
  }, [draft, googleCalendarToken]);

  const existingByRef = draft && draft.id === undefined ? findLinkedEntry(state.entries, draft.ref, catalog) : null;
  const editingId = draft?.id ?? existingByRef?.id;
  const editingGoogleEventId = draft?.googleEventId ?? existingByRef?.googleEventId ?? null;
  const editing = editingId !== undefined;
  const endValue = end && end > date ? end : null;
  const needsConnect = syncGoogle && !googleCalendarToken;

  const toggleReminder = (day: number) => {
    setReminderDays((prev) =>
      prev.includes(day) ? prev.filter((item) => item !== day) : normalizeReminderDays([...prev, day]),
    );
  };

  const handleDelete = async () => {
    if (!editingId) return;
    setSaving(true);
    if (editingGoogleEventId) {
      if (googleCalendarToken) {
        const res = await deleteGoogleCalendarEvent(googleCalendarToken, editingGoogleEventId);
        if (res.status === "deleted" || res.status === "not_found") {
          removeEntry(editingId);
          notify("내 캘린더와 구글 캘린더에서 지웠어요");
        } else if (res.status === "auth_required") {
          clearGoogleCalendarToken();
          queueEntryDelete(editingId, false);
          notify("내 캘린더에서 숨겼어요. 구글 권한이 만료돼 다시 연결하면 구글에서도 지워져요.");
        } else {
          queueEntryDelete(editingId, false);
          notify("지웠어요. 구글 캘린더에서는 다시 연결할 때 지워져요.");
        }
      } else {
        queueEntryDelete(editingId, false);
        notify("내 캘린더에서 숨겼어요. 구글 캘린더를 다시 연결하면 구글에서도 지울 수 있어요.");
      }
    } else {
      removeEntry(editingId);
      notify("캘린더에서 지웠어요");
    }
    setSaving(false);
    onClose();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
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
    setError("");
    setSaving(true);

    // 연결이 풀린 사이에 고친 일정은 구글에 옛 내용이 남아 있으니, 다시 연결하면 맞추도록 대기로 표시한다.
    const waitForGoogle = syncGoogle || (!googleCalendarToken && editingGoogleEventId !== null);
    const payload = {
      date,
      end: endValue,
      title: title.trim(),
      memo: memo.trim(),
      url: draft.url,
      ref: draft.ref,
      reminderDays,
      googleEventId: editingGoogleEventId,
      // 연결해 둔 채 체크를 풀었으면 구글에는 넣지 않겠다는 뜻이다. 적어 두지 않으면 다음에 한꺼번에 보낼 때 들어간다
      googleSync: (waitForGoogle ? "pending_upsert" : googleCalendarToken && editingGoogleEventId === null ? "off" : existingByRef?.googleSync ?? draft.googleSync ?? null) as GoogleSyncState | null,
    };

    let savedEntry: CalendarEntry | null = null;
    if (editingId !== undefined) {
      const candidate: CalendarEntry = { ...payload, id: editingId };
      if (!updateEntry(candidate)) {
        setSaving(false);
        setError("저장하지 못했어요. 값을 확인해 주세요");
        return;
      }
      savedEntry = candidate;
    } else {
      savedEntry = addEntry(payload);
      if (!savedEntry) {
        setSaving(false);
        setError("이미 등록된 장학금이거나 일정 개수 한도에 닿았어요.");
        return;
      }
    }

    if (googleCalendarToken && syncGoogle) {
      const result = await upsertGoogleCalendarEvent(
        googleCalendarToken,
        entryToExport(savedEntry),
        savedEntry.googleEventId,
      );
      if (result.status === "created" || result.status === "updated") {
        markEntrySynced(savedEntry.id, result.id, "synced");
        notify(
          result.status === "updated"
            ? "내 캘린더와 구글 캘린더 일정을 함께 고쳤어요"
            : "내 캘린더와 구글 캘린더에 함께 등록했어요",
        );
      } else if (result.status === "auth_required") {
        clearGoogleCalendarToken();
        markEntrySynced(savedEntry.id, savedEntry.googleEventId ?? null, "pending_upsert");
        notify("저장했어요. 구글 연결이 끊겨 있어서, 다시 연결하면 구글에도 들어가요.");
      } else {
        markEntrySynced(savedEntry.id, savedEntry.googleEventId ?? null, "pending_upsert");
        notify("저장했어요. 구글에는 아직 못 넣었어요. 캘린더 화면 아래에서 다시 보낼 수 있어요.");
      }
    } else if (needsConnect) {
      connectFor.current = entryTitle(savedEntry);
      notify(`${editing ? "캘린더 일정을 고쳤어요" : "내 캘린더에 넣었어요"}. 구글 캘린더를 연결하면 구글에도 들어가요`);
    } else {
      notify(
        editing
          ? "캘린더 일정을 고쳤어요"
          : `${withObject(savedEntry.title || "메모")} 캘린더에 넣었어요. 일정 캘린더 달력에서 볼 수 있어요`,
      );
    }

    setSaving(false);
    onClose();
  };

  // 창이 닫히면 포커스가 열었던 버튼으로 돌아가며 화면도 따라가므로, 다 닫힌 다음에 연결 단추로 데려간다.
  const handleClosed = () => {
    onClose();
    const name = connectFor.current;
    if (name === null) return;
    connectFor.current = null;
    askGoogleCalendar(name, null);
    if (pathname !== "/calendar") router.push("/calendar" as Href);
  };

  return (
    <Dialog open={draft !== null} title={editing ? "캘린더 일정 고치기" : "캘린더에 넣기"} onClose={handleClosed}>
      <form onSubmit={(event) => void submit(event)}>
        {existingByRef && draft?.id === undefined ? (
          <p className="note" style={{ marginTop: 0, marginBottom: 12 }}>
            이미 등록된 일정이 있어 중복으로 넣지 않고 기존 일정을 수정해요.
          </p>
        ) : null}
        <div className="grid">
          <label className="field wide">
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

        <fieldset className="reminder-group">
          <legend>{inApp ? "마감 알림" : "마감 알림 (내보낸 캘린더에도 들어가요)"}</legend>
          <div className="reminder-chips">
            {REMINDER_OPTIONS.map((opt) => {
              const active = reminderDays.includes(opt.day);
              return (
                <button
                  key={opt.day}
                  type="button"
                  className={`reminder-chip${active ? " on" : ""}`}
                  aria-pressed={active}
                  onClick={() => toggleReminder(opt.day)}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        {inApp ? null : (
          <label className="chk" style={{ marginTop: 12 }}>
            <input
              type="checkbox"
              checked={syncGoogle}
              onChange={(event) => setSyncGoogle(event.target.checked)}
            />
            구글 캘린더에도 함께 {editing ? "수정" : "등록"}
          </label>
        )}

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
          {editing ? (
            <button type="button" className="btn danger" disabled={saving} onClick={() => void handleDelete()}>
              지우기
            </button>
          ) : null}
          <span className="grow" />
          <button type="button" className="btn" disabled={saving} onClick={onClose}>
            취소
          </button>
          <button type="submit" className="btn primary" disabled={saving}>
            {saving ? "저장하는 중…" : needsConnect ? "저장하고 구글 연결하기" : editing ? "저장" : "캘린더에 넣기"}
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
  const needle = query.trim().toLowerCase();
  const list = catalog
    .filter((item) => !isReceivedActive(item, state.received, nowMs))
    .filter((item) => !needle || `${item.name} ${screenText(item.name)} ${item.org}`.toLowerCase().includes(needle))
    .sort((a, b) => rank(a, today) - rank(b, today) || (a.deadline ?? "").localeCompare(b.deadline ?? "") || a.name.localeCompare(b.name));

  const pick = (item: Scholarship) => {
    const existing = findLinkedEntry(state.entries, `sch:${item.id}`, catalog);
    if (existing) {
      onPick(entryToDraft(existing));
      return;
    }
    const base = entryDraftFor(item);
    onPick({ ...base, date: base.date ?? fallbackDate });
  };

  return (
    <Dialog open={open} title="장학금을 캘린더에 넣기" onClose={onClose}>
      <p className="meta" style={{ marginBottom: 10 }}>
        마감일이 있는 장학금은 마감일로, 없는 장학금은 달력에서 고른 날로 넣어요. 이미 넣은 장학금은 수정 화면으로 열려요.
      </p>
      <label className="field">
        <span>찾기</span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="장학금 이름" />
      </label>
      {list.length === 0 ? (
        <div className="empty-box" style={{ marginTop: 12 }}>
          <p className="meta">찾은 장학금이 없어요. 검색어를 바꿔 보세요.</p>
          <button type="button" className="btn sm" onClick={() => setQuery("")}>
            검색어 지우기
          </button>
        </div>
      ) : (
        <ul className="pick-list">
          {list.map((item) => {
            const dday = ddayLabel(item.deadline, nowMs, item.deadlineTime);
            const existing = findLinkedEntry(state.entries, `sch:${item.id}`, catalog);
            return (
              <li key={item.id}>
                <span className="t">
                  <b>{screenText(item.name)}</b>
                  <span className="meta small">
                    {" "}
                    · {item.deadline ? `마감 ${item.deadline}${dday ? ` (${dday})` : ""}` : periodText(item.period) || "기간 공고 확인"}
                  </span>
                </span>
                <button type="button" className="btn sm" onClick={() => pick(item)}>
                  {existing ? "이미 등록됨 · 수정" : "넣기"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onClose}>
          닫기
        </button>
      </div>
    </Dialog>
  );
}
