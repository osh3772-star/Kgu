import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { FIXED_DATES } from "../src/content/zip.ts";
import { colors } from "../src/theme/tokens.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function readRootFile(relativePath: string): string {
  return readFileSync(join(root, relativePath), "utf8");
}

test("달력에 적어 둔 날은 확인 기록 문서에 주소와 날짜가 있다", () => {
  const sourcesDoc = readRootFile("docs/sources.md");
  for (const date of FIXED_DATES) {
    assert.ok(sourcesDoc.includes(date.sourceUrl), `docs/sources.md에 ${date.id} 주소가 없습니다: ${date.sourceUrl}`);
    assert.ok(sourcesDoc.includes(date.from), `docs/sources.md에 ${date.id} 시작일이 없습니다: ${date.from}`);
  }
});

test("문서 안 상대 링크가 실제 파일을 가리킨다", () => {
  const documents = [
    "README.md",
    "docs/design.md",
    "docs/sources.md",
    "docs/architecture.md",
    "docs/deploy.md",
    "docs/testing.md",
    "supabase/README.md",
  ];
  for (const document of documents) {
    const text = readRootFile(document);
    for (const match of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
      let target = (match[1] ?? "").trim();
      if (
        target === "" ||
        target.startsWith("#") ||
        target.startsWith("http://") ||
        target.startsWith("https://") ||
        target.startsWith("mailto:")
      ) {
        continue;
      }
      target = target.split("#")[0] ?? "";
      if (target === "") {
        continue;
      }
      const resolved = resolve(root, dirname(document), decodeURIComponent(target));
      assert.equal(
        existsSync(resolved),
        true,
        `${document}의 상대 링크가 없는 파일을 가리킵니다: ${match[1] ?? ""}`,
      );
    }
  }
});

test("운영 DB에 적용했다고 적은 것은 진짜 있는 변경이다", () => {
  const applied = readRootFile("supabase/applied.txt").trim();
  assert.ok(readdirSync(join(root, "supabase/migrations")).includes(applied), `supabase/applied.txt: ${applied}`);
});

test(".env.example에는 키 이름만 있고 값은 비어 있다", () => {
  const lines = readRootFile(".env.example")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

  assert.ok(lines.length >= 10);
  for (const line of lines) {
    assert.match(line, /^[A-Z][A-Z0-9_]*=$/, line);
  }
  for (const key of [
    "EXPO_PUBLIC_SUPABASE_URL",
    "EXPO_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "FIRECRAWL_API_KEY",
    "META_ACCESS_TOKEN",
    "AI_API_KEY",
  ]) {
    assert.ok(lines.includes(`${key}=`), `${key} 키가 .env.example에 없습니다.`);
  }
  for (const line of lines) {
    assert.equal(
      /^EXPO_PUBLIC_.*(?:SERVICE|SECRET|PRIVATE)/.test(line),
      false,
      `앱 공개 환경변수에 시크릿 이름이 들어가면 안 됩니다: ${line}`,
    );
  }
});

test(".gitignore가 비밀값·빌드 산출물을 무시한다", () => {
  const ignore = readRootFile(".gitignore");
  for (const pattern of [
    ".env",
    ".env.*",
    "!.env.example",
    ".dev.vars",
    ".expo/",
    "dist-web/",
    ".wrangler/",
    "supabase/.temp/",
  ]) {
    assert.ok(
      ignore.split(/\r?\n/).includes(pattern),
      `.gitignore에 ${pattern} 패턴이 없습니다.`,
    );
  }
});

test(".gitattributes가 LF 줄바꿈과 바이너리 자산을 고정한다", () => {
  const attributes = readRootFile(".gitattributes").split(/\r?\n/);
  for (const rule of ["* text=auto eol=lf", "*.png binary", "*.ico binary"]) {
    assert.ok(
      attributes.includes(rule),
      `.gitattributes에 "${rule}" 규칙이 없습니다.`,
    );
  }
});

test("app.json은 웹만 대상으로 한다", () => {
  const config = JSON.parse(readRootFile("apps/app/app.json"));
  assert.deepEqual(config.expo.platforms, ["web"]);
  assert.equal(config.expo.ios, undefined);
  assert.equal(config.expo.android, undefined);
  assert.equal(config.expo.web.output, "static");
  assert.equal(config.expo.web.lang, "ko");
  assert.ok(config.expo.plugins.includes("expo-router"));
});

test("웹 매니페스트의 색과 아이콘이 테마 토큰·실제 PNG 크기와 맞는다", () => {
  type ManifestIcon = {
    src: string;
    sizes: string;
    type: string;
    purpose: string;
  };
  const manifest = JSON.parse(
    readRootFile("apps/app/public/manifest.webmanifest"),
  ) as {
    id: string;
    lang: string;
    start_url: string;
    display: string;
    theme_color: string;
    background_color: string;
    icons: ManifestIcon[];
  };

  assert.equal(manifest.id, "/");
  assert.equal(manifest.lang, "ko");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, colors.paper);
  assert.equal(manifest.background_color, colors.paper);

  for (const [src, size] of [
    ["/icon-192.png", 192],
    ["/icon-512.png", 512],
  ] as const) {
    const icon = manifest.icons.find((item) => item.src === src);
    assert.ok(icon, `${src} 아이콘 정의가 없습니다.`);
    assert.equal(icon.sizes, `${size}x${size}`);
    assert.equal(icon.type, "image/png");
    const png = readFileSync(join(root, "apps/app/public", src.slice(1)));
    assert.equal(png.subarray(1, 4).toString("ascii"), "PNG", src);
    assert.equal(png.readUInt32BE(16), size, `${src} 너비`);
    assert.equal(png.readUInt32BE(20), size, `${src} 높이`);
  }
  assert.ok(
    manifest.icons.some((item) => item.purpose.split(" ").includes("maskable")),
    "maskable 아이콘이 없습니다.",
  );

  const appConfig = JSON.parse(readRootFile("apps/app/app.json")) as {
    expo: {
      icon: string;
      web: { favicon: string; themeColor: string; backgroundColor: string };
    };
  };
  assert.equal(appConfig.expo.icon, "./assets/images/icon.png");
  assert.equal(appConfig.expo.web.favicon, "./assets/images/favicon.png");
  assert.equal(appConfig.expo.web.themeColor, colors.paper);
  assert.equal(appConfig.expo.web.backgroundColor, colors.paper);

  const htmlShell = readRootFile("apps/app/src/app/+html.tsx");
  // 색을 직접 쓰거나(#RRGGBB) 테마 토큰(colors.paper 등)을 그대로 불러 써야 한다.
  for (const key of ["paper", "accent", "ink", "primary"] as const) {
    assert.ok(
      htmlShell.includes(colors[key]) || htmlShell.includes(`colors.${key}`),
      `+html.tsx의 전역 스타일이 테마 색 ${colors[key]}(colors.${key})와 어긋납니다.`,
    );
  }
  assert.ok(
    htmlShell.includes("@media (forced-colors: active)"),
    "+html.tsx에 강제 색상 모드 포커스 스타일이 없습니다.",
  );

  for (const [relativePath, size] of [
    ["assets/images/icon.png", 1024],
    ["assets/images/favicon.png", 128],
  ] as const) {
    const png = readFileSync(join(root, "apps/app", relativePath));
    assert.equal(png.subarray(1, 4).toString("ascii"), "PNG", relativePath);
    assert.equal(png.readUInt32BE(16), size, `${relativePath} 너비`);
    assert.equal(png.readUInt32BE(20), size, `${relativePath} 높이`);
  }
});

test("CI 워크플로가 읽기 권한으로 고정 설치·취약점 검사·전체 검사·내보내기를 실행한다", () => {
  const ci = readRootFile(".github/workflows/ci.yml");
  for (const snippet of [
    "permissions:",
    "contents: read",
    "persist-credentials: false",
    "cancel-in-progress: true",
    "timeout-minutes: 20",
    "fail-fast: false",
    "ubuntu-latest",
    "windows-latest",
    "runs-on: ${{ matrix.os }}",
    "pnpm install --frozen-lockfile",
    "pnpm audit --audit-level=moderate",
    "pnpm check",
    "pnpm export:web",
  ]) {
    assert.ok(ci.includes(snippet), `ci.yml에 "${snippet}" 단계가 없습니다.`);
  }

  const usesLines = ci
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("uses:"));
  assert.equal(usesLines.length, 3, "ci.yml의 actions 개수가 달라졌습니다.");
  for (const line of usesLines) {
    assert.match(
      line,
      /^uses: [\w.-]+\/[\w.-]+@[0-9a-f]{40}(?: # v\d+(?:\.\d+){0,2})?$/,
      `action을 커밋 SHA로 고정해야 합니다: ${line}`,
    );
  }
});

test("Dependabot이 npm과 GitHub Actions를 매주 확인한다", () => {
  const dependabot = readRootFile(".github/dependabot.yml");
  for (const snippet of [
    "version: 2",
    'package-ecosystem: "npm"',
    'package-ecosystem: "github-actions"',
    'interval: "weekly"',
    'timezone: "Asia/Seoul"',
    '"version-update:semver-major"',
  ]) {
    assert.ok(
      dependabot.includes(snippet),
      `dependabot.yml에 "${snippet}" 설정이 없습니다.`,
    );
  }
  const appPackage = JSON.parse(readRootFile("apps/app/package.json")) as {
    dependencies: Record<string, string>;
  };
  // @supabase/supabase-js·pdf-lib은 Expo SDK와 묶이지 않아 Dependabot이 올려도 된다.
  // workspace:* 패키지(@kgu/*)는 저장소 안 코드라 Dependabot 대상이 아니다.
  const expoAligned = Object.entries(appPackage.dependencies)
    .filter(
      ([name, version]) =>
        name !== "@supabase/supabase-js" && name !== "pdf-lib" && !version.startsWith("workspace:"),
    )
    .map(([name]) => name);
  for (const name of [
    ...expoAligned,
    "@react-native/metro-config",
    "@types/react",
  ]) {
    assert.ok(
      dependabot.includes(`dependency-name: "${name}"`),
      `Expo SDK와 함께 맞춰야 하는 ${name}을 dependabot.yml에서 제외해야 합니다.`,
    );
  }
});

// 서버 로그는 메일·학번을 가리는 이 파일로만 남긴다
const LOG_FILE = "workers/api/src/log.ts";

test("소스 코드에 any와 console 호출이 없다", () => {
  const sourceDirs = [
    join(root, "apps/app/src"),
    join(root, "workers/api/src"),
    join(root, "packages/shared/src"),
  ];
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (/\.(?:ts|tsx|mts)$/.test(entry.name)) {
        files.push(fullPath);
      }
    }
  };
  for (const dir of sourceDirs) {
    walk(dir);
  }
  const violations: string[] = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const relative = file.slice(root.length + 1).replaceAll("\\", "/");
    if (/(?::\s*any\b|\bas\s+any\b|<any>)/.test(text)) {
      violations.push(`${relative}: any`);
    }
    if (relative !== LOG_FILE && /\bconsole\.(?:log|info|warn|error|debug)\s*\(/.test(text)) {
      violations.push(`${relative}: console`);
    }
  }
  assert.deepEqual(violations, []);
});

test("저장소에 비밀값 파일이 없다", () => {
  for (const relativePath of [
    ".env",
    ".dev.vars",
    "apps/app/.env",
    "apps/app/.env.local",
    "workers/api/.dev.vars",
  ]) {
    assert.equal(
      existsSync(join(root, relativePath)),
      false,
      `${relativePath} 파일이 저장소 안에 있습니다.`,
    );
  }
});

test("시험 파일은 모두 test 명령에 적혀 있다. 빠지면 조용히 안 돈다", () => {
  for (const [folder, places] of [["apps/app", ["tests", "scripts"]], ["packages/shared", ["src"]], ["packages/scholarship-data", ["src"]], ["workers/api", ["src"]]] as const) {
    const base = new URL(`../../../${folder}/`, import.meta.url);
    const command = (JSON.parse(readFileSync(new URL("package.json", base), "utf8")) as { scripts: { test: string } }).scripts.test;
    const files = places.flatMap((place) => readdirSync(new URL(`${place}/`, base)).filter((name) => /\.test\.m?ts$/.test(name)).map((name) => `${place}/${name}`));
    assert.ok(files.length > 0, folder);
    if (command.includes("*")) continue;
    assert.deepEqual(files.filter((file) => !command.includes(file)), [], folder);
  }
});
