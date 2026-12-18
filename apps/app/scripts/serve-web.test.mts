import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const scriptPath = join(dirname(fileURLToPath(import.meta.url)), "serve-web.mts");

function makeDist(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "kgu-serve-web-"));
  for (const [name, body] of Object.entries(files)) {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, body);
  }
  return root;
}

const BIG_SCRIPT = "console.log('compress me');\n".repeat(120);

const FIXTURE: Record<string, string> = {
  "index.html": "<!doctype html><title>홈</title>",
  "login.html": "<!doctype html><title>로그인</title>",
  "404.html": "<!doctype html><title>없음</title>",
  "sub/index.html": "<!doctype html><title>하위</title>",
  "manifest.webmanifest": '{"start_url":"/login"}',
  "_headers": "/*\n  Content-Security-Policy: default-src 'self'; script-src 'self'\n",
  "big.js": BIG_SCRIPT,
  "icon.png": "png",
};

function rawGet(
  url: string,
  headers: Record<string, string>,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const request = http.get(url, { headers }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => {
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(chunks),
        });
      });
    });
    request.on("error", reject);
  });
}

function stopServer(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    child.once("exit", () => resolve());
    child.kill();
  });
}

async function startServer(root: string): Promise<{ child: ChildProcess; url: string }> {
  const child = spawn(process.execPath, [scriptPath, root, "0"], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  return await new Promise((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`미리보기 서버가 시작되지 않았습니다: ${output}`));
    }, 10_000);
    const onData = (chunk: Buffer) => {
      output += chunk.toString("utf8");
      const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve({ child, url: `http://127.0.0.1:${match[1]}` });
      }
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`미리보기 서버가 종료되었습니다 (${code}): ${output}`));
    });
  });
}

test("확장자 없는 주소를 HTML로 연결하고 보안 헤더와 MIME을 붙인다", async (t) => {
  const root = makeDist(FIXTURE);
  const { child, url } = await startServer(root);
  t.after(async () => {
    await stopServer(child);
    rmSync(root, { recursive: true, force: true });
  });

  const login = await fetch(`${url}/login`);
  assert.equal(login.status, 200);
  assert.equal(login.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(login.headers.get("x-content-type-options"), "nosniff");
  assert.equal(login.headers.get("x-frame-options"), "DENY");
  assert.equal(login.headers.get("referrer-policy"), "no-referrer");
  // HSTS는 HTTPS 배포(_headers)에만 두고 로컬 HTTP 미리보기에는 보내지 않는다.
  assert.equal(login.headers.get("strict-transport-security"), null);
  assert.equal(
    login.headers.get("permissions-policy"),
    "camera=(), geolocation=(), microphone=()",
  );
  assert.equal(login.headers.get("cache-control"), "no-cache");
  assert.equal(
    login.headers.get("content-security-policy"),
    "default-src 'self'; script-src 'self'",
  );
  assert.match(await login.text(), /<title>로그인<\/title>/);

  const trailingSlash = await fetch(`${url}/login/`);
  assert.equal(trailingSlash.status, 200);
  assert.match(await trailingSlash.text(), /<title>로그인<\/title>/);

  const home = await fetch(`${url}/`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /<title>홈<\/title>/);

  const nested = await fetch(`${url}/sub/`);
  assert.equal(nested.status, 200);
  assert.match(await nested.text(), /<title>하위<\/title>/);

  const manifest = await fetch(`${url}/manifest.webmanifest`);
  assert.equal(manifest.status, 200);
  assert.equal(
    manifest.headers.get("content-type"),
    "application/manifest+json; charset=utf-8",
  );
  const icon = await fetch(`${url}/icon.png`);
  assert.equal(icon.status, 200);
  assert.equal(icon.headers.get("content-type"), "image/png");

  const post = await fetch(`${url}/login`, { method: "POST" });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("allow"), "GET");
  assert.equal(post.headers.get("x-content-type-options"), "nosniff");
});

test("모르는 확장자 없는 주소는 404.html을 404로 돌려준다", async (t) => {
  const root = makeDist(FIXTURE);
  const { child, url } = await startServer(root);
  t.after(async () => {
    await stopServer(child);
    rmSync(root, { recursive: true, force: true });
  });

  const response = await fetch(`${url}/nope`);
  assert.equal(response.status, 404);
  assert.match(await response.text(), /<title>없음<\/title>/);
});

test("없는 파일은 404 텍스트로 돌려준다", async (t) => {
  const root = makeDist(FIXTURE);
  const { child, url } = await startServer(root);
  t.after(async () => {
    await stopServer(child);
    rmSync(root, { recursive: true, force: true });
  });

  const response = await fetch(`${url}/missing.js`);
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(
    response.headers.get("content-security-policy"),
    "default-src 'self'; script-src 'self'",
  );
  assert.equal(await response.text(), "not found");
});

test("상위 폴더 경로와 널 문자가 든 요청을 막는다", async (t) => {
  const root = makeDist(FIXTURE);
  const { child, url } = await startServer(root);
  t.after(async () => {
    await stopServer(child);
    rmSync(root, { recursive: true, force: true });
  });

  const traversal = await fetch(`${url}/..%2f..%2fpackage.json`);
  assert.equal(traversal.status, 403);
  assert.equal(traversal.headers.get("x-content-type-options"), "nosniff");
  assert.equal(traversal.headers.get("x-frame-options"), "DENY");

  const windowsTraversal = await fetch(`${url}/..%5c..%5cpackage.json`);
  assert.equal(windowsTraversal.status, 403);

  const encodedDots = await fetch(`${url}/%2e%2e%2f%2e%2e%2fpackage.json`);
  assert.equal(encodedDots.status, 403);

  const nul = await fetch(`${url}/%00`);
  assert.equal(nul.status, 400);
  assert.equal(nul.headers.get("x-content-type-options"), "nosniff");
});

test("텍스트 자산은 요청한 방식(br·gzip)으로 압축하고 이미지는 압축하지 않는다", async (t) => {
  const root = makeDist(FIXTURE);
  const { child, url } = await startServer(root);
  t.after(async () => {
    await stopServer(child);
    rmSync(root, { recursive: true, force: true });
  });

  const brotli = await rawGet(`${url}/big.js`, { "accept-encoding": "br, gzip" });
  assert.equal(brotli.status, 200);
  assert.equal(brotli.headers["content-encoding"], "br");
  assert.equal(brotli.headers.vary, "Accept-Encoding");
  assert.equal(brotli.headers["cache-control"], "no-cache");
  assert.ok(brotli.body.length < Buffer.byteLength(BIG_SCRIPT));

  const gzip = await rawGet(`${url}/big.js`, { "accept-encoding": "gzip" });
  assert.equal(gzip.status, 200);
  assert.equal(gzip.headers["content-encoding"], "gzip");
  assert.equal(gzip.body[0], 0x1f);
  assert.equal(gzip.body[1], 0x8b);

  const plain = await rawGet(`${url}/big.js`, {});
  assert.equal(plain.status, 200);
  assert.equal(plain.headers["content-encoding"], undefined);
  assert.equal(plain.body.toString("utf8"), BIG_SCRIPT);

  const image = await rawGet(`${url}/icon.png`, { "accept-encoding": "br, gzip" });
  assert.equal(image.status, 200);
  assert.equal(image.headers["content-encoding"], undefined);
  assert.equal(image.body.toString("utf8"), "png");
});

test("_redirects의 정확 경로 규칙을 미리보기에서도 적용한다", async (t) => {
  const root = makeDist({
    ...FIXTURE,
    "_redirects": "# 루트 이동\n/ /login 302\n/old /login 301\n",
  });
  const { child, url } = await startServer(root);
  t.after(async () => {
    await stopServer(child);
    rmSync(root, { recursive: true, force: true });
  });

  const rootRedirect = await fetch(`${url}/`, { redirect: "manual" });
  assert.equal(rootRedirect.status, 302);
  assert.equal(rootRedirect.headers.get("location"), "/login");
  assert.equal(rootRedirect.headers.get("x-content-type-options"), "nosniff");
  assert.equal(rootRedirect.headers.get("x-frame-options"), "DENY");
  assert.equal(
    rootRedirect.headers.get("content-security-policy"),
    "default-src 'self'; script-src 'self'",
  );

  const oldRedirect = await fetch(`${url}/old`, { redirect: "manual" });
  assert.equal(oldRedirect.status, 301);
  assert.equal(oldRedirect.headers.get("location"), "/login");
});

test("포트 번호가 올바르지 않으면 바로 실패한다", async (t) => {
  const root = makeDist(FIXTURE);
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = await new Promise<{ code: number | null; stderr: string }>((resolve) => {
    const child = spawn(process.execPath, [scriptPath, root, "not-a-port"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.once("exit", (code) => resolve({ code, stderr }));
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /포트 번호/);
});

test("정적 빌드가 없으면 바로 실패한다", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "kgu-serve-web-empty-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = await new Promise<{ code: number | null; stderr: string }>((resolve) => {
    const child = spawn(process.execPath, [scriptPath, root, "0"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.once("exit", (code) => resolve({ code, stderr }));
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /정적 빌드를 찾지 못했습니다/);
});
