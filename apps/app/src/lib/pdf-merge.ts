import { mergeable } from "./mirae-submit.ts";

/**
 * 고른 파일(PDF·JPG·PNG)을 순서대로 PDF 하나로 합친다. 브라우저 안에서만 돌고 서버로 보내지 않는다.
 * pdf-lib는 이 함수를 부를 때만 불러온다(첫 화면 번들에 넣지 않음).
 * 웹 번들(Metro)은 pdf-lib의 기본 진입점이 쓰는 tslib 기본 가져오기를 풀지 못해서,
 * tslib가 들어 있는 미리 묶인 ESM 파일을 쓴다. 테스트(Node)는 기본 진입점을 넣어 부른다.
 */
type PdfLib = typeof import("pdf-lib");

export const loadPdfLib = (): Promise<PdfLib> => import("pdf-lib/dist/pdf-lib.esm.min.js");
export type MergeInput = { readonly name: string; readonly type: string; readonly blob: Blob };

export type MergeResult =
  | { readonly status: "ok"; readonly blob: Blob; readonly pages: number }
  | { readonly status: "error"; readonly message: string };

const A4: readonly [number, number] = [595.28, 841.89];
const MARGIN = 24;

export async function mergeToPdf(
  inputs: readonly MergeInput[],
  load: () => Promise<PdfLib> = loadPdfLib,
): Promise<MergeResult> {
  if (inputs.length === 0) return { status: "error", message: "합칠 파일을 골라 주세요" };
  const { PDFDocument } = await load();
  const out = await PDFDocument.create();
  for (const input of inputs) {
    const kind = mergeable(input.type, input.name);
    if (!kind) return { status: "error", message: `${input.name}: PDF·JPG·PNG만 합칠 수 있어요` };
    const bytes = new Uint8Array(await input.blob.arrayBuffer());
    try {
      if (kind === "pdf") {
        const source = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const pages = await out.copyPages(source, source.getPageIndices());
        for (const page of pages) out.addPage(page);
      } else {
        const image = kind === "jpg" ? await out.embedJpg(bytes) : await out.embedPng(bytes);
        const page = out.addPage([A4[0], A4[1]]);
        const scale = Math.min((A4[0] - MARGIN * 2) / image.width, (A4[1] - MARGIN * 2) / image.height, 1);
        const width = image.width * scale;
        const height = image.height * scale;
        page.drawImage(image, { x: (A4[0] - width) / 2, y: (A4[1] - height) / 2, width, height });
      }
    } catch {
      return { status: "error", message: `${input.name}: 파일을 읽지 못했어요(암호가 걸렸거나 손상된 파일일 수 있어요)` };
    }
  }
  const bytes = await out.save();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return { status: "ok", blob: new Blob([copy.buffer], { type: "application/pdf" }), pages: out.getPageCount() };
}
