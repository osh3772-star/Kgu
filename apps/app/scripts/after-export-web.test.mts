import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { DEMO_TAP_SCRIPT } from "../src/lib/demo-tap.ts";

const scriptPath = join(dirname(fileURLToPath(import.meta.url)), "after-export-web.mts");

const SCREENS = ["info", "recommend", "prepare", "vault", "calendar", "login"] as const;
type Screen = (typeof SCREENS)[number];

const DEMO_TAP_HASH = createHash("sha256").update(DEMO_TAP_SCRIPT, "utf8").digest("base64");
const CSP =
  `default-src 'self'; script-src 'self' 'sha256-67fhrP0+BkBqmgGGXTtgiVO/9EQs3QruYNU/7fnRkI8=' 'sha256-${DEMO_TAP_HASH}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;

const head = `<!DOCTYPE html><html lang="ko"><head>
<title>대학생zip</title>
<meta name="referrer" content="no-referrer"/>
<meta name="theme-color" content="#F3E8D2"/>
<meta name="description" content="기본 설명"/>
<meta property="og:title" content="대학생zip"/>
<meta property="og:description" content="기본 설명"/>
<link rel="manifest" href="/manifest.webmanifest"/>
<link rel="preload" href="/fonts/baskinrobbins-r.otf" as="font"/>
<script>globalThis.__EXPO_ROUTER_HYDRATE__=true;</script>
</head><body>`;

/** 화면 순서에 없는 문서(개인정보처리방침·이용약관·관리자 화면). 내비게이션에 현재 화면 표시가 없다. */
const LEGAL = ["privacy", "terms", "admin", "dev"] as const;

const screenHtml = (current: Screen | (typeof LEGAL)[number], extraBody = "") => `${head}
<div class="site"><a class="skip" href="#main-content">본문으로 건너뛰기</a>
<header class="site-header"><nav class="tmenu" aria-label="주요 화면"><ul><li><a href="/my">내 대학생활</a></li><li><a href="/jobs">인턴·취업</a></li><li><a href="/timetable">시간표</a></li>${SCREENS.map(
  (key) => `<li><a href="/${key}"${key === current ? ' aria-current="page"' : ""}>${key}</a></li>`,
).join("")}</ul></nav></header>
<main id="main-content" tabindex="-1"><h1 id="screen-title-${current}" tabindex="-1">화면 제목</h1>${extraBody}</main>
<footer>꼬리말</footer></div>
</body></html>`;

const homeHtml = `${head}<main id="main-content" tabindex="-1"><h1 id="screen-title-home" tabindex="-1">처음 화면</h1><button type="button" data-demo-open="">데모</button></main><script>${DEMO_TAP_SCRIPT}</script></body></html>`;
const zipHtml = `${head}<a href="#main-content">본문으로 건너뛰기</a><main id="main-content" tabindex="-1"><h1 id="screen-title-my" tabindex="-1">내 대학생활</h1></main></body></html>`;
const jobsHtml = `${head}<a href="#main-content">본문으로 건너뛰기</a><main id="main-content" tabindex="-1"><h1 id="screen-title-jobs" tabindex="-1">인턴·취업 AI 추천</h1></main></body></html>`;
const timetableHtml = `${head}<a href="#main-content">본문으로 건너뛰기</a><main id="main-content" tabindex="-1"><h1 id="screen-title-timetable" tabindex="-1">시간표</h1></main></body></html>`;
const notFoundHtml = `${head}<a href="#main-content">본문으로 건너뛰기</a><main id="main-content" tabindex="-1"><h1 id="screen-title-not-found" tabindex="-1">없음</h1></main></body></html>`;

const sourceLink = `<a href="https://example.test/notice" target="_blank" rel="noopener noreferrer">원문 보기</a>`;

function pages(overrides: Partial<Record<string, string | null>> = {}): Record<string, string> {
  const base: Record<string, string> = {
    "index.html": homeHtml,
    "start.html": zipHtml,
    "contact.html": zipHtml,
    "making.html": zipHtml,
    "my.html": zipHtml,
    "jobs.html": jobsHtml,
    "timetable.html": timetableHtml,
    "+not-found.html": notFoundHtml,
    "_sitemap.html": homeHtml,
  };
  for (const key of SCREENS) {
    base[`${key}.html`] = key === "calendar" ? screenHtml(key, sourceLink) : screenHtml(key);
  }
  for (const key of LEGAL) {
    base[`${key}.html`] = screenHtml(key);
  }
  for (const [name, html] of Object.entries(overrides)) {
    if (html === null || html === undefined) {
      delete base[name];
    } else {
      base[name] = html;
    }
  }
  return base;
}

function makeDist(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "kgu-after-export-"));
  const dist = join(root, "dist-web");
  mkdirSync(join(dist, "fonts"), { recursive: true });
  mkdirSync(join(dist, "brand"), { recursive: true });
  mkdirSync(join(dist, "zip"), { recursive: true });
  writeFileSync(
    join(dist, "_headers"),
    `/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: no-referrer\n  Strict-Transport-Security: max-age=31536000\n  Permissions-Policy: camera=(), geolocation=(), microphone=()\n  Content-Security-Policy: ${CSP}\n\n/_expo/static/*\n  Cache-Control: public, max-age=31536000, immutable\n\n/admin\n  X-Robots-Tag: noindex, nofollow\n\n/dev\n  X-Robots-Tag: noindex, nofollow\n`,
  );
  writeFileSync(
    join(dist, "manifest.webmanifest"),
    JSON.stringify({ id: "/", start_url: "/", icons: [{ src: "/icon-192.png" }, { src: "/icon-512.png" }] }),
  );
  writeFileSync(join(dist, "_redirects"), "/profile /info 301\n/scholarship /recommend 301\n");
  writeFileSync(join(dist, "icon-192.png"), "png");
  writeFileSync(join(dist, "icon-512.png"), "png");
  writeFileSync(join(dist, "favicon.ico"), "ico");
  writeFileSync(join(dist, "robots.txt"), readFileSync(join(import.meta.dirname, "../public/robots.txt")));
  writeFileSync(join(dist, "favicon.png"), "png");
  writeFileSync(join(dist, "fonts", "baskinrobbins-r.otf"), "otf");
  writeFileSync(join(dist, "brand", "jangak-logo.png"), "png");
  for (const name of ["common", "rare"]) writeFileSync(join(dist, "fonts", `wanted-sans-${name}.woff2`), "woff2");
  writeFileSync(join(dist, "fonts", "wanted-sans-OFL.txt"), "OFL");
  for (const name of ["logo", "purse-open", "purse-half", "purse-closed"]) {
    writeFileSync(join(dist, "zip", `${name}.webp`), "webp");
  }
  for (const [name, html] of Object.entries(files)) {
    writeFileSync(join(dist, name), html);
  }
  return root;
}

function runScript(cwd: string) {
  return spawnSync(process.execPath, [scriptPath], { cwd, encoding: "utf8" });
}

test("정적 HTML을 확인하고 화면별 메타와 404.html을 만든다", (t) => {
  const root = makeDist(pages());
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 0, result.stderr);

  const dist = join(root, "dist-web");
  assert.equal(existsSync(join(dist, "_sitemap.html")), false, "내부 _sitemap.html은 배포물에서 빠져야 합니다.");

  const home = readFileSync(join(dist, "index.html"), "utf8");
  assert.match(home, /<title>대학생zip · [^<]+<\/title>/);
  assert.match(readFileSync(join(dist, "start.html"), "utf8"), /<title>내 정보 넣기 · 대학생zip<\/title>/);
  assert.match(readFileSync(join(dist, "making.html"), "utf8"), /<title>만든 과정 · 대학생zip<\/title>/);
  assert.match(readFileSync(join(dist, "my.html"), "utf8"), /<title>내 대학생활 · 대학생zip<\/title>/);
  assert.match(readFileSync(join(dist, "jobs.html"), "utf8"), /<title>인턴·취업 AI 추천 · 대학생zip<\/title>/);
  assert.match(readFileSync(join(dist, "timetable.html"), "utf8"), /<title>시간표 · 대학생zip<\/title>/);

  const info = readFileSync(join(dist, "info.html"), "utf8");
  assert.match(info, /<title>내 정보 · 대학생zip<\/title>/);
  assert.match(info, /<meta property="og:title" content="내 정보 · 대학생zip"\/>/);
  assert.match(info, /<meta name="theme-color" content="#F3E8D2"\/>/);

  const login = readFileSync(join(dist, "login.html"), "utf8");
  assert.match(login, /<meta name="description" content="구글·카카오 계정으로 시작해요\. 학교 포털 계정은 받지 않아요\."\/>/);

  const calendar = readFileSync(join(dist, "calendar.html"), "utf8");
  assert.match(calendar, /<title>일정 캘린더 · 대학생zip<\/title>/);

  const notFound = readFileSync(join(dist, "404.html"), "utf8");
  assert.match(notFound, /<title>페이지를 찾을 수 없어요 · 대학생zip<\/title>/);
  assert.equal(notFound, readFileSync(join(dist, "+not-found.html"), "utf8"));
});

test("검색 로봇에게는 누구에게나 같은 화면만 알려 준다", (t) => {
  const root = makeDist(pages());
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(runScript(root).status, 0);
  const paths = [...readFileSync(join(root, "dist-web", "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url ?? "").pathname);
  assert.ok(["/", "/recommend", "/calendar"].every((path) => paths.includes(path)));
  for (const path of ["/login", "/info", "/my", "/vault", "/prepare", "/admin", "/dev"]) assert.equal(paths.includes(path), false, path);
});

test("필수 HTML이 빠지면 실패한다", (t) => {
  const root = makeDist(pages({ "vault.html": null }));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /vault\.html/);
  assert.equal(existsSync(join(root, "dist-web", "404.html")), false);
});

test("건너뛰기 링크가 빠지면 실패한다", (t) => {
  const root = makeDist(
    pages({ "login.html": screenHtml("login").replace('<a class="skip" href="#main-content">본문으로 건너뛰기</a>', "") }),
  );
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /login\.html/);
});

test("내비게이션 링크나 현재 화면 표시가 틀리면 실패한다", (t) => {
  const missingLink = makeDist(pages({ "prepare.html": screenHtml("prepare").replace('href="/jobs"', 'href="/somewhere"') }));
  const twoCurrent = makeDist(
    pages({ "info.html": screenHtml("info").replace('href="/recommend"', 'href="/recommend" aria-current="page"') }),
  );
  t.after(() => {
    rmSync(missingLink, { recursive: true, force: true });
    rmSync(twoCurrent, { recursive: true, force: true });
  });

  const first = runScript(missingLink);
  assert.equal(first.status, 1);
  assert.match(first.stderr, /\/jobs" 링크가 없습니다/);

  const second = runScript(twoCurrent);
  assert.equal(second.status, 1);
  assert.match(second.stderr, /aria-current="page"가 2개입니다/);
});

test("h1이 하나가 아니면 실패한다", (t) => {
  const root = makeDist(pages({ "recommend.html": screenHtml("recommend", "<h1>두 번째 제목</h1>") }));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /h1이 2개입니다/);
});

test("h1 안에 다른 태그가 있으면 실패한다", (t) => {
  const nested = screenHtml("info").replace(
    '<h1 id="screen-title-info" tabindex="-1">화면 제목</h1>',
    '<h1 id="screen-title-info" tabindex="-1"><span>화면 제목</span></h1>',
  );
  const root = makeDist(pages({ "info.html": nested }));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /텍스트만 담고 있지 않습니다/);
});

test("인라인 스크립트 해시가 CSP와 다르면 실패한다", (t) => {
  const changed = homeHtml.replace("globalThis.__EXPO_ROUTER_HYDRATE__=true;", "globalThis.__EXPO_ROUTER_HYDRATE__=false;");
  const root = makeDist(pages({ "index.html": changed }));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /CSP 해시/);
});

test("일찍 누른 데모 단추를 기억하는 표식이 빠지면 실패한다", (t) => {
  for (const broken of [homeHtml.replace(' data-demo-open=""', ""), homeHtml.replace(`<script>${DEMO_TAP_SCRIPT}</script>`, "")]) {
    assert.notEqual(broken, homeHtml);
    const root = makeDist(pages({ "index.html": broken }));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const result = runScript(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /index\.html에 일찍 누른 데모 단추/);
  }
});

test("_headers 파일이 없거나 보안 헤더가 빠지면 실패한다", (t) => {
  const noFile = makeDist(pages());
  const weak = makeDist(pages());
  t.after(() => {
    rmSync(noFile, { recursive: true, force: true });
    rmSync(weak, { recursive: true, force: true });
  });
  rmSync(join(noFile, "dist-web", "_headers"));
  writeFileSync(
    join(weak, "dist-web", "_headers"),
    `/*\n  X-Content-Type-Options: nosniff\n  Content-Security-Policy: ${CSP}\n`,
  );

  const first = runScript(noFile);
  assert.equal(first.status, 1);
  assert.match(first.stderr, /_headers/);

  const second = runScript(weak);
  assert.equal(second.status, 1);
  assert.match(second.stderr, /X-Frame-Options/);
});

test("서류함 미리보기용 blob: 허용이 빠지면 실패한다", (t) => {
  const root = makeDist(pages());
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const headersFile = join(root, "dist-web", "_headers");
  writeFileSync(headersFile, readFileSync(headersFile, "utf8").replace(" frame-src blob:;", ""));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /frame-src blob:/);
});

test("아이콘·글꼴·로고가 없으면 실패한다", (t) => {
  const noIcon = makeDist(pages());
  const noFont = makeDist(pages());
  t.after(() => {
    rmSync(noIcon, { recursive: true, force: true });
    rmSync(noFont, { recursive: true, force: true });
  });
  rmSync(join(noIcon, "dist-web", "icon-512.png"));
  rmSync(join(noFont, "dist-web", "fonts", "baskinrobbins-r.otf"));

  const first = runScript(noIcon);
  assert.equal(first.status, 1);
  assert.match(first.stderr, /icon-512\.png/);

  const second = runScript(noFont);
  assert.equal(second.status, 1);
  assert.match(second.stderr, /baskinrobbins-r\.otf/);
});

test("매니페스트 id나 start_url이 틀리면 실패한다", (t) => {
  const noId = makeDist(pages());
  const oldStart = makeDist(pages());
  t.after(() => {
    rmSync(noId, { recursive: true, force: true });
    rmSync(oldStart, { recursive: true, force: true });
  });
  writeFileSync(
    join(noId, "dist-web", "manifest.webmanifest"),
    JSON.stringify({ start_url: "/", icons: [{ src: "/icon-192.png" }, { src: "/icon-512.png" }] }),
  );
  writeFileSync(
    join(oldStart, "dist-web", "manifest.webmanifest"),
    JSON.stringify({ id: "/", start_url: "/login", icons: [{ src: "/icon-192.png" }, { src: "/icon-512.png" }] }),
  );

  const first = runScript(noId);
  assert.equal(first.status, 1);
  assert.match(first.stderr, /id가 \/가 아닙니다/);

  const second = runScript(oldStart);
  assert.equal(second.status, 1);
  assert.match(second.stderr, /start_url이 \/가 아닙니다/);
});

test("_redirects가 틀리면 실패한다", (t) => {
  const empty = makeDist(pages());
  const rootRedirect = makeDist(pages());
  t.after(() => {
    rmSync(empty, { recursive: true, force: true });
    rmSync(rootRedirect, { recursive: true, force: true });
  });
  writeFileSync(join(empty, "dist-web", "_redirects"), "# 빈 파일\n");
  writeFileSync(join(rootRedirect, "dist-web", "_redirects"), "/ /login 302\n/profile /info 301\n/scholarship /recommend 301\n");

  const first = runScript(empty);
  assert.equal(first.status, 1);
  assert.match(first.stderr, /\/profile → \/info 리디렉트가 없습니다/);

  const second = runScript(rootRedirect);
  assert.equal(second.status, 1);
  assert.match(second.stderr, /처음 화면\(\/\)을 다른 곳으로 보내고 있습니다/);
});

for (const page of ["admin", "dev"] as const) {
  test(`관리자 화면(${page}) 정적 HTML에 도구가 있거나 noindex가 빠지면 실패한다`, (t) => {
    const leaked = makeDist(pages({ [`${page}.html`]: screenHtml(page, '<button role="tab">문의함</button>') }));
    const indexed = makeDist(pages());
    t.after(() => {
      rmSync(leaked, { recursive: true, force: true });
      rmSync(indexed, { recursive: true, force: true });
    });
    const headersFile = join(indexed, "dist-web", "_headers");
    writeFileSync(headersFile, readFileSync(headersFile, "utf8").replace(`/${page}\n  X-Robots-Tag: noindex, nofollow\n`, ""));

    const first = runScript(leaked);
    assert.equal(first.status, 1);
    assert.match(first.stderr, new RegExp(`${page}\\.html 정적 HTML에 관리자 도구`));

    const second = runScript(indexed);
    assert.equal(second.status, 1);
    assert.match(second.stderr, new RegExp(`/${page} 화면 noindex`));
  });
}

test("캘린더의 새 창 링크에 noopener가 없으면 실패한다", (t) => {
  const unsafe = screenHtml("calendar", `${sourceLink}${sourceLink.replace(' rel="noopener noreferrer"', "")}`);
  const root = makeDist(pages({ "calendar.html": unsafe }));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = runScript(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /새 창 링크가 1개/);
});
