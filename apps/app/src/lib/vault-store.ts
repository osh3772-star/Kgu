import type { VaultFileMeta } from "./manager-engine.ts";

/**
 * 서류함 저장소 모양. 브라우저(vault-db.ts의 localFileStore)와 내 계정(vault-remote.ts의 remoteFileStore)이
 * 같은 모양이라 화면·백업·예시 파일 코드는 어디에 저장되는지 몰라도 된다.
 * 브라우저 전용 API(IndexedDB 등)를 쓰지 않아 node 테스트에서도 불러올 수 있다.
 */

/** indexeddb·memory = 이 브라우저, account = 로그인한 내 계정(Supabase) */
export type VaultStorage = "indexeddb" | "memory" | "account";

export type FileStore = {
  readonly kind: VaultStorage;
  /** 최근에 넣은 순서 */
  readonly list: () => Promise<VaultFileMeta[]>;
  readonly put: (meta: VaultFileMeta, blob: Blob) => Promise<void>;
  readonly get: (id: string) => Promise<Blob | null>;
  readonly updateMeta: (meta: VaultFileMeta) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
};
