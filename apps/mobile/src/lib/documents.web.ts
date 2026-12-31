import type { VaultFileMeta } from "@/lib/manager-engine";

import { mergeBytes } from "@/lib/pdf-merge";
import { remoteFileStore } from "@/lib/vault-remote";

import { say } from "~/components/toast";
import { link } from "~/lib/account-saved";
import type { PhoneFiles } from "~/lib/cloud-files";
import { listDocument, newDocumentId, unlistDocument, type DocumentInfo } from "~/lib/document-list";
import { guessDocument } from "~/lib/document-name";
import type { Box } from "~/lib/mask";
import { pagesToPdf, type Page, type Photo } from "~/lib/pdf";
import { shareFile } from "~/lib/phone";
import { supabase } from "~/lib/supabase";

/** PC 미리보기용. 카메라 대신 가짜 등본 그림을 그려 주고, 만든 PDF는 시험이 볼 수 있게 들고 있는다 */

const made = ((globalThis as { madePdf?: Map<string, Uint8Array> }).madePdf ??= new Map<string, Uint8Array>());
const [WIDTH, HEIGHT] = [827, 1170];

function paper(width: number, height: number, draw: (paint: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [width, height];
  const paint = canvas.getContext("2d");
  if (paint) draw(paint);
  return canvas;
}

export const sweepLeftovers = (): void => undefined;

export async function takePhoto(): Promise<Photo | "denied" | null> {
  const canvas = paper(WIDTH, HEIGHT, (paint) => {
    paint.fillStyle = "#fbfaf6";
    paint.fillRect(0, 0, WIDTH, HEIGHT);
    paint.strokeStyle = "#9aa3ad";
    paint.fillStyle = "#222222";
    paint.font = "bold 46px sans-serif";
    paint.textAlign = "center";
    paint.fillText("주민등록표 (등본)", WIDTH / 2, 120);
    paint.textAlign = "left";
    paint.font = "27px sans-serif";
    [["세대주", "김경기"], ["주민등록번호", "050101 - 0000000"], ["주소", "경기도 수원시 영통구 광교산로"], ["전입일", "2024년 2월 20일"], ["발급일", "2026년 12월 30일"]].forEach(([name = "", value = ""], at) => {
      paint.strokeRect(70, 190 + at * 84, WIDTH - 140, 84);
      paint.fillText(name, 95, 242 + at * 84);
      paint.fillText(value, 310, 242 + at * 84);
    });
    paint.fillStyle = "#8b95a1";
    paint.fillText("시험용으로 그린 가짜 서류입니다", 95, 700);
  });
  return { uri: canvas.toDataURL("image/jpeg", 0.92), width: WIDTH, height: HEIGHT };
}

async function cut(photo: Photo, { x, y, w, h }: Box): Promise<Uint8Array> {
  const image = await createImageBitmap(await (await fetch(photo.uri)).blob());
  const canvas = paper(w, h, (paint) => paint.drawImage(image, -x, -y));
  return new Uint8Array(await (await fetch(canvas.toDataURL("image/jpeg", 0.9))).arrayBuffer());
}

export const phoneFiles: PhoneFiles = {
  read: async ({ id }) => {
    const bytes = made.get(id);
    return bytes ? new Uint8Array(bytes).buffer : null;
  },
  erase: ({ id }) => void made.delete(id),
};

function add(bytes: Uint8Array, info: DocumentInfo): VaultFileMeta {
  const id = newDocumentId();
  made.set(id, bytes);
  return listDocument(id, "application/pdf", bytes.length, info);
}

export const savePages = async (pages: readonly Page[], info: DocumentInfo): Promise<VaultFileMeta> => add(await pagesToPdf(pages, cut), info);
export const discard = (_pages: readonly Page[]): void => undefined;
export async function importFile(info?: Omit<DocumentInfo, "name">): Promise<VaultFileMeta | "unsupported" | null> {
  if (info) {
    const photo = await takePhoto();
    const pdf = photo && photo !== "denied" ? await pagesToPdf([{ photo, hidden: [] }], cut) : new Uint8Array();
    return add(pdf, { name: `${info.docType}.pdf`, ...info });
  }
  const name = "주민등록등본_정부24.pdf";
  return add(new TextEncoder().encode("%PDF-1.4 시험 파일"), { name, ...guessDocument(name) });
}
export async function sendMerged(files: readonly VaultFileMeta[], fileName: string): Promise<string | null> {
  const result = await mergeBytes(files.map((meta) => ({ name: meta.docType || meta.name, type: meta.type, bytes: made.get(meta.id) ?? new Uint8Array() })));
  if (result.status === "error") return result.message;
  made.set("merged", result.bytes);
  await shareFile(`${fileName} ${result.pages}쪽`, "application/pdf");
  return null;
}
export function removeDocument(meta: VaultFileMeta): void {
  phoneFiles.erase(meta);
  unlistDocument(meta);
}
export async function sendDocument(meta: VaultFileMeta): Promise<void> {
  const owner = link.get()?.userId;
  const blob = made.has(meta.id) || !supabase || !owner ? null : await remoteFileStore(supabase, owner).get(meta.id);
  if (blob) made.set(meta.id, new Uint8Array(await blob.arrayBuffer()));
  if (made.has(meta.id)) await shareFile(meta.name, meta.type);
  else say("서류를 가져오지 못했어요. 인터넷을 확인하고 다시 눌러 주세요");
}
