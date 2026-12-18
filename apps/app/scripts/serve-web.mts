import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";

/**
 * 정적 웹 내보내기 결과(dist-web)를 로컬에서 미리 보는 작은 서버.
 * 확장자 없는 주소(/login)를 login.html로 연결하고, 없으면 404.html을 404로 돌려준다.
 *
 * 사용법: node scripts/serve-web.mts [출력 폴더=dist-web] [포트=4173]
 */
const root = path.resolve(process.cwd(), process.argv[2] ?? "dist-web");
const port = Number(process.argv[3] ?? 4173);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`포트 번호가 올바르지 않습니다: ${process.argv[3]}`);
  process.exit(1);
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".hbc": "application/octet-stream",
};

const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(), geolocation=(), microphone=()",
};

if (!fs.existsSync(path.join(root, "index.html"))) {
  console.error(`정적 빌드를 찾지 못했습니다: ${root} (먼저 pnpm export:web 실행)`);
  process.exit(1);
}

/** 빌드의 _headers에 적힌 CSP를 미리보기 응답에도 그대로 붙인다. */
function readCspHeader(): string | null {
  const headersFile = path.join(root, "_headers");
  if (!fs.existsSync(headersFile)) {
    return null;
  }
  const match = fs
    .readFileSync(headersFile, "utf8")
    .match(/^\s*Content-Security-Policy:\s*(.+)$/im);
  return match?.[1]?.trim() ?? null;
}
const CSP_HEADER = readCspHeader();

/** 모든 응답(오류·리디렉트 포함)에 붙이는 공통 보안 헤더. */
function commonHeaders(): Record<string, string> {
  const headers: Record<string, string> = { ...SECURITY_HEADERS };
  if (CSP_HEADER !== null) {
    headers["content-security-policy"] = CSP_HEADER;
  }
  return headers;
}

function sendText(
  res: http.ServerResponse,
  status: number,
  body: string,
): void {
  res.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    ...commonHeaders(),
  });
  res.end(body);
}

type RedirectRule = { readonly to: string; readonly status: number };

/** _redirects의 정확 경로 리디렉트 규칙(`/from /to 302`)을 읽는다. */
function readRedirects(): ReadonlyMap<string, RedirectRule> {
  const rules = new Map<string, RedirectRule>();
  const redirectsFile = path.join(root, "_redirects");
  if (!fs.existsSync(redirectsFile)) {
    return rules;
  }
  for (const line of fs.readFileSync(redirectsFile, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) {
      continue;
    }
    const [from, to, statusText] = trimmed.split(/\s+/);
    if (from === undefined || to === undefined) {
      continue;
    }
    const status = Number(statusText ?? "301");
    if (![301, 302, 303, 307, 308].includes(status)) {
      continue;
    }
    rules.set(from, { to, status });
  }
  return rules;
}
const REDIRECTS = readRedirects();

const COMPRESSIBLE_EXTENSIONS = new Set([
  ".html",
  ".js",
  ".css",
  ".json",
  ".webmanifest",
  ".map",
  ".svg",
]);
const COMPRESSION_MIN_BYTES = 1024;

function sendFile(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  file: string,
  status = 200,
): void {
  fs.readFile(file, (error, data) => {
    if (error) {
      sendText(res, 404, "not found");
      return;
    }

    const extension = path.extname(file);
    const acceptEncoding = String(req.headers["accept-encoding"] ?? "");
    const canCompress =
      COMPRESSIBLE_EXTENSIONS.has(extension) &&
      data.length >= COMPRESSION_MIN_BYTES;
    const headers: Record<string, string> = {
      "content-type": MIME[extension] ?? "application/octet-stream",
      // 미리보기에서는 항상 새 빌드를 보여 주되, no-store 때문에 bfcache가 막히지 않게 한다.
      "cache-control": "no-cache",
      ...commonHeaders(),
    };
    let body: Buffer = data;

    if (canCompress) {
      headers.vary = "Accept-Encoding";
      if (/\bbr\b/.test(acceptEncoding)) {
        body = zlib.brotliCompressSync(data);
        headers["content-encoding"] = "br";
      } else if (/\bgzip\b/.test(acceptEncoding)) {
        body = zlib.gzipSync(data);
        headers["content-encoding"] = "gzip";
      }
    }

    res.writeHead(status, headers);
    res.end(body);
  });
}

const server = http.createServer((request, response) => {
  if (request.method !== "GET") {
    response.writeHead(405, {
      allow: "GET",
      ...commonHeaders(),
    });
    response.end();
    return;
  }

  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  let urlPath: string;
  try {
    urlPath = decodeURIComponent(url.pathname);
  } catch {
    sendText(response, 400, "bad request");
    return;
  }
  if (urlPath.includes("\0")) {
    sendText(response, 400, "bad request");
    return;
  }
  // 역슬래시는 Windows에서만 경로 구분자다. 다른 OS에서도 같은 요청을 똑같이 막는다.
  if (urlPath.includes("\\")) {
    sendText(response, 403, "forbidden");
    return;
  }

  const redirect = REDIRECTS.get(urlPath);
  if (redirect !== undefined) {
    response.writeHead(redirect.status, {
      location: redirect.to,
      "cache-control": "no-cache",
      ...commonHeaders(),
    });
    response.end();
    return;
  }

  const trimmedPath = urlPath.length > 1 ? urlPath.replace(/\/+$/, "") : urlPath;
  const safeRelative = trimmedPath === "/" ? "index.html" : "." + trimmedPath;
  const file = path.resolve(root, safeRelative);
  if (file !== root && !file.startsWith(root + path.sep)) {
    sendText(response, 403, "forbidden");
    return;
  }

  fs.stat(file, (error, stat) => {
    if (!error && stat.isFile()) {
      sendFile(request, response, file);
      return;
    }
    if (!error && stat.isDirectory()) {
      const indexFile = path.join(file, "index.html");
      if (fs.existsSync(indexFile)) {
        sendFile(request, response, indexFile);
        return;
      }
    }
    if (!path.extname(trimmedPath)) {
      const htmlFile = path.resolve(root, "." + trimmedPath + ".html");
      if (htmlFile.startsWith(root + path.sep) && fs.existsSync(htmlFile)) {
        sendFile(request, response, htmlFile);
        return;
      }
      const notFoundFile = path.join(root, "404.html");
      if (fs.existsSync(notFoundFile)) {
        sendFile(request, response, notFoundFile, 404);
        return;
      }
    }
    sendText(response, 404, "not found");
  });
});

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(`포트 ${port}를 이미 다른 프로그램이 쓰고 있습니다.`);
  } else {
    console.error(`미리보기 서버를 시작하지 못했습니다: ${error.message}`);
  }
  process.exit(1);
});

server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  const actualPort =
    address !== null && typeof address === "object" ? address.port : port;
  console.log(`정적 웹 미리보기: http://127.0.0.1:${actualPort} (${root})`);
});
