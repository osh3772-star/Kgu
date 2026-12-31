import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

import { saved } from "./setup.mts";

/**
 * 휴대폰에서만 도는 코드를 가짜 부품으로 돌려 본다. PC 미리보기는 *.web.ts를 쓰므로 여기 말고는 시험되지 않는다.
 * 가짜 부품은 진짜(Expo 58)처럼 쓰기를 기다리게 하고, 원하면 실패한다.
 */
const phone = { files: new Map<string, number>(), failWrite: false, failResize: false, shared: [] as string[], dismissed: [] as string[], picked: null as object | null };
(globalThis as { phone?: typeof phone }).phone = phone;

const FAKES: Readonly<Record<string, string>> = {
  "expo-file-system": `
    const { files } = globalThis.phone; const join = (parts) => parts.map((part) => part.uri ?? part).join("/"); const later = () => new Promise((done) => setTimeout(done, 5));
    export class File { constructor(...parts) { this.uri = join(parts); } get exists() { return files.has(this.uri); } get size() { return files.get(this.uri); } get name() { return this.uri.split("/").pop(); }
      create() { if (this.exists) throw new Error("이미 있음"); files.set(this.uri, 0); } delete() { if (!files.delete(this.uri)) throw new Error("없는 파일"); }
      async write(bytes) { await later(); if (globalThis.phone.failWrite) throw new Error("저장 공간이 모자람"); files.set(this.uri, bytes.length); }
      async bytes() { await later(); if (!this.exists) throw new Error("없는 파일"); return new Uint8Array(Buffer.from("/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==", "base64")); }
      async move(to) { files.set(to.uri, files.get(this.uri)); files.delete(this.uri); } }
    export class Directory { constructor(...parts) { this.uri = join(parts); } get exists() { return true; } create() {} delete() { for (const uri of files.keys()) if (uri.startsWith(this.uri + "/")) files.delete(uri); } list() { return []; } }
    export const Paths = { document: "doc", cache: "cache" };`,
  "expo-image-manipulator": `
    let count = 0; export const SaveFormat = { JPEG: "jpeg" };
    const work = { resize: () => work, crop: () => work, renderAsync: async () => { if (globalThis.phone.failResize) throw new Error("메모리가 모자람"); return { saveAsync: async () => { const uri = "cache/ImageManipulator/" + (count += 1) + ".jpg"; globalThis.phone.files.set(uri, 1); return { uri, width: 100, height: 140 }; } }; } };
    export const ImageManipulator = { manipulate: () => work };`,
  "expo-image-picker": `export const requestCameraPermissionsAsync = async () => ({ granted: true }); export const launchCameraAsync = async () => { globalThis.phone.files.set("cache/ImagePicker/shot.jpg", 1); return { assets: [{ uri: "cache/ImagePicker/shot.jpg", width: 3000, height: 4000 }] }; };`,
  "expo-document-picker": `export const getDocumentAsync = async () => { const { picked } = globalThis.phone; globalThis.phone.files.set(picked.uri, 1); return { assets: [picked] }; };`,
  "expo-notifications": `export const setNotificationHandler = () => {}; export const dismissNotificationAsync = async (id) => void globalThis.phone.dismissed.push(id);`,
  "react-native": `export const Platform = { OS: "android" };`,
  "~/components/toast": `export const say = () => {};`,
  "~/lib/phone": `export const shareFile = async (uri) => void globalThis.phone.shared.push(uri + " " + globalThis.phone.files.get(uri));`,
  "~/lib/supabase": `export const supabase = null;`,
};
registerHooks({
  resolve: (name, context, next) => (FAKES[name] ? { url: `data:text/javascript,${encodeURIComponent(FAKES[name])}`, format: "module", shortCircuit: true } : next(name, context)),
});

const documents = await import("../src/lib/documents.ts");
const store = await import("../src/state.ts");
const notify = await import("../src/lib/notify.ts");
const info = { name: "등본.pdf", cat: "income", docType: "주민등록등본" };
const left = (): string[] => [...phone.files.keys()];

beforeEach(() => {
  saved.clear();
  phone.files.clear();
  Object.assign(phone, { failWrite: false, failResize: false, shared: [], dismissed: [], picked: null });
  store.documents.set(() => []);
});

async function shoot() {
  const photo = await documents.takePhoto();
  assert.ok(photo && photo !== "denied");
  return { photo, hidden: [] };
}

test("찍은 원본은 줄인 뒤 바로 지우고, 줄이다 실패해도 남기지 않는다", async () => {
  await shoot();
  assert.deepEqual(left().filter((uri) => uri.includes("ImagePicker")), []);
  phone.failResize = true;
  await assert.rejects(documents.takePhoto());
  assert.deepEqual(left().filter((uri) => uri.includes("ImagePicker")), []);
});

test("PDF가 다 적힌 뒤에 서류함에 올리고 사진을 지운다", async () => {
  const meta = await documents.savePages([await shoot()], info);
  assert.deepEqual(left(), [`doc/documents/${meta.id}.pdf`]);
  assert.equal(phone.files.get(`doc/documents/${meta.id}.pdf`), meta.size, "빈 파일이 아니다");
  assert.equal(store.documents.get().length, 1);
});

test("저장 공간이 모자라 PDF를 못 적으면 실패를 알리고, 사진을 지키고, 빈 서류를 올리지 않는다", async () => {
  const page = await shoot();
  phone.failWrite = true;
  await assert.rejects(documents.savePages([page], info));
  assert.deepEqual(left(), [page.photo.uri]);
  assert.deepEqual(store.documents.get(), []);
});

test("합친 PDF도 다 적힌 뒤에 보낸다", async () => {
  const meta = await documents.savePages([await shoot()], info);
  assert.equal(await documents.sendMerged([{ ...meta, type: "image/jpeg", name: "a.jpg" }], "[이름]_미래잡끼.pdf").catch(String), "주민등록등본: 파일을 가져오지 못했어요. 인터넷을 확인하고 다시 눌러 주세요");
  phone.files.set(`doc/documents/${meta.id}.jpg`, 1);
  assert.equal(await documents.sendMerged([{ ...meta, type: "image/jpeg", name: "a.jpg" }], "[이름]_미래잡끼.pdf"), null);
  assert.match(phone.shared[0] ?? "", /^cache\/send\/이름_미래잡끼\.pdf [1-9]\d+$/);
});

test("넣을 수 없는 파일을 고르면 임시 사본을 지운다", async () => {
  phone.picked = { uri: "cache/DocumentPicker/a.hwp", name: "a.hwp", mimeType: "application/x-hwp", size: 10 };
  assert.equal(await documents.importFile(), "unsupported");
  phone.picked = { uri: "cache/DocumentPicker/b.pdf", name: "b.pdf", mimeType: "application/pdf", size: 31 * 1024 * 1024 };
  assert.equal(await documents.importFile(), null);
  assert.deepEqual(left(), []);
});

test("앱이 꺼진 채 받은 알림 단추(글자로만 온다)도 읽고, 누른 알림을 치운다", async () => {
  const alarm = { id: "nat1@2027-01-07:3", at: 1, title: "3일 남음: 국가장학금", body: "", sid: "nat1" };
  const response = (content: object) => ({ actionIdentifier: "applied", notification: { request: { identifier: alarm.id, content } } }) as unknown as Parameters<typeof notify.readAnswer>[0];
  assert.deepEqual(notify.readAnswer(response({ dataString: JSON.stringify({ alarm }) })), { alarm, choice: "applied" });
  assert.deepEqual(notify.readAnswer(response({ data: { alarm } })), { alarm, choice: "applied" });
  for (const content of [{}, { dataString: "{" }, { dataString: "null" }, { data: null }]) assert.equal(notify.readAnswer(response(content)), null);
  await notify.clearAnswered(response({}));
  assert.deepEqual(phone.dismissed, [alarm.id]);
});
