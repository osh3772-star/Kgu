import { useState } from "react";

import { Dropdown } from "@/components/site/dropdown";
import { NavLink } from "@/components/site/nav-link";
import type { ManagerProfile, VaultFileMeta } from "@/lib/manager-engine";
import {
  defaultPart,
  mailtoLink,
  mergeable,
  missingParts,
  orderParts,
  SUBMIT_EMAIL,
  SUBMIT_PART_LABEL,
  submitText,
  type SubmitPart,
} from "@/lib/mirae-submit";
import { mergeToPdf, type MergeInput } from "@/lib/pdf-merge";
import { useManager } from "@/state/manager-store";

type Picked = {
  readonly key: string;
  readonly name: string;
  readonly part: SubmitPart;
  /** 서류함 파일 id 또는 이번에 올린 파일 */
  readonly source: { readonly vaultId: string } | { readonly file: File };
};

const PART_OPTIONS = (["form", "copy", "bank"] as const).map((part) => ({
  value: part,
  label: SUBMIT_PART_LABEL[part],
}));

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

function CopyRow({ label, value }: { readonly label: string; readonly value: string }) {
  const { notify } = useManager();
  return (
    <div className="sub-copy">
      <span className="meta small">{label}</span>
      <code>{value}</code>
      <button
        type="button"
        className="btn sm"
        onClick={() => {
          void navigator.clipboard.writeText(value).then(
            () => notify(`${label}을 복사했어요`),
            () => notify("복사하지 못했어요. 글자를 직접 골라 복사해 주세요"),
          );
        }}
      >
        복사
      </button>
    </div>
  );
}

/**
 * 미래잡끼 유형Ⅰ 제출 묶음 도우미. 신청서는 KUTIS에서 출력한 PDF를 학생이 올린다(앱이 양식을 만들지 않음).
 * 고른 파일을 매뉴얼 순서(신청서 → 사본 → 통장사본)로 브라우저 안에서 합쳐 내려받게 하고,
 * 메일 제목·본문을 채워 준다. 메일은 학생이 직접 보낸다.
 */
export function MiraeSubmitHelper({
  profile,
  files,
  nowMs,
}: {
  readonly profile: ManagerProfile;
  readonly files: readonly VaultFileMeta[];
  readonly nowMs: number;
}) {
  const { readFile, notify } = useManager();
  const text = submitText(profile, nowMs);
  const usable = files.filter((file) => mergeable(file.type, file.name) && defaultPart(file));
  const [picked, setPicked] = useState<Picked[]>(() =>
    usable.flatMap((file) => {
      const part = defaultPart(file);
      return part && !file.sample ? [{ key: file.id, name: file.name, part, source: { vaultId: file.id } }] : [];
    }),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isPicked = (key: string) => picked.some((item) => item.key === key);
  const toggleVault = (file: VaultFileMeta) => {
    if (isPicked(file.id)) {
      setPicked(picked.filter((item) => item.key !== file.id));
      return;
    }
    setPicked([...picked, { key: file.id, name: file.name, part: defaultPart(file) ?? "copy", source: { vaultId: file.id } }]);
  };
  const setPart = (key: string, part: SubmitPart) =>
    setPicked(picked.map((item) => (item.key === key ? { ...item, part } : item)));
  const addUploads = (list: FileList | null, part: SubmitPart) => {
    if (!list) return;
    const added: Picked[] = [...list]
      .filter((file) => mergeable(file.type, file.name))
      .map((file, index) => ({
        key: `up-${Date.now()}-${index}-${file.name}`,
        name: file.name,
        part,
        source: { file },
      }));
    if (added.length < list.length) notify("PDF·JPG·PNG 파일만 넣을 수 있어요");
    setPicked([...picked, ...added]);
  };

  const ordered = orderParts(picked);
  const lacking = missingParts(picked);

  const merge = async () => {
    setError("");
    setBusy(true);
    const inputs: MergeInput[] = [];
    for (const item of ordered) {
      if ("file" in item.source) {
        inputs.push({ name: item.name, type: item.source.file.type, blob: item.source.file });
        continue;
      }
      const blob = await readFile(item.source.vaultId);
      const meta = files.find((file) => file.id === item.key);
      if (!blob || !meta) {
        setBusy(false);
        setError(`${item.name}: 서류함에서 파일을 읽지 못했어요`);
        return;
      }
      inputs.push({ name: meta.name, type: meta.type, blob });
    }
    const result = await mergeToPdf(inputs);
    setBusy(false);
    if (result.status === "error") {
      setError(result.message);
      return;
    }
    saveBlob(result.blob, text.fileName);
    notify(`${result.pages}쪽짜리 PDF를 '${text.fileName}'로 받았어요`);
  };

  return (
    <details className="mj-guide sub-helper">
      <summary>제출 묶음 만들기 (PDF 합치기·메일 문구)</summary>
      <p className="meta small">
        신청서는 KUTIS에서 '출력'으로 받은 PDF를 그대로 써야 해요. 직접 만든 양식은 접수되지 않아요. 파일은 이 브라우저
        안에서만 합쳐지고 서버로 보내지 않아요.
      </p>

      <h5>1. 메일 문구</h5>
      {text.missing.length > 0 ? (
        <p className="warnbar small">
          비어 있는 항목: {text.missing.join(", ")} — 하나라도 빠지면 접수가 안 돼요.{" "}
          <NavLink href="/info">내 정보에서 채우기</NavLink>
        </p>
      ) : null}
      <CopyRow label="받는 사람" value={SUBMIT_EMAIL} />
      <CopyRow label="제목" value={text.subject} />
      <CopyRow label="본문" value={text.body} />
      <a className="btn sm" href={mailtoLink(text)}>
        메일 앱 열기 (첨부는 직접 붙여요)
      </a>

      <h5>2. 합칠 파일</h5>
      <div className="sub-uploads">
        <label className="btn sm">
          KUTIS 신청서 PDF 넣기
          <input
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="sr-only"
            onChange={(event) => {
              addUploads(event.target.files, "form");
              event.target.value = "";
            }}
          />
        </label>
        <label className="btn sm">
          어학·자격증 사본 넣기
          <input
            type="file"
            accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
            multiple
            className="sr-only"
            onChange={(event) => {
              addUploads(event.target.files, "copy");
              event.target.value = "";
            }}
          />
        </label>
        <label className="btn sm">
          통장사본 넣기
          <input
            type="file"
            accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
            className="sr-only"
            onChange={(event) => {
              addUploads(event.target.files, "bank");
              event.target.value = "";
            }}
          />
        </label>
      </div>
      {usable.length > 0 ? (
        <>
          <p className="meta small">서류함에서 고르기</p>
          <ul className="mj-list">
            {usable.map((file) => (
              <li key={file.id}>
                <label className="chk">
                  <input type="checkbox" checked={isPicked(file.id)} onChange={() => toggleVault(file)} />
                  {file.certName || file.docType || file.name}
                  {file.sample ? " (예시 파일)" : ""}
                </label>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {ordered.length > 0 ? (
        <>
          <p className="meta small">합치는 순서(매뉴얼: 신청서 → 어학·자격증 사본 → 통장사본)</p>
          <ol className="mj-list sub-order">
            {ordered.map((item) => (
              <li key={item.key}>
                <span>{item.name}</span>
                <Dropdown
                  value={item.part}
                  onChange={(value) => setPart(item.key, value === "form" || value === "bank" ? value : "copy")}
                  options={PART_OPTIONS}
                />
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => setPicked(picked.filter((other) => other.key !== item.key))}
                  aria-label={`${item.name} 빼기`}
                >
                  빼기
                </button>
              </li>
            ))}
          </ol>
        </>
      ) : null}
      {lacking.length > 0 ? (
        <p className="meta small">아직 없는 칸: {lacking.map((part) => SUBMIT_PART_LABEL[part]).join(", ")}</p>
      ) : null}
      {error ? <p className="warnbar small">{error}</p> : null}
      <button type="button" className="btn primary" disabled={busy || ordered.length === 0} onClick={() => void merge()}>
        {busy ? "합치는 중…" : `PDF 하나로 합쳐 받기 (${text.fileName})`}
      </button>
    </details>
  );
}
