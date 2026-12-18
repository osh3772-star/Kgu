import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  OFFICIAL_SOURCES,
  OFFICIAL_SOURCES_CHECKED_AT,
} from "../src/content/official-sources.ts";
import { SCREENS } from "../src/content/screens.ts";

/**
 * 정적 웹 내보내기 뒤처리.
 * 1) 화면별 HTML이 빠진 빌드를 성공으로 보고하지 않는다.
 * 2) 정적 HTML의 title·description·OG 값을 화면에 맞게 채운다(JS 없이도 탭 제목이 맞다).
 * 3) 정적 웹 호스트가 자동으로 찾는 404.html을 +not-found.html에서 복사한다.
 *
 * 사용법: node scripts/after-export-web.mts [출력 폴더=dist-web]
 */
const outDir = join(process.cwd(), process.argv[2] ?? "dist-web");
const requiredFiles = [
  "index.html",
  "login.html",
  "calendar.html",
  "profile.html",
  "+not-found.html",
];

type RouteMeta = {
  readonly file: string;
  readonly title: string;
  readonly description: string;
};

const routeMeta: readonly RouteMeta[] = [
  {
    file: "login.html",
    title: `${SCREENS.login.title} · KGU 캘린더`,
    description: SCREENS.login.description,
  },
  {
    file: "calendar.html",
    title: `${SCREENS.calendar.title} · KGU 캘린더`,
    description:
      "이번 학기 장학금·비교과·세금 신청 일정을 한눈에 보고 원문 링크로 확인해요.",
  },
  {
    file: "profile.html",
    title: `${SCREENS.profile.title} · KGU 캘린더`,
    description:
      "학년·학기 수·알바 여부로 맞는 장학금을 골라 드려요. 소득분위는 선택 입력이에요.",
  },
  {
    file: "+not-found.html",
    title: "페이지를 찾을 수 없어요 · KGU 캘린더",
    description:
      "주소가 바뀌었거나 아직 만들지 않은 화면이에요. 로그인 화면에서 다시 시작해 주세요.",
  },
];

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function replaceMeta(
  html: string,
  pattern: RegExp,
  replacement: string,
  label: string,
): string {
  if (!pattern.test(html)) {
    throw new Error(`정적 HTML에서 ${label} 패턴을 찾지 못했습니다.`);
  }
  return html.replace(pattern, () => replacement);
}

function applyRouteMeta(file: string, meta: RouteMeta): void {
  const path = join(outDir, file);
  let html = readFileSync(path, "utf8");
  const title = escapeHtml(meta.title);
  const description = escapeHtml(meta.description);

  html = replaceMeta(
    html,
    /<title>[^<]*<\/title>/,
    `<title>${title}</title>`,
    `${file} <title>`,
  );
  html = replaceMeta(
    html,
    /<meta name="description" content="[^"]*"\/>/,
    `<meta name="description" content="${description}"/>`,
    `${file} description`,
  );
  html = replaceMeta(
    html,
    /<meta property="og:title" content="[^"]*"\/>/,
    `<meta property="og:title" content="${title}"/>`,
    `${file} og:title`,
  );
  html = replaceMeta(
    html,
    /<meta property="og:description" content="[^"]*"\/>/,
    `<meta property="og:description" content="${description}"/>`,
    `${file} og:description`,
  );
  writeFileSync(path, html);
}

const missing = requiredFiles.filter((name) => {
  const file = join(outDir, name);
  return !existsSync(file) || statSync(file).size === 0;
});

if (missing.length > 0) {
  console.error(
    `web: 정적 내보내기 결과가 비었거나 파일이 빠졌습니다 (${outDir}): ${missing.join(", ")}`,
  );
  process.exit(1);
}

for (const meta of routeMeta) {
  try {
    applyRouteMeta(meta.file, meta);
  } catch (error) {
    console.error(`web: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

/** 정적 HTML에 꼭 있어야 하는 접근성·보안 표식을 확인한다. */
function assertStaticMarkers() {
  const files = ["login.html", "calendar.html", "profile.html", "+not-found.html"];
  const navLabels = [
    'aria-label="01로그인 화면으로 이동"',
    'aria-label="02캘린더 화면으로 이동"',
    'aria-label="03프로필 화면으로 이동"',
  ];
  for (const file of files) {
    const html = readFileSync(join(outDir, file), "utf8");
    for (const marker of [
      'lang="ko"',
      'name="referrer"',
      'href="#main-content"',
      'id="main-content"',
      'role="main"',
      'tabindex="-1"',
      'id="screen-title-',
      'rel="manifest"',
    ]) {
      if (!html.includes(marker)) {
        throw new Error(`${file}에 ${marker} 표식이 없습니다.`);
      }
    }
    if (file !== "+not-found.html") {
      for (const marker of [
        'role="banner"',
        'role="navigation"',
        'aria-label="화면 이동"',
        'role="contentinfo"',
      ]) {
        if (!html.includes(marker)) {
          throw new Error(`${file}에 내비게이션 랜드마크 ${marker}가 없습니다.`);
        }
      }
      for (const label of navLabels) {
        if (!html.includes(label)) {
          throw new Error(`${file}에 내비게이션 접근성 이름 ${label}이 없습니다.`);
        }
      }
      const currentCount = (html.match(/aria-current="page"/g) ?? []).length;
      if (currentCount !== 1) {
        throw new Error(`${file}에 aria-current="page"가 ${currentCount}개입니다(1개여야 합니다).`);
      }
    }
    const h1Count = (html.match(/<h1\b/g) ?? []).length;
    if (h1Count !== 1) {
      throw new Error(`${file}에 h1이 ${h1Count}개입니다(1개여야 합니다).`);
    }
    if (!/<h1\b[^>]*>[^<]*\S[^<]*<\/h1>/.test(html)) {
      throw new Error(`${file}의 h1이 텍스트만 담고 있지 않습니다.`);
    }
  }

  const headersFile = join(outDir, "_headers");
  if (!existsSync(headersFile) || statSync(headersFile).size === 0) {
    throw new Error("_headers 파일이 정적 출력에 없습니다.");
  }
  const headers = readFileSync(headersFile, "utf8");
  for (const header of [
    "X-Content-Type-Options: nosniff",
    "X-Frame-Options: DENY",
    "Referrer-Policy: no-referrer",
    "Strict-Transport-Security: max-age=31536000",
    "Permissions-Policy:",
    "Content-Security-Policy:",
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "/_expo/static/*",
    "Cache-Control: public, max-age=31536000, immutable",
  ]) {
    if (!headers.includes(header)) {
      throw new Error(`_headers에 "${header}" 헤더가 없습니다.`);
    }
  }

  // 정적 HTML의 인라인 스크립트마다 CSP에 정확한 sha256 해시가 있어야 한다.
  // Expo가 인라인 스크립트를 바꾸면 빌드가 실패해 public/_headers의 CSP를 갱신하게 한다.
  for (const file of files) {
    const html = readFileSync(join(outDir, file), "utf8");
    for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
      const attributes = match[1] ?? "";
      const code = match[2] ?? "";
      if (/\bsrc\s*=/.test(attributes) || code.trim() === "") {
        continue;
      }
      const hash = createHash("sha256").update(code, "utf8").digest("base64");
      if (!headers.includes(`'sha256-${hash}'`)) {
        throw new Error(
          `${file} 인라인 스크립트의 CSP 해시 'sha256-${hash}'가 _headers에 없습니다.`,
        );
      }
    }
  }

  const redirectsFile = join(outDir, "_redirects");
  if (!existsSync(redirectsFile) || statSync(redirectsFile).size === 0) {
    throw new Error("_redirects 파일이 정적 출력에 없습니다.");
  }
  const redirects = readFileSync(redirectsFile, "utf8");
  if (!redirects.includes("/ /login 302")) {
    throw new Error("_redirects에 루트 → /login 리디렉트가 없습니다.");
  }

  const manifestFile = join(outDir, "manifest.webmanifest");
  if (!existsSync(manifestFile) || statSync(manifestFile).size === 0) {
    throw new Error("manifest.webmanifest 파일이 정적 출력에 없습니다.");
  }
  let manifest: { id?: unknown; start_url?: unknown; icons?: unknown };
  try {
    manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  } catch {
    throw new Error("manifest.webmanifest가 올바른 JSON이 아닙니다.");
  }
  if (manifest.id !== "/") {
    throw new Error("manifest.webmanifest의 id가 /가 아닙니다.");
  }
  if (manifest.start_url !== "/login") {
    throw new Error("manifest.webmanifest의 start_url이 /login이 아닙니다.");
  }
  if (!Array.isArray(manifest.icons) || manifest.icons.length < 2) {
    throw new Error("manifest.webmanifest에 아이콘이 2개 미만입니다.");
  }
  for (const iconFile of ["icon-192.png", "icon-512.png", "favicon.ico", "favicon.png"]) {
    if (!existsSync(join(outDir, iconFile)) || statSync(join(outDir, iconFile)).size === 0) {
      throw new Error(`${iconFile} 아이콘이 정적 출력에 없습니다.`);
    }
  }

  const calendar = readFileSync(join(outDir, "calendar.html"), "utf8");
  const expectedLinks = OFFICIAL_SOURCES.length;
  const externalBlank = (calendar.match(/target="_blank"/g) ?? []).length;
  const externalRel = (calendar.match(/rel="noopener noreferrer"/g) ?? []).length;
  if (externalBlank !== expectedLinks || externalRel !== expectedLinks) {
    throw new Error(
      `calendar.html 공식 링크가 ${expectedLinks}개가 아닙니다 (target=${externalBlank}, rel=${externalRel}).`,
    );
  }
  const labeledLinks = (calendar.match(/aria-label="[^"]*사이트 열기/g) ?? []).length;
  if (labeledLinks !== expectedLinks) {
    throw new Error(
      `calendar.html에 화면 글자를 포함한 공식 링크 접근성 이름이 ${expectedLinks}개가 아닙니다 (${labeledLinks}).`,
    );
  }
  if (!calendar.includes(OFFICIAL_SOURCES_CHECKED_AT)) {
    throw new Error("calendar.html에 공식 사이트 확인일이 없습니다.");
  }
}

try {
  assertStaticMarkers();
} catch (error) {
  console.error(`web: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

const source = join(outDir, "+not-found.html");
const target = join(outDir, "404.html");
copyFileSync(source, target);
if (!existsSync(target) || statSync(target).size === 0) {
  console.error("web: 404.html을 만들지 못했습니다.");
  process.exit(1);
}

// Expo Router가 함께 내보내는 내부 경로 안내 페이지는 배포물에 두지 않는다.
const sitemapFile = join(outDir, "_sitemap.html");
if (existsSync(sitemapFile)) {
  rmSync(sitemapFile, { force: true });
}
console.log(
  `web: 정적 HTML ${requiredFiles.length}개 확인, 화면별 제목 ${routeMeta.length}개 반영, 404.html 준비 완료, _sitemap.html 정리`,
);
