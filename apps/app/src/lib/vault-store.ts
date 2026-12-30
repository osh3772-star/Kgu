import type { VaultFileMeta } from "./manager-engine.ts";

/**
 * 서류함 저장소 모양. 브라우저(vault-db.ts의 localFileStore)와 내 계정(vault-remote.ts의 remoteFileStore)이
 * 같은 모양이라 화면·백업·예시 파일 코드는 어디에 저장되는지 몰라도 된다.
 * 브라우저 전용 API(IndexedDB 등)를 쓰지 않아 node 테스트에서도 불러올 수 있다.
 */

/** indexeddb·memory = 이 브라우저, account = 로그인한 내 계정(Supabase) */
export type VaultStorage = "indexeddb" | "memory" | "account";

/** 계정 버킷(vault)이 그대로 받는 형식. supabase/migrations/20261220000000_storage_and_state_hardening.sql과 같아야 한다 */
const BUCKET_TYPES: ReadonlySet<string> = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/haansofthwp",
  "application/x-hwp",
  "application/octet-stream",
]);

/** 계정에 올릴 때 쓸 형식. 한글(hwpx)·아이폰 사진(heic)·엑셀처럼 목록에 없는 문서는 내용을 풀지 않는 일반 파일로 올린다 */
export function bucketType(type: string): string {
  const [base = ""] = type.toLowerCase().split(";");
  return BUCKET_TYPES.has(base.trim()) ? base.trim() : "application/octet-stream";
}

const UNSAFE_TYPE = /svg|html|javascript|x-msdownload/i;
const UNSAFE_NAME = /\.(svgz?|x?html?|m?js|exe|msi|bat|cmd|com|scr|ps1|vbs|jar|apk)$/i;

/** 열면 실행될 수 있는 파일. 이 브라우저에도 계정에도 받지 않는다 */
export function isUnsafeFile(file: { readonly name: string; readonly type: string }): boolean {
  return UNSAFE_TYPE.test(file.type) || UNSAFE_NAME.test(file.name.trim());
}

/** 계정 서류함의 한 사람 몫. supabase/migrations/20261230000000_vault_quota.sql과 같아야 한다 */
const ACCOUNT_FILES_MAX = 100;
const ACCOUNT_BYTES_MAX = 200 * 1024 * 1024;

/** 계정에 이 파일을 더 올릴 자리가 있는지 */
export function hasAccountRoom(files: readonly { readonly size: number }[], size: number): boolean {
  return files.length < ACCOUNT_FILES_MAX && files.reduce((sum, file) => sum + file.size, 0) + size <= ACCOUNT_BYTES_MAX;
}

export type FileStore = {
  readonly kind: VaultStorage;
  /** 최근에 넣은 순서 */
  readonly list: () => Promise<VaultFileMeta[]>;
  readonly put: (meta: VaultFileMeta, blob: Blob) => Promise<void>;
  readonly get: (id: string) => Promise<Blob | null>;
  readonly updateMeta: (meta: VaultFileMeta) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
};
