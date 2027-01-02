import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

import { webFiles } from "./copy-web-assets.mts";
import { acceptedParts, nativeParts } from "./native-parts.mts";

/**
 * 깔린 앱을 스토어 없이 새 버전으로 바꾼다.
 *   pnpm --filter @kgu/mobile update:publish          묶음을 만들어 올린다
 *   pnpm --filter @kgu/mobile update:publish --check  올리지 않고 만들기만 한다
 * 화면, 글, 계산, 그림만 바뀐다. 휴대폰 부품이나 권한이 바뀌었으면 멈춘다(native-parts.mts).
 * 잘못 올렸으면 그 전 커밋으로 돌아가 다시 올린다. 앱은 가장 나중에 만든 것을 쓴다.
 */
type Asset = { readonly key: string; readonly hash: string; readonly contentType: string; readonly fileExtension?: string; readonly url: string };
type Manifest = { readonly id: string; readonly launchAsset: Asset; readonly assets: readonly Asset[] };
type Metadata = { readonly fileMetadata: Record<Platform, { readonly bundle: string; readonly assets: readonly { readonly path: string; readonly ext: string }[] }> };
type Platform = (typeof PLATFORMS)[number];
const PLATFORMS = ["ios", "android"] as const;
const TYPES: Readonly<Record<string, string>> = { html: "text/html", js: "application/javascript", json: "application/json", otf: "font/otf", png: "image/png", svg: "image/svg+xml", ttf: "font/ttf", webp: "image/webp", woff2: "font/woff2", xml: "application/xml" };

const app = join(import.meta.dirname, "..");
const server = join(app, "../../workers/updates");
const site = join(server, "site");
const made = join(app, "dist-update");

/** 명령을 돌리고 나온 글을 돌려준다. 실패하면 거기서 멈춘다 */
function run(command: string, cwd = app): string {
  const { build } = JSON.parse(readFileSync(join(app, "eas.json"), "utf8")) as { readonly build: { readonly base: { readonly env: Record<string, string> } } };
  const result = spawnSync(command, { cwd, shell: true, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 1 << 26, env: { ...process.env, ...build.base.env } });
  if (result.status !== 0) throw new Error(`실패: ${command}\n${result.stdout.slice(-2000)}`);
  return result.stdout;
}

const checkOnly = process.argv.includes("--check");
const now = nativeParts();
if (now.hash !== acceptedParts().hash || now.version !== acceptedParts().version) throw new Error("휴대폰 부품이 바뀌었다. 이 코드는 깔린 앱에 내려보낼 수 없다. version을 올리고 새 설치 파일을 만든다.");
if (!checkOnly && run("git status --porcelain").trim()) throw new Error("커밋하지 않은 것이 있다. 무엇을 올렸는지 나중에 알 수 없으니 먼저 커밋한다.");

run("pnpm assets");
run("pnpm exec expo export --platform ios --platform android --output-dir dist-update --clear");
const { expo: config } = JSON.parse(readFileSync(join(app, "app.json"), "utf8")) as { readonly expo: { readonly updates: { readonly url: string } } };
const origin = new URL(config.updates.url).origin;
const expoClient = JSON.parse(run("pnpm exec expo config --type public --json").replace(/^[^{]*/, "")) as unknown;
const { fileMetadata } = JSON.parse(readFileSync(join(made, "metadata.json"), "utf8")) as Metadata;

rmSync(site, { recursive: true, force: true });
mkdirSync(join(site, "files"), { recursive: true });
writeFileSync(join(site, "_headers"), "/files/*\n  Cache-Control: public, max-age=31536000, immutable\n/files/*.hbc\n  Content-Type: application/javascript\n");

/** 파일 하나를 지문 이름으로 옮기고 목록의 한 줄을 만든다. 앱은 받은 파일을 "key.확장자"로 저장한다 */
function put(path: string, key: string, ext: string, contentType = TYPES[ext]): Asset {
  if (!contentType) throw new Error(`모르는 종류의 파일이다: ${path} (${ext})`);
  const sha = createHash("sha256").update(readFileSync(path));
  const name = `${sha.copy().digest("hex")}.${ext}`;
  copyFileSync(path, join(site, "files", name));
  return { key, hash: sha.digest("base64url"), contentType, ...(ext === "hbc" ? {} : { fileExtension: `.${ext}` }), url: `${origin}/files/${name}` };
}

const web = Object.entries(webFiles()).map(([path, name]) => put(join(app, "public", path), name.replace(/\.\w+$/, ""), name.split(".").at(-1) ?? ""));
const createdAt = new Date().toISOString();
const commit = run("git rev-parse --short HEAD").trim();
for (const platform of PLATFORMS) {
  const { bundle, assets } = fileMetadata[platform];
  const manifest = {
    id: randomUUID(),
    createdAt,
    runtimeVersion: now.version,
    launchAsset: put(join(made, bundle), basename(bundle, ".hbc"), "hbc", "application/javascript"),
    // 내용이 같은 파일이 둘이면 지문도 같다. 한 번만 적는다
    assets: [...new Map([
      ...assets.map(({ path, ext }) => {
        const key = createHash("md5").update(readFileSync(join(made, path))).digest("hex");
        // 웹 화면의 HTML은 자기 코드를 이 이름으로 부른다. Expo가 이름 짓는 법을 바꾸면 여기서 멈춘다
        if (path.startsWith("www.bundle") && basename(path) !== `${key}.${ext}`) throw new Error(`웹 화면의 이름이 지문과 다르다: ${path}`);
        return put(join(made, path), key, ext);
      }),
      ...web,
    ].map((asset) => [asset.key, asset])).values()],
    metadata: {},
    extra: { expoClient, commit },
  };
  mkdirSync(join(site, "manifests", now.version), { recursive: true });
  writeFileSync(join(site, "manifests", now.version, `${platform}.json`), JSON.stringify(manifest));
  const size = [manifest.launchAsset, ...manifest.assets].reduce((sum, { url }) => sum + readFileSync(join(site, "files", basename(url))).length, 0);
  console.log(`${platform}: 파일 ${manifest.assets.length + 1}개, ${(size / 1e6).toFixed(1)}MB (이미 받은 파일은 다시 받지 않는다)`);
}

/** 새로 올리면 전에 올린 것은 모두 사라진다. 아직 옛 버전을 쓰는 앱이 받을 것을 지금 서버에서 가져와 함께 올린다 */
const live = await fetch(`${origin}/versions.json`);
const others = live.ok ? ((await live.json()) as readonly string[]).filter((version) => version !== now.version) : [];
if (!live.ok && live.status !== 404) throw new Error(`지금 올라가 있는 것을 읽지 못했다(${live.status}). 옛 앱의 업데이트가 사라질 수 있어 멈춘다.`);
for (const version of others) {
  for (const platform of PLATFORMS) {
    const text = await (await fetch(`${origin}/manifests/${version}/${platform}.json`)).text();
    const { launchAsset, assets } = JSON.parse(text) as Manifest;
    for (const { url } of [launchAsset, ...assets]) {
      const answer = await fetch(url);
      if (!answer.ok) throw new Error(`옛 버전의 파일을 못 받았다: ${url}`);
      writeFileSync(join(site, "files", basename(url)), new Uint8Array(await answer.arrayBuffer()));
    }
    mkdirSync(join(site, "manifests", version), { recursive: true });
    writeFileSync(join(site, "manifests", version, `${platform}.json`), text);
  }
}
writeFileSync(join(site, "versions.json"), JSON.stringify([now.version, ...others]));

// 업데이트를 받은 휴대폰의 폴더 모양에서 앱 속 웹 화면을 눌러 본다. 글꼴이나 그림이 하나라도 안 나오면 여기서 멈춘다
process.env["UPDATE"] = "1";
run("node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test --test-timeout=180000 e2e/embedded.e2e.mts");

if (checkOnly) console.log("만들고 눌러 보기만 했다. 올리지 않았다.");
else {
  run("pnpm run deploy", server);
  console.log(`올렸다: ${now.version} 앱이 켤 때 ${commit}(으)로 바뀐다.`);
}
