import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, it, type TestContext } from "node:test";

import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";

import { launch, serve, type Options, type Phone } from "./phone.mts";

/** 앱의 매일 쓰는 흐름을 휴대폰 크기의 크롬에서 눌러 본다. 먼저 `pnpm preview:build`로 만들어 둔다 */

const NOW = "2026-12-31T10:00:00+09:00";
const answers = { "/api/schedules": JSON.parse(readFileSync(new URL("schedules.json", import.meta.url), "utf8")) as unknown };
const student = {
  "manager-state-v1": { profile: { major: "컴퓨터공학전공", year: "3", gpa: "3.5", gpaMax: "4.5", credits: "18", bracket: "6", plan: { answered: true } } },
  "settings-v1": { alerts: true, hour: 9, lock: true },
};
type Alarm = { readonly id: string; readonly title: string; readonly sid: string | null };

let web: Awaited<ReturnType<typeof serve>>;
let chrome: Awaited<ReturnType<typeof launch>>;
before(async () => {
  web = await serve(new URL("../dist-preview", import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/, ""));
  chrome = await launch();
});
after(async () => {
  await chrome.close();
  web.close();
});

async function open(t: TestContext, path: string, options: Partial<Options> = {}): Promise<Phone> {
  const phone = await chrome.phone(web.url, { now: NOW, answers, saved: student, ...(process.env["SHOTS"] ? { shots: process.env["SHOTS"] } : {}), ...options });
  t.after(phone.close);
  await phone.go(path);
  return phone;
}
const saved = <T,>(phone: Phone, key: string): Promise<T> => phone.run(`return JSON.parse(localStorage.getItem(${JSON.stringify(key)}))`);
const alarms = (phone: Phone): Promise<readonly Alarm[]> => phone.run("await new Promise((done) => setTimeout(done, 600)); return globalThis.alarmBox.alarms");

describe("매일 쓰는 흐름", { concurrency: 3 }, () => {
  it("재단 장학금은 받아 둔 공고에서 내 학년과 계열에 맞는 것만 세고, 유형을 열면 진짜 공고가 나온다", async (t) => {
    const foundation = (name: string, more: object): object => ({ name, org: "가나재단", start: "2026-12-01", end: "2099-12-31", schools: "4년제(5~6년제포함)", years: "대학5학기대학6학기", majors: "제한없음", support: "300만원", link: "https://example.org/a", ...more });
    const items = [foundation("장학생", { need: "3학년 재학생" }), foundation("신입 장학생", { years: "대학신입생" })];
    const mine = { "manager-state-v1": { profile: { ...student["manager-state-v1"].profile, field: "이공·자연" } } };
    const phone = await open(t, "/scholarships", { saved: { ...student, ...mine }, answers: { ...answers, "/api/kosaf": { items, dataDate: "2026.12.15" } } });
    await phone.until("text().includes('재단·기업 장학금 1건 더 보기')");
    await phone.go("/scholarship/corp");
    await phone.until("text().includes('가나재단 장학생') && text().includes('대상: 3학년 재학생')");
    assert.equal(await phone.run("return text().includes('신입 장학생')"), false);
    assert.deepEqual(phone.problems(), []);
  });

  it("처음 켠 학생: 네 가지에 답하면 장학금이 나오고, 알림을 켜면 마감마다 예약된다", async (t) => {
    const phone = await open(t, "/", { saved: {} });
    assert.equal(await phone.run("return globalThis.alarmBox.badge"), 0);
    await phone.tap("시작하기");
    await phone.tap("전공");
    await phone.type("컴공");
    await phone.tap("컴퓨터공학전공");
    await phone.tap("3학년");
    await phone.tap("지난 학기 평점");
    await phone.type("385");
    await phone.tap("다음");
    await phone.tap("5구간");
    await phone.until("text().includes('찾았어요')");
    await phone.tap("마감 전에 알림 받기");
    await phone.until("text().includes('지금 할 일')");
    const { profile } = await saved<{ profile: Record<string, unknown> }>(phone, "manager-state-v1");
    assert.deepEqual([profile["major"], profile["year"], profile["gpa"], profile["bracket"]], ["컴퓨터공학전공", "3", "3.85", "5"], "어림하지 않고 답한 그대로 저장한다");
    const booked = await alarms(phone);
    assert.ok(booked.some(({ sid }) => sid === "nat1"), JSON.stringify(booked));
    assert.deepEqual(phone.problems(), []);
  });

  it("신청했다고 하면 할 일·목록·알림에서 함께 끝나고, 앱을 다시 켜도 그대로다", async (t) => {
    const phone = await open(t, "/scholarships");
    // 공고가 도착하면 줄이 움직인다. 다 온 뒤에 민다
    await phone.until("text().includes('에몬스')");
    await phone.swipe("국가장학금 1유형", -190);
    await phone.tap("국가장학금 1유형");
    await phone.until("text().includes('담았어요')");
    await phone.tap("신청하러 가기");
    await phone.until("text().includes('신청을 마쳤나요?')");
    await phone.tap("신청했어요");
    assert.ok(!(await alarms(phone)).some(({ sid }) => sid === "nat1"));
    await phone.go("/");
    assert.ok(!(await phone.run<string>("return text()")).includes("국가장학금 1차 신청하기"));
    const { prepared } = await saved<{ prepared: { sid: string; status: string }[] }>(phone, "manager-state-v1");
    assert.deepEqual(prepared.map(({ sid, status }) => [sid, status]), [["nat1", "제출 완료"]]);
  });

  it("알림에서 바로 '신청했어요'와 '내일 다시'를 누를 수 있다", async (t) => {
    const phone = await open(t, "/");
    const alarm = (await alarms(phone)).find(({ sid }) => sid === "nat1");
    assert.ok(alarm);
    await phone.run(`globalThis.alarmBox.choose({ choice: 'later', alarm: ${JSON.stringify(alarm)} })`);
    assert.ok((await alarms(phone)).some(({ id }) => id === "later:nat1"));
    await phone.run(`globalThis.alarmBox.choose({ choice: 'applied', alarm: ${JSON.stringify(alarm)} })`);
    assert.ok(!(await alarms(phone)).some(({ sid }) => sid === "nat1"), "끝낸 장학금의 알림은 미뤄 둔 것까지 지워야 한다");
  });

  it("할 일은 되돌릴 수 있다", async (t) => {
    const phone = await open(t, "/");
    await phone.tap("국가근로장학금 신청하기, 다 했어요");
    await phone.until("text().includes('할 일에서 뺐어요')");
    await phone.tap("되돌리기");
    await phone.until("all('국가근로장학금 신청하기, 다 했어요').length > 0");
  });

  it("서류를 찍어 문질러 가리면 그 자리의 사진은 PDF에 들어가지 않고, 담아 둔 장학금에 붙는다", async (t) => {
    const phone = await open(t, "/scholarships");
    // 공고가 도착하면 줄이 움직인다. 다 온 뒤에 민다
    await phone.until("text().includes('에몬스')");
    await phone.swipe("국가장학금 1유형", -190);
    await phone.tab("서류함");
    await phone.tap("가족관계증명서");
    await phone.until("text().includes('문질러')");
    await phone.tap("PDF로 저장");
    await phone.until("text().includes('주민등록번호나 계좌번호가 보이면')");
    const paper = await phone.run<{ x: number; y: number; w: number; h: number }>("const r = document.querySelector('[aria-label^=\"찍은 서류\"]').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }");
    await phone.run("Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))");
    await phone.until("[...document.querySelectorAll('[data-testid=cover]')].some((e) => e.getBoundingClientRect().height === innerHeight)");
    await phone.run("delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange'))");
    await phone.until("!document.querySelector('[data-testid=cover]')");
    await phone.drag([paper.x + paper.w * 0.3, paper.y + paper.h * 0.2], [paper.x + paper.w * 0.8, paper.y + paper.h * 0.26]);
    await phone.until("text().includes('아예 지워져요')");
    await phone.tap("PDF로 저장");
    await phone.until("text().includes('모은 서류 1개')");

    const pdf = await PDFDocument.load(Buffer.from(await phone.run<string>("let s = ''; for (const b of [...globalThis.madePdf.values()][0]) s += String.fromCharCode(b); return btoa(s)"), "base64"));
    const pieces = pdf.context.enumerateIndirectObjects().flatMap(([, item]) => (item instanceof PDFRawStream && item.dict.get(PDFName.of("Subtype")) === PDFName.of("Image") ? [Number(String(item.dict.get(PDFName.of("Width")))) * Number(String(item.dict.get(PDFName.of("Height"))))] : []));
    const share = pieces.reduce((sum, area) => sum + area, 0) / (827 * 1170);
    assert.equal(pieces.length, 4, "위, 왼쪽, 오른쪽, 아래 조각");
    assert.ok(share > 0.95 && share < 0.98, `가린 3%가 빠져야 한다: ${share}`);
    const { prepared } = await saved<{ prepared: { docs: { name: string; fileId: string }[] }[] }>(phone, "manager-state-v1");
    assert.ok(prepared[0]?.docs.find(({ name }) => name === "가족관계증명서")?.fileId, "준비함의 빈자리에 붙어야 한다");
  });

  it("미래잡끼 유형 1: 서류를 넣으면 공고가 정한 순서로 합치고, 빈 메일 문구는 그 칸으로 데려간다", async (t) => {
    const phone = await open(t, "/submit", { saved: { ...student, "settings-v1": { alerts: false, hour: 9, lock: false } } });
    await phone.tap("통장사본 넣기");
    await phone.tap("PDF로 저장");
    await phone.tap("가릴 곳 없어요, 저장");
    await phone.until("text().includes('있는 것만 합쳐서')");
    await phone.tap("KUTIS 신청서 넣기");
    await phone.until("!text().includes('KUTIS에서 출력한 PDF를 그대로 써요')");
    await phone.tap("어학·자격증 사본 넣기");
    await phone.tap("PDF로 저장");
    await phone.until("text().includes('PDF 하나로 합쳐서 보내기')");
    await phone.shot("submit");
    assert.deepEqual(await phone.run("return all('').map((e) => e.getAttribute('aria-label')).filter((label) => /, (KUTIS 신청서|어학·자격증 사본|통장사본)$/.test(label ?? ''))"), ["장학금 신청서, KUTIS 신청서", "자격증 사본, 어학·자격증 사본", "통장 사본, 통장사본"]);
    await phone.tap("PDF 하나로 합쳐서 보내기");
    await phone.until("globalThis.phoneLog.some(({ what, detail }) => what === 'shareFile' && detail.includes('미래잡끼'))");
    const merged = await PDFDocument.load(Buffer.from(await phone.run<string>("let s = ''; for (const b of globalThis.madePdf.get('merged')) s += String.fromCharCode(b); return btoa(s)"), "base64"));
    assert.equal(merged.getPageCount(), 3);
    await phone.until("text().includes('아직 비어 있어요: 캠퍼스, 이름, 학번')");
    assert.deepEqual(phone.problems(), []);
  });

  it("서버가 이 앱이 너무 옛것이라고 하면 업데이트 안내만 보여 준다", async (t) => {
    const phone = await open(t, "/", { answers: { "/api/schedules": { ...(answers["/api/schedules"] as object), minApp: "9.0.0" } } });
    await phone.until("text().includes('앱을 업데이트해 주세요') && !text().includes('지금 할 일')");
    await phone.shot("update");
    assert.deepEqual(phone.problems(), []);
  });

  it("인터넷이 없어도 지난 공고와 할 일이 그대로 나온다", async (t) => {
    const phone = await open(t, "/", { answers: {}, saved: { ...student, "notices-v1": { at: Date.parse("2026-12-30T21:00:00+09:00"), raw: answers["/api/schedules"] } } });
    await phone.until("text().includes('국가장학금 1차 신청하기') || all('국가장학금 1차 신청하기').length > 0");
    await phone.tab("장학금");
    await phone.until("text().includes('에몬스')");
    assert.deepEqual(phone.problems(), []);
  });

  it("캘린더 앱에 저절로 넣기를 켜면 마감이 들어가고, 신청을 마치면 빠지고, 끄면 모두 지워진다", async (t) => {
    const phone = await open(t, "/calendar");
    const titles = (): Promise<string[]> => phone.run("await new Promise((done) => setTimeout(done, 900)); return Object.values(globalThis.calendarBox.events).map(({ title, day }) => `${day} ${title}`)");
    await phone.tap("캘린더 앱에 저절로 넣기");
    await phone.until("text().includes('개를 넣었어요')");
    const first = await titles();
    assert.ok(first.some((line) => /^2027-01-07 국가장학금.* 마감 18시$/.test(line)), JSON.stringify(first));
    assert.equal(new Set(first).size, first.length, "두 번 들어간 것이 없다");
    await phone.tab("장학금");
    await phone.tap("국가장학금 1유형");
    await phone.until("text().includes('들어 있어요')");
    await phone.tap("신청했어요");
    assert.equal((await titles()).length, first.length - 1);
    await phone.run("history.back(); await new Promise((done) => setTimeout(done, 500));");
    await phone.tab("캘린더");
    await phone.tap("캘린더 앱에 저절로 넣기");
    await phone.until("text().includes('캘린더 앱에서 지웠어요')");
    assert.deepEqual(await titles(), []);
    assert.deepEqual(phone.problems(), []);
  });

  it("내 일정을 넣고, 고치고, 지웠다가 되돌린다", async (t) => {
    const phone = await open(t, "/calendar?day=2027-01-15");
    await phone.tap("이날에 내 일정 넣기");
    await phone.tap("일정 이름");
    await phone.type("토익 시험");
    await phone.tap("넣기");
    await phone.tap("토익 시험, 1월 15일");
    await phone.tap("이 일정 지우기");
    await phone.until("text().includes('일정을 지웠어요')");
    await phone.tap("되돌리기");
    await phone.until("text().includes('토익 시험')");
    const { entries } = await saved<{ entries: { date: string; title: string; reminderDays: number[] }[] }>(phone, "manager-state-v1");
    assert.deepEqual(entries.map(({ date, title, reminderDays }) => [date, title, reminderDays]), [["2027-01-15", "토익 시험", [1]]]);
  });
});
