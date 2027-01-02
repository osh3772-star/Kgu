import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";

import { launchBrowser, type Browser, type Page } from "./browser.mts";
import { startFakeServer, type FakeServer } from "./fake-server.mts";

/**
 * 기룡이 챗봇을 실제 화면에서 눌러 본다. 답의 내용은 tests/giryongi.test.mts가 보고,
 * 여기서는 동의하기 전에 무엇이 나가지 않는지와, 열고 닫고 이어서 묻는 것을 본다.
 */

let server: FakeServer;
let browser: Browser;

before(async () => {
  server = await startFakeServer(join(import.meta.dirname, "../dist-e2e"));
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  server?.close();
});
beforeEach(() => {
  server.chats.length = 0;
  server.flags.length = 0;
  server.down = false;
  server.chat = () => ({ status: 200, body: { kind: "none", near: [], worried: false } });
});

const PANEL = "document.querySelector('.gr-panel[open]')";
const LAST = "[...document.querySelectorAll('.gr-a')].at(-1)";
/** 마지막 답의 글. 줄바꿈을 막는 보이지 않는 글자는 뗀다 */
const said = (page: Page): Promise<string> => page.run(`return T(${LAST}).replace(/\\u2060/g, '')`);
const openPanel = async (path: string, size: readonly [number, number] = [1213, 700], user?: string): Promise<Page> => {
  const page = await (await browser.device()).open(path, user);
  await page.size(...size);
  await page.until("document.querySelector('.gr-open')");
  await page.run("document.querySelector('.gr-open').click()");
  await page.until(`${PANEL} && document.querySelectorAll('.gr-ask').length === 5`);
  return page;
};
const type = async (page: Page, question: string): Promise<void> => {
  const count = await page.run<number>("return document.querySelectorAll('.gr-q').length");
  await page.run(`const i = document.querySelector('.gr-form input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(question)}); i.dispatchEvent(new Event('input', { bubbles: true })); await wait(); document.querySelector('.gr-form button[type=submit]').click()`);
  await page.until(`document.querySelectorAll('.gr-q').length === ${count + 1} && !document.querySelector('.gr-wait')`);
};

test("단추와 자주 묻는 말에는 AI를 부르지 않고 답하고, 이어서 물으면 알아듣는다", async () => {
  const page = await openPanel("/recommend");
  await page.run("[...document.querySelectorAll('.gr-ask')].find((e) => T(e).startsWith('자격증')).click()");
  await page.until("document.querySelectorAll('.gr-q').length === 1");
  assert.match(await said(page), /이름을 정확히 적으면 금액을 바로 찾아요/);
  await type(page, "국가장학금 언제까지야?");
  assert.match(await said(page), /국가장학금 1유형은 1월\s7일\(목\) 18시까지 신청해요|이번 신청은 1월\s7일\(목\)에 끝났어요/);
  await type(page, "그럼 얼마야?");
  assert.match(await said(page), /국가장학금 1유형 금액/);
  // 이어서 묻는 단추를 누르면 그 말이 내 말풍선이 된다
  await page.run("[...document.querySelectorAll('.gr-next button')].find((e) => T(e) === '조건이 뭐예요?').click()");
  await page.until("T([...document.querySelectorAll('.gr-q')].at(-1)) === '조건이 뭐예요?'");
  assert.match(await said(page), /12학점 이상/);
  await type(page, "얼마야");
  assert.deepEqual(server.chats, []);
});

test("못 알아들은 질문은 동의해야 나가고, 전화번호와 내 정보는 나가지 않는다", async () => {
  const user = "chat-1";
  server.put(user, { profile: { major: "컴퓨터공학전공", year: "3", gpa: "3.91", bracket: "5", name: "홍길동", studentId: "202012345" } });
  const page = await openPanel("/recommend", [1213, 700], user);
  // 보내는 곳이 바뀌기 전에 받은 동의로는 보내지 않는다
  await page.run("localStorage.setItem('kgu-chat-ai-v1', 'yes')");
  await type(page, "나 이번에 쉬는데 돈 나오는 거 있음? 010-1234-5678");
  assert.match(await said(page), /질문 글만 보내고, 내 정보와 서류는 보내지 않아요.*구글은 질문 글을 서비스 개선에 쓸 수 있어요/s);
  assert.equal(await page.run("return T([...document.querySelectorAll('.gr-q')].at(-1)).includes('1234')"), false);
  await page.run("button('보내지 않기').click()");
  await page.until(`/찾지 못했어요|자료에 없어요/.test(T(${LAST}))`);
  assert.deepEqual(server.chats, []);

  server.chat = () => ({ status: 200, body: { kind: "choice", id: "day:transfer", worried: false } });
  await type(page, "과 바꾸고 싶은데 010-1234-5678로 알려줘");
  await page.run("button('AI에 보내기').click()");
  await page.until(`T(${LAST}).includes('전과 신청은')`);
  assert.equal(server.chats.length, 1);
  const sent = JSON.parse(server.chats[0] ?? "{}") as { question: string; choices: unknown[] };
  assert.equal(sent.question, "과 바꾸고 싶은데 (전화번호)로 알려줘");
  assert.deepEqual(Object.keys(sent).sort(), ["choices", "google", "question"]);
  for (const secret of ["1234", "홍길동", "202012345", "3.91", "컴퓨터공학전공"]) assert.ok(!(server.chats[0] ?? "").includes(secret), secret);

  // 한 번 동의하면 다시 묻지 않고, 거두면 다시 묻는다
  await type(page, "다른 과로 옮기려면 뭐부터 봐야 하나");
  assert.equal(server.chats.length, 2);
  await page.run("button('보내지 않기').click(); await wait()");
  await type(page, "다른 과로 옮기려면 뭐부터 봐야 하나");
  assert.ok(await page.run("return Boolean(button('AI에 보내기'))"));
  assert.equal(server.chats.length, 2);
});

test("학교생활은 모두에게 같은 안내로, 장학금은 내 조건과 금액을 덧붙여 답한다", async () => {
  const user = "chat-2";
  server.put(user, { profile: { major: "컴퓨터공학전공", year: "3", semesters: "5", gpa: "3.91", credits: "18", bracket: "5", admissionYear: "2024" } });
  const page = await openPanel("/recommend", [1213, 700], user);
  const wiki = (text: string, title: string, url: string, choice: string | null) => () => ({
    status: 200,
    body: { kind: "wiki", written: true, text, missing: null, choice, worried: false, pieces: [{ id: "1", slug: "campus/food", title, appliesTo: "재학생", role: "answer", heading: null, body: text, status: "verified", expiresOn: null, sources: [{ kind: "official", title: "학교 안내", url, seen: "original", checkedOn: "2027-01-02" }], quotes: [text] }] },
  });
  server.chat = wiki("이스퀘어 1층은 20시 30분까지 열어요.", "학생식당 시간", "https://notice.example/food", null);
  await type(page, "배고픈데 어디서 먹지");
  await page.run("button('AI에 보내기').click()");
  await page.until(`T(${LAST}).includes('이스퀘어')`);
  const food = await said(page);
  assert.match(food, /모두에게 같은 안내/);
  assert.match(food, /AI로 생성됨/);
  assert.doesNotMatch(food, /내 정보로 보면|검수 전/);
  assert.equal(await page.run(`return ${LAST}.querySelector('.gr-links a').href`), "https://notice.example/food");

  server.chat = wiki("국가장학금은 구간마다 금액이 달라요.", "국가장학금", "https://notice.example/nat", "card:nat1");
  await type(page, "국장 그거 나한테 얼마나 이득임");
  assert.match(await said(page), /내 정보로 보면.*내 조건.*적합도.*내 금액.*연 440만원\(내.5구간 금액\)/s);
  // 이어서 물으면 그 장학금으로 답하고, 내 정보로 본 답이라고 알린다
  await type(page, "그럼 얼마야?");
  assert.match(await said(page), /내 정보에 맞춘 답.*연 440만원/s);
});

test("답이 적힌 줄을 골라 왔으면 그 줄만 먼저 보이고, 글 전체는 접어 둔다", async () => {
  const page = await openPanel("/recommend");
  const body = "| 식당 | 시간 |\n| --- | --- |\n| 이스퀘어 1층 | 20시 30분까지 |\n| 홍보관 오아시스 | 주말에도 연다 |\n\n방학에는 시간이 다르다. 자세한 것은 안내를 본다.";
  const reply = (text: string, lines?: number[]) => () => ({
    status: 200,
    body: { kind: "wiki", written: false, text, missing: null, choice: null, worried: false, pieces: [{ id: "1", slug: "campus/food", title: "학생식당 시간", appliesTo: "재학생", role: "detail", heading: "수원 식당", body, status: "verified", expiresOn: null, sources: [{ kind: "official", title: "학교 안내", url: "https://notice.example/food", seen: "original", checkedOn: "2027-01-02" }], quotes: [], ...(lines ? { lines } : {}) }] },
  });
  const look = (): Promise<[string, string, boolean]> => page.run(`const a = ${LAST}; return [T(a.querySelector('.gr-say')), T(a.querySelector('.gr-more summary')), a.querySelector('.gr-more').open]`);

  server.chat = reply("아래 글에서 확인해 주세요.", [2]);
  await type(page, "주말에 배고프면 어디로 가");
  await page.run("button('AI에 보내기').click()");
  await page.until(`T(${LAST}).includes('오아시스')`);
  const [answer, more, open] = await look();
  assert.match(answer, /학생식당 시간, 수원 식당.*홍보관 오아시스.*주말에도 열어요/s);
  assert.doesNotMatch(answer, /이스퀘어|방학/);
  assert.deepEqual([more, open], ["글 전체 보기", false]);
  await page.run(`${LAST}.querySelector('.gr-more summary').click(); await wait()`);
  assert.match(await said(page), /이스퀘어 1층.*방학에는 시간이 달라요.*AI가 안내 글에서 고른 부분이에요/s);
  assert.equal(await page.run(`return ${LAST}.querySelector('.gr-links a').href`), "https://notice.example/food");

  // 고른 줄이 없으면 확실하지 않다고 말하고 글을 펴 둔다
  server.chat = reply("딱 맞는 답인지 확실하지 않아서, 가장 가까운 글을 보여 드려요.");
  await type(page, "밥 먹고 나서 쉴 데도 있나");
  assert.deepEqual(await look(), ["딱 맞는 답인지 확실하지 않아서, 가장 가까운 글을 보여 드려요.", "근거가 된 글 보기", true]);
});

test("틀렸어요를 누르면 어떤 안내였는지와 까닭만 나가고, 질문과 로그인 정보는 나가지 않는다", async () => {
  const page = await openPanel("/recommend", [1213, 700], "chat-3");
  const press = (label: string): Promise<void> => page.run(`[...${LAST}.querySelectorAll('button')].find((e) => T(e) === ${JSON.stringify(label)}).click(); await wait()`);
  const has = (label: string): Promise<boolean> => page.run(`return [...${LAST}.querySelectorAll('button')].some((e) => T(e) === ${JSON.stringify(label)})`);

  await type(page, "전과 신청 언제까지야?");
  await press("틀렸어요");
  // 한 번 더 고르기 전에는 나가지 않고, 취소하면 그대로다
  await press("취소");
  assert.deepEqual([server.flags.length, await has("틀렸어요")], [0, true]);
  await press("틀렸어요");
  await press("날짜나 시간");
  await page.until(`T(${LAST}).includes('알려 줘서 고마워요')`);
  assert.deepEqual(server.flags.map(({ body, signed }) => [JSON.parse(body), signed]), [[{ answer: "day:transfer", reason: "date" }, false]]);
  assert.equal(await has("틀렸어요"), false);

  const id = "11111111-1111-4111-8111-111111111111";
  server.chat = () => ({
    status: 200,
    body: { kind: "wiki", written: true, text: "20시 30분까지예요.", missing: null, choice: null, worried: false, pieces: [{ id, slug: "campus/food", title: "학생식당", appliesTo: "재학생", role: "answer", heading: null, body: "글", status: "verified", expiresOn: null, sources: [{ kind: "official", title: "안내", url: "https://notice.example/food", seen: "original", checkedOn: "2027-01-02" }], quotes: [] }] },
  });
  await type(page, "비밀스러운 질문인데 밥 언제까지 줘");
  await page.run("button('AI에 보내기').click()");
  await page.until(`T(${LAST}).includes('20시 30분까지')`);
  server.down = true;
  await press("틀렸어요");
  await press("물은 것과 달라요");
  await page.until(`T(${LAST}).includes('보내지 못했어요')`);
  server.down = false;
  await press("물은 것과 달라요");
  await page.until(`T(${LAST}).includes('알려 줘서 고마워요')`);
  assert.deepEqual(JSON.parse(server.flags.at(-1)?.body ?? "{}"), { blocks: [id], written: true, reason: "off" });
  assert.ok(!server.flags.some(({ body, signed }) => signed || body.includes("비밀")));

  // 모른다고 한 답, 인사, 위급할 때의 안내에는 붙지 않는다
  server.chat = () => ({ status: 200, body: { kind: "none", near: [], worried: false } });
  for (const question of ["총학생회장 누구야", "안녕", "죽고 싶어"]) {
    await type(page, question);
    assert.equal(await has("틀렸어요"), false, question);
  }
});

test("총괄은 틀렸다는 답을 원문과 함께 보고, 학생에게 숨기거나 확인했다고 닫는다", async () => {
  const page = await (await browser.device()).open("/dev", "owner-2");
  await page.until("button('챗봇')");
  await page.run("button('챗봇').click()");
  await page.until("T(document.querySelector('#chat-flags-title')).includes('2가지')");
  const cards = (): Promise<string[]> => page.run("return [...document.querySelectorAll('[aria-labelledby=chat-flags-title] article')].map((e) => T(e).replace(/\\u2060/g, ''))");
  const [food = "", transfer = ""] = await cards();
  assert.match(food, /3번.*날짜·시간 2.*금액 1.*학생식당 시간과 메뉴 › 수원 식당.*07:30~20:30.*편의시설 안내.*그중 1번은 AI가/s);
  assert.match(transfer, /1번.*날짜·시간.*전과 신청.*물은 것: 날짜/s);
  assert.doesNotMatch(transfer, /숨기기/);
  const act = (at: number, label: string): Promise<void> => page.run(`[...document.querySelectorAll('[aria-labelledby=chat-flags-title] article')][${at}].querySelectorAll('button').forEach((e) => T(e) === ${JSON.stringify(label)} && e.click()); await wait()`);
  await act(0, "학생에게 숨기기");
  await page.until("T(document.querySelector('[aria-labelledby=chat-flags-title] article')).includes('학생에게 숨김')");
  await act(0, "다시 보이기");
  await page.until("!T(document.querySelector('[aria-labelledby=chat-flags-title] article')).includes('학생에게 숨김')");
  await act(0, "확인했어요");
  await page.until("T(document.querySelector('#chat-flags-title')).includes('1가지')");
  assert.match((await cards())[0] ?? "", /전과 신청/);
});

test("민감한 말과 위급한 말은 동의했어도 나가지 않고, 위급할 때는 캐릭터를 거둔다", async () => {
  const page = await openPanel("/recommend");
  await page.run("localStorage.setItem('kgu-chat-ai-v1', 'yes')");
  await page.go("/calendar");
  await page.until("document.querySelector('.gr-open')");
  await page.run("document.querySelector('.gr-open').click()");
  await page.until(PANEL);
  await type(page, "나 기초수급자인데 뭐 받을만한 거 없나");
  assert.match(await said(page), /그 정보는 AI로 보내지 않아요/);
  await type(page, "우울증 진단서 내면 공결 돼?");
  assert.match(await said(page), /건강 이야기는 AI로 보내지 않아요.*건강증진센터/);
  await type(page, "요즘 그냥 사라지고 싶어");
  assert.match(await said(page), /혼자 견디지 않으셔도 돼요/);
  await type(page, "죽고 싶어");
  assert.deepEqual(await page.run(`return [...${LAST}.querySelectorAll('a')].map((e) => e.getAttribute('href'))`), ["tel:109", "tel:119", "tel:031-249-9573"]);
  assert.equal(await page.run("return Boolean(document.querySelector('.gr-me'))"), false);
  assert.deepEqual(server.chats, []);
});

test("AI가 멈추거나 횟수를 다 쓰면 까닭을 말하고 질문 단추를 다시 보여 준다", async () => {
  const page = await openPanel("/recommend");
  const chips = (): Promise<number> => page.run("return document.querySelectorAll('.gr-next button').length");
  server.chat = () => ({ status: 502, body: { error: "ai_failed", message: "지금 답을 가져오지 못했어요." } });
  await type(page, "이번에 뭐라도 신청해 볼까 싶은데");
  await page.run("button('AI에 보내기').click()");
  await page.until(`T(${LAST}).includes('지금 답을 가져오지 못했어요')`);
  assert.equal(await chips(), 5);
  server.chat = () => ({ status: 429, body: { error: "daily_user_limit", message: "오늘 글로 묻는 횟수(20번)를 다 썼어요." } });
  await type(page, "이번에 뭐라도 신청해 볼까 싶은데");
  assert.match(await said(page), /횟수\(20번\)를 다 썼어요\. 아래 질문은 계속 볼 수 있어요/);
  // 모르는 이름이 오면 그대로 쓰지 않는다
  server.chat = () => ({ status: 200, body: { kind: "choice", id: "card:made-up", worried: false } });
  await type(page, "이번에 뭐라도 신청해 볼까 싶은데");
  assert.match(await said(page), /자료에 없어요/);
});

test("Esc로 닫으면 초점이 여는 단추로 돌아오고, 다시 열면 이야기가 남아 있다", async () => {
  const page = await openPanel("/calendar");
  assert.equal(await page.run("return document.activeElement?.matches('.gr-form input')"), true);
  await type(page, "수강신청 언제야?");
  await page.pressEscape();
  await page.until(`!${PANEL} && document.activeElement?.matches('.gr-open')`);
  await page.run("document.querySelector('.gr-open').click()");
  await page.until(PANEL);
  assert.equal(await page.run("return document.querySelectorAll('.gr-q').length"), 1);
  await page.run("button('처음으로').click(); await wait()");
  assert.equal(await page.run("return document.querySelectorAll('.gr-q').length"), 0);
});

test("로그인·시작·관리 화면에는 나오지 않고, 휴대폰에서도 창과 단추가 화면 안에 있다", async () => {
  const device = await browser.device();
  for (const path of ["/login", "/start", "/admin", "/dev"]) {
    const page = await device.open(path);
    await page.until("document.querySelector('h1')");
    await page.run("await new Promise((r) => setTimeout(r, 300))");
    assert.equal(await page.run("return Boolean(document.querySelector('.gr-open'))"), false, path);
    await page.close();
  }
  const page = await openPanel("/recommend", [360, 660]);
  await type(page, "국가장학금 서류 뭐 필요해?");
  const box = await page.run<{ left: number; right: number; bottom: number; wide: number; locked: string; small: number[] }>(
    `const r = ${PANEL}.getBoundingClientRect(); return { left: r.left, right: r.right, bottom: r.bottom, wide: document.querySelector('.gr-log').scrollWidth - document.querySelector('.gr-log').clientWidth, locked: getComputedStyle(document.documentElement).overflowY, small: [...${PANEL}.querySelectorAll('button, .gr-btn, input')].map((e) => Math.round(e.getBoundingClientRect().height)).filter((h) => h > 0 && h < 40) }`,
  );
  assert.deepEqual(box, { left: 0, right: 360, bottom: 660, wide: 0, locked: "hidden", small: [] });
  await page.pressEscape();
  // 내 대학생활의 아래쪽 탭을 가리지 않는다. 정보가 없으면 시작 화면으로 가므로 데모 학생으로 본다
  await page.go("/");
  await page.until("button('데모 학생으로 바로 보기')");
  await page.run("button('데모 학생으로 바로 보기').click()");
  await page.until("location.pathname === '/my' && document.querySelector('.gr-open') && document.querySelector('.z-rail')");
  assert.equal(
    await page.run("return document.querySelector('.gr-open').getBoundingClientRect().bottom <= document.querySelector('.z-rail').getBoundingClientRect().top"),
    true,
  );
});
