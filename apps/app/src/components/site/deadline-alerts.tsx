import { reminderMessage } from "@kgu/shared";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { NavLink } from "@/components/site/nav-link";
import { OpenOutside, useEmbeddedBrowser } from "@/components/site/open-outside";
import { fetchPushKey, pushPlace, type PushPlace, type TurnOnResult } from "@/lib/deadline-push";
import { todayKst } from "@/lib/month-grid";
import { buildReminders } from "@/lib/reminders";
import { monthDay } from "@/lib/visit-labels";
import { useAppStore } from "@/state/app-store";
import { turnOffAlerts, turnOnAlerts, useDeadlineAlerts } from "@/state/deadline-alerts";
import { useManager } from "@/state/manager-store";

const FAILED: Readonly<Record<Exclude<TurnOnResult, "on">, string>> = {
  blocked: "브라우저가 알림을 막고 있어요. 주소창 왼쪽의 단추를 눌러 알림을 허용한 뒤 다시 켜 주세요.",
  dismissed: "허용을 눌러야 알림을 켤 수 있어요. 다시 눌러 주세요.",
  full: "알림은 기기 5대까지 켤 수 있어요. 안 쓰는 기기에서 먼저 꺼 주세요.",
  failed: "알림을 켜지 못했어요. 잠시 뒤 다시 눌러 주세요.",
};

/** 마감 알림 켜기. 서버가 알림을 보낼 준비가 안 됐으면 칸을 아예 보여 주지 않는다 */
export function DeadlineAlerts() {
  const { ready, signedIn, state, catalog } = useManager();
  const { scheduleSource } = useAppStore();
  const alerts = useDeadlineAlerts();
  const [key, setKey] = useState<string | null | undefined>(undefined);
  // 정적 HTML과 첫 그림이 같아야 해서 화면이 뜬 뒤에 알아본다
  const [place, setPlace] = useState<PushPlace | null>(null);
  const embedded = useEmbeddedBrowser();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const box = useRef<HTMLElement>(null);

  useEffect(() => {
    setPlace(pushPlace());
    // "내 대학생활"의 할 일에서 "알림 받기"를 눌러 왔으면 이 칸부터 보여 준다
    if (window.location.hash === "#alerts") box.current?.scrollIntoView({ block: "center" });
    const api = process.env.EXPO_PUBLIC_API_URL?.trim();
    if (api) void fetchPushKey(api).then(setKey);
    else setKey(null);
  }, []);

  if (key === null) return null;

  const on = alerts?.here === true;
  const next = alerts?.items?.[0];
  const run = async (job: () => Promise<string>): Promise<void> => {
    setBusy(true);
    setProblem("");
    setProblem(await job());
    setPlace(pushPlace());
    setBusy(false);
  };
  const turnOn = () =>
    run(async () => {
      const result = await turnOnAlerts(key ?? "", buildReminders(state, catalog, Date.now()));
      return result === "on" ? "" : FAILED[result];
    });
  const preview = async (): Promise<void> => {
    const today = todayKst(Date.now());
    const items = next ? [{ ...next, day: today }] : [{ day: today, end: today, title: "국가장학금 신청", event: false }];
    const { title, body, url } = reminderMessage(items, today);
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(title, { body, icon: "/icon-192.png", tag: "preview", lang: "ko", data: { url } });
  };

  let action: ReactNode;
  if (!ready || place === null || key === undefined || (signedIn && !alerts)) {
    action = (
      <button type="button" className="btn primary" disabled>
        알림 켜기
      </button>
    );
  } else if (on) {
    action = (
      <>
        <p>
          <span className="tag ok">켜짐</span>{" "}
          {next
            ? `다음 알림은 ${monthDay(next.day)} 아침이에요 · ${next.title}`
            : "지금은 알릴 것이 없어요. 준비함이나 캘린더에 담으면 알려 드려요."}
        </p>
        <div className="cs-btns">
          <button type="button" className="btn" onClick={() => void preview()}>
            알림 미리 보기
          </button>
          <button type="button" className="cs-link" disabled={busy} onClick={() => void run(async () => (await turnOffAlerts(), ""))}>
            이 기기에서 끄기
          </button>
        </div>
      </>
    );
  } else if (embedded) {
    action = <OpenOutside>카카오톡 같은 앱 안에서는 알림을 켤 수 없어요.</OpenOutside>;
  } else if (place === "install") {
    action = <p className="cs-note">아이폰은 홈 화면에 추가한 뒤 켤 수 있어요. 사파리의 공유 단추에서 "홈 화면에 추가"를 누르고, 새로 생긴 아이콘으로 열어 주세요.</p>;
  } else if (place === "none") {
    action = <p className="cs-note">이 브라우저는 알림을 받지 못해요. 크롬이나 삼성 인터넷으로 열어 주세요.</p>;
  } else if (!signedIn) {
    action = (
      <NavLink href="/login" className="btn primary">
        로그인하고 켜기
      </NavLink>
    );
  } else {
    action = (
      <button type="button" className="btn primary" disabled={busy || scheduleSource === "loading"} onClick={() => void turnOn()}>
        {busy ? "켜는 중…" : "알림 켜기"}
      </button>
    );
  }

  return (
    <section className="cs" id="alerts" aria-labelledby="alerts-title" ref={box}>
      <h3 id="alerts-title">마감 알림 받기</h3>
      <p className="cs-lead">마감 7일·3일·1일 전 아침 9시에 이 기기로 알려 드려요. 이미 신청한 것은 알리지 않아요.</p>
      <div className="cs-alert">{action}</div>
      <p className={`cs-msg${problem || place === "blocked" ? " err" : ""}`} role="status">
        {problem || (place === "blocked" && !on ? FAILED.blocked : "")}
      </p>
    </section>
  );
}
