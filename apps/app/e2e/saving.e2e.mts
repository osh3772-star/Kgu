import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

import { launchBrowser, type Browser, type Page } from "./browser.mts";
import { startFakeServer, type FakeServer } from "./fake-server.mts";

/**
 * 실제 화면에서 학생의 정보가 사라지거나 섞이지 않는지 본다. `pnpm test:screens`가 시험용 빌드를 만든 뒤 돌린다.
 * 저장 규칙 자체는 tests/account-sync.test.mts가 보고, 여기서는 화면과 이어진 뒤에도 그런지 본다.
 */

let server: FakeServer;
let browser: Browser;
let count = 0;
/** 시험마다 새 사람 */
let me = "";

const GRADES = "/info?tab=grades";
const FAMILY = "/info?tab=family";
const ACADEMIC = "/info?tab=academic";
const NOT_SAVED = "document.body.innerText.includes('아직 내 계정에 저장하지 못했어요')";
const DIALOG = "document.querySelector('dialog[open]')";

before(async () => {
  server = await startFakeServer(join(import.meta.dirname, "../dist-e2e"));
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  server?.close();
});
beforeEach(() => {
  server.down = false;
  me = `user-${(count += 1)}`;
});

async function saved(expected: Readonly<Record<string, unknown>>, userId = me): Promise<void> {
  const matches = (): boolean => Object.entries(expected).every(([key, value]) => server.profileOf(userId)?.[key] === value);
  for (let tries = 0; tries < 80 && !matches(); tries += 1) await sleep(100);
  const profile = server.profileOf(userId) ?? {};
  assert.deepEqual(Object.fromEntries(Object.keys(expected).map((key) => [key, profile[key]])), expected);
}
const shown = (page: Page, label: string): Promise<unknown> => page.run(`return shown('${label}')`);

test("맞물린 칸은 어느 쪽을 바꿔도 같이 바뀐다", async () => {
  const page = await (await browser.device()).open(FAMILY, me);
  await page.run("await pick('소득분위', '5구간'); await tick('기초생활수급자')");
  assert.equal(await shown(page, "소득분위"), "0구간 (기초·차상위)");
  await page.run("await tick('차상위계층')");
  assert.equal(await shown(page, "기초생활수급자"), false);
  await page.run("await pick('소득분위', '3구간')");
  await saved({ bracket: "3", basic: false, nearPoor: false });
});

test("1학년이 학기 수를 지우고 다시 적으면 첫 학기 표시도 풀린다", async () => {
  const page = await (await browser.device()).open(ACADEMIC, me);
  await page.run("await pick('현재 학년', '1학년'); await put('재학 학기 수', '1'); await tick('입학 후 첫 학기예요')");
  assert.equal(await shown(page, "입학 후 첫 학기예요"), true);
  await page.run("await put('재학 학기 수', ''); await put('재학 학기 수', '2')");
  assert.equal(await shown(page, "입학 후 첫 학기예요"), false);
  await saved({ year: "1", semesters: "2", firstSem: false });
});

test("장학금 창의 '넣기'는 그 칸을 바로 열고, 뒤로 가면 보던 장학금으로 돌아온다", async () => {
  const page = await (await browser.device()).open("/recommend?open=nat1");
  await page.until(`${DIALOG}?.innerText.includes('직전학기 평점을 입력해 주세요')`);
  assert.equal(await page.run(`return ${DIALOG}.innerText.includes('내 정보 더 필요')`), true);
  await page.run(`[...${DIALOG}.querySelectorAll('a')].find((e) => e.getAttribute('aria-label')?.startsWith('직전학기 평점')).click()`);
  await page.until("location.pathname === '/info' && document.activeElement?.closest('[data-field=gpa]')");
  await page.run("await put('직전학기 평점', '3.7'); history.back()");
  await page.until(`location.pathname === '/recommend' && ${DIALOG} && !${DIALOG}.innerText.includes('직전학기 평점을 입력해 주세요')`);
});

test("재단 장학금은 학과와 학년을 넣으면 맞는 것부터 나오고, 대상이 아닌 것은 까닭과 함께 접힌다", async () => {
  const page = await (await browser.device()).open("/recommend", me);
  const list = "document.querySelector('#public').innerText";
  await page.until(`${list}.includes('학과와 학년을 넣으면')`);
  await page.go(ACADEMIC);
  await page.run("await put('학과·전공', '컴퓨터공학전공'); await pick('현재 학년', '3학년'); await put('재학 학기 수', '5')");
  await saved({ year: "3", semesters: "5" });
  await page.go("/recommend");
  await page.until(`${list}.includes('학년과 계열이 맞는 1건')`);
  assert.deepEqual(await page.run(`const t = ${list}; return ['가나재단 장학생', '다라장학회', '마바재단'].map((name) => t.includes(name))`), [true, false, false]);
  assert.equal(await page.run(`return ${list}.includes('나나 부모님이 영천에 살면')`), true);
  await page.run("[...document.querySelectorAll('#public [role=button]')].find((e) => T(e).startsWith('대상이 아닌 1건')).click()");
  await page.until(`${list}.includes('마바재단 장학생 신입생만 받아요')`);
  // 날마다 여는 "내 대학생활"에도 나오고, 누르면 그 목록으로 간다
  const profile = server.profileOf(me) ?? {};
  server.put(me, { profile: { ...profile, plan: { ...(profile["plan"] as object), answered: true } } });
  await page.go("/my#money");
  await page.until("[...document.querySelectorAll('a')].some((e) => e.getAttribute('aria-label') === '가나재단 장학생 대상 보기')");
  await page.run("[...document.querySelectorAll('a')].find((e) => e.getAttribute('aria-label') === '가나재단 장학생 대상 보기').click()");
  await page.until("location.pathname === '/recommend' && Math.abs(document.querySelector('#public')?.getBoundingClientRect().top ?? 999) < 60");
});

test("친구에게 보낸 링크는 그 장학금을 바로 열고, 내려간 장학금이면 그렇다고 말한다", async () => {
  const page = await (await browser.device()).open("/recommend?open=nat1");
  await page.until(DIALOG);
  await page.run("window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} }); navigator.share = async (sent) => { window.sent = sent; }; button('친구에게 보내기').click()");
  await page.until("window.sent");
  assert.match(await page.run("return window.sent.url"), /\/recommend\?open=nat1$/);
  await page.go("/recommend?open=gone");
  await page.until("document.body.innerText.includes('그 장학금은 지금 목록에 없어요')");
  assert.equal(await page.run(`return Boolean(${DIALOG})`), false);
});

test("두 기기에서 서로 다른 칸을 고치면 둘 다 남는다", async () => {
  const phone = await (await browser.device()).open(FAMILY, me);
  await phone.run("await pick('거주지', '경기')");
  await saved({ region: "경기" });
  const pc = await (await browser.device()).open(GRADES, me);
  await pc.run("await put('직전학기 평점', '3.9')");
  await saved({ gpa: "3.9" });
  await phone.run("await pick('거주지', '전남')");
  await saved({ gpa: "3.9", region: "전남" });
});

test("서버가 멈춘 사이 고친 값과, 고치자마자 창을 닫은 값이 다음에 저장된다", async () => {
  const device = await browser.device();
  const page = await device.open(GRADES, me);
  await page.run("await put('직전학기 평점', '3.5')");
  await saved({ gpa: "3.5" });
  server.down = true;
  await page.run("await put('직전학기 평점', '4.1')");
  await page.until(NOT_SAVED);
  await page.run("await put('직전학기 이수학점', '15')");
  await page.close();
  server.down = false;
  await device.open("/my", me);
  await saved({ gpa: "4.1", credits: "15" });
});

test("열 때부터 서버가 멈춰 있어도, 살아나면 그동안 고친 값이 계정에 들어간다", async () => {
  const device = await browser.device();
  const first = await device.open(GRADES, me);
  await first.run("await put('직전학기 평점', '3.5')");
  await saved({ gpa: "3.5" });
  await first.close();
  server.down = true;
  const page = await device.open(GRADES, me);
  await page.until("document.body.innerText.includes('내 계정을 아직 열지 못했어요')");
  await page.run("await put('직전학기 평점', '3.9')");
  server.down = false;
  await page.run("button('다시 열기').click()");
  await saved({ gpa: "3.9" });
});

test("앞사람이 저장하지 못한 정보는 다음에 로그인한 사람의 계정에 섞이지 않는다", async () => {
  const lab = await browser.device();
  const one = await lab.open(GRADES, me);
  await one.run("await put('직전학기 평점', '3.3')");
  await saved({ gpa: "3.3" });
  server.down = true;
  await one.run("await put('직전학기 평점', '4.4')");
  await one.until(NOT_SAVED);
  await one.go("/login");
  await one.until("button('로그아웃')");
  await one.run("button('로그아웃').click()");
  await one.until("!button('로그아웃')");
  await one.close();
  server.down = false;

  const other = `${me}-other`;
  const two = await lab.open(GRADES, other);
  await two.run("await put('직전학기 이수학점', '12')");
  await saved({ credits: "12", gpa: "" }, other);
  await two.close();
  await lab.open("/my", me);
  await saved({ gpa: "4.4" });
});

test("합치기 창을 ESC로 닫으면 이 브라우저의 정보가 남고, 다음에 다시 묻는다", async () => {
  const home = await browser.device();
  const pc = await (await browser.device()).open(GRADES, me);
  await pc.run("await put('직전학기 평점', '3.7')");
  await saved({ gpa: "3.7" });
  const guest = await home.open(FAMILY);
  await guest.run("await pick('거주지', '부산')");
  await guest.close();

  const page = await home.open(FAMILY, me);
  await page.until(DIALOG);
  await page.pressEscape();
  await page.until(`!${DIALOG}`);
  assert.match(await page.run<string>("return localStorage.getItem('kgu-manager-v1')"), /부산/);
  await page.close();

  const again = await home.open(FAMILY, me);
  await again.until(DIALOG);
  await again.run("button('이 브라우저의 정보 합치기').click()");
  await saved({ gpa: "3.7", region: "부산" });
  await again.until("localStorage.getItem('kgu-manager-v1') === null");
});

test("추천 화면은 내 정보를 읽은 뒤에 사는 지역의 청년정책만 한 번 받는다", async () => {
  const page = await (await browser.device()).open(FAMILY, me);
  await page.run("await pick('거주지', '경기')");
  await saved({ region: "경기" });
  server.asked.length = 0;
  await page.go("/recommend");
  const policies = (): string[] => server.asked.filter((path) => path.startsWith("/api/youth-policies"));
  for (let tries = 0; tries < 80 && !policies().some((path) => path.includes("region=")); tries += 1) await sleep(100);
  assert.deepEqual(policies(), ["/api/youth-policies?limit=600&region=경기"]);
});

test("카카오톡 안에서 열면 막히는 구글 로그인 대신 다른 브라우저로 나가는 길을 보여 준다", async () => {
  const kakao = await browser.device("Mozilla/5.0 (Linux; Android 15; SM-S931N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36;KAKAOTALK 2411050");
  const page = await kakao.open("/login");
  await page.until("button('다른 브라우저로 열기')");
  assert.deepEqual(await page.run("return [Boolean(button('카카오 로그인')), Boolean(button('Google 계정으로 로그인'))]"), [true, false]);
  await page.go("/calendar#alerts");
  await page.until("document.querySelector('#alerts .out button')");
  const plain = await (await browser.device()).open("/login");
  assert.deepEqual(await plain.run("return [Boolean(button('Google 계정으로 로그인')), Boolean(button('다른 브라우저로 열기'))]"), [true, false]);
});

test("마감 알림을 켜면 알릴 목록이 적히고, 다른 기기에서 바뀐 일정도 따라가며, 로그아웃하면 꺼진다", async () => {
  const day = (after: number): string => new Date(Date.now() + 9 * 3_600_000 + after * 86_400_000).toISOString().slice(0, 10);
  const exam = { id: "e1", date: day(10), end: null, title: "토익 시험", memo: "", url: null, ref: null };
  const waitFor = async (done: () => boolean): Promise<void> => {
    for (let tries = 0; tries < 80 && !done(); tries += 1) await sleep(100);
  };
  const exams = (): string[] => (server.alertsOf(me).items ?? []).filter((item) => item.title === exam.title).map((item) => item.day);
  server.put(me, { profile: { major: "컴퓨터공학부" }, calendar_entries: [exam] });

  const phone = await (await browser.device()).open("/calendar", me);
  await phone.until("button('알림 켜기') && !button('알림 켜기').disabled");
  await phone.run("button('알림 켜기').click()");
  await phone.until("document.querySelector('#alerts .tag.ok')");
  assert.deepEqual(exams(), [day(3), day(7), day(9)]);
  assert.equal(server.alertsOf(me).devices.length, 1);

  // 알림을 켜지 않은 PC에 들어와도 목록이 새 날짜로 바뀐다
  server.put(me, { calendar_entries: [{ ...exam, date: day(20), reminderDays: [1] }] });
  await (await browser.device()).open("/my", me);
  await waitFor(() => exams()[0] === day(19));
  assert.deepEqual(exams(), [day(19)]);

  await phone.go("/login");
  await phone.until("button('로그아웃')");
  await phone.run("button('로그아웃').click()");
  await waitFor(() => server.alertsOf(me).items === null);
  assert.deepEqual(server.alertsOf(me), { devices: [], items: null });
});

test("총괄은 챗봇에 물어보고 근거가 된 글과 원문을 함께 본다. 학생에게는 안 보인다", async () => {
  const page = await (await browser.device()).open("/dev", `owner-${me}`);
  const ask = async (question: string): Promise<void> => {
    await page.run(`await put('학생처럼 물어보세요', '${question}'); button('물어보기').click()`);
    await page.until(`[...document.querySelectorAll('div.admin-list > .admin-card h3')].some((e) => T(e) === '${question}') && button('물어보기')`);
  };
  await page.until("button('챗봇')");
  await page.run("button('챗봇').click()");
  await ask("긱사 빨래 24시간 돼?");
  assert.deepEqual(
    await page.run("const c = document.querySelector('div.admin-list > .admin-card'); return [T(c.querySelector('.wc-answer')), [...c.querySelectorAll('.tag')].map(T), [...c.querySelectorAll('td')].map(T), T(c.querySelector('.wiki-text b')), [...c.querySelectorAll('a')].map((a) => a.getAttribute('href')), T(c).includes('아직 확인하지 못한 것: 세탁기 요금')]"),
    ["기숙사생만 24시간 쓸 수 있어요.", ["답함", "검수 전", "학교 안내", "원문을 아직 안 열어 봄"], ["세탁기", "24시간"], "코인세탁기", ["/my", "https://dorm.example/a", "https://dorm.example/a"], true],
  );
  // 서버가 멈추면 까닭을 말하고, 앞의 답은 그대로 있다
  server.down = true;
  await ask("통금 몇 시야?");
  assert.deepEqual(await page.run("return [T(document.querySelector('div.admin-list > .admin-card [role=alert]')), document.querySelectorAll('div.admin-list > .admin-card').length]"), ["위키 자료를 읽지 못했어요.", 2]);

  const student = await (await browser.device()).open("/dev", me);
  await student.until("document.body.innerText.includes('개발자')");
  assert.equal(await student.run("return Boolean(button('챗봇'))"), false);
});
