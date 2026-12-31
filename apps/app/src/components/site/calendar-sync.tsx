import { appleSubscribeLink, buildIcs, googleSubscribeLink, type ExportEvent } from "@kgu/shared/ics";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { ExternalLink } from "@/components/site/nav-link";
import {
  AccountListFrame,
  AccountSyncFrame,
  AppleSubscribeFrame,
  CalendarSwitchFrame,
  GoogleAllowFrame,
  MonthFrame,
  OpenFileFrame,
  PhoneQr,
  SamsungSaveFrame,
} from "@/components/site/phone-frames";
import { usePageRestored } from "@/hooks/use-page-restored";
import { CALENDAR_FILES, guessCalendarApp, phoneEvents, type CalendarApp } from "@/lib/calendar-file";
import { entriesToSync, entryToExport, marksToExport } from "@/lib/calendar-mine";
import { deleteGoogleCalendarEvent, googleSyncMessage, syncGoogleCalendarEntries, type SyncEntryInput } from "@/lib/google-calendar";
import { isAppleDevice, isEmbeddedBrowser } from "@/lib/google-calendar-connect";
import { connectGoogleCalendar, keepWantedEvent, takeWantedEvent } from "@/lib/kakao-auth";
import { activeEntries, linkedRefs, type CalendarEntry } from "@/lib/manager-engine";
import type { CalendarEvent } from "@/lib/month-grid";
import { objectParticle } from "@/lib/particle";
import { screenText } from "@/lib/sentences";
import { useAppStore } from "@/state/app-store";
import { useManager } from "@/state/manager-store";

/** 확인 창에서 천천히 눌러도 파일이 살아 있게 넉넉히 둔다(1초로 두면 삼성 인터넷에서 못 받을 수 있다) */
const KEEP_FILE_MS = 60_000;

/** 일정들을 파일 하나로 내려받는다. 휴대폰에서는 받은 뒤 "열기"를 누르면 캘린더 앱이 뜬다 */
function downloadCalendarFile(kind: keyof typeof CALENDAR_FILES, events: readonly ExportEvent[]): void {
  const file = CALENDAR_FILES[kind];
  const text = buildIcs({ name: "대학생zip 일정", events, nowMs: Date.now() });
  const url = URL.createObjectURL(new Blob([text], { type: file.type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), KEEP_FILE_MS);
}

/** 공식 일정 구독 주소(kgu-api). 주소가 없으면 null */
function feedUrl(): string | null {
  const base = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
  return base && /^https:\/\//.test(base) ? `${base}/api/calendar.ics` : null;
}

function toSyncInput(entry: CalendarEntry): SyncEntryInput {
  return {
    id: entry.id,
    event: entryToExport(entry),
    googleEventId: entry.googleEventId ?? null,
    deleted: entry.deleted === true,
  };
}

const APPS: readonly { readonly id: CalendarApp; readonly name: string; readonly sub: string; readonly image: string }[] = [
  { id: "galaxy", name: "갤럭시", sub: "삼성 캘린더", image: "/zip/app-samsung.webp" },
  { id: "iphone", name: "아이폰", sub: "애플 캘린더", image: "/zip/app-apple.webp" },
  { id: "google", name: "구글", sub: "구글 캘린더", image: "/zip/app-google.webp" },
];

/** 지금 쓰는 기기. 화면이 뜬 뒤에 알 수 있어서 처음에는 모두 모른다고 둔다(정적 HTML과 첫 그림이 같아야 한다) */
type Place = { readonly app: CalendarApp | null; readonly apple: boolean; readonly samsungBrowser: boolean; readonly embedded: boolean };
const UNKNOWN_PLACE: Place = { app: null, apple: false, samsungBrowser: false, embedded: false };

function Step({
  n,
  title,
  picture,
  now,
  children,
}: {
  readonly n: number;
  readonly title: string;
  readonly picture?: ReactNode;
  /** 지금 할 차례인지(앞 단추를 눌렀을 때 켠다) */
  readonly now?: boolean;
  readonly children?: ReactNode;
}) {
  return (
    <li className={now ? "now" : undefined}>
      <h4>
        <span aria-hidden="true">{n}</span> {title}
      </h4>
      {children}
      {picture}
    </li>
  );
}

/**
 * 휴대폰 캘린더로 옮기기. 방법을 모두 늘어놓지 않고, 쓰는 캘린더 하나를 고르면 그 순서만 그림과 함께 보여 준다.
 * 휴대폰에서는 기기를 알아보고 미리 골라 둔다.
 */
export function CalendarSync({
  entries,
  events,
  today,
}: {
  readonly entries: readonly CalendarEntry[];
  readonly events: readonly CalendarEvent[];
  readonly today: string;
}) {
  const { ready, catalog, markEntrySynced, removeEntry, notify } = useManager();
  const { googleCalendarToken, googleCalendarConnect, acknowledgeGoogleCalendarConnect, clearGoogleCalendarToken } =
    useAppStore();
  const [app, setApp] = useState<CalendarApp | null>(null);
  const [place, setPlace] = useState<Place>(UNKNOWN_PLACE);
  const [syncing, setSyncing] = useState(false);
  const [connecting, setConnecting] = useState(false);
  // 알림(토스트)은 3초 뒤 사라져 놓치기 쉬우므로 결과는 이 칸 안에 남겨 둔다.
  const [result, setResult] = useState<{ readonly ok: boolean; readonly text: string } | null>(null);
  // 넣기를 누르면 다음 할 일(열기)을 강조한다. 글을 새로 끼워 넣으면 화면이 밀려 누르던 자리를 놓친다
  const [filed, setFiled] = useState(false);
  // 연결하지 않은 채 "구글 캘린더"를 누른 일정. 내 일정이면 이름만, 내 목록에 없는 공식 일정이면 일정까지 들고 있다
  const [wanted, setWanted] = useState<{ readonly name: string; readonly event: ExportEvent | null } | null>(null);
  const box = useRef<HTMLElement>(null);
  const entriesNow = useRef(entries);
  entriesNow.current = entries;
  const feed = feedUrl();
  const active = activeEntries(entries);
  const waiting = entriesToSync(entries);
  const official = marksToExport(events, today);
  const mine = active.map((entry) => ({ refs: linkedRefs(entry.ref, catalog), event: entryToExport(entry) }));
  const all: readonly ExportEvent[] = phoneEvents(mine, official);
  const checking = googleCalendarConnect?.status === "checking";

  usePageRestored(() => setConnecting(false));

  useEffect(() => {
    const agent = window.navigator.userAgent;
    const found = guessCalendarApp(agent);
    setPlace({ app: found, apple: isAppleDevice(agent), samsungBrowser: /SamsungBrowser/.test(agent), embedded: isEmbeddedBrowser(agent) });
    setApp((prev) => prev ?? found);
    // QR을 찍고 온 휴대폰은 이 안내부터 보여 준다
    if (window.location.hash === "#phone") box.current?.scrollIntoView({ block: "start" });
  }, []);

  const returned = googleCalendarConnect !== null && googleCalendarConnect.status !== "asked";
  useEffect(() => {
    if (!returned) return;
    setApp("google");
    box.current?.scrollIntoView({ block: "center" });
  }, [returned]);

  // 목록이나 일정 창에서 "구글 캘린더"를 누르고 왔으면 연결 단추 앞으로 데려온다.
  // 구글 권한은 학생이 그 단추를 직접 눌렀을 때만 요청한다(개인정보처리방침 5번).
  useEffect(() => {
    if (googleCalendarConnect?.status !== "asked") return;
    acknowledgeGoogleCalendarConnect();
    setResult(null);
    setApp("google");
    setWanted({ name: googleCalendarConnect.name, event: googleCalendarConnect.event });
  }, [googleCalendarConnect]);

  useEffect(() => {
    if (!wanted) return;
    const button = box.current?.querySelector<HTMLElement>(".cs-go");
    button?.scrollIntoView({ block: "center" });
    button?.focus({ preventScroll: true });
  }, [wanted]);

  const choose = (next: CalendarApp) => {
    setResult(null);
    setFiled(false);
    setApp(next);
  };

  const handleConnect = async () => {
    setResult(null);
    setConnecting(true);
    keepWantedEvent(wanted?.event ?? null);
    const started = await connectGoogleCalendar();
    if (started.status === "redirecting") return;
    setConnecting(false);
    setResult({
      ok: false,
      text:
        started.status === "error"
          ? started.message
          : "지금은 구글 캘린더를 바로 연결할 수 없어요. 갤럭시나 아이폰을 골라 넣어 주세요.",
    });
  };

  const send = async (items: readonly SyncEntryInput[], justConnected = false) => {
    if (!googleCalendarToken) return;
    setResult(null);
    setSyncing(true);
    /** 실제로 보낸 내용. 보내는 사이 또 고쳤는지 견준다 */
    const sent = new Map<string, string>();
    const mineIds = new Set(entries.map((entry) => entry.id));
    const now = (id: string) => entriesNow.current.find((entry) => entry.id === id);
    const done = await syncGoogleCalendarEntries(googleCalendarToken, items, fetch, (item) => {
      // 내 목록에 없는 공식 일정은 바뀌지 않는다
      if (!mineIds.has(item.id)) return item;
      const entry = now(item.id);
      if (!entry) return null;
      sent.set(item.id, JSON.stringify(entryToExport(entry)));
      return toSyncInput(entry);
    });
    for (const [id, googleEventId] of Object.entries(done.syncedIds)) {
      if (!mineIds.has(id)) continue;
      const entry = now(id);
      // 보내는 사이 지웠으면 구글에 막 생긴 것도 지운다
      if (!entry) await deleteGoogleCalendarEvent(googleCalendarToken, googleEventId);
      // 지우기를 기다리는 것은 번호만 적어 다음에 지우고, 그사이 고친 것은 다시 보낼 것으로 남긴다
      else if (entry.deleted) markEntrySynced(id, googleEventId, "pending_delete");
      else markEntrySynced(id, googleEventId, sent.get(id) === JSON.stringify(entryToExport(entry)) ? "synced" : "pending_upsert");
    }
    for (const id of done.removedIds) {
      removeEntry(id);
    }
    setSyncing(false);
    if (done.authRequired) clearGoogleCalendarToken();
    setResult({ ok: !done.authRequired && done.failed === 0, text: googleSyncMessage(done, justConnected) });
  };

  // 구글에서 막 돌아왔으면 결과를 알리고, 연결됐으면 밀린 일정을 바로 보낸다(내 일정을 다 불러온 뒤 한 번만).
  useEffect(() => {
    if (googleCalendarConnect?.status === "failed") {
      acknowledgeGoogleCalendarConnect();
      setResult({ ok: false, text: googleCalendarConnect.message });
      const event = takeWantedEvent();
      if (event) setWanted({ name: event.title, event });
      return;
    }
    if (googleCalendarConnect?.status !== "connected" || !ready || !googleCalendarToken) return;
    acknowledgeGoogleCalendarConnect();
    const picked = takeWantedEvent();
    // 같은 날짜로 이미 담은 일정이면 내 일정으로 들어가므로, 두 번 들어가지 않게 뺀다
    const extra = picked ? phoneEvents(mine, [picked]).slice(mine.length) : [];
    const items = [...waiting.map(toSyncInput), ...extra.map((event) => ({ id: event.uid, event }))];
    if (items.length > 0) {
      void send(items, true);
    } else {
      setResult({ ok: true, text: "연결했어요. 이제 일정을 담으면 구글 캘린더에도 같이 들어가요." });
    }
  }, [googleCalendarConnect, ready, googleCalendarToken]);

  const copyFeed = async () => {
    if (!feed) return;
    try {
      await navigator.clipboard.writeText(feed);
      notify("구독 주소를 복사했어요");
    } catch {
      setResult({ ok: false, text: `복사하지 못했어요. 이 주소를 길게 눌러 복사해 주세요: ${feed}` });
    }
  };

  const included =
    active.length > 0
      ? `담은 일정 ${active.length}개와 대학생zip이 확인한 장학금·지원금 마감일이에요.`
      : "대학생zip이 확인한 장학금·지원금 마감일이에요. 일정을 담으면 같이 들어가요.";

  const scan = (
    <Step n={1} title="휴대폰 카메라로 찍어요" picture={<PhoneQr />}>
      <p>이 안내가 휴대폰에서 열려요.{active.length > 0 ? " 담은 일정까지 옮기려면 휴대폰에서도 로그인해 주세요." : ""}</p>
    </Step>
  );
  const inApp = place.embedded ? (
    <p className="cs-note">카카오톡 같은 앱 안에서는 안 열려요. 메뉴에서 "다른 브라우저로 열기"를 누르고 다시 해 주세요.</p>
  ) : null;

  const galaxy = (
    <>
      {inApp}
      <ol className="cs-steps">
        {place.app === "galaxy" ? (
          <Step n={1} title="단추를 눌러요">
            <p>{included}</p>
            <button
              type="button"
              className="btn primary cs-go"
              disabled={all.length === 0}
              onClick={() => {
                downloadCalendarFile("galaxy", all);
                setFiled(true);
              }}
            >
              일정 {all.length}개 넣기
            </button>
          </Step>
        ) : (
          scan
        )}
        <Step n={2} now={filed} title={'"열기"를 눌러요'} picture={<OpenFileFrame browser={place.app === "galaxy" && !place.samsungBrowser ? "chrome" : "samsung"} />}>
          <p>
            {place.app !== "galaxy"
              ? "휴대폰에서 \"일정 넣기\"를 누르면 떠요. 크롬은 화면 위에 떠요."
              : `화면 ${place.samsungBrowser ? "아래" : "위"}에 잠깐 떠요.`}
          </p>
        </Step>
        <Step n={3} title={'"저장"을 누르면 끝이에요'} picture={<SamsungSaveFrame />}>
          <p>삼성 캘린더에 바로 들어가요.</p>
        </Step>
      </ol>
      <details className="cs-help">
        <summary>잘 안 되나요?</summary>
        <dl>
          <dt>"열기"가 금방 사라졌어요</dt>
          <dd>"일정 넣기"를 한 번 더 누르면 다시 떠요.</dd>
          <dt>앱을 고르라고 나와요</dt>
          <dd>"캘린더"를 고르고 "한 번만"을 눌러 주세요.</dd>
          <dt>나중에 담거나 고친 일정도 저절로 바뀌면 좋겠어요</dt>
          <dd>
            구글 캘린더를 연결해 두면 돼요.{" "}
            <button type="button" className="cs-link" onClick={() => choose("google")}>
              구글로 하기
            </button>
          </dd>
        </dl>
      </details>
    </>
  );

  const iphone = (
    <>
      {inApp}
      <ol className="cs-steps">
        {place.apple && feed ? (
          <Step n={1} title="단추를 눌러요">
            <p>대학생zip이 확인한 장학금·지원금 일정이에요.</p>
            <a className="btn primary cs-go" href={appleSubscribeLink(feed)}>
              캘린더에 넣기
            </a>
          </Step>
        ) : (
          scan
        )}
        <Step n={2} title={'"구독"을 눌러요'} picture={<AppleSubscribeFrame />}>
          <p>아이폰에 따라 "추가"라고 나와요.</p>
        </Step>
        <Step n={3} title="끝이에요" picture={<MonthFrame />}>
          <p>새 장학금이 올라오면 저절로 들어와요.</p>
        </Step>
      </ol>
      {place.apple && active.length > 0 ? (
        <p className="cs-mine">
          내가 담은 일정 {active.length}개는 따로 넣어요.
          <button type="button" className="btn sm" onClick={() => downloadCalendarFile("other", active.map(entryToExport))}>
            담은 일정 넣기
          </button>
        </p>
      ) : null}
    </>
  );

  const google = googleCalendarToken ? (
    <div className="cs-linked">
      <p>
        <span className="tag ok">연결됨</span>{" "}
        {waiting.length > 0
          ? `아직 구글에 안 보낸 일정이 ${waiting.length}개 있어요.`
          : active.length > 0
            ? `담은 일정 ${active.length}개가 구글 캘린더에도 있어요.`
            : "일정을 담으면 구글 캘린더에도 같이 들어가요."}
      </p>
      <div className="cs-btns">
        {entries.length > 0 ? (
          <button
            type="button"
            className={waiting.length > 0 ? "btn primary" : "btn"}
            disabled={syncing}
            onClick={() => void send((waiting.length > 0 ? waiting : entries.filter((entry) => entry.googleSync !== "off")).map(toSyncInput))}
          >
            {syncing ? "보내는 중…" : waiting.length > 0 ? `${waiting.length}개 보내기` : "다시 맞추기"}
          </button>
        ) : null}
        {official.length > 0 ? (
          <button
            type="button"
            className={entries.length === 0 ? "btn primary" : "btn"}
            disabled={syncing}
            onClick={() => void send(official.map((event) => ({ id: event.uid, event })))}
          >
            확인된 일정 {official.length}개도 넣기
          </button>
        ) : null}
        <button
          type="button"
          className="cs-link"
          disabled={syncing}
          onClick={() => {
            clearGoogleCalendarToken();
            setResult({ ok: true, text: "연결을 끊었어요. 이미 넣은 일정은 구글에 그대로 있어요." });
          }}
        >
          연결 끊기
        </button>
      </div>
    </div>
  ) : (
    <>
      {inApp}
      <ol className="cs-steps">
        <Step n={1} title="단추를 눌러요">
          <p>대학생zip에 로그인한 계정은 바뀌지 않아요.</p>
          {/* 이 이름은 개인정보처리방침과 구글 심사 자료에 그대로 적혀 있다. 바꾸려면 방침도 같이 고친다 */}
          <button type="button" className="btn primary cs-go" disabled={connecting || checking} onClick={() => void handleConnect()}>
            {checking ? "연결을 확인하는 중…" : connecting ? "구글로 이동하는 중…" : "구글 캘린더 권한 연결"}
          </button>
        </Step>
        <Step n={2} title={'계정을 고르고 "허용"을 눌러요'} picture={<GoogleAllowFrame />} />
        <Step n={3} title="끝이에요" picture={<MonthFrame />}>
          <p>담거나 고친 일정이 저절로 맞춰져요.</p>
        </Step>
      </ol>
    </>
  );

  return (
    <section className="cs" id="phone" ref={box} aria-labelledby="cs-title">
      <h3 id="cs-title">휴대폰 캘린더에서도 보기</h3>
      <p className="cs-lead">쓰는 캘린더를 골라 주세요.</p>
      <div className="cs-apps" role="group" aria-label="쓰는 캘린더">
        {APPS.map((item) => (
          <button key={item.id} type="button" className="cs-app" aria-pressed={app === item.id} onClick={() => choose(item.id)}>
            <img src={item.image} alt="" width={56} height={56} />
            <b>{item.name}</b>
            <span>{item.sub}</span>
          </button>
        ))}
      </div>
      <p className={`cs-msg${result ? (result.ok ? " ok" : " err") : ""}`} role="status">
        {result?.text ??
          (wanted && app === "google" && !googleCalendarToken
            ? `구글 캘린더를 연결하면 "${screenText(wanted.name)}"${objectParticle(wanted.name)} 바로 넣어 드려요.`
            : null)}
      </p>
      <p className="sr-only" role="status">
        {filed ? `파일을 받았어요. 화면 ${place.samsungBrowser ? "아래" : "위"}에 뜬 열기를 눌러 주세요.` : ""}
      </p>
      {app === "galaxy" ? galaxy : app === "iphone" ? iphone : app === "google" ? google : null}
      {app === "google" ? (
        <details className="cs-help">
          <summary>갤럭시 캘린더에는 안 보이나요?</summary>
          <p>휴대폰 설정에서 "계정 및 백업"을 열고 이 순서로 눌러요. 보통은 켜져 있어요.</p>
          <ol className="cs-steps">
            <Step n={1} title={'"계정 관리"에서 내 구글 계정'} picture={<AccountListFrame />} />
            <Step n={2} title={'"계정 동기화"'} picture={<AccountSyncFrame />} />
            <Step n={3} title={'"캘린더" 켜기'} picture={<CalendarSwitchFrame />} />
          </ol>
        </details>
      ) : null}
      <details className="cs-help">
        <summary>다른 캘린더 앱을 써요</summary>
        <p>파일은 지금 일정만 한 번 들어가고, 주소로 구독하면 새 공식 일정도 따라 들어와요.</p>
        <div className="cs-btns">
          <button type="button" className="btn sm" disabled={all.length === 0} onClick={() => downloadCalendarFile("other", all)}>
            일정 파일 받기
          </button>
          {feed ? (
            <>
              <button type="button" className="btn sm" onClick={() => void copyFeed()}>
                구독 주소 복사
              </button>
              <ExternalLink href={googleSubscribeLink(feed)} className="btn sm" label="컴퓨터 구글 캘린더에서 구독 (새 탭)">
                컴퓨터 구글 캘린더에서 구독
              </ExternalLink>
            </>
          ) : null}
        </div>
      </details>
    </section>
  );
}
