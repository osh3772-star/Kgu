import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import "../tests/setup.mts";

/**
 * 휴대폰에 들어갈 묶음(dist) 속의 웹 화면을 크롬에서 열고, 이 파일이 앱인 척 대답하며 눌러 본다.
 * 안드로이드 웹뷰처럼 저장소를 끄고, 링크로 화면이 넘어가면 실패로 본다.
 * 쓰는 법: pnpm export:check 뒤에 node --test e2e/embedded.e2e.mts   (DIST=폴더, SHOTS=그림 폴더, SLOW=CPU를 늦출 배수)
 * UPDATE=1이면 깔 때 들어 있던 것 대신, 올릴 업데이트(workers/updates/site)를 받은 휴대폰의 폴더에서 연다.
 */
const { DEFAULT_STATE } = await import("../../app/src/lib/manager-engine.ts");
const { getDemoJobPostings } = await import("../../app/src/content/job-catalog.ts");
const { createHandoff } = await import("../src/lib/handoff.ts");
const { createSignal } = await import("../src/lib/store.ts");
const { allowedPath } = await import("../src/lib/web-routes.ts");

type State = typeof DEFAULT_STATE;
type Asked = { readonly method: string; readonly path: string; readonly body: string | null; readonly signedIn: boolean };
const CHROME = [process.env["CHROME_PATH"], "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((path) => path !== undefined && existsSync(path));
const dist = resolve(process.env["DIST"] ?? "dist");
const slow = Number(process.env["SLOW"] ?? 1);
const NAMES = ["save", "ask", "go", "pick", "leave", "shown"];

// ── 앱인 척: 정보를 한 벌 들고, 웹 화면의 부탁에 답한다 ──
const student: State = {
  ...DEFAULT_STATE,
  profile: { ...DEFAULT_STATE.profile, major: "컴퓨터공학전공", year: "3", semesters: "5", gpa: "3.6", bracket: "5", region: "경기", birthYear: "2005", admissionYear: "2024", plan: { ...DEFAULT_STATE.profile.plan, answered: true, earned: 80 } },
};
const store = createSignal<State>(student);
const { give, take } = createHandoff(store);
const asked: Asked[] = [];
const went: string[] = [];
let left = 0;
let drawn = "";
let picked: { name: string; type: string; base64: string }[] = [];
let spot: object | null = null;
let opened = 0;
let signedIn = false;
/** 서버의 답(경로 → 상태와 본문) */
const answers: Record<string, { readonly status: number; readonly body: unknown }> = {};

let send: <T>(method: string, params?: object) => Promise<T>;
let close = async (): Promise<void> => undefined;
const problems: string[] = [];

const props = () => ({ spot, state: store.get(), version: give(store.get()), files: [], signedIn, noticesAt: 1 });
const emit = (detail: object): Promise<unknown> => send("Runtime.evaluate", { expression: `window.dispatchEvent(new CustomEvent("$$dom_event", ${JSON.stringify({ detail })}));true;` });
const push = (): Promise<unknown> => emit({ type: "$$props", data: { names: NAMES, props: props() } });

const actions: Record<string, (...args: never[]) => unknown> = {
  save: (next: State, version: number) => take(next, version),
  ask: (request: Asked) => {
    asked.push(request);
    const name = allowedPath(request.method, request.path);
    const answer = name ? (answers[name] ?? { status: 503, body: {} }) : { status: 403, body: {} };
    return { status: answer.status, type: "application/json", body: JSON.stringify(answer.body) };
  },
  go: (href: string) => void went.push(href),
  pick: () => picked,
  leave: () => void (left += 1),
  shown: (name: string) => void (drawn = name),
};
async function onNative(raw: string): Promise<void> {
  const { type, data } = JSON.parse(raw) as { type: string; data: { uid: string; actionId: string; args: never[] } };
  if (type === "$$dom_ready") return void (await push());
  if (type === "$$router_link") return void went.push(`라우터 ${(data as unknown as { href: string }).href}`);
  if (type !== "$$native_action") return;
  await sleep(20);
  const result = actions[data.actionId]?.(...data.args) ?? null;
  await emit({ type: "$$native_action_result", data: { uid: data.uid, actionId: data.actionId, result } });
}

const HELPERS = `
  const T = (e) => (e?.innerText ?? '').replace(/\\s+/g, ' ').trim();
  const wait = (ms = 90) => new Promise((done) => setTimeout(done, ms));
  const seen = (e) => e.getClientRects().length > 0;
  const button = (text) => [...document.querySelectorAll('button, [role=button], [role=tab]')].find((e) => seen(e) && T(e).includes(text));
  const link = (text) => [...document.querySelectorAll('a[href]')].find((e) => seen(e) && T(e).includes(text));
  const field = (label) => [...document.querySelectorAll('.field, label.chk')].find((e) => T(e).startsWith(label));
  const put = async (input, value) => { const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); await wait(); };
`;
async function run<T>(code: string): Promise<T> {
  const { result, exceptionDetails } = await send<{ result: { value: T }; exceptionDetails?: { exception?: { description?: string } } }>("Runtime.evaluate", { expression: `(async () => { ${HELPERS} ${code} })()`, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? "화면 오류");
  return result.value;
}
async function until(what: string, check: () => boolean | Promise<boolean>, ms = 9000): Promise<number> {
  const from = Date.now();
  while (Date.now() - from < ms) {
    if (await check()) return Date.now() - from;
    await sleep(15);
  }
  throw new Error(`기다렸지만 그대로예요: ${what}\n지금 화면: ${await run<string>("return T(document.body).slice(0, 500)")}\n문제: ${problems.join(" | ")}`);
}
/** 앱에서 줄을 누른 것처럼 화면을 바꾸고, 다 그려질 때까지 걸린 시간을 준다 */
async function open(screen: string, more: object = {}): Promise<number> {
  drawn = "";
  spot = { screen, ...more, at: (opened += 1) };
  await push();
  return until(`${screen} 그려짐`, () => drawn === screen);
}
const shot = async (name: string): Promise<void> => {
  if (!process.env["SHOTS"]) return;
  const { data } = await send<{ data: string }>("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(process.env["SHOTS"], `${name}.png`), Buffer.from(data, "base64"));
};

/** 깔 때 들어 있던 웹 화면. 앱을 만들 때는 public 폴더가 바로 옆에 놓인다. expo export는 한 칸 위에 두므로 앱과 같게 맞춘다 */
function installed(): string {
  const folder = join(dist, "www.bundle");
  cpSync(join(import.meta.dirname, "../public"), folder, { recursive: true });
  return folder;
}
/** 업데이트로 받은 웹 화면. 휴대폰은 모든 파일을 한 폴더에 "key.확장자"로 내려받는다 */
function downloaded(): string {
  const site = join(import.meta.dirname, "../../../workers/updates/site");
  const { version } = (JSON.parse(readFileSync(join(import.meta.dirname, "../app.json"), "utf8")) as { expo: { version: string } }).expo;
  const { assets } = JSON.parse(readFileSync(join(site, "manifests", version, "android.json"), "utf8")) as { assets: { key: string; fileExtension: string; url: string }[] };
  const folder = join(mkdtempSync(join(tmpdir(), "kgu-update-")), ".expo-internal");
  mkdirSync(folder);
  for (const { key, fileExtension, url } of assets) copyFileSync(join(site, "files", basename(url)), join(folder, `${key}${fileExtension}`));
  return folder;
}

before(async () => {
  assert.ok(CHROME, "크롬을 찾지 못했어요. CHROME_PATH에 실행 파일 위치를 적어 주세요.");
  const folder = process.env["UPDATE"] ? downloaded() : installed();
  const page = readdirSync(folder).find((name) => name.endsWith(".html"));
  assert.ok(page, "앱 묶음이 없어요. pnpm export:check를 먼저 해 주세요.");
  const dir = mkdtempSync(join(tmpdir(), "kgu-dom-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run", "--no-sandbox", "--allow-file-access-from-files", "about:blank"], { stdio: "ignore" });
  const portFile = join(dir, "DevToolsActivePort");
  for (let tries = 0; tries < 150 && !existsSync(portFile); tries += 1) await sleep(100);
  const [port, path] = readFileSync(portFile, "utf8").trim().split("\n");
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((done) => socket.addEventListener("open", done, { once: true }));
  let lastId = 0;
  let sessionId: string | undefined;
  const urls = new Map<string, string>();
  const waiting = new Map<number, (message: { result?: unknown; error?: { message: string } }) => void>();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(String(data)) as { id?: number; method?: string; params?: Record<string, never>; result?: unknown; error?: { message: string } };
    if (message.id !== undefined) return waiting.get(message.id)?.(message);
    const { method, params = {} } = message as { method?: string; params?: Record<string, unknown> };
    if (method === "Runtime.bindingCalled") void onNative(String(params["payload"])).catch((error: Error) => problems.push(error.message));
    if (method === "Runtime.exceptionThrown") {
      const { text, exception } = params["exceptionDetails"] as { text: string; exception?: { description?: string } };
      problems.push(`예외 ${(exception?.description ?? text).slice(0, 300)}`);
    }
    if (method === "Runtime.consoleAPICalled" && params["type"] === "error") {
      problems.push(`콘솔 ${(params["args"] as { value?: unknown; description?: string }[]).map(({ value, description }) => String(value ?? description)).join(" ").slice(0, 300)}`);
    }
    if (method === "Page.frameNavigated" && !JSON.stringify(params).includes(basename(folder)) && !JSON.stringify(params).includes("about:blank")) problems.push(`웹뷰가 다른 곳으로 넘어감 ${JSON.stringify(params).slice(0, 200)}`);
    if (method === "Network.requestWillBeSent") {
      const { url } = params["request"] as { url: string };
      urls.set(String(params["requestId"]), url.slice(-90));
      if (/^https?:/.test(url)) problems.push(`앱을 거치지 않은 요청 ${url.slice(0, 120)}`);
    }
    if (method === "Network.loadingFailed") problems.push(`못 읽은 파일 ${urls.get(String(params["requestId"])) ?? ""}`);
  });
  send = (method, params = {}) =>
    new Promise((done, fail) => {
      const id = (lastId += 1);
      waiting.set(id, ({ result, error }) => {
        waiting.delete(id);
        if (error) fail(new Error(`${method}: ${error.message}`));
        else done(result as never);
      });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  close = async () => {
    close = async () => undefined;
    socket.close();
    chrome.kill();
  };
  const { targetId } = await send<{ targetId: string }>("Target.createTarget", { url: "about:blank" });
  ({ sessionId } = await send<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true }));
  await Promise.all(["Page.enable", "Runtime.enable", "Network.enable"].map((method) => send(method)));
  await send("Runtime.addBinding", { name: "__native" });
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 740, deviceScaleFactor: 2, mobile: true });
  if (slow > 1) await send("Emulation.setCPUThrottlingRate", { rate: slow });
  const initial = JSON.stringify(JSON.stringify({ EXPO_DOM_HOST_OS: "android", initialProps: { names: NAMES, props: props() } }));
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.ReactNativeWebView = { injectedObjectJson: () => ${initial}, postMessage: (message) => window.__native(message) };
      for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { get: () => null });`,
  });
  const from = Date.now();
  await send("Page.navigate", { url: pathToFileURL(join(folder, page)).href });
  await until("미리 뜸", async () => problems.length > 0 || Boolean(await run("return document.querySelector('.in-app') !== null").catch(() => false)), 40_000);
  await sleep(300);
  if (problems.length > 0) {
    await close();
    throw new Error(`웹 화면이 뜨다 멈췄어요: ${problems.join("\n")}`);
  }
  console.log(`처음 뜨는 데 ${Date.now() - from}ms (CPU ${slow}배 늦춤)`);
});
after(() => close());

test("모든 화면이 그려지고, 글꼴과 그림이 앱 파일에서 나온다", async () => {
  answers["/api/schedules"] = { status: 200, body: { schedules: [] } };
  const expected: Record<string, string> = { info: "평점", my: "학점", timetable: "시간표 캡처", jobs: "내 커리어 조건", more: "청년정책", contact: "문의 내용", privacy: "시행일", terms: "시행일" };
  const times: string[] = [];
  for (const [screen, word] of Object.entries(expected)) {
    const took = await open(screen);
    await until(`${screen}의 "${word}"`, () => run<boolean>(`return T(document.body).includes(${JSON.stringify(word)})`));
    times.push(`${screen} ${took}ms`);
    await sleep(200);
    await shot(`web-${screen}`);
    const broken = await run<string[]>("return [...document.images].filter((e) => seen(e) && e.complete && e.naturalWidth === 0).map((e) => e.src)");
    assert.deepEqual(broken, [], `${screen}의 그림`);
    assert.equal(await run("return [...document.querySelectorAll('.site-header, .site-footer, .z-jhead, .skip')].some(seen)"), false, `${screen}: 웹의 머리말이 보임`);
    assert.equal(await run("return document.documentElement.scrollWidth <= innerWidth"), true, `${screen}: 옆으로 넘침`);
    if (screen !== "privacy" && screen !== "terms") assert.doesNotMatch(await run<string>("return T(document.body)"), /이 브라우저|데모 학생|예시 캡처로 해 보기/, screen);
  }
  console.log("화면을 바꾸는 데:", times.join(", "));
  // check()는 없는 글꼴에도 참을 준다. 정말 읽어 온 것만 센다
  const fonts = await run<string[]>("await document.fonts.ready; return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('\"', ''))");
  assert.ok(fonts.includes("BRR") && fonts.some((name) => name.startsWith("Wanted Sans")), `읽은 글꼴: ${fonts.join(", ")}`);
});

test("내 정보: 그 칸으로 바로 열리고, 고친 것이 앱에 온다. 앱에서 바뀐 것은 지키고 웹에도 보인다", async () => {
  await open("info", { tab: "grades", field: "gpa" });
  const focused = (): Promise<number> => until("평점 칸에 커서", () => run<boolean>("return document.activeElement === field('직전학기 평점')?.querySelector('input')"));
  await focused();
  // 같은 칸을 또 열어도 커서가 간다
  await run("document.activeElement.blur()");
  await open("info", { tab: "grades", field: "gpa" });
  await focused();
  const from = Date.now();
  await run("await put(field('직전학기 평점').querySelector('input'), '3.9')");
  await until("앱에 도착", () => store.get().profile.gpa === "3.9");
  console.log(`고친 값이 앱에 오는 데 ${Date.now() - from}ms`);
  // 웹이 고치는 것과 같은 때에 앱에서 알림의 "신청했어요"를 눌렀다
  await Promise.all([
    run("await put(field('직전학기 이수학점').querySelector('input'), '15')"),
    (async () => {
      store.set((now) => ({ ...now, received: ["natwork"] }));
      await push();
    })(),
  ]);
  await until("둘 다 남음", () => store.get().profile.credits === "15");
  await sleep(500);
  assert.deepEqual(store.get().received, ["natwork"]);
  store.set((now) => ({ ...now, profile: { ...now.profile, region: "부산" } }));
  await push();
  await open("info", { tab: "family", field: "bracket" });
  await until("앱에서 고친 거주지가 웹에 보임", () => run<boolean>("return T(field('거주지')).includes('부산')"));
});

test("내 정보: 메일 문구의 빈 칸에서 오면 접힌 칸을 펼치고 커서를 둔다", async () => {
  await open("info", { tab: "academic", field: "studentId" });
  await until("학번 칸에 커서", () => run<boolean>("return document.activeElement === field('학번')?.querySelector('input') && seen(document.activeElement)"));
});

test("학점: 필수과목 탭으로 바로 열리고 체크가 앱에 온다", async () => {
  await open("my", { tab: "plan" });
  await until("필수과목", () => run<boolean>("return button('필수과목')?.getAttribute('aria-pressed') === 'true'"));
  await open("my", { tab: "credits" });
  await run("document.querySelector('[aria-label=\"3학점 더하기\"]').click(); await wait();");
  await until("들은 학점", () => store.get().profile.plan.earned === 83);
});

test("인턴·취업: 공고를 앱에 부탁하고, 로그인했으면 열쇠 없이 표시만 보낸다", async () => {
  asked.length = 0;
  const job = { ...getDemoJobPostings()[0], id: "alio-1", source: "job_alio", company: "가나연구원", startsAt: null, endsAt: null, deadlineType: "rolling", sourceUrl: "https://example.go.kr/j1" };
  answers["/api/jobs"] = { status: 200, body: { jobs: [job], sources: { db: 0, alio: { status: "ok", count: 1 }, saramin: { status: "not_configured", count: 0 } } } };
  answers["/api/jobs/recommend"] = { status: 429, body: { error: "daily_user_limit", message: "오늘은 다 썼어요" } };
  signedIn = true;
  await open("privacy");
  await open("jobs");
  await until("공고 요청", () => asked.some(({ path }) => path.startsWith("/api/jobs")));
  assert.ok(!asked.some((request) => request.signedIn));
  await run("document.querySelector('.z-jconsent input')?.click(); await wait(); button('추천 받기').click();");
  await until("추천 요청", () => asked.some(({ path }) => path === "/api/jobs/recommend"));
  assert.equal(asked.find(({ path }) => path === "/api/jobs/recommend")?.signedIn, true);
  await until("서버의 말", () => run<boolean>("return T(document.body).includes('오늘은 다 썼어요')"));
  signedIn = false;
  delete answers["/api/jobs"];
  await push();
});

test("인턴·취업: 공고를 못 받으면 예시 공고를 진짜처럼 보여 주지 않고, 다시 받을 수 있다", async () => {
  await open("privacy");
  const kept = store.get();
  store.set((now) => ({ ...now, profile: { ...now.profile, plan: { ...now.profile.plan, savedJobs: [{ id: "a1", title: "연구 보조", company: "가나연구원", sourceUrl: "https://example.go.kr/j1", deadline: "2027-01-20", stage: "saved", savedAt: "2026-12-30T00:00:00.000Z" }] } } }) as never);
  await push();
  await open("jobs");
  await until("못 받았다는 말", () => run<boolean>("return T(document.body).includes('공고를 받지 못했어요') && Boolean(button('다시 받기'))"));
  assert.deepEqual(await run("return [document.querySelectorAll('.z-jlist li').length, /예시/.test(T(document.body))]"), [0, false]);
  await shot("web-jobs-offline");
  await run("button('내 관심 공고').click(); await wait();");
  await until("저장한 공고는 보임", () => run<boolean>("return T(document.body).includes('저장한 공고 1개') && T(document.body).includes('가나연구원')"));
  asked.length = 0;
  await run("button('다시 받기').click(); await wait();");
  await until("다시 부탁함", () => asked.some(({ path }) => path.startsWith("/api/jobs")));
  store.set(() => kept);
  await push();
});

test("시간표: 앱이 준 큰 그림을 줄여서 앱에 부탁해 읽고, 저장하면 앱에 온다", async () => {
  asked.length = 0;
  answers["/api/timetable/read"] = { status: 200, body: { status: "ok", semester: { year: 2027, term: "1" }, measured: true, classes: [{ name: "운영체제", room: "6강 101", day: 1, start: "09:00", end: "10:15", check: [] }] } };
  // 실제 캡처만 한 그림(1440×3200). 잡티를 넣어 파일도 몇 MB가 되게 한다
  const base64 = await run<string>(`const canvas = document.createElement('canvas'); canvas.width = 1440; canvas.height = 3200; const p = canvas.getContext('2d'); const noise = p.createImageData(1440, 1100); for (let i = 0; i < noise.data.length; i += 1) noise.data[i] = Math.random() * 255; p.fillStyle = '#fff'; p.fillRect(0, 0, 1440, 3200); p.putImageData(noise, 0, 0); return canvas.toDataURL('image/png').split(',')[1];`);
  picked = [{ name: "시간표.png", type: "image/png", base64 }];
  console.log(`캡처 크기 ${(base64.length / 1_048_576).toFixed(1)}MB(글자로)`);
  await open("timetable");
  await run("button('캡처 고르기').click(); await wait();");
  await until("보내기 전 확인", () => run<boolean>("return Boolean(button('동의하고 읽기'))"), 15_000);
  await shot("web-timetable-confirm");
  await run("button('동의하고 읽기').click(); await wait();");
  await until("읽기 요청", () => asked.some(({ path }) => path === "/api/timetable/read"), 15_000);
  const request = asked.find(({ path }) => path === "/api/timetable/read");
  console.log(`읽기 요청 본문 ${((request?.body?.length ?? 0) / 1024).toFixed(0)}KB`);
  await until("읽은 과목", () => run<boolean>("return T(document.body).includes('운영체제') || [...document.querySelectorAll('input')].some((e) => e.value === '운영체제')"));
  await shot("web-timetable-read");
  await run("button('시간표와 캘린더에 넣기').click(); await wait(200);");
  await until("앱에 저장된 시간표", () => store.get().profile.plan.timetables[0]?.classes[0]?.name === "운영체제");
});

test("더 찾아보기: 청년정책을 캘린더에 넣으면 앱의 일정에 들어간다", async () => {
  asked.length = 0;
  store.set((now) => ({ ...now, profile: { ...now.profile, region: "경기" } }));
  answers["/api/youth-policies"] = {
    status: 200,
    body: {
      items: [
        {
          plcyNo: "P1", title: "경기 청년 교통비 지원", lclsfNm: "복지문화", mclsfNm: "", keywords: [], summary: "교통비를 도와줘요", support: "연 24만원", minAge: 19, maxAge: 34, ageLimited: true,
          schoolCd: null, majorCd: null, jobCd: null, earnCndSeCd: null, earnMinAmt: null, earnMaxAmt: null, extraQual: "", regions: ["경기"], zipCodes: [], isNationwide: false,
          applyPeriodRaw: "", startDate: "2026-12-01", endDate: "2099-12-31", dateSource: "apply", applyMethod: "누리집", documents: "", sourceUrl: "https://example.go.kr/p1", refUrl: null, syncedAt: null,
        },
      ],
      count: 1,
      syncedAt: "2026-12-30T22:00:00Z",
    },
  };
  answers["/api/kosaf"] = { status: 200, body: { items: [{ name: "수원시 장학금", org: "수원사랑장학재단", start: "2026-12-01", end: "2099-12-31", support: "100만원", link: "https://example.go.kr/s1" }] } };
  await open("terms");
  await open("more");
  await until("정책 요청", () => asked.some(({ path }) => path.startsWith("/api/youth-policies")));
  await until("정책과 재단 장학금", () => run<boolean>("return T(document.body).includes('경기 청년 교통비 지원') && T(document.body).includes('수원사랑장학재단 수원시 장학금')"));
  await shot("web-more-list");
  // 앱에서는 로그인 없이 못 쓰는 AI 설명과, 휴대폰 캘린더와 겹치는 구글 연결을 두지 않는다
  assert.equal(await run("return Boolean(button('AI 쉽게 보기'))"), false);
  for (const [title, count] of [["경기 청년 교통비 지원", 1], ["수원시 장학금", 2]] as const) {
    await run(`[...document.querySelectorAll('button, [role=button]')].filter((e) => seen(e) && T(e) === '캘린더에 넣기' && !e.closest('dialog'))[0].click(); await wait(200);`);
    assert.doesNotMatch(await run<string>("return T(document.querySelector('dialog[open]'))"), /구글/);
    await shot("web-more-dialog");
    await run("[...document.querySelectorAll('dialog[open] button')].find((e) => T(e) === '캘린더에 넣기').click(); await wait();");
    await until(`${title} 일정`, () => store.get().entries.length === count);
    await run("await wait(200)");
  }
  assert.deepEqual(store.get().entries.map(({ title }) => title.replace(/ (마감|신청 마감)$/, "")).sort(), ["경기 청년 교통비 지원", "수원사랑장학재단 수원시 장학금"]);
  await run("link('원문 보기').click(); await wait();");
  await until("원문은 앱이 연다", () => went.includes("https://example.go.kr/p1"));
});

test("링크는 모두 앱이 열고, 웹뷰는 제자리에 있다", async () => {
  went.length = 0;
  await open("info");
  await run("link('로그인')?.click(); link('할 일 보기')?.click(); await wait();");
  await open("my", { tab: "credits" });
  await run("link('학교 졸업요건').click(); await wait();");
  await open("contact");
  await run("link('개인정보처리방침').click(); await wait();");
  await until("앱에 넘어온 링크", () => went.length >= 4);
  assert.deepEqual(went, ["/login?next=/info", "/my", "https://www.kyonggi.ac.kr/www/contents.do?key=8418", "/privacy"]);
});

test("문의를 보내면 앱이 대신 보낸다", async () => {
  answers["/api/contact"] = { status: 200, body: { status: "ok" } };
  await open("contact");
  await run("await put(document.querySelector('textarea'), '앱에서 보내는 시험 문의예요'); button('보내기').click();");
  await until("보냈어요", () => run<boolean>("return T(document.body).includes('보냈어요')"));
  assert.match(asked.findLast(({ path }) => path === "/api/contact")?.body ?? "", /시험 문의/);
});

test("뒤로 단추: 열린 창을 먼저 닫고, 창이 없으면 화면을 닫아 달라고 한다", async () => {
  await open("jobs");
  await until("공고", () => run<boolean>("return Boolean(document.querySelector('.z-jmain'))"));
  await run("const d = document.createElement('dialog'); d.id = 'test'; document.querySelector('.in-app').append(d); d.showModal();");
  const before = left;
  await run("window._domRefProxy.back(); await wait();");
  assert.equal(await run("return document.getElementById('test').open"), false);
  assert.equal(left, before);
  await run("window._domRefProxy.back(); await wait();");
  await until("닫아 달라고 함", () => left === before + 1);
});

test("앱을 거치지 않은 요청, 화면 오류, 다른 곳으로 넘어감이 하나도 없다", () => {
  assert.deepEqual([...new Set(problems)], []);
});
