import type { VaultFileMeta } from "@/lib/manager-engine";

import { jobs, link } from "~/lib/account-saved";
import { dropFile } from "~/lib/cloud-files";
import { documents } from "~/state";

/** 서류함의 목록. 로그인한 사람의 것이면 계정에서 할 일도 같이 적는다(올리고 지우는 것은 lib/account-engine이 한다) */

export type DocumentInfo = { readonly name: string; readonly cat: string; readonly docType: string };

export const newDocumentId = (): string => `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function listDocument(id: string, type: string, size: number, info: DocumentInfo): VaultFileMeta {
  const meta: VaultFileMeta = { ...info, id, type, size, issued: "", added: Date.now(), certName: "", sample: false };
  documents.set((now) => [meta, ...now]);
  if (link.get()) jobs.set((now) => ({ ...now, up: [...now.up, id] }));
  return meta;
}

export function unlistDocument({ id }: VaultFileMeta): void {
  documents.set((now) => now.filter((item) => item.id !== id));
  if (link.get()) jobs.set((now) => dropFile(now, id));
}
