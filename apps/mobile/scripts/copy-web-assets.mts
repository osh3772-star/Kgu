import { cpSync, rmSync } from "node:fs";
import { join } from "node:path";

/** 앱 안의 웹 화면이 쓰는 글꼴과 그림을 웹 폴더에서 가져온다. 두 벌을 따로 관리하지 않으려고 Git에는 넣지 않는다 */
const app = join(import.meta.dirname, "..");
for (const name of ["fonts", "zip"]) {
  rmSync(join(app, "public", name), { recursive: true, force: true });
  cpSync(join(app, "../app/public", name), join(app, "public", name), { recursive: true });
}
