import "./setup.mts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";

import { webFiles } from "../scripts/copy-web-assets.mts";
import { acceptedParts, nativeParts } from "../scripts/native-parts.mts";

const DOWNLOADED = "file:///data/user/0/zip/files/.expo-internal";
const phone = { isEnabled: true, isEmbeddedLaunch: false, createdAt: new Date("2027-01-02T00:00:00Z"), localAssets: {} as Record<string, string>, asked: 0, fetched: 0, available: true };
Object.assign(globalThis, { updatesPhone: phone, location: { pathname: `${DOWNLOADED.slice(7)}/abc.html` } });
const FAKE = `
  const phone = globalThis.updatesPhone; export const { isEnabled, isEmbeddedLaunch, createdAt, localAssets } = phone;
  export const useUpdates = () => ({ isUpdatePending: false }); export const reloadAsync = async () => {};
  export const checkForUpdateAsync = async () => { phone.asked += 1; return { isAvailable: phone.available }; };
  export const fetchUpdateAsync = async () => { phone.fetched += 1; };`;
registerHooks({
  resolve: (name, context, next) => {
    // 같은 부품을 다른 상태로 또 불러 보려고, 부르는 쪽의 꼬리표를 붙인다
    if (name === "expo-updates") return { url: `data:text/javascript,${encodeURIComponent(FAKE)}//${context.parentURL?.split("?")[1] ?? ""}`, format: "module", shortCircuit: true };
    if (name.endsWith(".json")) return { ...next(name, context), format: "json", importAttributes: { type: "json" } };
    return next(name, context);
  },
});

test("휴대폰 부품이 바뀌었으면 버전도 바뀌었다. 아니면 깔린 앱이 받고 꺼진다", () => {
  const [now, accepted] = [nativeParts(), acceptedParts()];
  assert.ok(now.parts.some((name) => name.startsWith("expo-updates@")), "부품을 찾아낸다");
  assert.ok(now.parts.some((name) => name.startsWith("expo-modules-core@")), "부품이 부르는 부품까지 찾아낸다");
  assert.deepEqual(now, accepted, "app.json의 version을 올리고 `pnpm --filter @kgu/mobile native:accept`를 돌린다. 이 코드는 업데이트로 보낼 수 없고 새 설치 파일이 필요하다");
});

test("업데이트에 담을 웹 화면의 그림과 글꼴 이름이 지금 파일과 맞다", () => {
  const saved: unknown = JSON.parse(readFileSync(new URL("../src/dom/web-files.json", import.meta.url), "utf8"));
  assert.deepEqual(saved, webFiles(), "`pnpm --filter @kgu/mobile assets`를 돌린다");
});

test("업데이트로 켜진 앱은 내려받은 폴더에서 웹 화면과 그림을 찾는다", async () => {
  // 아이폰은 앱에 원래 든 파일의 자리를 섞어서 준다. 그것이 먼저 나와도 속지 않는다
  phone.localAssets = { a: "file:///Applications/zip.app/assets/coins.webp", b: `${DOWNLOADED}/b.webp`, c: `${DOWNLOADED}/c.html` };
  const updated = (await import("../src/lib/updates.ts?updated" as string)) as typeof import("../src/lib/updates.ts");
  assert.equal(updated.webScreenUri(), `${DOWNLOADED}/c.html`);
  assert.equal(updated.updatedOn()?.getTime(), phone.createdAt.getTime());
  phone.isEmbeddedLaunch = true;
  const embedded = (await import("../src/lib/updates.ts?embedded" as string)) as typeof import("../src/lib/updates.ts");
  assert.equal(embedded.webScreenUri(), undefined, "깔 때 들어 있던 것이면 Expo가 정한 자리를 그대로 쓴다");
  assert.equal(embedded.updatedOn(), null);

  const { fileUrls } = await import("../src/dom/host.ts");
  const names = webFiles();
  assert.equal(fileUrls("src: url('/fonts/wanted-sans-rare.woff2') format('woff2')"), `src: url('./${names["fonts/wanted-sans-rare.woff2"]}') format('woff2')`);
});

test("앱을 며칠씩 켜 두어도 한 시간에 한 번만 새 버전을 묻는다", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-02T09:00:00+09:00") });
  const { askForUpdate } = (await import("../src/lib/updates.ts?asking" as string)) as typeof import("../src/lib/updates.ts");
  await askForUpdate();
  assert.equal(phone.asked, 0, "켤 때는 휴대폰이 스스로 물었다");
  t.mock.timers.tick(61 * 60_000);
  await askForUpdate();
  await askForUpdate();
  assert.deepEqual([phone.asked, phone.fetched], [1, 1]);
  t.mock.timers.tick(61 * 60_000);
  phone.available = false;
  await askForUpdate();
  assert.deepEqual([phone.asked, phone.fetched], [2, 1], "새것이 없으면 받지 않는다");
});
