import type { BackupDay, FeedStatus, OwnerOverview } from "@kgu/shared";
import { useCallback, useEffect, useMemo, useState } from "react";

import { AdminNotice, type Notice } from "@/components/site/admin-parts";
import { DevBackup } from "@/components/site/dev-backup";
import { DevChat } from "@/components/site/dev-chat";
import { DevInquiries } from "@/components/site/dev-inquiries";
import { DevManage } from "@/components/site/dev-manage";
import { DevSystem, type Working } from "@/components/site/dev-system";
import { InterestCard, PeopleCard, VisitorsCard, type VisitsState } from "@/components/site/dev-visits";
import { NavLink } from "@/components/site/nav-link";
import { createDevApi } from "@/lib/dev-api";
import { buildDevTodos, crawlSummaryText, type DevTodo } from "@/lib/dev-status";
import { adminFailureMessage, type AdminResult } from "@/lib/live-data";
import { readAccessToken } from "@/lib/supabase";

type DevTab = "home" | "chat" | "system" | "inquiries" | "manage";

function TodoCard({
  todos,
  state,
  onReload,
  onGo,
}: {
  readonly todos: readonly DevTodo[];
  /** unknown: 불러오지 못해 괜찮은지 알 수 없다 */
  readonly state: "loading" | "ready" | "unknown";
  readonly onReload: () => void;
  readonly onGo: (tab: "inquiries" | "chat") => void;
}) {
  const quiet = { loading: "확인하는 중이에요", ready: "확인할 것이 없어요", unknown: "상태를 확인하지 못했어요" }[state];
  return (
    <section className="card dv-todos" aria-labelledby="todo-title">
      <div className="admin-card-head">
        <h2 id="todo-title">{todos.length > 0 ? `확인할 것 ${todos.length}가지` : quiet}</h2>
        <button type="button" className="btn sm" disabled={state === "loading"} onClick={onReload}>
          새로고침
        </button>
      </div>
      {todos.length > 0 ? (
        <ul className="admin-simple-list">
          {todos.map((todo) => (
            <li key={todo.id}>
              <span className={`tag ${todo.tone}`}>{todo.tone === "no" ? "멈춤" : "확인"}</span>
              <b>{todo.title}</b>
              <span className="meta small">{todo.detail}</span>
              {todo.go === "inquiries" || todo.go === "chat" ? (
                <button type="button" className="btn sm" onClick={() => onGo(todo.go === "chat" ? "chat" : "inquiries")}>
                  {todo.go === "chat" ? "챗봇" : "문의함"}
                </button>
              ) : todo.go === "admin" ? (
                <NavLink href="/admin" className="btn sm">
                  공고 관리
                </NavLink>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** 개발자(owner) 전용 대시보드. 확인할 것과 방문 통계를 먼저 보여 주고, 나머지는 탭으로 나눈다. */
export function DevConsole() {
  const api = useMemo(() => createDevApi(process.env.EXPO_PUBLIC_API_URL?.trim(), readAccessToken), []);
  const [tab, setTab] = useState<DevTab>("home");
  const [overview, setOverview] = useState<OwnerOverview | null>(null);
  const [feeds, setFeeds] = useState<FeedStatus[] | null>(null);
  const [backups, setBackups] = useState<BackupDay[] | null>(null);
  const [visits, setVisits] = useState<VisitsState>({ kind: "loading" });
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [working, setWorking] = useState<Working>(null);

  const fail = useCallback((result: Extract<AdminResult<unknown>, { ok: false }>) => {
    setNotice({ tone: "err", text: adminFailureMessage(result.reason, result.message) });
  }, []);

  const loadOverview = useCallback(async () => {
    const result = await api.overview();
    if (result.ok) setOverview(result.value);
    else fail(result);
  }, [api, fail]);

  // 바깥 자료와 구글 통계는 몇 초 걸릴 수 있어 현황과 따로 불러온다
  const loadFeeds = useCallback(async () => {
    const result = await api.feeds();
    if (result.ok) setFeeds(result.value);
    else fail(result);
  }, [api, fail]);

  const loadVisits = useCallback(async () => {
    const result = await api.visits();
    if (!result.ok) setVisits({ kind: "failed", message: adminFailureMessage(result.reason, result.message) });
    else setVisits(result.value ? { kind: "ok", stats: result.value } : { kind: "off" });
  }, [api]);

  const loadBackups = useCallback(async () => {
    const result = await api.backups();
    if (result.ok) setBackups(result.value);
    else fail(result);
  }, [api, fail]);

  const reload = useCallback(async () => {
    setLoading(true);
    void loadVisits();
    await Promise.all([loadOverview(), loadFeeds(), loadBackups()]);
    setLoading(false);
  }, [loadBackups, loadFeeds, loadOverview, loadVisits]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const refreshYouth = async () => {
    setWorking({ id: "youth", text: "받는 중… 1분쯤 걸려요" });
    const result = await api.refreshYouth((page) => setWorking({ id: "youth", text: `${page}쪽부터 받는 중…` }));
    setWorking(null);
    if (!result.ok) return fail(result);
    setNotice({ tone: "ok", text: `청년정책 ${result.value}건을 새로 받았어요.` });
    await loadFeeds();
  };

  const crawlNow = async () => {
    setWorking({ id: "notices", text: "읽는 중… 몇 분 걸릴 수 있어요" });
    const result = await api.crawlNow();
    setWorking(null);
    if (!result.ok) return fail(result);
    const { checked, failed } = result.value;
    setNotice({ tone: checked > 0 && failed === 0 ? "ok" : "err", text: crawlSummaryText(result.value) });
    await reload();
  };

  const stats = visits.kind === "ok" && visits.stats.month.people > 0 ? visits.stats : null;
  const tabs: readonly { readonly key: DevTab; readonly label: string; readonly badge?: number | null }[] = [
    { key: "home", label: "대시보드" },
    { key: "chat", label: "챗봇", badge: overview?.newChatFlags },
    { key: "system", label: "시스템" },
    { key: "inquiries", label: "문의함", badge: overview?.newInquiries },
    { key: "manage", label: "계정·출처" },
  ];

  return (
    <div className="admin-wrap">
      <AdminNotice notice={notice} onClose={() => setNotice(null)} />

      <div className="seg dv-tabs" role="tablist" aria-label="개발자 메뉴">
        {tabs.map(({ key, label, badge }) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
            {label}
            {badge ? <span className="badge">{badge}</span> : null}
          </button>
        ))}
      </div>

      {tab === "home" ? (
        <section className="seg-panel dv-home" role="tabpanel" aria-label="대시보드">
          <div>
            <VisitorsCard state={visits} onRetry={() => void loadVisits()} />
            {stats ? <InterestCard stats={stats} /> : null}
          </div>
          <div>
            <TodoCard
              todos={buildDevTodos(overview, feeds, Date.now(), backups)}
              state={loading ? "loading" : overview && feeds && backups ? "ready" : "unknown"}
              onReload={() => void reload()}
              onGo={setTab}
            />
            {stats ? <PeopleCard stats={stats} /> : null}
          </div>
        </section>
      ) : null}

      {tab === "chat" ? <DevChat api={api} onNotice={setNotice} onChanged={() => void loadOverview()} /> : null}

      {tab === "system" ? (
        <DevSystem
          overview={overview}
          feeds={feeds}
          working={working}
          onRefreshYouth={() => void refreshYouth()}
          onCrawl={() => void crawlNow()}
          onManage={() => setTab("manage")}
        >
          <DevBackup api={api} backups={backups} onChanged={setBackups} onNotice={setNotice} />
        </DevSystem>
      ) : null}

      {tab === "inquiries" ? <DevInquiries api={api} onNotice={setNotice} onChanged={() => void loadOverview()} /> : null}

      {tab === "manage" ? (
        overview ? (
          <DevManage api={api} overview={overview} onNotice={setNotice} onChanged={reload} />
        ) : (
          <p className="meta" aria-live="polite">
            {loading ? "불러오는 중이에요…" : "불러오지 못했어요. 대시보드에서 새로고침해 주세요."}
          </p>
        )
      ) : null}
    </div>
  );
}
