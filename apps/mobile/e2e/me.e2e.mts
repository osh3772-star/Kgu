import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

import { launch, serve, type Options, type Phone } from "./phone.mts";

/** "나" 탭과 그 안의 웹 화면을 오가는 길. 먼저 `pnpm preview:build`로 만들어 둔다 */

const answers = { "/api/schedules": JSON.parse(readFileSync(new URL("schedules.json", import.meta.url), "utf8")) as unknown };
const student = {
  "manager-state-v1": { profile: { major: "컴퓨터공학전공", year: "3", gpa: "3.6", gpaMax: "4.5", credits: "18", admissionYear: "2024", region: "경기", plan: { answered: true, earned: 80 } } },
};
let web: Awaited<ReturnType<typeof serve>>;
let chrome: Awaited<ReturnType<typeof launch>>;
before(async () => {
  web = await serve(process.env["PREVIEW"] ?? fileURLToPath(new URL("../dist-preview", import.meta.url)));
  chrome = await launch();
});
after(async () => {
  await chrome.close();
  web.close();
});

async function open(t: TestContext, path: string, options: Partial<Options> = {}): Promise<Phone> {
  const phone = await chrome.phone(web.url, { now: "2026-12-31T10:00:00+09:00", answers, saved: student, ...options });
  t.after(phone.close);
  await phone.go(path);
  return phone;
}
/** 그 자리에 왔는지. 아래 탭이 두 벌이면 화면과 웹뷰가 겹쳐 쌓인 것이다(내 정보 화면 안에도 탭이 있어 그것은 빼고 센다) */
async function at(phone: Phone, path: string): Promise<void> {
  await phone.until(`location.pathname === ${JSON.stringify(path)}`);
  const count = await phone.run<number>("return [...document.querySelectorAll('[role=tablist]')].filter((e) => !e.closest('.in-app')).length");
  assert.equal(count, 1, `${path}에서 아래 탭이 ${count}벌`);
}

describe("나 탭", { concurrency: 3 }, () => {
  it("비어 있는 칸을 누르면 그 칸이 바로 열리고, 뒤로 누르거나 왼쪽 끝에서 밀면 목록으로 온다", async (t) => {
    const phone = await open(t, "/me");
    await phone.tap("소득분위 넣기");
    await phone.until("document.activeElement?.closest('[data-field=bracket]')");
    await phone.tap("뒤로");
    await phone.tap("학점과 필수과목");
    await phone.until("text().includes('한 학기에 들을 학점')");
    await phone.drag([6, 420], [250, 424]);
    await phone.until("all('내 정보 고치기').length > 0");
    await at(phone, "/me");
    assert.deepEqual(phone.problems(), []);
  });

  it("웹 화면에서 다른 웹 화면으로 갔다가 뒤로 누르면 앞 화면이다", async (t) => {
    const phone = await open(t, "/me");
    await phone.tap("문의하기");
    await phone.until("text().includes('답장 받을 메일')");
    await phone.tap("개인정보처리방침");
    await phone.until("text().includes('시행일')");
    await phone.tap("뒤로");
    await phone.until("text().includes('답장 받을 메일')");
    await phone.tap("뒤로");
    await phone.until("all('시간표').length > 0");
    await at(phone, "/me");
  });

  it("할 일에서 학점을 열고 뒤로 누르면 할 일이다", async (t) => {
    const phone = await open(t, "/");
    await phone.tap("남은 학점");
    await phone.until("text().includes('한 학기에 들을 학점')");
    await at(phone, "/me");
    await phone.tap("뒤로");
    await at(phone, "/");
  });

  it("장학금 상세에서 빈 칸을 넣으러 갔다가 뒤로 누르면 그 상세가 다시 뜬다. 몇 번을 오가도 탭은 한 벌이다", async (t) => {
    const phone = await open(t, "/scholarships");
    await phone.tap("국가장학금 1유형");
    await phone.until("location.pathname === '/scholarship/nat1'");
    for (let round = 0; round < 3; round += 1) {
      await phone.tap("지금 넣기");
      await phone.until("document.activeElement?.closest('[data-field=bracket]')");
      await at(phone, "/me");
      await phone.tap("뒤로");
      await at(phone, "/scholarship/nat1");
    }
    // 상세를 닫으면 처음에 있던 장학금 목록이다
    await phone.run("history.back(); await new Promise((done) => setTimeout(done, 500));");
    await at(phone, "/scholarships");
  });

  it("로그인 화면에서 처리방침을 보고 뒤로 누르면 로그인 화면이다", async (t) => {
    const phone = await open(t, "/me");
    await phone.tap("로그인");
    await phone.until("location.pathname === '/login'");
    await phone.tap("개인정보처리방침", 0);
    await phone.until("text().includes('시행일')");
    await at(phone, "/me");
    await phone.tap("뒤로");
    await at(phone, "/login");
  });

  it("웹의 주소로 앱을 열면 그 칸이 열리고, 다시 들어와도 저절로 열리지 않는다", async (t) => {
    const phone = await open(t, "/info?tab=grades&field=gpa");
    await phone.until("document.activeElement?.closest('[data-field=gpa]')");
    await at(phone, "/me");
    assert.equal(await phone.run("return location.search"), "");
    await phone.go("/jobs");
    await phone.until("text().includes('내 커리어 조건')");
    await at(phone, "/me");
  });

  it("가장 작은 화면에서도 옆으로 넘치지 않는다", async (t) => {
    const phone = await open(t, "/me", { size: { width: 320, height: 640 } });
    for (const name of ["내 정보 고치기", "학점과 필수과목", "시간표", "인턴·취업", "청년정책·재단 장학금"]) {
      await phone.tap(name);
      await phone.until("all('뒤로').length > 0");
      assert.equal(await phone.run("return document.documentElement.scrollWidth <= innerWidth"), true, name);
      await phone.tap("뒤로");
      await phone.until("all('내 정보 고치기').length > 0");
    }
  });

  it("새 버전을 받아 두면 나 탭에 단추가 있고, 못 바꾸면 그렇게 말한다", async (t) => {
    const phone = await open(t, "/me");
    assert.equal(await phone.run("return text().includes('새 버전으로 바꾸기')"), false, "새 버전이 없으면 보이지 않는다");
    await phone.run("globalThis.newVersion = true; globalThis.failUpdate = true;");
    await phone.tab("할 일");
    await phone.tab("나");
    await phone.tap("새 버전으로 바꾸기");
    await phone.until("text().includes('앱을 껐다가 켜면 바뀌어요')");
    await phone.run("globalThis.failUpdate = false;");
    await phone.tap("새 버전으로 바꾸기");
    await phone.until("globalThis.applied === true");
    assert.deepEqual(phone.problems(), []);
  });
});
