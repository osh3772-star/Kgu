import type { VaultFileMeta } from "@/lib/manager-engine.ts";
import { defaultPart, mergeable, missingParts, orderParts, type SubmitPart } from "@/lib/mirae-submit.ts";

export type SubmitFile = { readonly file: VaultFileMeta; readonly part: SubmitPart };

/** 서류함에서 미래잡끼 유형 1에 낼 만한 파일. 공고가 정한 순서(신청서, 사본, 통장)로 준다. 같은 칸은 먼저 넣은 것부터 */
export function submitFiles(files: readonly VaultFileMeta[]): SubmitFile[] {
  return orderParts(
    [...files]
      .sort((a, b) => a.added - b.added)
      .flatMap((file) => {
        const part = defaultPart(file);
        return part && !file.sample && mergeable(file.type, file.name) ? [{ file, part }] : [];
      }),
  );
}

export const lackingParts = (files: readonly SubmitFile[]): SubmitPart[] => missingParts(files);

/** 빈 칸을 채울 서류의 이름 */
export const PART_DOC: Readonly<Record<SubmitPart, string>> = { form: "장학금 신청서", copy: "자격증 사본", bank: "통장 사본" };
