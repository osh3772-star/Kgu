import type { OwnerOverview, SourceKind } from "@kgu/shared";
import { useState, type FormEvent } from "react";

import type { Notice } from "@/components/site/admin-parts";
import { Dropdown } from "@/components/site/dropdown";
import { formatKstShort } from "@/lib/admin-api";
import type { DevApi } from "@/lib/dev-api";
import { adminFailureMessage, type AdminResult } from "@/lib/live-data";

const SOURCE_KINDS: readonly { readonly value: SourceKind; readonly label: string }[] = [
  { value: "notice_board", label: "공지 게시판" },
  { value: "public_data", label: "공공데이터" },
  { value: "tax_authority", label: "국세청" },
  { value: "instagram", label: "인스타그램 (아직 수집 안 함)" },
];

const AUDIT_LABELS = { draft: "초안", verified: "공개", hidden: "숨김" } as const;

/** 계정·출처: 장학팀 계정, 공지를 자동으로 읽어 올 출처, 최근 변경 기록 */
export function DevManage({
  api,
  overview,
  onNotice,
  onChanged,
}: {
  readonly api: DevApi;
  readonly overview: OwnerOverview;
  readonly onNotice: (notice: Notice) => void;
  readonly onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [label, setLabel] = useState("경기대 장학팀");
  const [name, setName] = useState("");
  const [listUrl, setListUrl] = useState("");
  const [kind, setKind] = useState<SourceKind>("notice_board");

  const run = async (request: () => Promise<AdminResult<unknown>>, done: string): Promise<boolean> => {
    setBusy(true);
    const result = await request();
    if (result.ok) await onChanged();
    setBusy(false);
    onNotice(result.ok ? { tone: "ok", text: done } : { tone: "err", text: adminFailureMessage(result.reason, result.message) });
    return result.ok;
  };

  const addStaff = async (event: FormEvent) => {
    event.preventDefault();
    if (await run(() => api.addStaff(email, label), `${label.trim() || "장학팀"} 계정을 추가했어요.`)) setEmail("");
  };

  const addSource = async (event: FormEvent) => {
    event.preventDefault();
    const instagram = kind === "instagram";
    const input = {
      school: "경기대학교",
      name: name.trim(),
      kind,
      listUrl: instagram ? null : listUrl.trim(),
      crawlEnabled: !instagram,
    };
    if (await run(() => api.addSource(input), `"${input.name}" 출처를 추가했어요.`)) {
      setName("");
      setListUrl("");
    }
  };

  const nameOf = (userId: string | null) => overview.admins.find((admin) => admin.userId === userId)?.label ?? null;

  return (
    <section className="seg-panel admin-list" role="tabpanel" aria-label="계정과 출처">
      <div className="card">
        <h2>관리자 계정</h2>
        <p className="card-sub">
          장학팀 담당자가 먼저 구글이나 카카오로 한 번 로그인한 뒤, 그 이메일을 여기에 넣으면 공고 관리 화면을 쓸 수 있어요. 개발자 계정은
          여기서 만들 수 없고 데이터베이스에서만 정해요.
        </p>
        <form onSubmit={(event) => void addStaff(event)} className="admin-inline-form">
          <label className="field" htmlFor="staff-email">
            <span>담당자 이메일</span>
            <input
              id="staff-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="scholar@kyonggi.ac.kr"
            />
          </label>
          <label className="field" htmlFor="staff-label">
            <span>표시 이름</span>
            <input id="staff-label" type="text" maxLength={80} value={label} onChange={(event) => setLabel(event.target.value)} />
          </label>
          <button type="submit" className="btn sm primary" disabled={busy}>
            장학팀으로 추가
          </button>
        </form>
        <ul className="admin-simple-list">
          {overview.admins.map((admin) => (
            <li key={admin.userId}>
              <div>
                <span className={`tag ${admin.role === "owner" ? "ok" : "warn"}`}>{admin.role === "owner" ? "개발자" : "장학팀"}</span>{" "}
                <b>{admin.label ?? "이름 없음"}</b>
                <span className="meta small"> · ID {admin.userId.slice(0, 8)}…</span>
              </div>
              {admin.role === "staff" ? (
                <button
                  type="button"
                  className="btn sm danger"
                  disabled={busy}
                  onClick={() => void run(() => api.removeStaff(admin.userId), "장학팀 권한을 회수했어요.")}
                >
                  권한 회수
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h2>공지 수집 출처</h2>
        <p className="card-sub">
          매일 아침 7시에 장학 관련 글을 읽어 초안으로 만들어요. 공개는 사람이 확인한 뒤에만 돼요. 경기대 사이트는 자동 수집을 막아 두어서
          넣을 수 없어요.
        </p>
        <form onSubmit={(event) => void addSource(event)} className="admin-inline-form">
          <label className="field" htmlFor="src-name">
            <span>출처 이름</span>
            <input
              id="src-name"
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="예: 한국장학재단 공지"
            />
          </label>
          <label className="field" htmlFor="src-kind">
            <span>종류</span>
            <Dropdown id="src-kind" value={kind} onChange={(value) => setKind(value as SourceKind)} options={SOURCE_KINDS} />
          </label>
          {kind !== "instagram" ? (
            <label className="field" htmlFor="src-url">
              <span>글 목록 주소</span>
              <input
                id="src-url"
                type="url"
                required
                value={listUrl}
                onChange={(event) => setListUrl(event.target.value)}
                placeholder="https://www.kosaf.go.kr/ko/notice.do"
              />
            </label>
          ) : null}
          <button type="submit" className="btn sm primary" disabled={busy}>
            출처 추가
          </button>
        </form>
        {overview.sources.length === 0 ? <p className="meta">등록한 출처가 없어요.</p> : null}
        <ul className="admin-simple-list">
          {overview.sources.map((source) => (
            <li key={source.id}>
              <div>
                <span className={`tag ${source.crawlEnabled ? "ok" : "gray"}`}>{source.crawlEnabled ? "켜짐" : "꺼짐"}</span>{" "}
                <b>{source.name}</b>{" "}
                <span className="meta small">({SOURCE_KINDS.find((item) => item.value === source.kind)?.label})</span>
                <div className="meta small" style={{ overflowWrap: "anywhere" }}>
                  {source.listUrl ?? "주소 없음"} · 마지막으로 읽은 때: {formatKstShort(source.lastCheckedAt)}
                </div>
              </div>
              <div className="row">
                <button
                  type="button"
                  className="btn sm"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => api.updateSource(source.id, { crawlEnabled: !source.crawlEnabled }),
                      `"${source.name}" 수집을 ${source.crawlEnabled ? "껐어요" : "켰어요"}.`,
                    )
                  }
                >
                  {source.crawlEnabled ? "끄기" : "켜기"}
                </button>
                <button
                  type="button"
                  className="btn sm danger"
                  disabled={busy}
                  onClick={() => void run(() => api.removeSource(source.id), `"${source.name}" 출처를 지웠어요.`)}
                >
                  삭제
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h2>장학금 일정 변경 기록</h2>
        {overview.recentAudit.length === 0 ? <p className="meta">아직 기록이 없어요.</p> : null}
        <ul className="admin-simple-list">
          {overview.recentAudit.map((entry) => {
            const who = nameOf(entry.updatedBy ?? entry.verifiedBy);
            return (
              <li key={entry.id}>
                <div>
                  <span className="tag gray">{AUDIT_LABELS[entry.status]}</span> <b>{entry.title}</b>
                </div>
                <span className="meta small">
                  {formatKstShort(entry.updatedAt ?? entry.verifiedAt)}
                  {who ? ` · ${who}` : ""}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
