import type { SupabaseClient } from "@supabase/supabase-js";

import {
  parseFileMeta,
  parseManagerState,
  type ManagerState,
  type VaultFileMeta,
} from "./manager-engine.ts";
import { bucketType, type FileStore } from "./vault-store.ts";

/**
 * 로그인한 학생의 장학닷컴 저장소(Supabase). 테이블·버킷은 supabase/migrations/20261219000000_manager_storage.sql.
 * - manager_states: 사용자당 한 줄(내 정보·카테고리·직접 추가 장학금·신청 준비함·받은 장학금)
 *   받은 장학금(received) 열은 20261219020000_manager_received.sql에서 더했다.
 *   내 캘린더 일정·메모(calendar_entries) 열은 20261219030000_manager_calendar_entries.sql에서 더했다.
 * - vault_files: 서류함 파일 정보, 파일 본문은 비공개 버킷 vault의 {user_id}/{id}
 * RLS로 본인 행·본인 폴더만 읽고 쓴다. 공개(publishable) 키와 로그인 세션만 쓴다.
 */

export const VAULT_BUCKET = "vault";
const FILE_COLUMNS = "id,name,size,mime_type,category,doc_type,issued_on,cert_name,sample,added_at";
const FILE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export class RemoteStoreError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** DB의 파일 줄을 앱의 파일 정보로 바꾼다. 형식이 틀리면 null. */
export function rowToMeta(row: unknown): VaultFileMeta | null {
  if (!isRecord(row)) return null;
  const addedAt = typeof row["added_at"] === "string" ? Date.parse(row["added_at"]) : Number.NaN;
  const size = typeof row["size"] === "number" ? row["size"] : Number(row["size"]);
  return parseFileMeta({
    id: row["id"],
    name: row["name"],
    size: Number.isFinite(size) ? size : 0,
    type: row["mime_type"],
    cat: row["category"],
    docType: row["doc_type"],
    issued: typeof row["issued_on"] === "string" ? row["issued_on"] : "",
    added: Number.isFinite(addedAt) ? addedAt : 0,
    certName: row["cert_name"],
    sample: row["sample"],
  });
}

export type VaultFileRow = {
  readonly user_id: string;
  readonly id: string;
  readonly name: string;
  readonly size: number;
  readonly mime_type: string;
  readonly category: string;
  readonly doc_type: string;
  readonly issued_on: string | null;
  readonly cert_name: string;
  readonly sample: boolean;
  readonly added_at: string;
  readonly storage_path: string;
};

export function storagePath(userId: string, fileId: string): string {
  return `${userId}/${fileId}`;
}

export function isRemoteFileId(id: string): boolean {
  return FILE_ID_PATTERN.test(id);
}

/** 앱의 파일 정보를 DB 줄로 바꾼다. */
export function metaToRow(meta: VaultFileMeta, userId: string): VaultFileRow {
  return {
    user_id: userId,
    id: meta.id,
    name: meta.name.slice(0, 255),
    size: meta.size,
    mime_type: meta.type,
    category: meta.cat,
    doc_type: meta.docType,
    issued_on: /^\d{4}-\d{2}-\d{2}$/.test(meta.issued) ? meta.issued : null,
    cert_name: meta.certName,
    sample: meta.sample,
    added_at: new Date(meta.added > 0 ? meta.added : Date.now()).toISOString(),
    storage_path: storagePath(userId, meta.id),
  };
}

export type ManagerStateRow = {
  readonly user_id: string;
  readonly profile: ManagerState["profile"];
  readonly categories: ManagerState["cats"];
  readonly custom_scholarships: ManagerState["custom"];
  readonly prepared: ManagerState["prepared"];
  readonly received: ManagerState["received"];
  readonly calendar_entries: ManagerState["entries"];
};

/** 기본 카테고리는 앱에 있으니, 학생이 만든 카테고리(u_)만 저장한다. */
export function stateToRow(state: ManagerState, userId: string): ManagerStateRow {
  return {
    user_id: userId,
    profile: state.profile,
    categories: state.cats.filter((cat) => cat.id.startsWith("u_")),
    custom_scholarships: state.custom,
    prepared: state.prepared,
    received: state.received,
    calendar_entries: state.entries,
  };
}

/** DB 줄을 앱 상태로 바꾼다. 읽을 때도 형식을 다시 검사한다(모르는 값은 버린다). */
export function rowToState(row: unknown): ManagerState {
  const record = isRecord(row) ? row : {};
  return parseManagerState({
    profile: record["profile"],
    cats: record["categories"],
    custom: record["custom_scholarships"],
    prepared: record["prepared"],
    received: record["received"],
    entries: record["calendar_entries"],
  });
}

/** 계정에 저장된 상태와, 그것이 언제 것인지(updated_at). 다른 기기가 그사이 저장했는지 알아내는 데 쓴다 */
export type SavedState = { readonly state: ManagerState; readonly version: string };

/**
 * 이 버전이 모르는 내 정보의 칸. 웹에 새 칸을 더하면, 업데이트하지 않은 앱이나 오래 열어 둔 탭은 그 칸을 모른다.
 * 읽을 때 적어 두었다가 저장할 때 그대로 돌려보낸다. 버리면 옛 버전이 저장하는 순간 새 칸이 지워진다.
 */
const newerFields = new Map<string, { readonly profile: Record<string, unknown>; readonly plan: Record<string, unknown> }>();

function without(raw: unknown, known: object): Record<string, unknown> {
  return isRecord(raw) ? Object.fromEntries(Object.entries(raw).filter(([key]) => !Object.hasOwn(known, key))) : {};
}

/** 저장된 상태가 없으면 null(처음 로그인). */
export async function loadRemoteState(client: SupabaseClient, userId: string): Promise<SavedState | null> {
  const { data, error } = await client
    .from("manager_states")
    .select("profile,categories,custom_scholarships,prepared,received,calendar_entries,updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    throw new RemoteStoreError("상태를 불러오지 못했어요");
  }
  newerFields.delete(userId);
  if (!data) return null;
  const state = rowToState(data);
  const profile: unknown = isRecord(data) ? data["profile"] : null;
  newerFields.set(userId, { profile: without(profile, state.profile), plan: without(isRecord(profile) ? profile["plan"] : null, state.profile.plan) });
  return { state, version: versionOf(data) };
}

function versionOf(row: unknown): string {
  const version = isRecord(row) ? row["updated_at"] : null;
  if (typeof version !== "string" || !version) throw new RemoteStoreError("저장한 때를 읽지 못했어요");
  return version;
}

/** Postgres: 같은 열쇠의 줄이 이미 있다 */
const UNIQUE_VIOLATION = "23505";

/**
 * 내가 마지막으로 본 것(version) 위에만 저장한다. 처음 저장이면 version은 null.
 * 그사이 다른 기기가 저장했으면 덮어쓰지 않고 null을 돌려준다. 저장했으면 새 version을 돌려준다.
 */
export async function saveRemoteState(
  client: SupabaseClient,
  userId: string,
  state: ManagerState,
  version: string | null,
): Promise<string | null> {
  const newer = newerFields.get(userId);
  const row = stateToRow(newer ? { ...state, profile: { ...newer.profile, ...state.profile, plan: { ...newer.plan, ...state.profile.plan } } } : state, userId);
  const table = client.from("manager_states");
  const { data, error } =
    version === null
      ? await table.insert(row).select("updated_at").maybeSingle()
      : await table.update(row).eq("user_id", userId).eq("updated_at", version).select("updated_at").maybeSingle();
  if (error) {
    if (version === null && error.code === UNIQUE_VIOLATION) return null;
    throw new RemoteStoreError("상태를 저장하지 못했어요");
  }
  return data ? versionOf(data) : null;
}

/** 휴대폰 앱은 Blob을 올리면 빈 파일이 되어, 내용(ArrayBuffer)을 그대로 넘긴다 */
export type RemoteFileStore = Omit<FileStore, "put"> & { readonly put: (meta: VaultFileMeta, body: Blob | ArrayBuffer) => Promise<void> };

/** 내 계정의 서류함. 모든 요청은 로그인 세션으로 보내고, RLS가 본인 것만 허용한다. */
export function remoteFileStore(client: SupabaseClient, userId: string): RemoteFileStore {
  const bucket = () => client.storage.from(VAULT_BUCKET);

  return {
    kind: "account",
    list: async () => {
      const { data, error } = await client
        .from("vault_files")
        .select(FILE_COLUMNS)
        .order("added_at", { ascending: false });
      if (error) {
        throw new RemoteStoreError("서류 목록을 불러오지 못했어요");
      }
      return (data ?? []).flatMap((row: unknown) => {
        const meta = rowToMeta(row);
        return meta ? [meta] : [];
      });
    },
    put: async (meta, body) => {
      if (!isRemoteFileId(meta.id)) {
        throw new RemoteStoreError("파일 이름표가 올바르지 않아요");
      }
      const path = storagePath(userId, meta.id);
      const upload = await bucket().upload(path, body, {
        contentType: bucketType(meta.type),
        upsert: true,
      });
      if (upload.error) {
        throw new RemoteStoreError("파일을 올리지 못했어요");
      }
      const { error } = await client.from("vault_files").upsert(metaToRow(meta, userId));
      if (error) {
        // 정보 저장에 실패하면 올린 파일도 지워 둘이 어긋나지 않게 한다.
        await bucket().remove([path]);
        throw new RemoteStoreError("파일 정보를 저장하지 못했어요");
      }
    },
    get: async (id) => {
      if (!isRemoteFileId(id)) return null;
      const { data, error } = await bucket().download(storagePath(userId, id));
      return error || !data ? null : data;
    },
    updateMeta: async (meta) => {
      const row = metaToRow(meta, userId);
      const { error } = await client
        .from("vault_files")
        .update({
          name: row.name,
          category: row.category,
          doc_type: row.doc_type,
          issued_on: row.issued_on,
          cert_name: row.cert_name,
        })
        .eq("user_id", userId)
        .eq("id", meta.id);
      if (error) {
        throw new RemoteStoreError("파일 정보를 고치지 못했어요");
      }
    },
    remove: async (id) => {
      const { error } = await client.from("vault_files").delete().eq("user_id", userId).eq("id", id);
      if (error) {
        throw new RemoteStoreError("파일을 지우지 못했어요");
      }
      await bucket().remove([storagePath(userId, id)]);
    },
  };
}
