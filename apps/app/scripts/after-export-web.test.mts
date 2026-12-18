import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const scriptPath = join(dirname(fileURLToPath(import.meta.url)), "after-export-web.mts");

const baseHtml = (extraBody = "") => `<!DOCTYPE html><html lang="ko"><head>
<title>KGU 캘린더</title>
<meta name="referrer" content="no-referrer"/>
<meta name="description" content="기본 설명"/>
<meta property="og:title" content="KGU 캘린더"/>
<meta property="og:description" content="기본 설명"/>
<link rel="manifest" href="/manifest.webmanifest"/>
<script>globalThis.__EXPO_ROUTER_HYDRATE__=true;</script>
</head><body>
<a href="#main-content">본문으로 건너뛰기</a>
<div role="banner"></div>
<nav aria-label="화면 이동" role="navigation">
  <button aria-label="01로그인 화면으로 이동" aria-current="page">01로그인</button>
  <button aria-label="02캘린더 화면으로 이동">02캘린더</button>
  <button aria-label="03프로필 화면으로 이동">03프로필</button>
</nav>
<main id="main-content" role="main" tabindex="-1"><h1 id="screen-title-test" tabindex="-1">화면 제목</h1>${extraBody}</main>
<div role="contentinfo"></div>
</body></html>`;

const officialLinks = Array.from(
  { length: 8 },
  (_, index) =>
    `<a href="https://example.test/${index}" target="_blank" rel="noopener noreferrer" role="link" aria-label="학교 사이트 열기, 사이트 ${index}, 설명">사이트 ${index}</a>`,
).join("");

function makeDist(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "kgu-after-export-"));
  const dist = join(root, "dist-web");
  mkdirSync(dist);
  writeFileSync(
    join(dist, "_headers"),
    "/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: no-referrer\n  Strict-Transport-Security: max-age=31536000\n  Permissions-Policy: camera=(), geolocation=(), microphone=()\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-67fhrP0+BkBqmgGGXTtgiVO/9EQs3QruYNU/7fnRkI8='; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'\n\n/_expo/static/*\n  Cache-Control: public, max-age=31536000, immutable\n",
  );
  writeFileSync(
    join(dist, "manifest.webmanifest"),
    JSON.stringify({ id: "/", start_url: "/login", icons: [{ src: "/icon-192.png" }, { src: "/icon-512.png" }] }),
  );
  writeFileSync(join(dist, "_redirects"), "/ /login 302\n");
  writeFileSync(join(dist, "icon-192.png"), "png");
  writeFileSync(join(dist, "icon-512.png"), "png");
  writeFileSync(join(dist, "favicon.ico"), "ico");
  writeFileSync(join(dist, "favicon.png"), "png");
  for (const [name, html] of Object.entries(files)) {
    writeFileSync(join(dist, name), html);
  }
  return root;
}

function runScript(cwd: string) {
  return spawnSync(process.execPath, [scriptPath], { cwd, encoding: "utf8" });
}

test("정적 HTML 5개를 확인하고 화면별 메타와 404.html을 만든다", (t) => {
  const root = makeDist({
    "index.html": baseHtml(),
    "login.html": baseHtml(),
    "calendar.html": baseHtml(`${officialLinks}<span>2026-12-18 확인</span>`),
    "profile.html": baseHtml(),
    "+not-found.html": baseHtml(),
    "_sitemap.html": baseHtml(),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 0, result.stderr);

  const dist = join(root, "dist-web");
  assert.equal(
    existsSync(join(dist, "_sitemap.html")),
    false,
    "내부 _sitemap.html은 배포물에서 빠져야 합니다.",
  );
  const login = readFileSync(join(dist, "login.html"), "utf8");
  assert.match(login, /<title>로그인 · KGU 캘린더<\/title>/);
  assert.match(login, /<meta name="description" content="구글·카카오 계정으로 시작해요\. 학교 포털 계정은 받지 않아요\."\/>/);
  assert.match(login, /<meta property="og:title" content="로그인 · KGU 캘린더"\/>/);

  const calendar = readFileSync(join(dist, "calendar.html"), "utf8");
  assert.match(calendar, /<title>장학금 일정 · KGU 캘린더<\/title>/);

  const profile = readFileSync(join(dist, "profile.html"), "utf8");
  assert.match(profile, /<title>프로필 · KGU 캘린더<\/title>/);

  const notFound = readFileSync(join(dist, "404.html"), "utf8");
  assert.match(notFound, /<title>페이지를 찾을 수 없어요 · KGU 캘린더<\/title>/);
  assert.equal(notFound, readFileSync(join(dist, "+not-found.html"), "utf8"));
});

test("필수 HTML이 빠지면 실패한다", (t) => {
  const root = makeDist({
    "index.html": baseHtml(),
    "login.html": baseHtml(),
    "calendar.html": baseHtml(`${officialLinks}<span>2026-12-18 확인</span>`),
    "+not-found.html": baseHtml(),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /profile\.html/);
  assert.equal(existsSync(join(root, "dist-web", "404.html")), false);
});

test("접근성 표식이나 공식 링크가 빠지면 실패한다", (t) => {
  const htmlWithoutSkip = baseHtml().replace('<a href="#main-content">본문으로 건너뛰기</a>', "");
  const root = makeDist({
    "index.html": baseHtml(),
    "login.html": htmlWithoutSkip,
    "calendar.html": baseHtml(`${officialLinks}<span>2026-12-18 확인</span>`),
    "profile.html": baseHtml(),
    "+not-found.html": baseHtml(),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /login\.html/);
  assert.equal(existsSync(join(root, "dist-web", "404.html")), false);
});

test("h1이 하나가 아니면 실패한다", (t) => {
  const root = makeDist({
    "index.html": baseHtml(),
    "login.html": baseHtml("<h1>두 번째 제목</h1>"),
    "calendar.html": baseHtml(`${officialLinks}<span>2026-12-18 확인</span>`),
    "profile.html": baseHtml(),
    "+not-found.html": baseHtml(),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /h1이 2개입니다/);
});

test("h1 안에 다른 태그가 있으면 실패한다", (t) => {
  const nestedHeading = baseHtml().replace(
    "<h1 id=\"screen-title-test\" tabindex=\"-1\">화면 제목</h1>",
    "<h1 id=\"screen-title-test\" tabindex=\"-1\"><div>화면 제목</div></h1>",
  );
  const root = makeDist({
    "index.html": baseHtml(),
    "login.html": nestedHeading,
    "calendar.html": baseHtml(`${officialLinks}<span>2026-12-18 확인</span>`),
    "profile.html": baseHtml(),
    "+not-found.html": baseHtml(),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /텍스트만 담고 있지 않습니다/);
});

test("인라인 스크립트 해시가 CSP와 다르면 실패한다", (t) => {
  const changedScript = baseHtml().replace(
    "globalThis.__EXPO_ROUTER_HYDRATE__=true;",
    "globalThis.__EXPO_ROUTER_HYDRATE__=false;",
  );
  const root = makeDist({
    "index.html": baseHtml(),
    "login.html": changedScript,
    "calendar.html": baseHtml(`${officialLinks}<span>2026-12-18 확인</span>`),
    "profile.html": baseHtml(),
    "+not-found.html": baseHtml(),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /CSP 해시/);
});

test("_headers 파일이 없으면 실패한다", (t) => {
  const root = makeDist({
    "index.html": baseHtml(),
    "login.html": baseHtml(),
    "calendar.html": baseHtml(`${officialLinks}<span>2026-12-18 확인</span>`),
    "profile.html": baseHtml(),
    "+not-found.html": baseHtml(),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  rmSync(join(root, "dist-web", "_headers"));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /_headers/);
});

test("_headers에 보안 헤더가 빠지면 실패한다", (t) => {
  const root = makeDist({
    "index.html": baseHtml(),
    "login.html": baseHtml(),
    "calendar.html": baseHtml(`${officialLinks}<span>2026-12-18 확인</span>`),
    "profile.html": baseHtml(),
    "+not-found.html": baseHtml(),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(
    join(root, "dist-web", "_headers"),
    "/*\n  X-Content-Type-Options: nosniff\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-67fhrP0+BkBqmgGGXTtgiVO/9EQs3QruYNU/7fnRkI8='; object-src 'none'; frame-ancestors 'none'\n",
  );

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /X-Frame-Options/);
});

test("매니페스트나 아이콘이 없으면 실패한다", (t) => {
  const root = makeDist({
    "index.html": baseHtml(),
    "login.html": baseHtml(),
    "calendar.html": baseHtml(`${officialLinks}<span>2026-12-18 확인</span>`),
    "profile.html": baseHtml(),
    "+not-found.html": baseHtml(),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  rmSync(join(root, "dist-web", "icon-512.png"));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /icon-512\.png/);
});

test("매니페스트에 id가 없으면 실패한다", (t) => {
  const root = makeDist({
    "index.html": baseHtml(),
    "login.html": baseHtml(),
    "calendar.html": baseHtml(`${officialLinks}<span>2026-12-18 확인</span>`),
    "profile.html": baseHtml(),
    "+not-found.html": baseHtml(),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(
    join(root, "dist-web", "manifest.webmanifest"),
    JSON.stringify({ start_url: "/login", icons: [{ src: "/icon-192.png" }, { src: "/icon-512.png" }] }),
  );

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /id가 \/가 아닙니다/);
});

test("매니페스트 start_url이 /login이 아니면 실패한다", (t) => {
  const root = makeDist({
    "index.html": baseHtml(),
    "login.html": baseHtml(),
    "calendar.html": baseHtml(`${officialLinks}<span>2026-12-18 확인</span>`),
    "profile.html": baseHtml(),
    "+not-found.html": baseHtml(),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(
    join(root, "dist-web", "manifest.webmanifest"),
    JSON.stringify({ id: "/", start_url: "/", icons: [{ src: "/icon-192.png" }, { src: "/icon-512.png" }] }),
  );

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /start_url이 \/login이 아닙니다/);
});

test("_redirects 규칙이 없으면 실패한다", (t) => {
  const root = makeDist({
    "index.html": baseHtml(),
    "login.html": baseHtml(),
    "calendar.html": baseHtml(`${officialLinks}<span>2026-12-18 확인</span>`),
    "profile.html": baseHtml(),
    "+not-found.html": baseHtml(),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "dist-web", "_redirects"), "# 빈 파일\n");

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /_redirects에 루트 → \/login 리디렉트가 없습니다/);
});

test("공식 링크가 8개가 아니면 실패한다", (t) => {
  const root = makeDist({
    "index.html": baseHtml(),
    "login.html": baseHtml(),
    "calendar.html": baseHtml(`${officialLinks.replace(/<a [^>]*>사이트 5<\/a>/, "")}<span>2026-12-18 확인</span>`),
    "profile.html": baseHtml(),
    "+not-found.html": baseHtml(),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /8개가 아닙니다/);
});
