import { loadPdfLib } from "@/lib/pdf-merge.ts";

import { cutAround, toPixels, type Box } from "~/lib/mask.ts";

export type Photo = { readonly uri: string; readonly width: number; readonly height: number };
/** 찍은 한 장과, 그 위에서 가린 칸들 */
export type Page = { readonly photo: Photo; readonly hidden: readonly Box[] };

const A4 = [595.28, 841.89] as const;

/** 찍은 것들을 A4 PDF 하나로 묶는다. cut은 사진에서 한 조각을 JPEG로 잘라 주는 일(휴대폰과 PC가 다르다) */
export async function pagesToPdf(pages: readonly Page[], cut: (photo: Photo, piece: Box) => Promise<Uint8Array>, load = loadPdfLib): Promise<Uint8Array> {
  const { PDFDocument, rgb } = await load();
  const pdf = await PDFDocument.create();
  for (const { photo, hidden } of pages) {
    const [width, height] = photo.width > photo.height ? [A4[1], A4[0]] : A4;
    const scale = Math.min(width / photo.width, height / photo.height);
    const left = (width - photo.width * scale) / 2;
    const top = (height + photo.height * scale) / 2;
    const place = ({ x, y, w, h }: Box) => ({ x: left + x * scale, y: top - (y + h) * scale, width: w * scale, height: h * scale });
    const page = pdf.addPage([width, height]);
    const boxes = hidden.map((box) => toPixels(box, photo.width, photo.height));
    for (const piece of cutAround(boxes, photo.width, photo.height)) {
      page.drawImage(await pdf.embedJpg(await cut(photo, piece)), place(piece));
    }
    for (const box of boxes) page.drawRectangle({ ...place(box), color: rgb(0, 0, 0) });
  }
  return pdf.save();
}
