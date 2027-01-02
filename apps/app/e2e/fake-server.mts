import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join } from "node:path";

import type { ChatFlagItem } from "@kgu/shared";

/**
 * 화면 시험용 서버: 정적 화면과 가짜 계정 저장소(Supabase의 manager_states와 마감 알림 표 흉내). 바깥으로는 아무것도 보내지 않는다.
 * 저장할 때마다 updated_at이 바뀌고, 옛 updated_at으로 고치려 하면 0줄이 돌아온다. 진짜 저장소와 같은 점은 이것뿐이다.
 */

export const PORT = 8123;
export const BASE = `http://127.0.0.1:${PORT}`;

type Row = Record<string, unknown> & { updated_at: string };
type Reminder = { readonly day: string; readonly end: string; readonly title: string; readonly event: boolean };
/** 알림을 보낼 서버의 공개 열쇠 모양(내용은 아무 뜻이 없다) */
export const PUSH_KEY = "B".repeat(87);

/** 재단 장학금 셋: 3학년 이공계에게 맞는 것, 사는 곳 조건이 있는 것, 신입생만 받는 것 */
const foundation = (name: string, org: string, more: object): object => ({ name, org, orgType: "기타", kind: "장학금", start: "2026-12-01", end: "2099-12-31", schools: "4년제(5~6년제포함)", years: "대학5학기대학6학기", majors: "제한없음", ...more });
const FOUNDATIONS = [
  foundation("장학생", "가나재단", { need: "3학년 재학생" }),
  foundation("장학생", "다라장학회", { region: "영천시에 주소를 두고 있는 자" }),
  foundation("장학생", "마바재단", { years: "대학신입생" }),
];

/** 챗봇의 답. 표, 굵은 글씨, 링크가 든 글과 아직 원문을 안 열어 본 출처를 하나씩 넣었다 */
const CHAT_REPLY = {
  status: "answered",
  text: "기숙사생만 24시간 쓸 수 있어요.",
  missing: "세탁기 요금",
  pieces: [
    {
      id: "1",
      slug: "campus/dorm-life",
      title: "기숙사 생활",
      appliesTo: "경기드림타워에 사는 학생",
      role: "detail",
      heading: "빨래",
      body: "각 동 2층에 **코인세탁기**가 있다.\n\n| 무엇 | 언제 |\n| --- | --- |\n| 세탁기 | 24시간 |\n\n- [이용 안내](https://dorm.example/a)\n- [신청](dorm-apply.md)",
      status: "draft",
      expiresOn: null,
      sources: [{ kind: "official", title: "이용 안내", url: "https://dorm.example/a", seen: "search", checkedOn: "2027-01-01" }],
      quotes: ["세탁기 | 24시간"],
    },
  ],
  screens: [{ path: "/my", label: "내 대학생활" }],
  trace: { topics: [{ slug: "campus/dorm-life", title: "기숙사 생활", p: 0.98 }], picker: "jev", rejected: [], ms: 1500 },
};

/** 학생이 "틀렸어요"를 누른 답. 글 하나와 사이트 자료 하나 */
const CHAT_FLAGS: readonly ChatFlagItem[] = [
  {
    target: "11111111-1111-4111-8111-111111111111",
    kind: "block",
    reasons: [{ reason: "date", count: 2 }, { reason: "amount", count: 1 }],
    count: 3,
    written: 1,
    asks: [],
    lastAt: "2027-01-02T09:00:00Z",
    block: { title: "학생식당 시간과 메뉴", heading: "수원 식당", body: "| 식당 | 시간 |\n| --- | --- |\n| 이스퀘어 1층 | 07:30~20:30 |", status: "verified", sources: [{ title: "편의시설 안내", url: "https://notice.example/food" }] },
  },
  { target: "day:transfer", kind: "answer", reasons: [{ reason: "date", count: 1 }], count: 1, written: 0, asks: ["when"], lastAt: "2027-01-02T08:00:00Z", block: null },
];

type ChatAnswer = { readonly status: number; readonly body: object };

export type FakeServer = {
  /** 참이면 계정 저장소가 503을 준다 */
  down: boolean;
  /** 공개된 공고. 시험마다 바꿀 수 있다 */
  schedules: readonly object[];
  /** 기룡이 챗봇이 AI에 보낸 것(글자 그대로)과, 무엇이라고 답할지 */
  readonly chats: string[];
  chat: (body: string, userId: string) => ChatAnswer | Promise<ChatAnswer>;
  /** 챗봇의 "틀렸어요"로 받은 것(글자 그대로)과 로그인 열쇠가 함께 왔는지 */
  readonly flags: { readonly body: string; readonly signed: boolean }[];
  /** 화면이 부른 Workers API 주소. 공고(빈 목록), 재단 장학금, 알림 열쇠만 답하고 나머지는 404다 */
  readonly asked: string[];
  readonly profileOf: (userId: string) => Record<string, unknown> | null;
  /** 다른 기기에서 고친 것처럼 계정의 줄을 바꾼다 */
  readonly put: (userId: string, patch: Record<string, unknown>) => void;
  /** 알림을 켠 기기 주소와 적어 둔 알림 목록(없으면 null) */
  readonly alertsOf: (userId: string) => { readonly devices: readonly string[]; readonly items: readonly Reminder[] | null };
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
  const devices: { user: string; endpoint: string }[] = [];
  const reminders = new Map<string, readonly Reminder[]>();
  let saves = 0;
  let flagged = CHAT_FLAGS;
  const stamp = (): string => new Date(Date.UTC(2026, 11, 30) + (saves += 1) * 1000).toISOString().replace("Z", "456+00:00");
  const fake: FakeServer = {
    down: false,
    schedules: [],
    chats: [],
    chat: () => ({ status: 200, body: { kind: "none", near: [], worried: false } }),
    flags: [],
    asked: [],
    profileOf: (userId) => (rows.get(userId)?.["profile"] as Record<string, unknown> | undefined) ?? null,
    put: (userId, patch) => void rows.set(userId, { ...rows.get(userId), ...patch, updated_at: stamp() }),
    alertsOf: (userId) => ({ devices: devices.filter((item) => item.user === userId).map((item) => item.endpoint), items: reminders.get(userId) ?? null }),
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

  const alerts = (request: IncomingMessage, url: URL, body: string, response: ServerResponse): void => {
    const user = userOf(request);
    if (url.pathname.endsWith("/push_reminders")) {
      if (request.method === "POST") reminders.set(user, (JSON.parse(body) as { items: Reminder[] }).items);
      if (request.method === "DELETE") reminders.delete(user);
      return json(response, 200, reminders.has(user) ? [{ items: reminders.get(user) }] : []);
    }
    const wanted = url.searchParams.get("endpoint")?.slice("eq.".length);
    const mine = () => devices.filter((item) => item.user === user && (wanted === undefined || item.endpoint === wanted));
    if (request.method === "POST") {
      const { endpoint } = JSON.parse(body) as { endpoint: string };
      if (devices.some((item) => item.endpoint === endpoint)) return json(response, 409, { code: "23505", message: "duplicate key" });
      devices.push({ user, endpoint });
    }
    if (request.method === "DELETE") mine().forEach((item) => devices.splice(devices.indexOf(item), 1));
    response.setHeader("content-range", `*/${mine().length}`);
    return json(response, 200, mine().map((item) => ({ id: item.endpoint })));
  };

  const server: Server = createServer((request, response) => {
    void (async () => {
      const url = new URL(request.url ?? "/", BASE);
      let body = "";
      for await (const chunk of request) body += String(chunk);
      if (url.pathname.startsWith("/api/")) fake.asked.push(decodeURIComponent(url.pathname + url.search));
      if (url.pathname === "/api/schedules") return json(response, 200, { schedules: fake.schedules });
      if (url.pathname === "/api/kosaf") return json(response, 200, { items: FOUNDATIONS, dataDate: "2026.12.15", truncated: false });
      if (url.pathname === "/api/chat") {
        fake.chats.push(body);
        const reply = await fake.chat(body, userOf(request));
        return json(response, reply.status, reply.body);
      }
      if (url.pathname === "/api/chat/flag") {
        fake.flags.push({ body, signed: request.headers.authorization !== undefined });
        return fake.down ? json(response, 502, { error: "store_unavailable", message: "" }) : json(response, 201, { ok: true });
      }
      if (url.pathname === "/api/owner/chat-flags") {
        if (!userOf(request).startsWith("owner-")) return json(response, 403, { error: "forbidden", message: "" });
        if (request.method === "PATCH") {
          const { target, action } = JSON.parse(body) as { target: string; action: string };
          flagged = flagged.flatMap((flag) => (flag.target !== target ? [flag] : action === "close" ? [] : [{ ...flag, block: flag.block && { ...flag.block, status: action === "hide" ? "hidden" : "verified" } }]));
        }
        return json(response, 200, { flags: flagged });
      }
      if (url.pathname === "/api/push/key") return json(response, 200, { key: PUSH_KEY });
      // 이름이 "owner-"로 시작하는 사람은 총괄이다
      if (url.pathname === "/rest/v1/admins") return json(response, 200, userOf(request).startsWith("owner-") ? [{ user_id: userOf(request), role: "owner" }] : []);
      if (url.pathname === "/api/owner/chat") return fake.down ? json(response, 502, { error: "wiki_unavailable", message: "위키 자료를 읽지 못했어요." }) : json(response, 200, CHAT_REPLY);
      if (url.pathname.startsWith("/auth/v1/logout")) return response.writeHead(204).end();
      if (url.pathname.startsWith("/rest/v1/") && fake.down) return json(response, 503, { message: "down" });
      if (url.pathname === "/rest/v1/manager_states") return states(request, url, body, response);
      if (url.pathname.startsWith("/rest/v1/push_")) return alerts(request, url, body, response);
      if (url.pathname.startsWith("/rest/v1/")) return json(response, 200, []);
      const file = [url.pathname, `${url.pathname}.html`, `${url.pathname}/index.html`].map((path) => join(dist, path)).find((path) => existsSync(path) && statSync(path).isFile());
      if (!file) return json(response, 404, { error: "not_found" });
      response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
      return response.end(readFileSync(file));
    })();
  });
  // 다른 창에서 시험을 돌리고 있으면 자리가 겹친다. 기다리지 않고 바로 알린다
  await new Promise<void>((done, fail) => server.once("error", fail).listen(PORT, "127.0.0.1", done));
  return fake;
}
