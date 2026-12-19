import { parseFileMeta, type VaultFileMeta } from "./manager-engine.ts";
import type { FileStore } from "./vault-store.ts";

/**
 * 서류함 파일 저장소.
 * - 로그인 전: 이 브라우저의 IndexedDB에만 둔다(localFileStore). IndexedDB를 못 쓰는 환경(사생활 보호 모드 등)에서는
 *   탭을 닫으면 사라지는 메모리에 둔다.
 * - 로그인 후: Supabase(본인 전용 비공개 버킷)에 둔다 — vault-remote.ts의 remoteFileStore.
 * 둘 다 같은 FileStore 모양이라, 백업·예시 파일 함수는 어느 쪽에나 쓸 수 있다.
 *
 * IndexedDB 저장 형식: object store "files", key = meta.id, value = { meta: VaultFileMeta, blob: Blob }
 */

const DB_NAME = "kgu-vault-v1";
const STORE = "files";
export const MAX_FILE_BYTES = 30 * 1024 * 1024;

type StoredFile = { meta: VaultFileMeta; blob: Blob };

export type { FileStore, VaultStorage } from "./vault-store.ts";

const memory = new Map<string, StoredFile>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) {
    return dbPromise;
  }
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) {
          request.result.createObjectStore(STORE, { keyPath: "meta.id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function run<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB 요청 실패"));
  });
}

function toStored(raw: unknown): StoredFile | null {
  if (typeof raw !== "object" || raw === null) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  const meta = parseFileMeta(record["meta"]);
  const blob = record["blob"];
  return meta && blob instanceof Blob ? { meta, blob } : null;
}

async function listLocal(): Promise<VaultFileMeta[]> {
  const db = await openDb();
  const rows: StoredFile[] = db
    ? (await run<unknown[]>(db, "readonly", (store) => store.getAll())).flatMap((raw) => {
        const stored = toStored(raw);
        return stored ? [stored] : [];
      })
    : [...memory.values()];
  return rows.map((row) => row.meta).sort((a, b) => b.added - a.added);
}

async function putLocal(meta: VaultFileMeta, blob: Blob): Promise<void> {
  const db = await openDb();
  if (!db) {
    memory.set(meta.id, { meta, blob });
    return;
  }
  await run(db, "readwrite", (store) => store.put({ meta, blob }));
}

async function getLocal(id: string): Promise<Blob | null> {
  const db = await openDb();
  if (!db) {
    return memory.get(id)?.blob ?? null;
  }
  const stored = toStored(await run<unknown>(db, "readonly", (store) => store.get(id)));
  return stored?.blob ?? null;
}

async function updateLocal(meta: VaultFileMeta): Promise<void> {
  const blob = await getLocal(meta.id);
  if (blob) {
    await putLocal(meta, blob);
  }
}

async function removeLocal(id: string): Promise<void> {
  const db = await openDb();
  if (!db) {
    memory.delete(id);
    return;
  }
  await run(db, "readwrite", (store) => store.delete(id));
}

/** 이 브라우저의 서류함(IndexedDB, 안 되면 메모리). */
export async function localFileStore(): Promise<FileStore> {
  const db = await openDb();
  return {
    kind: db ? "indexeddb" : "memory",
    list: listLocal,
    put: putLocal,
    get: getLocal,
    updateMeta: updateLocal,
    remove: removeLocal,
  };
}

/** 내 계정으로 옮긴 뒤 이 브라우저에 남은 사본을 지운다. */
export async function clearLocalFiles(): Promise<void> {
  memory.clear();
  const db = await openDb();
  if (db) {
    await run(db, "readwrite", (store) => store.clear());
  }
}

// ── 백업(내보내기·가져오기) ──────────────────────────────────────────────────

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error("파일을 읽지 못했어요"));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, type: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type });
}

export async function exportBackup(state: unknown, store: FileStore): Promise<Blob> {
  const metas = await store.list();
  const files: { meta: VaultFileMeta; data: string }[] = [];
  for (const meta of metas) {
    const blob = await store.get(meta.id);
    if (blob) {
      files.push({ meta, data: await blobToBase64(blob) });
    }
  }
  const payload = { app: "kgu-jangak", version: 1, savedAt: new Date().toISOString(), state, files };
  return new Blob([JSON.stringify(payload)], { type: "application/json" });
}

export type ImportedBackup = { readonly state: unknown; readonly fileCount: number };

/** 백업 파일을 읽어 서류함 파일을 되살린다. 형식이 틀리면 null. */
export async function importBackup(file: Blob, store: FileStore): Promise<ImportedBackup | null> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  if (record["app"] !== "kgu-jangak" || !Array.isArray(record["files"])) {
    return null;
  }
  let fileCount = 0;
  for (const raw of record["files"]) {
    if (typeof raw !== "object" || raw === null) continue;
    const item = raw as Record<string, unknown>;
    const meta = parseFileMeta(item["meta"]);
    const data = item["data"];
    if (!meta || typeof data !== "string") continue;
    try {
      await store.put(meta, base64ToBlob(data, meta.type));
      fileCount += 1;
    } catch {
      // 깨진 파일 하나 때문에 나머지를 버리지 않는다.
    }
  }
  return { state: record["state"], fileCount };
}

// ── 발표용 예시 파일(가상 데이터) ─────────────────────────────────────────────

type SampleSpec = {
  readonly name: string;
  readonly cat: string;
  readonly docType: string;
  readonly certName: string;
  readonly daysAgo: number;
  readonly lines: readonly string[];
};

const SAMPLE_SPECS: readonly SampleSpec[] = [
  {
    name: "예시_성적증명서.svg",
    cat: "transcript",
    docType: "성적증명서",
    certName: "",
    daysAgo: 12,
    lines: ["성적증명서", "홍길동 · 컴퓨터공학부 3학년", "2026-1학기 평점 3.82 / 4.5", "이수 18학점"],
  },
  {
    name: "예시_재학증명서.svg",
    cat: "enrollment",
    docType: "재학증명서",
    certName: "",
    daysAgo: 120,
    lines: ["재학증명서", "홍길동 · 컴퓨터공학부", "2026학년도 2학기 재학"],
  },
  {
    name: "예시_정보처리기사.svg",
    cat: "cert",
    docType: "자격증 사본",
    certName: "정보처리기사",
    daysAgo: 30,
    lines: ["국가기술자격증", "정보처리기사", "홍길동 · 2026-11-14 취득"],
  },
  {
    name: "예시_TOEIC_성적표.svg",
    cat: "lang",
    docType: "어학 성적표",
    certName: "",
    daysAgo: 45,
    lines: ["어학 성적표", "TOEIC 850", "홍길동 · 2026-10-26 응시"],
  },
  {
    name: "예시_자기소개서.svg",
    cat: "essay",
    docType: "자기소개서",
    certName: "",
    daysAgo: 3,
    lines: ["자기소개서", "지원 동기 · 학업 계획 · 활동 경험", "(예시 문서 — 실제 내용 아님)"],
  },
];

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function sampleSvg(lines: readonly string[]): string {
  const [title = "", ...rest] = lines;
  const body = rest
    .map((line, index) => `<text x="48" y="${170 + index * 44}" font-size="24" fill="#1D5330">${escapeXml(line)}</text>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="420" viewBox="0 0 600 420"><rect width="600" height="420" rx="24" fill="#FBFFF0" stroke="#14532D" stroke-width="4"/><text x="48" y="96" font-size="38" fill="#14532D">${escapeXml(title)}</text>${body}<rect x="48" y="350" width="236" height="40" rx="20" fill="#FFEEB0"/><text x="66" y="377" font-size="20" fill="#7A4E00">예시 · 가상 데이터</text></svg>`;
}

function kstDate(ms: number): string {
  return new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
}

/** 발표용 예시 파일을 넣는다. 이미 넣은 예시는 다시 넣지 않는다. 넣은 개수를 돌려준다. */
export async function addSampleFiles(store: FileStore, makeId: () => string, nowMs: number): Promise<number> {
  const existing = new Set((await store.list()).filter((meta) => meta.sample).map((meta) => meta.name));
  let added = 0;
  for (const [index, spec] of SAMPLE_SPECS.entries()) {
    if (existing.has(spec.name)) continue;
    const svg = sampleSvg(spec.lines);
    const blob = new Blob([svg], { type: "image/svg+xml" });
    await store.put(
      {
        id: makeId(),
        name: spec.name,
        size: blob.size,
        type: blob.type,
        cat: spec.cat,
        docType: spec.docType,
        issued: kstDate(nowMs - spec.daysAgo * 86_400_000),
        added: nowMs - index,
        certName: spec.certName,
        sample: true,
      },
      blob,
    );
    added += 1;
  }
  return added;
}
