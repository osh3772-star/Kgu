import { categoryForDocName } from "@/lib/manager-engine";
import { useRouter } from "expo-router";
import { useCallback } from "react";

import { say } from "~/components/toast";
import { attachFile } from "~/lib/actions";
import { importFile } from "~/lib/documents";
import { manager } from "~/state";

/** 신청서는 학교나 재단이 준 파일을 그대로 써야 해서 찍지 않고 고른다. 나머지는 종이를 찍는다 */
export const fillsBy = (docName: string): "file" | "photo" => (/신청서|지원서/.test(docName) ? "file" : "photo");

/** 모자란 서류를 채운다. 서류 이름에 맞는 방법(고르기나 찍기)을 연다 */
export function useFillDoc(): (docName: string, cat?: string) => void {
  const router = useRouter();
  return useCallback(
    (docName, cat = categoryForDocName(docName)) => {
      if (fillsBy(docName) === "photo") return router.push({ pathname: "/scan", params: { doc: docName } });
      void importFile({ docType: docName, cat }).then((added) => {
        if (added === "unsupported") return say("PDF, JPG, PNG만 넣을 수 있어요");
        if (!added) return;
        manager.set((now) => attachFile(now, added));
        say(`${docName}, 서류함에 넣었어요`);
      }, () => say("파일을 넣지 못했어요. 저장 공간을 확인해 주세요"));
    },
    [router],
  );
}
