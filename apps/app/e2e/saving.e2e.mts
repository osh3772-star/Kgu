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
