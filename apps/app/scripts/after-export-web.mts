import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  NOT_FOUND_META,
  pageTitle,
  SCREEN_ORDER,
  SCREENS,
  SITE_NAME,
} from "../src/content/screens.ts";
import { PRIVACY, TERMS } from "../src/content/legal.ts";
import { MAKING_META } from "../src/content/making.ts";
import { DEMO_TAP_SCRIPT } from "../src/lib/demo-tap.ts";
import { JOBS_META, MY_META, SITE_ORIGIN, START_META, TIMETABLE_META, ZIP_FABRIC, ZIP_META } from "../src/content/zip.ts";

/**
 * 정적 웹 내보내기 뒤처리.
 * 1) 화면별 HTML이 빠진 빌드를 성공으로 보고하지 않는다.
 * 2) 정적 HTML의 title·description·OG 값을 화면에 맞게 채운다(JS 없이도 탭 제목이 맞다).
 * 3) 정적 웹 호스트가 자동으로 찾는 404.html을 +not-found.html에서 복사한다.
 * 4) 검색 로봇에게 줄 화면 목록(sitemap.xml)을 만든다.
 *
 * 사용법: node scripts/after-export-web.mts [출력 폴더=dist-web]
 */
const outDir = join(process.cwd(), process.argv[2] ?? "dist-web");
const screenFiles = SCREEN_ORDER.map((key) => `${key}.html`);
const LEGAL_DOCS = [PRIVACY, TERMS] as const;
const legalFiles = LEGAL_DOCS.map((doc) => `${doc.key}.html`);
/** 관리자 화면(관리자 목록에 있는 사람에게만 메뉴와 내용을 그린다) */
const ADMIN_PAGES = [
  { route: "/admin", file: "admin.html", title: `공고 관리 · ${SITE_NAME}`, description: "대학생zip 관리자 전용 화면이에요." },
  { route: "/dev", file: "dev.html", title: `개발자 대시보드 · ${SITE_NAME}`, description: "대학생zip 개발자 전용 화면이에요." },
] as const;
/** 대학생zip 전용 레이아웃 화면: SiteNav 대신 대학생zip 전용 헤더를 쓴다 */
const ZIP_FILES = ["index.html", "start.html", "my.html", "jobs.html", "timetable.html"] as const;
const requiredFiles = [...ZIP_FILES, ...screenFiles, ...legalFiles, "contact.html", "making.html", ...ADMIN_PAGES.map((page) => page.file), "+not-found.html"];
/** 검색에 나와도 되는 화면. 로그인·내 정보·서류함처럼 사람마다 다른 화면은 넣지 않는다 */
const SEARCH_FILES = ["index.html", "start.html", "recommend.html", "calendar.html", "jobs.html", "timetable.html", "making.html", "contact.html", "privacy.html", "terms.html"] as const;
const routeOf = (file: string): string => (file === "index.html" ? "/" : `/${file.replace(/\.html$/, "")}`);
const FONT_FILE = "fonts/baskinrobbins-r.otf";
const LOGO_FILE = "zip/logo.webp";

type RouteMeta = {
  readonly file: string;
  readonly title: string;
  readonly description: string;
  /** 휴대폰 주소창 색. 없으면 대학생zip 패브릭 베이지 그대로 */
  readonly themeColor?: string;
};

const routeMeta: readonly RouteMeta[] = [
  { file: "index.html", title: ZIP_META.title, description: ZIP_META.description, themeColor: ZIP_FABRIC },
  { file: "start.html", title: START_META.title, description: START_META.description, themeColor: ZIP_FABRIC },
  { file: "my.html", title: MY_META.title, description: MY_META.description, themeColor: ZIP_FABRIC },
  { file: "jobs.html", title: JOBS_META.title, description: JOBS_META.description, themeColor: ZIP_FABRIC },
  { file: "timetable.html", title: TIMETABLE_META.title, description: TIMETABLE_META.description, themeColor: ZIP_FABRIC },
  ...SCREEN_ORDER.map((key) => ({
    file: `${key}.html`,
    title: pageTitle(key),
    description: SCREENS[key].description,
  })),
  ...LEGAL_DOCS.map((doc) => ({
    file: `${doc.key}.html`,
    title: `${doc.title} · ${SITE_NAME}`,
    description: doc.lead,
  })),
  ...ADMIN_PAGES,
  { file: "contact.html", title: `문의하기 · ${SITE_NAME}`, description: "궁금한 점, 틀린 정보, 바라는 기능을 알려 주세요. 로그인하지 않아도 보낼 수 있어요." },
  { file: "making.html", title: `${MAKING_META.title} · ${SITE_NAME}`, description: MAKING_META.description },
  { file: "+not-found.html", title: NOT_FOUND_META.title, description: NOT_FOUND_META.description },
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

  html = replaceMeta(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`, `${file} <title>`);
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
  // 검색 대표 주소: 화면마다 제 주소로. 404 화면에는 두지 않는다
  html = html.replace(
    /<link rel="canonical" href="[^"]*"\/>/,
    file === "+not-found.html" ? "" : `<link rel="canonical" href="${SITE_ORIGIN}${routeOf(file)}"/>`,
  );
  if (meta.themeColor) {
    html = replaceMeta(
      html,
      /<meta name="theme-color" content="[^"]*"\/>/,
      `<meta name="theme-color" content="${meta.themeColor}"/>`,
      `${file} theme-color`,
    );
  }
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

const locations = SEARCH_FILES.map((file) => `  <url><loc>${SITE_ORIGIN}${routeOf(file)}</loc></url>`).join("\n");
writeFileSync(join(outDir, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locations}\n</urlset>\n`);

function requireFile(name: string, label: string): void {
  const file = join(outDir, name);
  if (!existsSync(file) || statSync(file).size === 0) {
    throw new Error(`${label}(${name})이 정적 출력에 없습니다.`);
  }
}

/** 정적 HTML에 꼭 있어야 하는 접근성·보안 표식을 확인한다. */
function assertStaticMarkers() {
  for (const file of requiredFiles) {
    const html = readFileSync(join(outDir, file), "utf8");
    for (const marker of [
      'lang="ko"',
      'name="referrer"',
      "<main",
      'id="main-content"',
      'tabindex="-1"',
      'id="screen-title-',
      'rel="manifest"',
      `href="/${FONT_FILE}"`,
    ]) {
      if (!html.includes(marker)) {
        throw new Error(`${file}에 ${marker} 표식이 없습니다.`);
      }
    }
    // 코드가 다 오기 전에 누른 데모 단추를 기억하려면 단추 표시와 짧은 스크립트가 둘 다 HTML에 있어야 한다.
    if (file === "index.html" && !(/<button\b[^>]*\bdata-demo-open\b/.test(html) && html.includes(DEMO_TAP_SCRIPT))) {
      throw new Error(`${file}에 일찍 누른 데모 단추를 기억하는 표식이 없습니다.`);
    }
    if (file !== "index.html" && !html.includes('href="#main-content"')) {
      throw new Error(`${file}에 본문 건너뛰기 링크(href="#main-content")가 없습니다.`);
    }
    if (screenFiles.includes(file)) {
      for (const marker of ["<header", 'aria-label="주요 화면"', "<footer"]) {
        if (!html.includes(marker)) {
          throw new Error(`${file}에 랜드마크 ${marker}가 없습니다.`);
        }
      }
      // 오른쪽 위 메뉴(TopMenu)는 모든 화면이 같은 항목을 쓴다. 로그인 링크는 돌아올 화면(next)이 붙을 수 있다.
      for (const link of ['href="/my"', 'href="/recommend"', 'href="/jobs"', 'href="/timetable"', 'href="/calendar"', 'href="/login']) {
        if (!html.includes(link)) {
          throw new Error(`${file} 메뉴에 ${link} 링크가 없습니다.`);
        }
      }
      // 지금 화면은 aria-current="page" 하나. 메뉴에 없는 화면(내 정보)은 속한 묶음이 "true"로 표시된다.
      const currentCount = (html.match(/aria-current="page"/g) ?? []).length;
      const groupCount = (html.match(/aria-current="true"/g) ?? []).length;
      if (currentCount > 1 || (currentCount === 0 && groupCount === 0)) {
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
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-src blob:",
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
  for (const file of requiredFiles) {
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
  if (!redirects.includes("/profile /info 301")) {
    throw new Error("_redirects에 예전 /profile → /info 리디렉트가 없습니다.");
  }
  if (!redirects.includes("/scholarship /recommend 301")) {
    throw new Error("_redirects에 예전 /scholarship → /recommend 리디렉트가 없습니다.");
  }
  if (/^\/\s+\S+/m.test(redirects)) {
    throw new Error("_redirects가 처음 화면(/)을 다른 곳으로 보내고 있습니다.");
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
  if (manifest.start_url !== "/") {
    throw new Error("manifest.webmanifest의 start_url이 /가 아닙니다.");
  }
  if (!Array.isArray(manifest.icons) || manifest.icons.length < 2) {
    throw new Error("manifest.webmanifest에 아이콘이 2개 미만입니다.");
  }
  for (const iconFile of ["icon-192.png", "icon-512.png", "favicon.ico", "favicon.png"]) {
    requireFile(iconFile, "아이콘");
  }
  requireFile("robots.txt", "검색 로봇 안내");
  if (!readFileSync(join(outDir, "robots.txt"), "utf8").includes(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`)) {
    throw new Error("robots.txt에 sitemap.xml 주소가 없습니다.");
  }
  requireFile(FONT_FILE, "글꼴 파일");
  requireFile(LOGO_FILE, "로고 이미지");
  for (const name of ["common", "rare"]) requireFile(`fonts/wanted-sans-${name}.woff2`, "대학생zip 글꼴");
  requireFile("fonts/wanted-sans-OFL.txt", "대학생zip 글꼴 라이선스");
  requireFile("zip/logo.webp", "대학생zip 로고");
  for (const purse of ["open", "half", "closed"]) requireFile(`zip/purse-${purse}.webp`, "장학금 지갑 그림");

  // 관리자 화면의 정적 HTML에는 도구를 담지 않는다(권한 확인 뒤 브라우저에서만 그린다). 도구에는 늘 입력 칸이나 탭이 있다.
  for (const { route, file } of ADMIN_PAGES) {
    const html = readFileSync(join(outDir, file), "utf8");
    if (/<(input|textarea|form)\b|role="tab"/.test(html)) {
      throw new Error(`${file} 정적 HTML에 관리자 도구가 들어 있습니다.`);
    }
    if (!new RegExp(`^${route}\\r?\\n\\s+X-Robots-Tag: noindex`, "m").test(headers)) {
      throw new Error(`_headers에 ${route} 화면 noindex(X-Robots-Tag) 설정이 없습니다.`);
    }
  }

  const calendar = readFileSync(join(outDir, "calendar.html"), "utf8");
  // 일정의 원문 링크처럼 새 창으로 여는 링크는 모두 noopener여야 한다.
  const unsafe = (calendar.match(/<a [^>]*target="_blank"[^>]*>/g) ?? []).filter(
    (anchor) => !anchor.includes('rel="noopener noreferrer"'),
  ).length;
  if (unsafe > 0) {
    throw new Error(`calendar.html에 rel="noopener noreferrer"가 없는 새 창 링크가 ${unsafe}개 있습니다.`);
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
