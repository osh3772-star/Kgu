import { useEffect, useRef, useState, type FormEvent } from "react";

import { CertNameInput } from "@/components/site/cert-name-input";
import { Dialog } from "@/components/site/dialog";
import { Dropdown } from "@/components/site/dropdown";
import { CERTIFICATE_SOURCE_URL, findCertificate } from "@/lib/certificates";
import { DOC_SUGGESTIONS, formatSize, type VaultFileMeta } from "@/lib/manager-engine";
import { MAX_FILE_BYTES } from "@/lib/vault-db";
import { ExternalLink, NavLink } from "@/components/site/nav-link";
import { useManager } from "@/state/manager-store";

const STALE_DAYS = 90;

function extension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toUpperCase().slice(0, 5) : "파일";
}

function daysSince(date: string, nowMs: number): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const at = Date.parse(`${date}T00:00:00+09:00`);
  return Number.isNaN(at) ? null : Math.floor((nowMs - at) / 86_400_000);
}

function todayKst(): string {
  return new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
}

function CertBadge({ name }: { readonly name: string }) {
  const hit = findCertificate(name);
  if (!name.trim()) return null;
  return hit ? (
    <span className="tag ok">
      미래잡끼 {hit.grade}등급 · {hit.amount / 10_000}만원{hit.needsCheck ? " (원문 확인)" : ""}
    </span>
  ) : (
    <span className="tag gray">미래잡끼 목록표에 없는 이름</span>
  );
}

function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const BLOCKED_PREVIEW_MIMES = new Set(["image/svg+xml", "text/html", "application/xhtml+xml"]);
const MAX_TEXT_PREVIEW_CHARS = 50_000;

function PreviewDialog({ file, onClose }: { readonly file: VaultFileMeta | null; readonly onClose: () => void }) {
  const { readFile } = useManager();
  const [url, setUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const normalizedType = (file?.type ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  const isBlocked = BLOCKED_PREVIEW_MIMES.has(normalizedType);
  const isText = normalizedType === "text/plain";
  const isImage = !isBlocked && normalizedType.startsWith("image/");
  const isPdf = normalizedType === "application/pdf";

  useEffect(() => {
    if (!file || isBlocked) {
      setUrl(null);
      setTextContent(null);
      setLoading(false);
      return undefined;
    }
    let created: string | null = null;
    let cancelled = false;
    setLoading(true);
    void readFile(file.id).then(async (blob) => {
      if (cancelled) return;
      if (!blob) {
        setLoading(false);
        return;
      }
      if (isText) {
        const raw = await blob.text();
        if (!cancelled) {
          setTextContent(raw.length > MAX_TEXT_PREVIEW_CHARS ? `${raw.slice(0, MAX_TEXT_PREVIEW_CHARS)}\n\n…(내용이 길어 일부만 보여 드려요)` : raw);
          setLoading(false);
        }
        return;
      }
      created = URL.createObjectURL(blob);
      setUrl(created);
      setLoading(false);
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
      setUrl(null);
      setTextContent(null);
      setLoading(false);
    };
  }, [file, isBlocked, isText, readFile]);

  return (
    <Dialog open={file !== null} title={file?.name ?? "미리보기"} onClose={onClose} wide>
      <div className="preview">
        {isBlocked ? (
          <p className="empty">보안을 위해 이 형식은 미리보기를 지원하지 않아요. 내려받아서 확인해 주세요.</p>
        ) : loading ? (
          <p className="meta">불러오는 중이에요…</p>
        ) : isText && textContent !== null ? (
          <pre className="preview-text">{textContent}</pre>
        ) : !url ? (
          <p className="empty">파일을 불러오지 못했어요. 다시 시도하거나 내려받아 주세요.</p>
        ) : isImage ? (
          <img src={url} alt={`${file?.name ?? ""} 미리보기`} />
        ) : isPdf ? (
          <iframe src={url} title={`${file?.name ?? ""} 미리보기`} />
        ) : (
          <p className="empty">이 형식은 미리 볼 수 없어요. 내려받아서 열어 주세요.</p>
        )}
      </div>
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onClose}>
          닫기
        </button>
      </div>
    </Dialog>
  );
}

const CUSTOM_DOC_TYPE = "__custom";

/** 서류 종류 고르기. 카테고리와 같은 드롭다운을 쓰고, 목록에 없는 서류는 "직접 입력"으로 적는다. */
function DocTypeField({
  cat,
  value,
  onChange,
}: {
  readonly cat: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  const [typing, setTyping] = useState(false);
  const names = DOC_SUGGESTIONS[cat] ?? [];
  const custom = typing || (value !== "" && !names.includes(value));

  return (
    <div className="field">
      <label className="field">
        <span>서류 종류</span>
        <Dropdown
          value={custom ? CUSTOM_DOC_TYPE : value}
          onChange={(next) => {
            setTyping(next === CUSTOM_DOC_TYPE);
            onChange(next === CUSTOM_DOC_TYPE ? "" : next);
          }}
          options={[
            { value: "", label: "선택 안 함" },
            ...names.map((name) => ({ value: name, label: name })),
            { value: CUSTOM_DOC_TYPE, label: "직접 입력" },
          ]}
        />
      </label>
      {custom ? (
        <input
          type="text"
          aria-label="서류 종류 직접 입력"
          placeholder="예: 수상 증명서"
          autoFocus={typing}
          value={value}
          onChange={(event) => {
            setTyping(true);
            onChange(event.target.value);
          }}
        />
      ) : null}
    </div>
  );
}

function EditDialog({ file, onClose }: { readonly file: VaultFileMeta | null; readonly onClose: () => void }) {
  const { state, updateFile, notify } = useManager();
  const [cat, setCat] = useState(file?.cat ?? "etc");
  const [docType, setDocType] = useState(file?.docType ?? "");
  const [issued, setIssued] = useState(file?.issued ?? "");
  const [certName, setCertName] = useState(file?.certName ?? "");

  useEffect(() => {
    setCat(file?.cat ?? "etc");
    setDocType(file?.docType ?? "");
    setIssued(file?.issued ?? "");
    setCertName(file?.certName ?? "");
  }, [file]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) return;
    const saved = await updateFile({
      ...file,
      cat,
      docType: docType.trim(),
      issued,
      certName: cat === "cert" ? certName.trim() : "",
    });
    if (saved) {
      notify("파일 정보를 바꿨어요");
      onClose();
    }
  };

  return (
    <Dialog open={file !== null} title="파일 정보 고치기" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="meta" style={{ marginBottom: 14 }}>
          {file?.name}
        </p>
        <div className="grid">
          <label className="field">
            <span>카테고리</span>
            <Dropdown
              value={cat}
              onChange={setCat}
              options={state.cats.map((item) => ({ value: item.id, label: item.name }))}
            />
          </label>
          <DocTypeField key={`${file?.id ?? ""}-${cat}`} cat={cat} value={docType} onChange={setDocType} />
          <label className="field">
            <span>발급일</span>
            <input type="date" value={issued} max={todayKst()} onChange={(event) => setIssued(event.target.value)} />
          </label>
          {cat === "cert" ? (
            <label className="field">
              <span>자격증 이름</span>
              <CertNameInput value={certName} onChange={setCertName} first={state.profile.certs} />
            </label>
          ) : null}
        </div>
        {cat === "cert" ? (
          <div className="row" style={{ marginTop: 10 }}>
            <CertBadge name={certName} />
          </div>
        ) : null}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button type="submit" className="btn primary">
            저장
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** 지우기 전에 한 번 묻는 창. 브라우저 기본 확인창 대신 쓴다 */
function RemoveDialog({
  file,
  onClose,
  onRemove,
}: {
  readonly file: VaultFileMeta | null;
  readonly onClose: () => void;
  readonly onRemove: (file: VaultFileMeta) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={file !== null} title="이 서류를 지울까요?" onClose={onClose}>
      <p style={{ overflowWrap: "anywhere" }}>{file?.name}</p>
      <p className="meta" style={{ marginTop: 6 }}>
        지우면 되돌릴 수 없어요.
      </p>
      <div className="modal-actions">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>
          취소
        </button>
        <button
          type="button"
          className="btn danger"
          disabled={busy}
          onClick={async () => {
            if (!file) return;
            setBusy(true);
            await onRemove(file).finally(() => setBusy(false));
            onClose();
          }}
        >
          {busy ? "지우는 중…" : "지우기"}
        </button>
      </div>
    </Dialog>
  );
}

export function VaultView() {
  const {
    ready,
    state,
    vaultFiles: files,
    storage,
    addCategory,
    addFiles,
    removeFile,
    readFile,
    downloadBackup,
    restoreBackup,
    hasUserData,
    notify,
  } = useManager();
  const [active, setActive] = useState<string>("all");
  const [uploadCat, setUploadCat] = useState("essay");
  const [docType, setDocType] = useState("");
  const [issued, setIssued] = useState("");
  const [certName, setCertName] = useState("");
  const [over, setOver] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [preview, setPreview] = useState<VaultFileMeta | null>(null);
  const [editing, setEditing] = useState<VaultFileMeta | null>(null);
  const [removing, setRemoving] = useState<VaultFileMeta | null>(null);
  const [restoring, setRestoring] = useState<File | null>(null);
  const [maskConfirmed, setMaskConfirmed] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const backupInput = useRef<HTMLInputElement>(null);

  const restore = async (file: File): Promise<void> => {
    setRestoring(null);
    const result = await restoreBackup(file);
    notify(
      result === null
        ? "대학생zip 백업 파일이 아니에요"
        : result.failed > 0
          ? `백업을 불러왔어요. 서류 ${result.failed}개는 되살리지 못했어요`
          : "백업을 불러왔어요",
    );
  };

  const sensitiveUpload = uploadCat === "income" || uploadCat === "bank";
  const uploadBlocked = sensitiveUpload && !maskConfirmed;

  useEffect(() => {
    setMaskConfirmed(false);
  }, [uploadCat]);

  const catName = (id: string): string => state.cats.find((cat) => cat.id === id)?.name ?? "기타";
  const shown = active === "all" ? files : files.filter((file) => file.cat === active);
  const nowMs = Date.now();

  const upload = async (picked: readonly File[]) => {
    if (picked.length === 0) return;
    const added = await addFiles(picked, {
      cat: uploadCat,
      docType: docType.trim(),
      issued,
      certName: uploadCat === "cert" ? certName.trim() : "",
    });
    if (added.length > 0) {
      notify(`${catName(uploadCat)}에 ${added.length}개를 넣었어요`);
      setActive(uploadCat);
    }
  };

  return (
    <>
      {ready && storage === "memory" ? (
        <p className="warnbar" role="status">
          이 브라우저에서는 파일을 오래 저장할 수 없어요(사생활 보호 모드 등). 탭을 닫으면 사라지니 백업을 내려받아 두세요.
        </p>
      ) : null}

      <div className="vault">
        <aside aria-label="카테고리">
          <ul className="cats">
            <li>
              <button type="button" className="cat" aria-pressed={active === "all"} onClick={() => setActive("all")}>
                전체 <small>{files.length}</small>
              </button>
            </li>
            {state.cats.map((cat) => (
              <li key={cat.id}>
                <button
                  type="button"
                  className="cat"
                  aria-pressed={active === cat.id}
                  onClick={() => {
                    setActive(cat.id);
                    setUploadCat(cat.id);
                    setDocType("");
                  }}
                >
                  {cat.name} <small>{files.filter((file) => file.cat === cat.id).length}</small>
                </button>
              </li>
            ))}
          </ul>
          <form
            className="row"
            style={{ marginTop: 10, flexWrap: "nowrap" }}
            onSubmit={(event) => {
              event.preventDefault();
              const id = addCategory(newCat);
              if (id) {
                setActive(id);
                setUploadCat(id);
                setNewCat("");
              }
            }}
          >
            <label className="sr-only" htmlFor="new-cat">
              새 카테고리 이름
            </label>
            <input
              id="new-cat"
              type="text"
              placeholder="카테고리 추가"
              value={newCat}
              onChange={(event) => setNewCat(event.target.value)}
            />
            <button type="submit" className="btn sm">
              추가
            </button>
          </form>
        </aside>

        <div>
          <section className="card" aria-labelledby="upload-title">
            <h2 id="upload-title">서류 올리기</h2>
            <p className="card-sub">한 번 올린 서류는 여러 장학금 준비함에서 다시 골라 쓸 수 있어요. 파일 하나에 30MB까지예요.</p>
            <div className="grid" style={{ marginTop: 14 }}>
              <label className="field">
                <span>카테고리</span>
                <Dropdown
                  value={uploadCat}
                  onChange={(value) => {
                    setUploadCat(value);
                    setDocType("");
                  }}
                  options={state.cats.map((cat) => ({ value: cat.id, label: cat.name }))}
                />
              </label>
              <DocTypeField key={uploadCat} cat={uploadCat} value={docType} onChange={setDocType} />
              <label className="field">
                <span>발급일</span>
                <input type="date" value={issued} max={todayKst()} onChange={(event) => setIssued(event.target.value)} />
              </label>
              {uploadCat === "cert" ? (
                <label className="field">
                  <span>자격증 이름</span>
                  <CertNameInput value={certName} onChange={setCertName} first={state.profile.certs} />
                </label>
              ) : null}
            </div>
            {uploadCat === "cert" ? (
              <p className="meta small" style={{ marginTop: 8 }}>
                <CertBadge name={certName} />{" "}
                이름을 고르면 미래잡끼 유형 1 자격증 목록표의 등급과 금액을 보여 줘요 ·{" "}
                <ExternalLink href={CERTIFICATE_SOURCE_URL} label="미래잡끼 자격증 목록표 공지 열기 (새 탭)">
                  목록표 공지
                </ExternalLink>
              </p>
            ) : null}

            {sensitiveUpload ? (
              <div className="warnbar" role="note" style={{ marginTop: 12 }}>
                <p>
                  {uploadCat === "income"
                    ? "주민등록등본·가족관계증명서 등은 정부24 등에서 주민등록번호 뒷자리 미표시로 발급받아 올려 주세요. 서류함 파일은 AI로 보내지 않아요."
                    : "통장 사본은 필요할 때 계좌번호 일부를 가린 사본으로 올려도 돼요. 최종 제출 전 장학금 공고 요구사항을 확인하세요."}
                </p>
                <label className="chk" style={{ marginTop: 6 }}>
                  <input
                    type="checkbox"
                    checked={maskConfirmed}
                    onChange={(event) => setMaskConfirmed(event.target.checked)}
                  />
                  위 민감정보 가림 안내를 확인했어요
                </label>
              </div>
            ) : null}

            <label
              className={`drop${over ? " over" : ""}`}
              onClick={() => {
                if (uploadBlocked) notify("먼저 민감정보 가림 안내를 확인해 주세요");
              }}
              onDragOver={(event) => {
                event.preventDefault();
                if (!uploadBlocked) setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setOver(false);
                if (uploadBlocked) {
                  notify("먼저 민감정보 가림 안내를 확인해 주세요");
                  return;
                }
                void upload(Array.from(event.dataTransfer.files));
              }}
            >
              {uploadBlocked ? "위 가림 안내를 체크하면 파일을 올릴 수 있어요" : "파일을 끌어다 놓거나 눌러서 고르세요"}
              <small>PDF·이미지·문서 파일 · 여러 개 가능 · {formatSize(MAX_FILE_BYTES)}까지</small>
              <input
                ref={fileInput}
                type="file"
                multiple
                disabled={uploadBlocked}
                className="sr-only"
                onChange={(event) => {
                  const picked = Array.from(event.target.files ?? []);
                  event.target.value = "";
                  void upload(picked);
                }}
              />
            </label>
          </section>

          <section aria-labelledby="files-title">
            <div className="row" style={{ justifyContent: "space-between", marginTop: 8 }}>
              <h2 id="files-title" style={{ fontSize: 21 }}>
                {active === "all" ? "모든 서류" : catName(active)} <span className="meta">{shown.length}개</span>
              </h2>
              <div className="row">
                <button
                  type="button"
                  className="btn sm"
                  onClick={async () => {
                    const backup = await downloadBackup();
                    if (!backup) return;
                    saveBlob(backup, `대학생zip-백업-${todayKst()}.json`);
                    notify("백업 파일을 내려받았어요");
                  }}
                >
                  백업 내려받기
                </button>
                <button type="button" className="btn sm" onClick={() => backupInput.current?.click()}>
                  백업 불러오기
                </button>
                <input
                  ref={backupInput}
                  type="file"
                  accept="application/json,.json"
                  hidden
                  onChange={async (event) => {
                    const picked = event.target.files?.[0] ?? null;
                    event.target.value = "";
                    if (!picked) return;
                    // 지금 정보가 있으면 덮어쓰기 전에 묻는다. 되돌릴 수 없다
                    if (hasUserData) setRestoring(picked);
                    else await restore(picked);
                  }}
                />
              </div>
            </div>

            {!ready ? (
              <p className="meta">서류함을 여는 중이에요…</p>
            ) : shown.length === 0 ? (
              <p className="empty" style={{ marginTop: 14 }}>
                아직 서류가 없어요. 위에서 올리면 장학금마다 필요한 서류에 저절로 이어져요.
              </p>
            ) : (
              <ul className="files">
                {shown.map((file) => {
                  const age = daysSince(file.issued, nowMs);
                  return (
                    <li key={file.id} className="file">
                      <div className="row">
                        <span className="kind" aria-hidden="true">
                          {extension(file.name)}
                        </span>
                        {file.sample ? <span className="tag warn">예시 · 가상 데이터</span> : null}
                      </div>
                      <span className="nm">{file.name}</span>
                      <span className="meta small">
                        {catName(file.cat)}
                        {file.docType ? ` · ${file.docType}` : ""} · {formatSize(file.size)}
                      </span>
                      {file.issued ? (
                        <span className="meta small">
                          {file.issued} 발급
                          {age !== null && age > STALE_DAYS ? (
                            <span className="warn"> · {age}일 지났어요. 새로 받는 게 좋아요</span>
                          ) : null}
                        </span>
                      ) : null}
                      {file.cat === "cert" && file.certName ? (
                        <span>
                          <span className="meta small">{file.certName} </span>
                          <CertBadge name={file.certName} />
                        </span>
                      ) : null}
                      <div className="file-acts">
                        <button type="button" className="btn sm" onClick={() => setPreview(file)}>
                          보기
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          onClick={async () => {
                            const blob = await readFile(file.id);
                            if (blob) saveBlob(blob, file.name);
                          }}
                        >
                          받기
                        </button>
                        <button type="button" className="btn sm" onClick={() => setEditing(file)}>
                          고치기
                        </button>
                        <button
                          type="button"
                          className="btn sm danger"
                          aria-label={`${file.name} 지우기`}
                          onClick={() => setRemoving(file)}
                        >
                          지우기
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <p className="note" style={{ marginTop: 18 }}>
            {storage === "account" ? (
              <>내 계정(해외 업체 Supabase 서버)에 저장돼요. 나만 볼 수 있고, 다른 기기에서 로그인해도 이어져요.</>
            ) : (
              <>
                지금은 이 브라우저에만 저장돼요.{" "}
                <NavLink href="/login">로그인</NavLink>
                하면 내 계정(해외 업체 Supabase 서버)에 저장돼 다른 기기에서도 이어져요.
              </>
            )}
          </p>
        </div>
      </div>

      <PreviewDialog file={preview} onClose={() => setPreview(null)} />
      <EditDialog file={editing} onClose={() => setEditing(null)} />
      <RemoveDialog
        file={removing}
        onClose={() => setRemoving(null)}
        onRemove={async (file) => {
          if (await removeFile(file.id)) notify("파일을 지웠어요");
        }}
      />
      <Dialog open={restoring !== null} title="지금 정보를 백업으로 바꿀까요?" onClose={() => setRestoring(null)}>
        <p className="meta">
          지금 넣어 둔 내 정보, 준비함, 받은 장학금, 캘린더 일정이 백업 파일의 내용으로 바뀌어요. 되돌릴 수 없어요. 서류함의 파일은
          지우지 않고 백업에 있는 것을 더해요.
        </p>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => setRestoring(null)}>
            취소
          </button>
          <button type="button" className="btn danger" onClick={() => restoring && void restore(restoring)}>
            백업으로 바꾸기
          </button>
        </div>
      </Dialog>
    </>
  );
}
