import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

import { launch, serve, type Options, type Phone } from "./phone.mts";

/** 태블릿, 화면 나누기, 접는 폰의 크기로 눌러 본다. 먼저 `pnpm preview:build`로 만들어 둔다 */

const UPRIGHT = { width: 820, height: 1180 };
const SIDEWAYS = { width: 1180, height: 820 };
const answers = { "/api/schedules": JSON.parse(readFileSync(new URL("schedules.json", import.meta.url), "utf8")) as unknown };
const student = {
  "manager-state-v1": { profile: { major: "컴퓨터공학전공", year: "3", gpa: "3.5", gpaMax: "4.5", credits: "18", plan: { answered: true, earned: 80 } }, entries: [{ id: "e1", title: "동아리 면접", date: "2027-01-07", memo: "", reminderDays: [1] }] },
  "settings-v1": { alerts: true, hour: 9, lock: false },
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

async function open(t: TestContext, path: string, size: Options["size"], options: Partial<Options> = {}): Promise<Phone> {
  const phone = await chrome.phone(web.url, { now: "2026-12-31T10:00:00+09:00", answers, saved: student, ...(size ? { size } : {}), ...(process.env["SHOTS"] ? { shots: process.env["SHOTS"] } : {}), ...options });
  t.after(phone.close);
  await phone.go(path);
  return phone;
}
/** 고른 것은 짙은 색으로 칠한다. 고른 카드는 테두리가 짙다 */
const chosen = (label: string): string => `[...document.querySelectorAll('[role=button]')].some((e) => seen(e) && name(e) === ${JSON.stringify(label)} && [getComputedStyle(e).backgroundColor, getComputedStyle(e).borderTopColor].includes('rgb(22, 59, 99)'))`;
/** 옆에 펼친 장학금의 이름 */
const beside = (title: string): string => `[...document.querySelectorAll('[role=heading]')].some((e) => seen(e) && T(e) === ${JSON.stringify(title)})`;
type Box = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
const boxOf = (phone: Phone, label: string): Promise<Box> => phone.run(`const r = all(${JSON.stringify(label)})[0].getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };`);

describe("태블릿", { concurrency: 3 }, () => {
  it("세로로 들면 장학금이 두 줄로 놓이고, 오른쪽 줄도 밀어서 담을 수 있고, 누르면 위로 뜬다", async (t) => {
    const phone = await open(t, "/scholarships", UPRIGHT);
    await phone.until("text().includes('에몬스')");
    const [one, two] = [await boxOf(phone, "농림축산식품부"), await boxOf(phone, "국가장학금 1유형")];
    assert.ok(one.top === two.top && one.right < two.left, `나란히 있어야 한다: ${JSON.stringify([one, two])}`);
    assert.equal(one.bottom, two.bottom, "같은 줄은 높이도 같다");
    await phone.swipe("국가장학금 1유형", -190);
    await phone.until("text().includes('준비함에 담았어요')");
    await phone.tap("국가장학금 1유형");
    await phone.until("location.pathname === '/scholarship/nat1'");
    assert.deepEqual(phone.problems(), []);
  });

  it("가로로 들면 목록 옆에 펼쳐지고, 고르면 목록을 떠나지 않고 바뀐다. 받았다고 하면 다음 것이 나온다", async (t) => {
    const phone = await open(t, "/scholarships", SIDEWAYS);
    await phone.until("text().includes('에몬스') && text().includes('내 조건과 맞춰 봤어요')");
    await phone.tap("국가근로장학금");
    await phone.until(beside("국가근로장학금"));
    assert.equal(await phone.run("return location.pathname"), "/scholarships");
    await phone.tap("신청했어요");
    await phone.until("text().includes('아직 안 했어요')");
    await phone.tap("이미 받았어요");
    await phone.until("text().includes('받은 장학금으로 옮겼어요') && all('국가근로장학금').length === 0 && text().includes('내 조건과 맞춰 봤어요')");
    // 빈 칸을 넣으러 갔다가 돌아오면 보던 장학금이 그대로 펼쳐져 있다
    await phone.tap("국가장학금 1유형");
    await phone.tap("지금 넣기");
    await phone.until("location.pathname === '/me' && document.activeElement?.closest('[data-field]')");
    await phone.tap("뒤로");
    await phone.until(`location.pathname === '/scholarships' && ${beside("국가장학금 1유형")}`);
    assert.deepEqual(phone.problems(), []);
  });

  it("달력은 칸마다 마감과 시작을 글자로 적고, 글자가 칸 밖으로 나가지 않는다", async (t) => {
    const phone = await open(t, "/calendar?day=2027-01-07", UPRIGHT);
    await phone.until("all('1월 7일')[0]?.innerText.includes('마감')");
    const day = await phone.run<string>("return T(all('1월 7일')[0])");
    assert.match(day, /^7 마감 \d+ 일정$/, "같은 것은 하나로 모아 개수를 적는다");
    assert.deepEqual(await phone.run("return all('월 ').filter((e) => / \\(.\\)/.test(name(e)) && [...e.querySelectorAll('*')].some((x) => x.getBoundingClientRect().bottom > e.getBoundingClientRect().bottom || x.getBoundingClientRect().right > e.getBoundingClientRect().right)).map(name)"), []);
    // 돌려도 고른 날과 보던 달이 그대로다
    await phone.resize(SIDEWAYS);
    await phone.until("text().includes('1월 7일 (목)') && [...all('1월 7일')[0].querySelectorAll('*')].some((e) => T(e) === '7' && getComputedStyle(e).backgroundColor === 'rgb(22, 59, 99)')");
    // 가로에서는 그날의 일정과 캘린더 스위치가 달력 옆에 있다. 돌린 뒤 새로 놓일 때까지 기다린다
    for (const beside of ["이날에 내 일정 넣기", "캘린더 앱에 저절로 넣기"]) await phone.until(`all('1월 9일')[0].getBoundingClientRect().right < all(${JSON.stringify(beside)})[0]?.getBoundingClientRect().left`);
  });

  it("가린 곳은 기기를 돌려도 그 자리에 있고, 가로에서는 단추가 서류 옆으로 간다", async (t) => {
    const phone = await open(t, `/scan?doc=${encodeURIComponent("가족관계증명서")}`, UPRIGHT);
    await phone.until("text().includes('문질러')");
    const paper = "document.querySelector('[aria-label^=\"찍은 서류\"]').getBoundingClientRect()";
    const at = await phone.run<{ x: number; y: number; w: number; h: number }>(`const r = ${paper}; return { x: r.x, y: r.y, w: r.width, h: r.height }`);
    await phone.drag([at.x + at.w * 0.4, at.y + at.h * 0.2], [at.x + at.w * 0.8, at.y + at.h * 0.26]);
    await phone.until("text().includes('아예 지워져요')");
    const hidden = `const r = ${paper}; const b = [...document.querySelectorAll('[aria-label^="찍은 서류"] *')].find((e) => getComputedStyle(e).backgroundColor === 'rgb(0, 0, 0)').getBoundingClientRect(); return [(b.x - r.x) / r.width, (b.y - r.y) / r.height, b.width / r.width, b.height / r.height].map((v) => Math.round(v * 100))`;
    const before = await phone.run<number[]>(hidden);
    await phone.resize(SIDEWAYS);
    assert.deepEqual(await phone.run<number[]>(hidden), before);
    const { height, right } = await phone.run<{ height: number; right: number }>(`const r = ${paper}; return { height: r.height, right: r.right }`);
    assert.ok(height > 700, `가로에서도 서류가 크게 보여야 정확히 가린다: ${height}`);
    assert.ok(right < (await boxOf(phone, "PDF로 저장")).left);
  });

  it("화면을 나눠 좁아지면 휴대폰 모양이 되고, 넓히면 고른 것이 그대로다", async (t) => {
    const phone = await open(t, "/scholarships", SIDEWAYS);
    await phone.until("text().includes('에몬스')");
    await phone.tap("교외");
    await phone.resize({ width: 507, height: 820 });
    await phone.until(`!text().includes('내 조건과 맞춰 봤어요') && ${chosen("교외")}`);
    await phone.resize(SIDEWAYS);
    await phone.until(`text().includes('내 조건과 맞춰 봤어요') && ${chosen("교외")}`);
  });

  for (const [name, size] of [["작은 태블릿", { width: 600, height: 960 }], ["펼친 접는 폰", { width: 673, height: 841 }], ["아이패드 미니", { width: 744, height: 1133 }], ["가장 큰 태블릿", { width: 1366, height: 1024 }]] as const) {
    it(`${name}에서도 옆으로 넘치거나 화면 끝까지 늘어나는 칸이 없다`, async (t) => {
      const phone = await open(t, "/", size);
      for (const path of ["/", "/scholarships", "/calendar", "/files", "/me", "/scholarship/nat1", "/alerts", "/login", "/submit", "/entry", "/start"]) {
        await phone.go(path);
        assert.equal(await phone.run("return document.documentElement.scrollWidth <= innerWidth"), true, path);
        // 단추가 640보다 길면 휴대폰 모양을 늘여 놓은 것이다
        assert.deepEqual(await phone.run("return all('').filter((e) => e.tagName !== 'A' && e.getAttribute('role') !== 'tab' && e.getBoundingClientRect().width > 645).map(name)"), [], path);
      }
      assert.deepEqual(phone.problems(), []);
    });
  }
});
