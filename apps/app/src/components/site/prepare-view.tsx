import { useRef, useState } from "react";

import { Dropdown } from "@/components/site/dropdown";
import { EntryDialog, entryToDraft, type EntryDraft } from "@/components/site/entry-dialog";
import { ExternalLink, NavLink, Shape } from "@/components/site/nav-link";
import {
  categoryForDocName,
  checklistText,
  ddayLabel,
  entryDraftFor,
  fileMatchesDoc,
  findLinkedEntry,
  isSubmitted,
  KGU_PLUS_URL,
  PREP_STATUSES,
  type Prepared,
  type PreparedDoc,
  type Scholarship,
  type VaultFileMeta,
} from "@/lib/manager-engine";
import { MIRAE_TYPE1_HREF } from "@/lib/mirae-jobkki";
import { withObject } from "@/lib/particle";
import { screenText } from "@/lib/sentences";
import { sourceLinkText } from "@/lib/source-link";
import { useManager } from "@/state/manager-store";

function DocRow({
  prepared,
  row,
  files,
}: {
  readonly prepared: Prepared;
  readonly row: PreparedDoc;
  readonly files: readonly VaultFileMeta[];
}) {
  const { setPreparedFile, removePreparedDoc, addFiles, notify } = useManager();
  const input = useRef<HTMLInputElement>(null);
  const options = files.filter((file) => fileMatchesDoc(file, row));
  const chosen = files.find((file) => file.id === row.fileId);
  const selectId = `doc-${prepared.id}-${row.id}`;

  return (
    <div className="docrow">
      <span className="dn">
        <span className={`dot${chosen ? " on" : ""}`} aria-hidden="true" />
        <label htmlFor={selectId}>{row.name}</label>
        <span className="sr-only">{chosen ? "(준비됨)" : "(아직 없음)"}</span>
      </span>
      <Dropdown
        id={selectId}
        value={chosen ? chosen.id : ""}
        onChange={(value) => setPreparedFile(prepared.id, row.id, value)}
        options={[
          { value: "", label: options.length > 0 ? "서류함에서 고르기" : "맞는 파일이 없어요" },
          ...options.map((file) => ({
            value: file.id,
            label: `${file.name}${file.issued ? ` (${file.issued} 발급)` : ""}`,
          })),
        ]}
      />
      <button type="button" className="btn sm" onClick={() => input.current?.click()}>
        올리기
      </button>
      <button
        type="button"
        className="btn sm icon"
        aria-label={`${row.name} 칸 빼기`}
        onClick={() => removePreparedDoc(prepared.id, row.id)}
      >
        <span aria-hidden="true">×</span>
      </button>
      <input
        ref={input}
        type="file"
        hidden
        onChange={async (event) => {
          const picked = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (picked.length === 0) return;
          const added = await addFiles(picked, {
            cat: row.cats[0] ?? categoryForDocName(row.name),
            docType: row.name,
            issued: "",
            certName: "",
          });
          const first = added[0];
          if (first) {
            setPreparedFile(prepared.id, row.id, first.id);
            notify(`${row.name}: ${withObject(first.name)} 서류함에 넣고 연결했어요`);
          }
        }}
      />
    </div>
  );
}

function PreparedCard({
  prepared,
  scholarship,
  files,
  nowMs,
  onCalendar,
}: {
  readonly prepared: Prepared;
  readonly scholarship: Scholarship;
  readonly files: readonly VaultFileMeta[];
  readonly nowMs: number;
  readonly onCalendar: (draft: EntryDraft) => void;
}) {
  const { state, catalog, updatePrepared, setPrepStatus, restartPrepared, addPreparedDoc, removePrepared, notify } = useManager();
  const [newDoc, setNewDoc] = useState("");
  const done = prepared.docs.filter((row) => files.some((file) => file.id === row.fileId)).length;
  const total = prepared.docs.length;
  const effectiveTime =
    prepared.deadline && prepared.deadline === scholarship.deadline ? scholarship.deadlineTime : null;
  const dday = ddayLabel(prepared.deadline || null, nowMs, effectiveTime);
  const submitted = isSubmitted(prepared, scholarship);
  /** 지난 회차에 냈고 새 신청이 열렸다 */
  const newRound = prepared.status === "제출 완료" && !submitted;
  /** 공고의 마감일이 준비함에 적어 둔 날과 달라졌다(다음 차수가 열렸거나 연장됐다) */
  const movedTo =
    !newRound && !submitted && prepared.deadline !== "" && scholarship.deadline !== null && scholarship.deadline > prepared.deadline
      ? scholarship.deadline
      : null;
  const titleId = `prep-${prepared.id}`;
  const existingEntry = findLinkedEntry(state.entries, `sch:${scholarship.id}`, catalog);
  const fileName = (id: string): string | null => files.find((file) => file.id === id)?.name ?? null;

  const openCalendar = () => {
    if (existingEntry) {
      onCalendar(entryToDraft(existingEntry));
      return;
    }
    const base = entryDraftFor(scholarship);
    onCalendar({
      ...base,
      date: prepared.deadline || base.date,
    });
  };

  return (
    <article className="card pcard" aria-labelledby={titleId}>
      <div className="head">
        <div>
          <div className="sch-head">
            <span className="tag">{scholarship.kind}</span>
            {dday ? <span className={`tag ${dday === "마감 지남" ? "gray" : "warn"}`}>{dday}</span> : null}
            <span className={`tag ${submitted ? "ok" : prepared.status === "서류 완료" ? "" : "gray"}`}>
              {newRound ? "지난 회차 제출" : prepared.status}
            </span>
          </div>
          <h2 id={titleId} style={{ marginTop: 8 }}>
            {screenText(scholarship.name)}
          </h2>
          <p className="meta">{scholarship.org}</p>
        </div>
        <div className="controls">
          <label className="field">
            <span className="small">진행 상태</span>
            <Dropdown
              auto
              value={prepared.status}
              onChange={(value) => {
                const status = PREP_STATUSES.find((item) => item === value);
                if (status) setPrepStatus(prepared.id, status);
              }}
              options={PREP_STATUSES.map((status) => ({ value: status, label: status }))}
            />
          </label>
          <label className="field">
            <span className="small">마감일</span>
            <input
              type="date"
              value={prepared.deadline}
              onChange={(event) => updatePrepared(prepared.id, { deadline: event.target.value })}
            />
          </label>
        </div>
      </div>

      {newRound || movedTo ? (
        <div className="warnbar" role="note" style={{ marginTop: 14, marginBottom: 0 }}>
          <p>
            {newRound
              ? `지난 회차에 낸 장학금이에요. 새 신청이 ${scholarship.deadline}까지라 다시 준비해야 해요.`
              : `공고의 마감일이 ${movedTo}로 바뀌었어요.`}
          </p>
          <button
            type="button"
            className="btn sm"
            style={{ marginTop: 8 }}
            onClick={() =>
              newRound ? restartPrepared(prepared.id, scholarship) : updatePrepared(prepared.id, { deadline: movedTo ?? "" })
            }
          >
            {newRound ? "이번 신청 준비하기" : "마감일 맞추기"}
          </button>
        </div>
      ) : null}

      {total > 0 ? (
        <>
          <div className="row" style={{ marginTop: 14, marginBottom: 6 }}>
            <span className="meta">
              서류 {done}/{total} 준비
            </span>
            <div className="prog grow" aria-hidden="true">
              <i style={{ width: `${total === 0 ? 0 : Math.round((done / total) * 100)}%` }} />
            </div>
          </div>
          {prepared.docs.map((row) => (
            <DocRow key={row.id} prepared={prepared} row={row} files={files} />
          ))}
        </>
      ) : scholarship.kguPlus ? (
        <p className="note">
          서류 없이 미래잡끼(KGU+)에서 포인트로 신청해요.{" "}
          <ExternalLink href={KGU_PLUS_URL} label="미래잡끼 사이트 열기 (새 탭)">
            미래잡끼 열기
          </ExternalLink>
        </p>
      ) : (
        <p className="note">필요한 서류가 정해지지 않았어요. 공고를 보고 아래에서 추가하세요.</p>
      )}
      {scholarship.id === "mj1" ? (
        <p className="note">
          신청서, 사본, 통장사본을 PDF 하나로 합쳐 메일로 내요.{" "}
          <NavLink href={MIRAE_TYPE1_HREF}>제출 묶음 만들기</NavLink>
        </p>
      ) : null}

      <form
        className="row"
        style={{ marginTop: 12 }}
        onSubmit={(event) => {
          event.preventDefault();
          const name = newDoc.trim();
          if (!name) return;
          addPreparedDoc(prepared.id, name, [categoryForDocName(name)]);
          setNewDoc("");
        }}
      >
        <label className="sr-only" htmlFor={`new-doc-${prepared.id}`}>
          추가할 서류 이름
        </label>
        <input
          id={`new-doc-${prepared.id}`}
          type="text"
          className="grow"
          placeholder="서류 칸 추가 (예: 추천서)"
          value={newDoc}
          onChange={(event) => setNewDoc(event.target.value)}
          style={{ flex: "1 1 200px", width: "auto" }}
        />
        <button type="submit" className="btn sm">
          칸 추가
        </button>
      </form>

      <label className="field" style={{ marginTop: 14 }}>
        <span>메모</span>
        <textarea
          value={prepared.memo}
          placeholder="제출 방법, 문의처, 준비할 점"
          onChange={(event) => updatePrepared(prepared.id, { memo: event.target.value })}
        />
      </label>

      {submitted ? (
        <p className="note" style={{ marginTop: 10 }}>
          이번 신청은 마감 알림에서 빼 두었어요. 다음 회차가 열리면 다시 알려 드려요.
        </p>
      ) : null}

      <div className="row" style={{ marginTop: 14 }}>
        <button
          type="button"
          className="btn sm"
          onClick={async () => {
            const text = checklistText(
              scholarship.name,
              prepared.deadline,
              prepared.docs.map((row) => ({ name: row.name, fileName: fileName(row.fileId) })),
            );
            try {
              await navigator.clipboard.writeText(text);
              notify("체크리스트를 복사했어요");
            } catch {
              notify("복사하지 못했어요. 브라우저 권한을 확인해 주세요");
            }
          }}
        >
          체크리스트 복사
        </button>
        <button type="button" className="btn sm primary" onClick={openCalendar}>
          {existingEntry ? "캘린더 일정 수정" : "캘린더에 넣기"}
        </button>
        {scholarship.sourceUrl ? (
          <ExternalLink href={scholarship.sourceUrl} className="btn sm" label={`${scholarship.sourceLabel} ${sourceLinkText(scholarship.sourceUrl, "공고 보기")} (새 탭)`}>
            {sourceLinkText(scholarship.sourceUrl, "공고 보기")}
          </ExternalLink>
        ) : null}
        <span className="grow" />
        <button
          type="button"
          className="btn sm danger"
          onClick={() => {
            removePrepared(prepared.id);
            notify(`${withObject(scholarship.name)} 준비함에서 뺐어요`);
          }}
        >
          준비함에서 빼기
        </button>
      </div>
    </article>
  );
}

export function PrepareView() {
  const { ready, state, catalog, files, removePrepared } = useManager();
  const [entryDraft, setEntryDraft] = useState<EntryDraft | null>(null);

  if (!ready) {
    return <p className="meta">저장된 정보를 불러오는 중이에요…</p>;
  }

  const rows = state.prepared.flatMap((prepared) => {
    const scholarship = catalog.find((item) => item.id === prepared.sid);
    return scholarship ? [{ prepared, scholarship }] : [];
  });
  // 공고가 내려가면 카드를 그릴 수 없다. 말없이 빼면 위의 개수와 어긋나고, 학생은 담은 것이 사라졌다고 느낀다
  const gone = state.prepared.filter((prepared) => !rows.some((row) => row.prepared.id === prepared.id));

  if (rows.length === 0 && gone.length === 0) {
    return (
      <section className="card" aria-labelledby="prep-empty">
        <h2 id="prep-empty">
          <Shape kind="s" /> 아직 담은 장학금이 없어요
        </h2>
        <p className="card-sub">장학금 추천에서 &lsquo;준비함에 담기&rsquo;를 누르면 필요한 서류 칸이 여기에 만들어져요.</p>
        <div className="row" style={{ marginTop: 16 }}>
          <NavLink href="/recommend" className="btn primary">
            장학금 추천 보기
          </NavLink>
        </div>
      </section>
    );
  }

  const nowMs = Date.now();
  return (
    <>
      {rows.map(({ prepared, scholarship }) => (
        <PreparedCard
          key={prepared.id}
          prepared={prepared}
          scholarship={scholarship}
          files={files}
          nowMs={nowMs}
          onCalendar={setEntryDraft}
        />
      ))}
      {gone.length > 0 ? (
        <section className="card" aria-labelledby="prep-gone">
          <h2 id="prep-gone">지금 목록에 없는 장학금 {gone.length}개</h2>
          <p className="card-sub">공고가 내려갔거나 다른 카드로 합쳐졌어요. 장학금 추천에서 다시 찾아 담아 주세요.</p>
          <ul className="recv-list">
            {gone.map((prepared) => (
              <li key={prepared.id}>
                <span>
                  {prepared.deadline ? `마감 ${prepared.deadline}` : "마감일 없음"}
                  {prepared.memo ? <span className="meta small"> · {prepared.memo}</span> : null}
                </span>
                <button type="button" className="btn sm" onClick={() => removePrepared(prepared.id)}>
                  준비함에서 빼기
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <EntryDialog draft={entryDraft} onClose={() => setEntryDraft(null)} />
    </>
  );
}
