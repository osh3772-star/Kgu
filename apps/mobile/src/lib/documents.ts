import type { VaultFileMeta } from "@/lib/manager-engine";
import { mergeBytes, type MergeBytes } from "@/lib/pdf-merge";
import { MAX_FILE_BYTES } from "@/lib/vault-db";
import { storagePath, VAULT_BUCKET } from "@/lib/vault-remote";
import * as DocumentPicker from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import { say } from "~/components/toast";
import { link } from "~/lib/account-saved";
import type { PhoneFiles } from "~/lib/cloud-files";
import { listDocument, newDocumentId, unlistDocument, type DocumentInfo } from "~/lib/document-list";
import { guessDocument } from "~/lib/document-name";
import { isHalfFile, strayFiles, TEMP_FOLDERS } from "~/lib/leftovers";
import type { Box } from "~/lib/mask";
import { pagesToPdf, type Page, type Photo } from "~/lib/pdf";
import { shareFile } from "~/lib/phone";
import { readText } from "~/lib/storage";
import { supabase } from "~/lib/supabase";

/** 서류함. 파일은 앱 폴더에 두어 다른 앱은 볼 수 없다. 로그인하면 lib/account가 내 계정 서류함과도 맞춘다 */

const EXTENSION: Readonly<Record<string, string>> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };
/** 글자가 또렷하게 읽히면서 파일이 가벼운 크기(A4를 200dpi로 스캔한 폭) */
const PAGE_WIDTH = 1654;

const folder = (): Directory => {
  const directory = new Directory(Paths.document, "documents");
  if (!directory.exists) directory.create({ intermediates: true });
  return directory;
};
/** PC에서 올린 서류는 한글·워드일 수도 있다. 형식을 모르면 이름의 끝을 쓴다 */
const extensionOf = ({ type, name }: Pick<VaultFileMeta, "type" | "name">): string => EXTENSION[type] ?? (/\.(\w{1,5})$/.exec(name)?.[1]?.toLowerCase() ?? "bin");
const fileOf = (meta: Pick<VaultFileMeta, "id" | "type" | "name">): File => new File(folder(), `${meta.id}.${extensionOf(meta)}`);
const erase = (uri: string): void => {
  const file = new File(uri);
  if (file.exists) file.delete();
};

/** 이 휴대폰에 있는 파일. 계정과 맞출 때 쓴다 */
export const phoneFiles: PhoneFiles = {
  read: async (meta) => (fileOf(meta).exists ? fileOf(meta).arrayBuffer() : null),
  erase: (meta) => erase(fileOf(meta).uri),
};

/**
 * 지난번에 앱이 도중에 꺼져서 남은 것을 지운다. 가리기 전 사진에는 주민등록번호가 보인다.
 * 앱을 켤 때 화면이 뜨기 전에 한 번만 부른다. 나중에 부르면 지금 찍는 사진을 지운다.
 */
export function sweepLeftovers(): void {
  try {
    for (const name of TEMP_FOLDERS) {
      const directory = new Directory(Paths.cache, name);
      if (directory.exists) directory.delete();
    }
    for (const item of new Directory(Paths.cache).list()) if (item instanceof File && isHalfFile(item.name)) item.delete();
    const files = folder().list().filter((item) => item instanceof File);
    const stray = new Set(strayFiles(files.map(({ name }) => name), readText("documents-v1"), readText("account-parked-v1")));
    for (const file of files) if (stray.has(file.name)) file.delete();
  } catch {
    // 못 지운 것은 다음에 켤 때 다시 지운다. 이 때문에 앱이 안 열리면 안 된다
  }
}

/** 카메라로 한 장 찍는다. 취소하면 null, 카메라를 막아 두었으면 denied */
export async function takePhoto(): Promise<Photo | "denied" | null> {
  if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) return "denied";
  const { assets } = await ImagePicker.launchCameraAsync({ quality: 1 });
  const shot = assets?.[0];
  if (!shot) return null;
  try {
    const small = await ImageManipulator.manipulate(shot.uri).resize({ width: Math.min(PAGE_WIDTH, shot.width) }).renderAsync();
    const { uri, width, height } = await small.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
    return { uri, width, height };
  } finally {
    // 줄이다 실패해도 가리기 전 원본은 남기지 않는다
    erase(shot.uri);
  }
}

async function cut(photo: Photo, { x, y, w, h }: Box): Promise<Uint8Array> {
  if (w === photo.width && h === photo.height) return new File(photo.uri).bytes();
  const piece = await ImageManipulator.manipulate(photo.uri).crop({ originX: x, originY: y, width: w, height: h }).renderAsync();
  const { uri } = await piece.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
  try {
    return await new File(uri).bytes();
  } finally {
    erase(uri);
  }
}

/** 새 파일에 다 적힐 때까지 기다린다. 적다 실패하면 반쪽 파일을 지우고 실패를 알린다 */
async function writeNew(file: File, bytes: Uint8Array): Promise<void> {
  try {
    file.create();
    await file.write(bytes);
  } catch (error) {
    erase(file.uri);
    throw error;
  }
}

/** 찍은 것들을 PDF 하나로 넣고 사진은 지운다. 가리기 전 모습이 휴대폰에 남으면 안 된다 */
export async function savePages(pages: readonly Page[], info: DocumentInfo): Promise<VaultFileMeta> {
  const bytes = await pagesToPdf(pages, cut);
  const id = newDocumentId();
  // 다 적힌 것을 확인한 다음에만 사진을 지운다. 먼저 지우면 저장 공간이 모자랄 때 서류를 통째로 잃는다
  await writeNew(fileOf({ id, type: "application/pdf", name: info.name }), bytes);
  discard(pages);
  return listDocument(id, "application/pdf", bytes.length, info);
}

export function discard(pages: readonly Page[]): void {
  for (const { photo } of pages) erase(photo.uri);
}

/** 휴대폰에 이미 있는 파일(정부24에서 받은 PDF 등)을 넣는다. 무슨 서류인지 모르면 파일 이름으로 정한다 */
export async function importFile(info?: Omit<DocumentInfo, "name">): Promise<VaultFileMeta | "unsupported" | null> {
  const { assets } = await DocumentPicker.getDocumentAsync({ type: Object.keys(EXTENSION), copyToCacheDirectory: true });
  const picked = assets?.[0];
  if (!picked) return null;
  const type = picked.mimeType ?? "";
  // 고른 파일은 이미 앱의 임시 폴더에 복사돼 있다. 넣지 않을 것이면 사본을 지운다
  if (!EXTENSION[type]) {
    erase(picked.uri);
    return "unsupported";
  }
  const source = new File(picked.uri);
  const size = picked.size ?? source.size ?? 0;
  if (size > MAX_FILE_BYTES) {
    erase(picked.uri);
    say("30MB보다 큰 파일은 넣을 수 없어요");
    return null;
  }
  const id = newDocumentId();
  const name = picked.name.normalize("NFC");
  await source.move(fileOf({ id, type, name }));
  return listDocument(id, type, size, { name, ...(info ?? guessDocument(name)) });
}

export function removeDocument(meta: VaultFileMeta): void {
  phoneFiles.erase(meta);
  unlistDocument(meta);
}

/** 이 휴대폰의 파일. PC에서 올린 것이라 아직 없으면 내 계정에서 내려받는다 */
async function bring(meta: VaultFileMeta): Promise<File> {
  const file = fileOf(meta);
  if (file.exists) return file;
  const owner = link.get()?.userId;
  if (!supabase || !owner) throw new Error("휴대폰에도 계정에도 없는 파일이에요");
  const { data, error } = await supabase.storage.from(VAULT_BUCKET).createSignedUrl(storagePath(owner, meta.id), 60);
  if (error) throw error;
  // 받다가 끊기면 반쪽 파일이 남는다. 다 받은 뒤에 서류함으로 옮긴다
  const part = new File(Paths.cache, `${meta.id}.part`);
  erase(part.uri);
  await File.downloadFileAsync(data.signedUrl, part);
  await part.move(file);
  return file;
}

/** 보낼 파일을 잠깐 두는 빈 폴더. 다음에 보낼 때나 앱을 켤 때 비운다 */
function sendFolder(): Directory {
  const out = new Directory(Paths.cache, "send");
  if (out.exists) out.delete();
  out.create();
  return out;
}

/** 고른 서류를 순서대로 PDF 하나로 합쳐 보낸다. 잘되면 null, 안 되면 까닭을 돌려준다 */
export async function sendMerged(files: readonly VaultFileMeta[], fileName: string): Promise<string | null> {
  const inputs: MergeBytes[] = [];
  for (const meta of files) {
    const file = await bring(meta).catch(() => null);
    if (!file) return `${meta.docType || meta.name}: 파일을 가져오지 못했어요. 인터넷을 확인하고 다시 눌러 주세요`;
    inputs.push({ name: meta.docType || meta.name, type: meta.type, bytes: await file.bytes() });
  }
  const result = await mergeBytes(inputs);
  if (result.status === "error") return result.message;
  // 빈 칸이 있으면 이름에 "[학번]"이 들어 있다. 주소에 쓸 수 없는 글자는 뺀다
  const out = new File(sendFolder(), fileName.replace(/[\\/:*?"<>|[\]#%]/g, ""));
  await writeNew(out, result.bytes);
  await shareFile(out.uri, "application/pdf");
  return null;
}

/** 메일·카카오톡·파일 앱으로 보낸다. 열어 보는 것도 여기서 한다. 받는 사람이 알아보게 서류 이름을 붙인다 */
export async function sendDocument(meta: VaultFileMeta): Promise<void> {
  try {
    const file = await bring(meta);
    const out = sendFolder();
    const extension = `.${extensionOf(meta)}`;
    const name = (meta.docType || meta.name).replace(/[\\/:*?"<>|#%]/g, "_");
    const copy = new File(out, name.toLowerCase().endsWith(extension) ? name : `${name}${extension}`);
    await file.copy(copy);
    await shareFile(copy.uri, meta.type);
  } catch {
    say("서류를 가져오지 못했어요. 인터넷을 확인하고 다시 눌러 주세요");
  }
}
