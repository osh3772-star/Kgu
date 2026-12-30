import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join } from "node:path";

/**
 * 화면 시험용 서버: 정적 화면과 가짜 계정 저장소(Supabase의 manager_states 흉내). 바깥으로는 아무것도 보내지 않는다.
 * 저장할 때마다 updated_at이 바뀌고, 옛 updated_at으로 고치려 하면 0줄이 돌아온다. 진짜 저장소와 같은 점은 이것뿐이다.
 */

export const PORT = 8123;
export const BASE = `http://127.0.0.1:${PORT}`;

type Row = Record<string, unknown> & { updated_at: string };

export type FakeServer = {
  /** 참이면 계정 저장소가 503을 준다 */
  down: boolean;
  /** 화면이 부른 Workers API 주소. 답은 모두 404다 */
  readonly asked: string[];
  readonly profileOf: (userId: string) => Record<string, unknown> | null;
  readonly close: () => void;
};

const TYPES: Readonly<Record<string, string>> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".webp": "image/webp", ".svg": "image/svg+xml" };

function userOf(request: IncomingMessage): string {
  const payload = request.headers.authorization?.split(".")[1] ?? "";
  try {
    return (JSON.parse(Buffer.from(payload, "base64url").toString()) as { sub?: string }).sub ?? "";
  } catch {
    return "";
  }
}

export async function startFakeServer(dist: string): Promise<FakeServer> {
  const rows = new Map<string, Row>();
  let saves = 0;
  const stamp = (): string => new Date(Date.UTC(2026, 11, 30) + (saves += 1) * 1000).toISOString().replace("Z", "456+00:00");
  const fake: FakeServer = {
    down: false,
    asked: [],
    profileOf: (userId) => (rows.get(userId)?.["profile"] as Record<string, unknown> | undefined) ?? null,
    close: () => server.close(),
  };

  const json = (response: ServerResponse, status: number, body: unknown): void => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };
  const states = (request: IncomingMessage, url: URL, body: string, response: ServerResponse): void => {
    const user = userOf(request);
    const row = rows.get(user);
    if (request.method === "GET") return json(response, 200, row ? [row] : []);
    if (request.method === "POST" && row) return json(response, 409, { code: "23505", message: "duplicate key" });
    if (request.method === "PATCH" && (!row || url.searchParams.get("updated_at") !== `eq.${row.updated_at}`)) return json(response, 200, []);
    const next: Row = { ...row, ...(JSON.parse(body) as Record<string, unknown>), updated_at: stamp() };
    rows.set(user, next);
    return json(response, 200, [{ updated_at: next.updated_at }]);
  };

  const server: Server = createServer((request, response) => {
    void (async () => {
      const url = new URL(request.url ?? "/", BASE);
      let body = "";
      for await (const chunk of request) body += String(chunk);
      if (url.pathname.startsWith("/api/")) fake.asked.push(decodeURIComponent(url.pathname + url.search));
      if (url.pathname.startsWith("/auth/v1/logout")) return response.writeHead(204).end();
      if (url.pathname.startsWith("/rest/v1/") && fake.down) return json(response, 503, { message: "down" });
      if (url.pathname === "/rest/v1/manager_states") return states(request, url, body, response);
      if (url.pathname.startsWith("/rest/v1/")) return json(response, 200, []);
      const file = [url.pathname, `${url.pathname}.html`, `${url.pathname}/index.html`].map((path) => join(dist, path)).find((path) => existsSync(path) && statSync(path).isFile());
      if (!file) return json(response, 404, { error: "not_found" });
      response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
      return response.end(readFileSync(file));
    })();
  });
  await new Promise<void>((done) => server.listen(PORT, "127.0.0.1", done));
  return fake;
}
