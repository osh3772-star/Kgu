import type { VaultFileMeta } from "@/lib/manager-engine.ts";
import { hasAccountRoom } from "@/lib/vault-store.ts";

import type { Store } from "~/lib/store.ts";

/** 계정 서류함에 아직 하지 못한 일. 끊겨 있거나 앱이 꺼져도 남아 있다가 다음에 한다 */
export type FileJobs = { readonly up: readonly string[]; readonly gone: readonly string[] };
export const NO_JOBS: FileJobs = { up: [], gone: [] };

/**
 * 서류를 지웠다. 아직 올릴 것으로 적혀 있어도 계정에서 지우는 일을 꼭 남긴다.
 * 다 올라갔는데 답만 못 받은 것일 수 있어서, 올리기만 그만두면 지운 서류가 계정에 남아 다시 나타난다.
 */
export const dropFile = (now: FileJobs, id: string): FileJobs => ({ up: now.up.filter((item) => item !== id), gone: [...now.gone.filter((item) => item !== id), id] });

/** 이 휴대폰에 있는 파일 */
export type PhoneFiles = {
  readonly read: (file: VaultFileMeta) => Promise<ArrayBuffer | null>;
  readonly erase: (file: VaultFileMeta) => void;
};
/** 계정 서류함에 있는 파일 */
export type AccountFiles = {
  readonly list: () => Promise<VaultFileMeta[]>;
  readonly put: (file: VaultFileMeta, bytes: ArrayBuffer) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
};

type Work = {
  readonly documents: Store<readonly VaultFileMeta[]>;
  readonly jobs: Store<FileJobs>;
  readonly phone: PhoneFiles;
  readonly account: AccountFiles;
  /** 그사이 다른 사람으로 바뀌었으면 거짓 */
  readonly stillHere: () => boolean;
};

/**
 * 휴대폰 서류함과 계정 서류함을 맞춘다: 지운 것을 지우고, 찍은 것을 올리고, PC에서 올린 것을 목록에 넣는다.
 * 자리가 없어 못 올린 것은 할 일(up)에 그대로 남는다. 휴대폰에는 있으므로 잃지 않는다.
 */
export async function syncFiles({ documents, jobs, phone, account, stillHere }: Work): Promise<void> {
  const finish = (kind: keyof FileJobs, id: string): void => jobs.set((now) => ({ ...now, [kind]: now[kind].filter((item) => item !== id) }));

  for (const id of jobs.get().gone) {
    await account.remove(id);
    if (!stillHere()) return;
    finish("gone", id);
  }
  let listed = await account.list();
  for (const id of jobs.get().up) {
    if (!stillHere()) return;
    const file = documents.get().find((item) => item.id === id);
    // 그사이 지웠거나, 지난번에 올렸는데 답만 못 받은 것
    if (!file || listed.some((item) => item.id === id)) {
      finish("up", id);
      continue;
    }
    if (!hasAccountRoom(listed, file.size)) continue;
    const bytes = await phone.read(file);
    if (bytes) {
      await account.put(file, bytes);
      if (!stillHere()) return;
      listed = [file, ...listed];
    } else {
      documents.set((now) => now.filter((item) => item.id !== id));
    }
    finish("up", id);
  }
  if (!stillHere()) return;

  const { up, gone } = jobs.get();
  const inAccount = new Set(listed.map(({ id }) => id));
  // 계정에 없고 올릴 것도 아니면 PC에서 지운 것이다. 휴대폰의 사본도 지운다
  documents.get().filter(({ id }) => !inAccount.has(id) && !up.includes(id)).forEach(phone.erase);
  documents.set((now) => {
    const next = [...now.filter(({ id }) => up.includes(id)), ...listed.filter(({ id }) => !gone.includes(id) && !up.includes(id))].sort((a, b) => b.added - a.added);
    return JSON.stringify(next) === JSON.stringify(now) ? now : next;
  });
}
