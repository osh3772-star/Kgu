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

/** 휴대폰 앱에서는 파일 내용으로 Blob을 만들 수 없어 내용을 그대로 주고받는다 */
export type MergeBytes = { readonly name: string; readonly type: string; readonly bytes: Uint8Array };

export type MergeResult =
  | { readonly status: "ok"; readonly blob: Blob; readonly pages: number }
  | { readonly status: "error"; readonly message: string };

const A4: readonly [number, number] = [595.28, 841.89];
const MARGIN = 24;

/**
 * 휴대폰은 세로로 찍은 사진을 눕혀 저장하고 "오른쪽으로 90도 돌려 보라"고 따로 적어 둔다(EXIF 방향).
 * PDF는 그 표시를 읽지 않아 서류가 옆으로 누우므로, 오른쪽으로 몇 도 돌려야 하는지 읽는다.
 */
export function turnOf(jpeg: Uint8Array): 0 | 90 | 180 | 270 {
  const view = new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength);
  try {
    for (let at = 2; view.getUint8(at) === 0xff; at += 2 + view.getUint16(at + 2)) {
      if (view.getUint8(at + 1) === 0xda) return 0;
      // APP1 안의 "Exif\0\0"
      if (view.getUint8(at + 1) !== 0xe1 || view.getUint32(at + 4) !== 0x45786966) continue;
      const tiff = at + 10;
      const little = view.getUint16(tiff) === 0x4949;
      const list = tiff + view.getUint32(tiff + 4, little);
      for (let index = 0; index < view.getUint16(list, little); index += 1) {
        const entry = list + 2 + index * 12;
        if (view.getUint16(entry, little) === 0x0112) return ({ 3: 180, 6: 90, 8: 270 } as const)[view.getUint16(entry + 8, little) as 3 | 6 | 8] ?? 0;
      }
      return 0;
    }
  } catch {
    // 끝까지 읽지 못한 파일은 돌리지 않는다
  }
  return 0;
}

export async function mergeBytes(
  inputs: readonly MergeBytes[],
  load: () => Promise<PdfLib> = loadPdfLib,
): Promise<{ readonly status: "ok"; readonly bytes: Uint8Array; readonly pages: number } | { readonly status: "error"; readonly message: string }> {
  if (inputs.length === 0) return { status: "error", message: "합칠 파일을 골라 주세요" };
  const { PDFDocument, degrees } = await load();
  const out = await PDFDocument.create();
  for (const input of inputs) {
    const kind = mergeable(input.type, input.name);
    if (!kind) return { status: "error", message: `${input.name}: PDF·JPG·PNG만 합칠 수 있어요` };
    const { bytes } = input;
    try {
      if (kind === "pdf") {
        const source = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const pages = await out.copyPages(source, source.getPageIndices());
        for (const page of pages) out.addPage(page);
      } else {
        const image = kind === "jpg" ? await out.embedJpg(bytes) : await out.embedPng(bytes);
        const page = out.addPage([A4[0], A4[1]]);
        const turn = kind === "jpg" ? turnOf(bytes) : 0;
        const sideways = turn === 90 || turn === 270;
        const [seenWidth, seenHeight] = sideways ? [image.height, image.width] : [image.width, image.height];
        const scale = Math.min((A4[0] - MARGIN * 2) / seenWidth, (A4[1] - MARGIN * 2) / seenHeight, 1);
        const [width, height] = [image.width * scale, image.height * scale];
        const [left, bottom] = [(A4[0] - seenWidth * scale) / 2, (A4[1] - seenHeight * scale) / 2];
        // PDF는 그림의 왼쪽 아래를 붙잡고 왼쪽으로 돌린다. 돌린 뒤에 가운데에 오도록 붙잡는 자리를 옮긴다
        page.drawImage(image, {
          x: left + (turn === 180 ? width : turn === 270 ? height : 0),
          y: bottom + (turn === 180 ? height : turn === 90 ? width : 0),
          width,
          height,
          rotate: degrees(-turn),
        });
      }
    } catch {
      return { status: "error", message: `${input.name}: 파일을 읽지 못했어요(암호가 걸렸거나 손상된 파일일 수 있어요)` };
    }
  }
  return { status: "ok", bytes: await out.save(), pages: out.getPageCount() };
}

export async function mergeToPdf(inputs: readonly MergeInput[], load: () => Promise<PdfLib> = loadPdfLib): Promise<MergeResult> {
  const result = await mergeBytes(await Promise.all(inputs.map(async ({ name, type, blob }) => ({ name, type, bytes: new Uint8Array(await blob.arrayBuffer()) }))), load);
  if (result.status === "error") return result;
  const copy = new Uint8Array(result.bytes.byteLength);
  copy.set(result.bytes);
  return { status: "ok", blob: new Blob([copy.buffer], { type: "application/pdf" }), pages: result.pages };
}
