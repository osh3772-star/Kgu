import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

/**
 * 스토어를 거치는 것과 안 거치는 것을 가른다. 휴대폰 부품이나 권한이 바뀐 코드를 그것이 없는 앱에 내려보내면 앱이 꺼진다.
 * 그래서 부품의 지문을 native-parts.json에 버전과 함께 적어 두고, 지문이 달라졌는데 버전이 그대로면 시험(tests/updates.test.mts)이 막는다.
 * 부품을 바꿨으면 app.json의 version을 올리고 `pnpm --filter @kgu/mobile native:accept`를 돌린 뒤 새 설치 파일을 만든다.
 */
const app = join(import.meta.dirname, "..");
const FILE = join(app, "native-parts.json");
type Parts = { readonly version: string; readonly hash: string; readonly parts: readonly string[] };
type Package = { readonly name: string; readonly version: string; readonly dependencies?: Record<string, string> };

const readJson = <T,>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;
const isNative = (folder: string): boolean => ["android", "ios", "expo-module.config.json"].some((name) => existsSync(join(folder, name))) || readdirSync(folder).some((name) => name.endsWith(".podspec"));

/** 앱이 쓰는 꾸러미를 따라가며 휴대폰 코드가 든 것만 "이름@버전"으로 모은다 */
function nativePackages(): string[] {
  const seen = new Set<string>();
  const found = new Set<string>();
  const walk = (folder: string): void => {
    const { dependencies = {} } = readJson<Package>(join(folder, "package.json"));
    for (const name of Object.keys(dependencies)) {
      const place = createRequire(join(folder, "package.json")).resolve.paths(name)?.map((path) => join(path, name)).find((path) => existsSync(join(path, "package.json")));
      if (!place) continue;
      const real = realpathSync(place);
      if (seen.has(real)) continue;
      seen.add(real);
      if (isNative(real)) found.add(`${name}@${readJson<Package>(join(real, "package.json")).version}`);
      walk(real);
    }
  };
  walk(app);
  return [...found].sort();
}

export function nativeParts(): Parts {
  const { version, description: _, ...settings } = readJson<{ readonly expo: { readonly version: string; readonly description: string } }>(join(app, "app.json")).expo;
  const parts = nativePackages();
  return { version, hash: createHash("sha256").update(JSON.stringify([settings, parts])).digest("hex").slice(0, 16), parts };
}
export const acceptedParts = (): Parts => readJson<Parts>(FILE);

if (import.meta.main) {
  const [now, before] = [nativeParts(), existsSync(FILE) ? acceptedParts() : null];
  if (before && before.hash !== now.hash && before.version === now.version) {
    console.error(`휴대폰 부품이 바뀌었는데 version이 ${now.version} 그대로다. app.json의 version을 먼저 올린다.`);
    process.exit(1);
  }
  writeFileSync(FILE, `${JSON.stringify(now, null, 2)}\n`);
  console.log(`${now.version}: 휴대폰 부품 ${now.parts.length}개를 적었다.`);
}
