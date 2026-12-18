import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  OFFICIAL_SOURCES,
  OFFICIAL_SOURCES_CHECKED_AT,
} from "../src/content/official-sources.ts";
import { colors } from "../src/theme/tokens.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function readRootFile(relativePath: string): string {
  return readFileSync(join(root, relativePath), "utf8");
}

test("공식 사이트 문서가 앱의 링크·확인일과 맞는다", () => {
  const sourcesDoc = readRootFile("docs/sources.md");
  for (const source of OFFICIAL_SOURCES) {
    assert.ok(
      sourcesDoc.includes(source.url),
      `docs/sources.md에 ${source.id} 주소가 없습니다: ${source.url}`,
    );
    assert.ok(
      sourcesDoc.includes(source.title),
      `docs/sources.md에 ${source.id} 이름이 없습니다: ${source.title}`,
    );
    assert.ok(
      sourcesDoc.includes(source.detail),
      `docs/sources.md에 ${source.id} 설명이 없습니다: ${source.detail}`,
    );
  }
  assert.ok(
    sourcesDoc.includes(OFFICIAL_SOURCES_CHECKED_AT),
    "docs/sources.md에 확인일이 없습니다.",
  );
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
    "dist-android/",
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

test("app.json은 웹·안드로이드만 대상으로 한다", () => {
  const config = JSON.parse(readRootFile("apps/app/app.json"));
  assert.deepEqual(config.expo.platforms, ["android", "web"]);
  assert.equal(config.expo.ios, undefined);
  assert.equal(config.expo.scheme, "kgucalendar");
  assert.equal(config.expo.android.versionCode, 1);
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
  assert.equal(manifest.start_url, "/login");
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
      android: {
        adaptiveIcon: {
          backgroundColor: string;
          foregroundImage: string;
          monochromeImage: string;
        };
      };
      web: { favicon: string; themeColor: string; backgroundColor: string };
    };
  };
  assert.equal(appConfig.expo.icon, "./assets/images/icon.png");
  assert.equal(
    appConfig.expo.android.adaptiveIcon.foregroundImage,
    "./assets/images/android-icon-foreground.png",
  );
  assert.equal(
    appConfig.expo.android.adaptiveIcon.monochromeImage,
    "./assets/images/android-icon-monochrome.png",
  );
  assert.equal(appConfig.expo.web.favicon, "./assets/images/favicon.png");
  assert.equal(appConfig.expo.android.adaptiveIcon.backgroundColor, colors.primary);
  assert.equal(appConfig.expo.web.themeColor, colors.paper);
  assert.equal(appConfig.expo.web.backgroundColor, colors.paper);

  const htmlShell = readRootFile("apps/app/src/app/+html.tsx");
  for (const color of [colors.paper, colors.accent, colors.ink, colors.primary]) {
    assert.ok(
      htmlShell.includes(color),
      `+html.tsx의 전역 스타일이 테마 색 ${color}와 어긋납니다.`,
    );
  }
  assert.ok(
    htmlShell.includes("@media (forced-colors: active)"),
    "+html.tsx에 강제 색상 모드 포커스 스타일이 없습니다.",
  );

  for (const [relativePath, size] of [
    ["assets/images/icon.png", 1024],
    ["assets/images/android-icon-foreground.png", 1024],
    ["assets/images/android-icon-monochrome.png", 1024],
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
    "pnpm export:android",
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
  for (const name of [
    ...Object.keys(appPackage.dependencies),
    "@react-native/metro-config",
    "@types/react",
  ]) {
    assert.ok(
      dependabot.includes(`dependency-name: "${name}"`),
      `Expo SDK와 함께 맞춰야 하는 ${name}을 dependabot.yml에서 제외해야 합니다.`,
    );
  }
});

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
    if (/\bconsole\.(?:log|info|warn|error|debug)\s*\(/.test(text)) {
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
