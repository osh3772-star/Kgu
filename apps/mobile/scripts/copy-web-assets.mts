import { createHash } from "node:crypto";
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

/** 앱 안의 웹 화면이 쓰는 글꼴과 그림을 웹 폴더에서 가져온다. 두 벌을 따로 관리하지 않으려고 Git에는 넣지 않는다 */
const app = join(import.meta.dirname, "..");
const web = join(app, "../app/public");
const FOLDERS = ["fonts", "zip"];

/**
 * 업데이트로 받은 웹 화면이 쓸 파일 이름. 업데이트는 모든 파일을 한 폴더에 내려받으므로, 겹치지 않게 내용의 지문을 이름으로 쓴다.
 * 내용이 바뀌면 이름도 바뀌어 새로 받는다.
 */
export const webFiles = (): Record<string, string> =>
  Object.fromEntries(
    FOLDERS.flatMap((folder) => readdirSync(join(web, folder)).filter((name) => !name.endsWith(".txt")).sort().map((name) => {
      const path = `${folder}/${name}`;
      return [path, `web-${createHash("md5").update(readFileSync(join(web, path))).digest("hex")}${extname(name)}`];
    })),
  );

if (import.meta.main) {
  for (const name of FOLDERS) {
    rmSync(join(app, "public", name), { recursive: true, force: true });
    cpSync(join(web, name), join(app, "public", name), { recursive: true });
  }
  writeFileSync(join(app, "src/dom/web-files.json"), `${JSON.stringify(webFiles(), null, 2)}\n`);
}
