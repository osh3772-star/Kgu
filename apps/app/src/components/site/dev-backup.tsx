import type { BackupDay } from "@kgu/shared";
import { useState } from "react";

import type { Notice } from "@/components/site/admin-parts";
import { Dialog } from "@/components/site/dialog";
import type { DevApi } from "@/lib/dev-api";
import { backupLine, moment } from "@/lib/dev-status";
import { adminFailureMessage, type AdminResult } from "@/lib/live-data";
import { saveBlob } from "@/lib/save-blob";

/** 매일 백업: 언제 것이 있는지, 파일로 받기, 되살리기 */
export function DevBackup({
  api,
  backups,
  onChanged,
  onNotice,
}: {
  readonly api: DevApi;
  /** 아직 모르면 null */
  readonly backups: readonly BackupDay[] | null;
  readonly onChanged: (backups: BackupDay[]) => void;
  readonly onNotice: (notice: Notice) => void;
}) {
  const [busy, setBusy] = useState<"make" | "file" | "restore" | null>(null);
  const [chosen, setChosen] = useState<BackupDay | null>(null);
  const [userId, setUserId] = useState("");

  async function run<T>(kind: NonNullable<typeof busy>, job: Promise<AdminResult<T>>, done: (value: T) => void): Promise<void> {
    setBusy(kind);
    const result = await job;
    setBusy(null);
    if (result.ok) done(result.value);
    else onNotice({ tone: "err", text: adminFailureMessage(result.reason, result.message) });
  }

  const make = () =>
    run("make", api.makeBackup(), (list) => {
      onChanged(list);
      onNotice({ tone: "ok", text: "백업했어요." });
    });

  const restore = (backup: BackupDay) =>
    run("restore", api.restoreBackup(backup.day, userId.trim() || null), ({ restored }) => {
      setChosen(null);
      onNotice({ tone: "ok", text: restored > 0 ? `학생 ${restored}명의 정보를 되살렸어요.` : "되살릴 것이 없었어요. 사라진 학생 정보가 없어요." });
    });

  return (
    <section className="card" aria-labelledby="backup-title">
      <div className="admin-card-head">
        <h2 id="backup-title">백업</h2>
        <button type="button" className="btn sm" disabled={busy !== null} onClick={() => void make()}>
          {busy === "make" ? "백업하는 중…" : "지금 백업하기"}
        </button>
      </div>
      <p className="card-sub">매일 새벽 4시에 학생 정보와 공고를 복사해 14일 동안 둬요. 서류함 파일은 넣지 않아요.</p>
      {backups && backups.length > 0 ? (
        <ul className="admin-simple-list">
          {backups.map((backup) => (
            <li key={backup.day}>
              <b>{moment(backup.at)}</b>
              <span className="meta small">{backupLine(backup)}</span>
              <button
                type="button"
                className="btn sm"
                disabled={busy !== null}
                onClick={() =>
                  void run("file", api.backupFile(backup.day), (file) =>
                    saveBlob(new Blob([JSON.stringify(file)], { type: "application/json" }), `대학생zip-백업-${backup.day}.json`),
                  )
                }
              >
                내려받기
              </button>
              <button
                type="button"
                className="btn sm"
                disabled={busy !== null}
                onClick={() => {
                  setUserId("");
                  setChosen(backup);
                }}
              >
                되살리기
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="meta">{backups ? "아직 백업이 없어요." : "백업 상태를 확인하지 못했어요."}</p>
      )}

      <Dialog open={chosen !== null} title={chosen ? `${moment(chosen.at)} 백업에서 되살릴까요?` : ""} onClose={() => setChosen(null)}>
        <p>
          {userId.trim()
            ? "이 학생의 지금 정보를 그때 것으로 바꿔요. 다른 학생은 그대로예요."
            : "사라진 학생 정보만 다시 넣어요. 지금 있는 정보는 바꾸지 않고, 탈퇴한 사람의 것은 되살리지 않아요."}
        </p>
        <label className="field" style={{ marginTop: 12 }}>
          <span>한 학생만 되돌릴 때: 학생 번호</span>
          <input value={userId} onChange={(event) => setUserId(event.target.value)} autoComplete="off" />
          <span className="meta small">Supabase의 Authentication에 나오는 User UID예요. 비워 두면 사라진 학생만 되살려요.</span>
        </label>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => setChosen(null)}>
            취소
          </button>
          <button type="button" className="btn primary" disabled={busy !== null} onClick={() => chosen && void restore(chosen)}>
            {busy === "restore" ? "되살리는 중…" : "되살리기"}
          </button>
        </div>
      </Dialog>
    </section>
  );
}
