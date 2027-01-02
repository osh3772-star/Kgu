import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { guessDecisionTokens, type DecisionMeter } from "@kgu/shared";

import { openArchive } from "./archive.ts";
import { isLiveBoard, listUrlOf, maybeInnerScholarship, pageUrl, periodText, rowsOf, searchUrls, walkBoard } from "./board.ts";
import { boardCandidates, findBoards, innerScholarships, ownByCode } from "./boards.ts";
import { decodeBytes } from "./charset.ts";
import { codeVerdict, menuScore, proofIn } from "./clues.ts";
import { imagesOf, linesOf, linksOf, modifiedOn, scriptRedirect, tabsOf } from "./html.ts";
import { INFO_ITEMS, infoItem } from "./items.ts";
import { createDecision, createFileMeter } from "./decision.ts";
import { excerptsOf, judge, likelyBodies } from "./judge.ts";
import { boardHints, makeMap, menuFrom } from "./map.ts";
import { createNet, type Reply, type Transport } from "./net.ts";
import { commonLines, fingerprint, hasNameList, isLoginPage, looksLikeNameListTitle, pageFrom, withoutMenus } from "./page.ts";
import { insideLinks, noticeTitles, pickByName, pickTogether, worthReading } from "./pick.ts";
import { createReader } from "./reader.ts";
import { lawRulesOf } from "./readers/law.ts";
import { regulationsOf, revisedOn, wantedRegulations } from "./readers/lmx.ts";
import { parseRobots, robotsAllow } from "./robots.ts";
import { findSchool } from "./schools.ts";
import { callIn, scriptTarget } from "./script-links.ts";

const TODAY = "2027-01-02";
const page = (body: string, head = ""): string => `<html><head>${head}</head><body>${body}</body></html>`;

/** 인터넷 대신 정해 둔 답을 주는 길. 어떤 주소를 몇 번 불렀는지 남긴다 */
function fakeWeb(pages: Readonly<Record<string, string | { status?: number; headers?: Record<string, string>; body?: string }>>): { transport: Transport; asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    transport: ({ url }): Promise<Reply> => {
      asked.push(url);
      const found = pages[url];
      if (found === undefined) return Promise.resolve({ status: 404, headers: new Headers(), body: new Uint8Array() });
      const { status = 200, headers = {}, body = "" } = typeof found === "string" ? { body: found } : found;
      return Promise.resolve({ status, headers: new Headers({ "content-type": "text/html; charset=utf-8", ...headers }), body: new TextEncoder().encode(body) });
    },
  };
}
const netOf = (pages: Parameters<typeof fakeWeb>[0]) => {
  const web = fakeWeb(pages);
  return { net: createNet(web.transport, 0), asked: web.asked };
};

// ── robots.txt ──────────────────────────────────────────────

test("robots.txt: 가장 길게 맞는 규칙을 따르고, 같으면 허용이 이긴다", () => {
  const rules = parseRobots("User-agent: Yeti\nDisallow: /\n\nUser-agent: *\nDisallow: /admin/ # 관리자\nDisallow: /*?\nAllow: /admin/open\nCrawl-delay: 5");
  assert.equal(robotsAllow(rules, "/www/index.do"), true);
  assert.equal(robotsAllow(rules, "/admin/a"), false);
  assert.equal(robotsAllow(rules, "/admin/open/1"), true);
  assert.equal(robotsAllow(rules, "/list.do?page=1"), false);
  assert.equal(rules.delayMs, 5000);
});

test("robots.txt: 모두 막고 첫 화면만 연 학교", () => {
  const rules = parseRobots("User-agent: *\nDisallow: /\nAllow: /$");
  assert.equal(robotsAllow(rules, "/"), true);
  assert.equal(robotsAllow(rules, "/scholarship"), false);
});

test("막은 주소는 부르지 않고, 막은 사이트로 넘어가면 거기서 멈춘다", async () => {
  const { net, asked } = netOf({
    "https://a.ac.kr/robots.txt": "User-agent: *\nDisallow: /secret",
    "https://a.ac.kr/go": { status: 302, headers: { location: "https://b.ac.kr/x" } },
    "https://b.ac.kr/robots.txt": "User-agent: *\nDisallow: /",
    "https://b.ac.kr/x": page("막은 글"),
  });
  assert.equal((await net.get("https://a.ac.kr/secret/1")).why, "blocked");
  assert.equal((await net.get("https://a.ac.kr/go")).why, "blocked");
  assert.ok(!asked.includes("https://a.ac.kr/secret/1") && !asked.includes("https://b.ac.kr/x"));
});

test("robots.txt가 서버 오류면 열지 않고, 없으면 연다", async () => {
  const { net, asked } = netOf({ "https://a.ac.kr/robots.txt": { status: 500 }, "https://a.ac.kr/": page("글"), "https://b.ac.kr/": page("글") });
  assert.equal((await net.get("https://a.ac.kr/")).why, "robots-unread");
  assert.ok(!asked.includes("https://a.ac.kr/"));
  assert.equal((await net.get("https://b.ac.kr/")).status, 200);
});

test("쿠키를 주고 다시 오라는 학교도 읽는다", async () => {
  let visits = 0;
  const transport: Transport = ({ url, headers }) => {
    if (url.endsWith("robots.txt")) return Promise.resolve({ status: 404, headers: new Headers(), body: new Uint8Array() });
    visits += 1;
    return headers["cookie"]?.includes("seen=1")
      ? Promise.resolve({ status: 200, headers: new Headers({ "content-type": "text/html" }), body: new TextEncoder().encode(page("들어왔다")) })
      : Promise.resolve({ status: 302, headers: new Headers({ location: "/main", "set-cookie": "seen=1; Path=/" }), body: new Uint8Array() });
  };
  assert.match((await createNet(transport, 0).get("https://a.ac.kr/main")).html, /들어왔다/);
  assert.equal(visits, 2);
});

test("잠깐 안 열린 쪽은 한 번 더 열고, 다섯 번 잇달아 안 열리는 사이트는 더 두드리지 않는다", async () => {
  let calls = 0;
  const transport: Transport = ({ url }) => {
    if (url.endsWith("robots.txt")) return Promise.resolve({ status: 404, headers: new Headers(), body: new Uint8Array() });
    calls += 1;
    return Promise.reject(Object.assign(new Error("x"), { name: "TimeoutError" }));
  };
  const net = createNet(transport, 0);
  for (let at = 0; at < 6; at += 1) await net.get(`https://a.ac.kr/${at}`);
  assert.equal(calls, 5);
  assert.equal((await net.get("https://a.ac.kr/9")).why, "gave-up");

  let first = true;
  const shaky: Transport = (ask) => {
    if (ask.url.endsWith("/1") && first) {
      first = false;
      return Promise.reject(Object.assign(new Error("x"), { name: "TimeoutError" }));
    }
    return Promise.resolve({ status: ask.url.endsWith("robots.txt") ? 404 : 200, headers: new Headers({ "content-type": "text/html" }), body: new TextEncoder().encode(page("글")) });
  };
  assert.equal((await createNet(shaky, 0).get("https://a.ac.kr/1")).status, 200);
});

test("쪽마다 로그인 확인을 거치며 접속 번호를 바꾸는 사이트도 모두 읽는다", async () => {
  let session = 0;
  let checked = "";
  const transport: Transport = async ({ url, headers }) => {
    await new Promise((done) => setTimeout(done, 1));
    const at = new URL(url);
    const reply = (status: number, more: Record<string, string> = {}, body = ""): Reply => ({ status, headers: new Headers({ "content-type": "text/html", ...more }), body: new TextEncoder().encode(body) });
    if (at.pathname === "/robots.txt") return reply(404);
    if (at.host === "sso.a.ac.kr") return reply(302, { location: `https://www.a.ac.kr/check?to=${at.searchParams.get("to")}` });
    if (at.pathname === "/check") {
      checked = `s${(session += 1)}`;
      return reply(302, { location: at.searchParams.get("to") ?? "/", "set-cookie": `id=${checked}; path=/` });
    }
    // 방금 확인한 번호로 온 첫 번째만 들여보낸다
    if (checked !== "" && headers["cookie"]?.includes(`id=${checked}`)) {
      checked = "";
      return reply(200, {}, page(at.pathname));
    }
    return reply(302, { location: `https://sso.a.ac.kr/?to=${at.pathname}` });
  };
  const net = createNet(transport, 0);
  const got = await Promise.all(Array.from({ length: 6 }, (_one, at) => net.get(`https://www.a.ac.kr/${at}`)));
  assert.deepEqual(got.map((one) => one.status), [200, 200, 200, 200, 200, 200]);
});

test("한 사이트에 동시에 두 쪽까지만 연다", async () => {
  let open = 0;
  let most = 0;
  const transport: Transport = async ({ url }) => {
    if (url.endsWith("robots.txt")) return { status: 404, headers: new Headers(), body: new Uint8Array() };
    open += 1;
    most = Math.max(most, open);
    await new Promise((done) => setTimeout(done, 5));
    open -= 1;
    return { status: 200, headers: new Headers({ "content-type": "text/html" }), body: new TextEncoder().encode(page("글")) };
  };
  const net = createNet(transport, 0);
  await Promise.all(Array.from({ length: 9 }, (_one, at) => net.get(`https://a.ac.kr/${at}`)));
  assert.equal(most, 2);
});

// ── 글자와 링크 ─────────────────────────────────────────────

test("옛 한글(EUC-KR)도 이름표가 있든 없든 읽는다", () => {
  // "휴학안내"의 EUC-KR
  const bytes = Uint8Array.from([0xc8, 0xde, 0xc7, 0xd0, 0xbe, 0xc8, 0xb3, 0xbb]);
  assert.equal(decodeBytes(bytes, "text/html; charset=euc-kr"), "휴학안내");
  const long = Uint8Array.from(Array.from({ length: 30 }, () => [...bytes]).flat());
  assert.ok(decodeBytes(long, "text/html").startsWith("휴학안내"));
});

test("표는 한 줄로, 그림 설명은 글로 남긴다", () => {
  const html = page(`<table><tr><th><p>교시</p></th><th>시간</th></tr><tr><td>1교시</td><td><span>09:00</span> ~<br>09:50</td></tr></table>
    <img src="/upload/a.png" alt="2027학년도 1학기 교내장학금 신청 기간은 1월 20일까지입니다"><img src="/i.png" alt="로고"><script>var a = "<p>코드</p>"</script>`);
  assert.deepEqual(linesOf(html), ["교시 | 시간", "1교시 | 09:00 ~ 09:50", "[그림] 2027학년도 1학기 교내장학금 신청 기간은 1월 20일까지입니다"]);
});

test("링크: 상대 주소, 글자 없는 그림 단추, onclick 주소까지", () => {
  const links = linksOf(page(`<a href="../b.do?x=1&amp;y=2#top">휴학</a><a href="/c"><img alt="기숙사" src="c.png"></a><a href="#" onclick="location.href='/d'">장학</a><a href="javascript:void(0)">닫기</a>`), "https://a.ac.kr/kr/a/index.do");
  assert.deepEqual(links.map((link) => `${link.text} ${link.url}`), [
    "휴학 https://a.ac.kr/kr/b.do?x=1&y=2",
    "기숙사 https://a.ac.kr/c",
    "장학 https://a.ac.kr/d",
  ]);
  const numbered = linksOf(page(`<div class="item button" menu-id="134"><span>교내장학금</span></div><a class="page_btn" m1="page" menu-id="76">학사안내</a>`), "https://a.ac.kr/?m1=home");
  assert.deepEqual(numbered.map((link) => `${link.text} ${link.url}`), ["교내장학금 https://a.ac.kr/?m1=page%25&menu_id=134%25", "학사안내 https://a.ac.kr/?m1=page%25&menu_id=76%25"]);
});

test("최종수정일은 이름표가 있을 때만 읽는다", () => {
  assert.equal(modifiedOn(["신청 기간 2027.1.5 ~ 2027.1.20", "최종수정일 : 2026. 3. 9."]), "2026-03-09");
  assert.equal(modifiedOn(["작성일 2026-12-01"]), null);
});

test("넘기기만 하는 쪽은 따라가고, 글이 있는 쪽의 함수는 따라가지 않는다", () => {
  assert.equal(scriptRedirect("<script>location.href='/kor/index.do'</script>", "https://a.ac.kr/"), "https://a.ac.kr/kor/index.do");
  assert.equal(scriptRedirect(page(`<p>${"안내 글입니다. ".repeat(40)}</p><script>function go(){location.href='/x'}</script>`), "https://a.ac.kr/"), null);
});

test("탭마다 따로 불러오는 쪽의 탭 주소와 본문 그림", () => {
  const html = page(`<a data-contno="3">교내장학</a><a data-contno="4">교외장학</a><img src="/upload/n.png"><img src="/common/logo.png"><img src="/a.png" width="30">`);
  assert.deepEqual(tabsOf(html, "https://a.ac.kr/cms/FR_CON/index.do?MENU_ID=10").map((tab) => tab.url), ["https://a.ac.kr/cms/FR_CON/index.do?MENU_ID=10&CONTENTS_NO=3", "https://a.ac.kr/cms/FR_CON/index.do?MENU_ID=10&CONTENTS_NO=4"]);
  assert.deepEqual(imagesOf(html, "https://a.ac.kr/x"), ["https://a.ac.kr/upload/n.png"]);
});

// ── 지문과 개인정보 ─────────────────────────────────────────

test("메뉴와 조회수가 바뀌어도 지문은 그대로고, 내용이 바뀌면 달라진다", () => {
  const menu = ["홈", "학사", "장학"];
  const common = commonLines([1, 2, 3, 4, 5].map((at) => [...menu, `본문 ${at}`]));
  const before = fingerprint([...menu, "신청 마감 1월 20일", "조회수 120"], common);
  assert.equal(fingerprint([...menu, "신청 마감 1월 20일", "조회수 999"], common), before);
  assert.notEqual(fingerprint([...menu, "신청 마감 1월 27일", "조회수 120"], common), before);
});

test("로그인하라는 화면은 글로 남기지 않는다", () => {
  const login = pageFrom(page("<p>아이디</p><p>비밀번호</p>", "<title>시험대학교 통합로그인</title>"), "https://job.a.ac.kr/", "https://sso.a.ac.kr/svc/Auth.eps", "fetch", "");
  assert.equal(isLoginPage(login), true);
  assert.equal(isLoginPage(pageFrom(page("<p>휴학 안내</p>", "<title>휴학</title>"), "https://a.ac.kr/leave", "https://a.ac.kr/leave", "fetch", "")), false);
});

test("학생 이름이나 학번이 늘어선 쪽을 알아본다", () => {
  assert.equal(hasNameList(Array.from({ length: 9 }, (_one, at) => `${at + 1} | 김*${"가나다라마바사아자"[at]} | 경영학과`)), true);
  assert.equal(hasNameList(Array.from({ length: 9 }, (_one, at) => `20231${String(1000 + at)} | 합격`)), true);
  assert.equal(hasNameList(["접수 20270119 ~ 20270120", "문의 031-249-1234", "20270121", "20270122", "20270125", "20270126", "20270127", "20270128", "20270129"]), false);
  assert.equal(looksLikeNameListTitle("2026-2학기 성적우수장학금 선발자 명단"), true);
  assert.equal(looksLikeNameListTitle("2027-1학기 교내장학금 신청 안내"), false);
});

test("이름이 늘어선 쪽은 보관함에 남지 않는다", async () => {
  const root = mkdtempSync(join(tmpdir(), "collector-test-"));
  try {
    const rows = Array.from({ length: 10 }, (_one, at) => `<tr><td>${at}</td><td>이*${"가나다라마바사아자차"[at]}</td></tr>`).join("");
    const { net } = netOf({ "https://a.ac.kr/1": page(`<table>${rows}</table>`), "https://a.ac.kr/2": page("<p>휴학 안내</p>") });
    const archive = openArchive("시험대학교", root);
    const reader = createReader({ net, browser: null, archive, now: () => "2027-01-02T00:00:00.000Z", reuseSince: "2027-01-01", drawnHosts: new Set() });
    await reader.readAll(["https://a.ac.kr/1", "https://a.ac.kr/2"]);
    assert.deepEqual(openArchive("시험대학교", root).pages().map((one) => one.url), ["https://a.ac.kr/2"]);
    assert.equal(reader.stats.names, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("보관함: 폴더를 벗어나는 이름을 받지 않는다", () => {
  assert.throws(() => openArchive("../밖", tmpdir()));
});

// ── 자바스크립트로 여는 글 ──────────────────────────────────

test("함수 안에 적힌 주소 틀로 글 주소를 만든다", () => {
  assert.deepEqual(callIn("javascript: fn_view('12', 3); return false;"), { name: "fn_view", args: ["12", "3"] });
  const attr = `<script>function goView(no) { var read = 'true'; if (read == 'false') { return false; } $('#Form').attr('action', '/web/Board/' + no + '/detailView.do' + params('1')); $('#Form').submit(); }</script>`;
  assert.equal(scriptTarget(attr, "goView('221687')", "https://a.ac.kr/list.do"), "https://a.ac.kr/web/Board/221687/detailView.do");
  const field = `<script>function detail(id) { document.searchForm.nttId.value = id; document.searchForm.action = "/bbs/B1/view.do"; document.searchForm.submit(); }</script>
    <form name="searchForm" action="/bbs/B1/list.do"><input type="hidden" name="mno" value="sub05"><input type="hidden" name="nttId" value=""><input type="hidden" name="_csrf" value="비밀"></form>`;
  assert.equal(scriptTarget(field, "detail('B77')", "https://a.ac.kr/bbs/B1/list.do"), "https://a.ac.kr/bbs/B1/view.do?mno=sub05&nttId=B77");
  assert.equal(scriptTarget("", "unknown('1')", "https://a.ac.kr/"), null);
});

// ── 게시판 ──────────────────────────────────────────────────

const boardHtml = (titles: readonly string[], extra = ""): string =>
  page(`<table><tr><th>번호</th><th>제목</th><th>작성일</th></tr>${titles.map((title, at) => `<tr><td>${at}</td><td><a href="/view.do?no=${at}" title="${title} > 자세히">${title}</a><a href="/down.do?f=${at}">${title} 첨부파일 아주 긴 이름입니다.hwp</a></td><td>2026.12.${String(28 - at).padStart(2, "0")}</td></tr>`).join("")}</table>${extra}`);
const TITLES = ["2027-1학기 교내장학금 신청 안내", "교내 근로장학생 모집", "국가장학금 1차 신청", "○○장학재단 장학생 선발", "성적우수장학금 안내", "봉사장학금 신청 안내"];

test("게시판: 제목, 날짜, 주소를 읽고 붙임 파일은 제목으로 보지 않는다", () => {
  const rows = rowsOf(boardHtml(TITLES), "https://a.ac.kr/list.do");
  assert.equal(rows.length, 6);
  assert.deepEqual(rows[0], { title: TITLES[0], date: "2026-12-28", url: "https://a.ac.kr/view.do?no=0" });
});

test("게시판: 링크 없이 줄을 눌러 여는 표도 제목과 날짜는 읽는다", () => {
  const html = page(`<table><thead><tr><td>번호</td><td class="tit">제목</td><td>작성일</td></tr></thead><tbody><tr><td>1</td><td>가족장학금 신청안내</td><td>2026-12-07</td></tr></tbody></table>`);
  assert.deepEqual(rowsOf(html, "https://a.ac.kr/"), [{ title: "가족장학금 신청안내", date: "2026-12-07", url: null }]);
});

test("게시판: 연혁이나 일정표를 살아 있는 게시판으로 보지 않는다", () => {
  const history = page(`<ul>${["2011. 12. 30", "2012. 07. 20", "2013. 01. 02", "2014. 03. 04", "2015. 05. 06"].map((date, at) => `<li><a href="/h${at}">${date} 개정내용</a></li>`).join("")}</ul>`);
  assert.equal(isLiveBoard(rowsOf(history, "https://a.ac.kr/"), TODAY), false);
  const old = TITLES.map((title) => ({ title, date: "2019-03-02", url: null }));
  assert.equal(isLiveBoard(old, TODAY), false);
});

test("다음 쪽: 그냥 링크, 숨은 칸, 함수 안의 이름", () => {
  const url = "https://a.ac.kr/list.do?menu=3";
  assert.equal(pageUrl(page(`<a href="?menu=3&amp;page=2">2</a>`), url, 2), "https://a.ac.kr/list.do?menu=3&page=2");
  assert.equal(pageUrl(page(`<form method="post"><input type="hidden" name="page"></form><form action="/bbs/artclList.do"><input type="hidden" name="page" value="1"><input type="hidden" name="k" value="v"></form><a href="javascript:page_link('2')">2</a>`), url, 2), "https://a.ac.kr/bbs/artclList.do?page=2&k=v");
  assert.equal(pageUrl(page(`<a href="javascript:;" onclick="go(2)">2</a><script>function params(n){ return '?pageIndex=' + n; }</script>`), url, 2), "https://a.ac.kr/list.do?menu=3&pageIndex=2");
  assert.equal(pageUrl(page("<p>끝</p>"), url, 2), null);
});

test("다음 쪽: 번호가 열 개씩만 보여도 지금 주소에서 이어 간다", () => {
  const none = page("<a href='?page=12'>다음</a>");
  assert.equal(pageUrl(none, "https://a.ac.kr/l?menu=3&pageIndex=10", 11), "https://a.ac.kr/l?menu=3&pageIndex=11");
  assert.equal(pageUrl(none, "https://a.ac.kr/l?article.offset=90&articleLimit=10", 11), "https://a.ac.kr/l?article.offset=100&articleLimit=10");
  assert.equal(pageUrl(none, "https://a.ac.kr/notice/page/10?term=a", 11), "https://a.ac.kr/notice/page/11?term=a");
});

test("낱말로 찾기: 제목 칸을 고르고, 사이트 전체 검색은 쓰지 않는다", () => {
  const html = page(`<form action="/kr/etc/search.do"><input type="text" name="qt"></form>
    <form action="/list.do"><input type="hidden" name="bbsNo" value="8"><select name="searchCnd"><option value="all">전체</option><option value="SJ">제목</option></select><input type="text" name="searchKrwd"></form>`);
  assert.deepEqual(searchUrls(html, "https://a.ac.kr/list.do", "장학"), ["https://a.ac.kr/list.do?bbsNo=8&searchCnd=SJ&searchKrwd=%EC%9E%A5%ED%95%99"]);
});

test("공지 글의 주소에서 게시판 주소를 알아낸다", () => {
  assert.equal(listUrlOf("https://a.ac.kr/bbs/kor/71/100912/artclView.do"), "https://a.ac.kr/bbs/kor/71/artclList.do");
  assert.equal(listUrlOf("https://a.ac.kr/www/selectBbsNttView.do?key=815&bbsNo=8&nttNo=172445"), "https://a.ac.kr/www/selectBbsNttList.do?key=815&bbsNo=8");
  assert.equal(listUrlOf("https://a.ac.kr/main/notice.do?mode=view&articleNo=42166"), "https://a.ac.kr/main/notice.do");
  assert.equal(listUrlOf("https://a.ac.kr/main/intro.do"), null);
});

test("첫 화면의 공지 글과 더보기에서 게시판을 짐작한다", () => {
  const hints = boardHints(
    [
      { text: "2027학년도 1학기 등록금 납부 안내", url: "https://a.ac.kr/notice.do?mode=view&articleNo=1" },
      { text: "교내장학금 신청 안내입니다", url: "https://a.ac.kr/notice.do?mode=view&articleNo=2" },
      { text: "더보기", url: "https://a.ac.kr/board/news.do" },
      { text: "다른 사이트 공지 신청 안내", url: "https://b.ac.kr/notice.do?mode=view&articleNo=2" },
    ],
    "a.ac.kr",
  );
  assert.deepEqual(hints.map((hint) => hint.url), ["https://a.ac.kr/notice.do", "https://a.ac.kr/board/news.do"]);
});

test("장학 게시판이 따로 없으면 섞인 게시판에서 낱말로 찾는다", async () => {
  const mixed = boardHtml(["수강신청 안내문", "도서관 휴관 안내", "예비군 훈련 안내", "교내장학금 신청 안내", "기숙사 모집 안내"], `<form action="/list.do"><input type="text" name="searchKrwd"></form>`);
  const { net } = netOf({ "https://a.ac.kr/list.do": mixed, "https://a.ac.kr/list.do?searchKrwd=%EC%9E%A5%ED%95%99": boardHtml(TITLES) });
  const boards = await findBoards({ net, browser: null, today: TODAY, drawnHosts: new Set() }, [{ text: "공지사항", url: "https://a.ac.kr/list.do", site: "" }]);
  assert.deepEqual(boards.map(({ role, by }) => `${role} ${by}`), ["notice mixed", "scholarship search"]);
});

test("게시판 이름: 장학 공지가 먼저고, 채용 공지는 보지 않는다", () => {
  const link = (text: string, site = "") => ({ text, site, url: `https://a.ac.kr/${encodeURIComponent(text)}` });
  assert.deepEqual(boardCandidates([link("채용공지"), link("공지사항"), link("학사공지"), link("장학공지"), link("공지사항", "취업")]).map((one) => one.text), ["장학공지", "학사공지", "공지사항"]);
});

test("넘어간 주소에 쪽 번호가 없어도 부른 주소에서 이어 간다", async () => {
  const rows = (month: string): string => page(`<table>${TITLES.map((title, at) => `<tr><td><a href="/v?n=${month}${at}">${title} ${month}</a></td><td>2026-${month}-0${at + 1}</td></tr>`).join("")}</table>`);
  const { net } = netOf({
    "https://a.ac.kr/l?page=1": { status: 302, headers: { location: "/s?enc=AAA" } },
    "https://a.ac.kr/s?enc=AAA": rows("12"),
    "https://a.ac.kr/l?page=2": { status: 302, headers: { location: "/s?enc=BBB" } },
    "https://a.ac.kr/s?enc=BBB": rows("11"),
  });
  assert.equal((await walkBoard(net, null, "https://a.ac.kr/l?page=1", { since: "2026-01-01", most: 2, today: TODAY })).rows.length, 12);
});

test("뒤로 넘기다가 충분히 옛 글이 나오면 멈춘다", async () => {
  const list = (year: number, next: number | null): string => page(`<table>${TITLES.map((title, at) => `<tr><td><a href="/v?n=${year}${at}">${title} ${year}</a></td><td>${year}-03-0${at + 1}</td></tr>`).join("")}</table>${next ? `<a href="/l?page=${next}">${next}</a>` : ""}`);
  const { net, asked } = netOf({ "https://a.ac.kr/l": list(2026, 2).replace("2026-03-01", "2026-12-30"), "https://a.ac.kr/l?page=2": list(2025, 3), "https://a.ac.kr/l?page=3": list(2024, null) });
  const walk = await walkBoard(net, null, "https://a.ac.kr/l", { since: "2026-01-01", most: 9, today: TODAY });
  assert.equal(walk.stopped, "충분히 옛 글");
  assert.ok(!asked.includes("https://a.ac.kr/l?page=3"));
  assert.equal(walk.rows.length, 12);
});

test("교내장학금 신청 글과 신청 기간", () => {
  assert.equal(maybeInnerScholarship("2027-1학기 교내장학금 신청 안내"), true);
  assert.equal(maybeInnerScholarship("부산진구장학회 장학생 선발 안내"), false);
  assert.equal(maybeInnerScholarship("성적우수장학금 선발 결과"), false);
  assert.match(periodText(["대상: 재학생", "신청기간 : 2027. 1. 5.(화) ~ 1. 20.(수)"]) ?? "", /1\. 20\./);
  assert.equal(periodText(["신청기간: 추후 공지"]), null);
  assert.match(periodText(["붙임 파일을 보세요"], "2026학년도 2학기 교내장학금 신청 안내(7.23. ~ 7.29. 18:00)") ?? "", /7\.23\. ~ 7\.29/);
  assert.match(periodText([], "2027학년도 1학기 가족장학금(학비감면)신청안내(~'27.1.15까지)") ?? "", /'27\.1\.15/);
  assert.equal(periodText([], "2027학년도 1학기 교내장학금 신청 안내"), null);
  assert.equal(maybeInnerScholarship("2026년도 2학기 희망사다리 Ⅰ유형 신규장학생 신청 안내"), false);
  assert.equal(maybeInnerScholarship("2026-2 점프업 장학금 안내 (성적경고생 성적향상장학금)"), true);
  assert.equal(maybeInnerScholarship("2026학년도 2학기 중앙나래 장학금 지급 안내"), false);
});

test("신청 기간: 말만 나온 줄이나 참고 줄이 아니라 진짜 기간을 고른다", () => {
  const lines = ["1차 신청기간에 복학한 학생도 대상입니다.", "신청기간 이후 복학한 학생은 4월 말 공지를 보세요. 5. 1. 뒤", "※ 참고: 2차 신청 기간은 2027.05.03 이후", "1. 화도장학금 (1차) 신청기간 : 2027.01.06.(수 ) 09:00 – 02.02.(화 ) 23:59", "2. 신청방법 : 온라인"];
  assert.match(periodText(lines) ?? "", /^신청기간 : 2027\.01\.06/);
});

test("제목 뒤의 첨부, 새글 표시를 뗀다", () => {
  const rows = rowsOf(boardHtml(["교내장학금 신청 안내 Attachment", "봉사장학금 신청 안내 신규게시글 Attachment", ...TITLES.slice(0, 4)]), "https://a.ac.kr/list.do");
  assert.deepEqual(rows.slice(0, 2).map((row) => row.title), ["교내장학금 신청 안내", "봉사장학금 신청 안내"]);
});

test("링크만 늘어선 메뉴는 빼고, 본문 속 링크 몇 개는 둔다", () => {
  const links = ["소개", "이용시간", "대출", "예약", "좌석", "신청서"].map((text) => ({ text, url: `https://lib/${text}` }));
  assert.deepEqual(withoutMenus(["소개", "이용시간", "대출", "예약", "좌석", "대출은 5권까지 14일", "신청서", "문의 02-1"], links), ["대출은 5권까지 14일", "신청서", "문의 02-1"]);
});

test("교환학생 칸은 교환학생의 이야기인지 따로 묻는다", async () => {
  let scope = "";
  const ask = (_state: string, questions: Readonly<Record<string, { instructions: string }>>) => {
    scope = questions["scope"]?.instructions ?? "";
    return Promise.resolve({ q0: { noul: 0.9 }, scope: { noul: 0.8 } });
  };
  const lines = ["교환학생은 2학기 넘게 다니고 평점 3.0 이상이어야 지원할 수 있다. 어학 성적은 대학마다 다르니 공지를 본다."];
  assert.equal(await judge(ask, infoItem("exchange"), { title: "교환학생", lines }), 0.8);
  assert.match(scope, /외국 대학으로 나가는/);
  await judge(ask, infoItem("leave"), { title: "휴학", lines });
  assert.match(scope, /일반 학부 재학생 누구에게나/);
});

// ── 규정집 ──────────────────────────────────────────────────

test("규정 목록: 묶음은 빼고, 필요한 규정만 고르고, 가장 늦은 개정일을 읽는다", () => {
  const tree = `<script>var zNodes = [{"id":1,"hseq":0,"name":"제1편 [기본]"},{"id":12,"hseq":340,"name":"학칙"},{"id":13,"hseq":341,"name":"대학원 학칙"},{"id":14,"hseq":350,"name":"장학금 지급 규정"},{"id":15,"hseq":351,"name":"교직원 \\"복무\\" 규정"}]; location.href = '/main.do';</script>`;
  const all = regulationsOf(tree);
  assert.deepEqual(all.map((rule) => rule.name), ["학칙", "대학원 학칙", "장학금 지급 규정", '교직원 "복무" 규정']);
  assert.deepEqual(wantedRegulations(all).map((rule) => `${rule.id} ${rule.history}`), ["12 340", "14 350"]);
  assert.equal(revisedOn(["제정 1999. 3. 1.", "개정 2025. 2. 28.", "(2024. 9. 1. 개정)"]), "2025-02-28");
});

test("국가법령정보센터: 이름이 비슷한 다른 학교를 고르지 않는다", () => {
  const row = (name: string, id: string): string => `<li><a onclick="lsViewSchlPubRul('${id}')">${name} 학칙 [시행 2026. 11. 13.]</a></li>`;
  const html = row("충북보건과학대학교", "2200000000001") + row("충북대학교", "2200000161887");
  assert.deepEqual(lawRulesOf(html, "충북대학교").map((rule) => `${rule.id} ${rule.startsOn}`), ["2200000161887 2026-11-13"]);
});

// ── 고르기와 재기 ───────────────────────────────────────────

test("기준표는 DB에 넣을 것과 같다", () => {
  const sql = readFileSync(new URL("../../../docs/school-data-items.sql", import.meta.url), "utf8");
  const rows = [...sql.matchAll(/^\s*\('([a-z_]+)', '([^']+)', '([^']+)', (\d+), '(\[.*?\])', array\[(.*?)\]/gm)];
  assert.equal(rows.length, 52);
  assert.deepEqual(
    rows.map((row) => ({ id: row[1], area: row[2], name: row[3], questions: JSON.parse(row[5] ?? "[]") as string[], words: (row[6] ?? "").split(",").map((word) => word.trim().replace(/^'|'$/g, "")) })),
    INFO_ITEMS.map(({ id, area, name, questions, words }) => ({ id, area, name, questions: [...questions], words: [...words] })),
  );
});

test("메뉴 이름이 뚜렷하면 코드가 고르고, 아니면 AI에게 묻는다", async () => {
  const menu = ["학사안내", "휴학/복학", "도서관 이용안내", "재수강"].map((text) => ({ text, site: "", url: `https://a.ac.kr/${encodeURIComponent(text)}` }));
  const leave = pickByName(infoItem("leave"), menu);
  assert.equal(leave[0]?.text, "휴학/복학");
  let asked = 0;
  const askMore = () => {
    asked += 1;
    return Promise.resolve([{ text: "생활", url: "https://a.ac.kr/life", p: 0.9 }]);
  };
  assert.equal((await pickTogether(leave, askMore))[0]?.text, "휴학/복학");
  assert.equal(asked, 0);
  assert.equal((await pickTogether(pickByName(infoItem("parking"), menu), askMore))[0]?.text, "생활");
  assert.equal(asked, 1);
  assert.ok(menuScore(infoItem("lib_hours"), { text: "이용시간", site: "도서관" }) > menuScore(infoItem("lib_hours"), { text: "이용시간", site: "취업" }));
});

test("코드의 증거: 낱말이 가까이 모여 있어야 하고, 다른 이야기는 거른다", () => {
  const verdict = (id: string, lines: string[], title = ""): boolean => codeVerdict(infoItem(id), lines, title) >= 0.6;
  assert.equal(verdict("warning", ["학사경고", "매 학기 평점평균이 1.5 미만인 학생은 학사경고를 받는다."], "학사경고"), true);
  assert.equal(verdict("warning", ["학사경고 제도를 둔다.", ...Array.from({ length: 12 }, () => "다른 줄"), "평점 1.5 미만"], "학사경고"), false);
  assert.equal(verdict("hours", ["1교시 | 09:00 ~ 09:50"], "수업안내"), true);
  assert.equal(verdict("hours", ["2027학년도 수능 시험일 1교시 수업 단축 10:00"], "수업안내"), false);
  assert.equal(verdict("lib_loan", ["학부생 | 대출 10권 | 14일"], "대출/반납"), true);
  assert.equal(verdict("lib_loan", ["12월 7일(월)부터 재학생 대출이 3권 늘어납니다."], "대출/반납"), false);
  assert.equal(verdict("season", ["계절학기 수강료는 교류대학에 낸다. 학점교류 학생은 1학점당 10만원"], "계절학기"), false);
  assert.equal(verdict("register", ["수강신청은 학기마다 18학점까지 할 수 있다."], "교환학생 규정"), false);
  assert.equal(proofIn(infoItem("depts"), ["경영학과", "영어영문학과"], "").found, false);
  // 메뉴 이름만 늘어선 쪽, 학과 하나의 쪽, 제목이 상관없는 쪽은 찬 것으로 세지 않는다
  assert.equal(verdict("dorm_apply", ["입사신청", "관생선발", "신청방법", "선발기준"], "입사신청"), false);
  assert.equal(verdict("certify", ["졸업논문은 11월 16일까지 제출하고 심사를 통과해야 한다."], "사회복지학부"), false);
  assert.equal(verdict("graduate", ["졸업하려면 130학점 이상을 취득해야 한다. 전공과 교양을 나눠 듣는다."], "전학 / 전과"), false);
  assert.equal(codeVerdict(infoItem("graduate"), ["졸업하려면 130학점 이상을 취득해야 한다. 전공과 교양을 나눠 듣는다."], "시험대학교 학칙", "rule"), 0.65);
  // 학칙에는 올해 개강일이 없다
  assert.equal(codeVerdict(infoItem("calendar"), ["수강신청은 학기 개시 전에 한다. <개정 2026. 3. 1.>", "이 학칙은 2026. 9. 1.부터 시행한다."], "시험대학교 학칙", "rule"), 0);
});

test("국가장학금을 먼저 신청하라는 교내장학금 글을 학교 밖 장학금으로 보지 않는다", () => {
  assert.equal(ownByCode("1학기 화도장학금 신청 안내", ["국가장학금 신청자를 대상으로 합니다.", "한국장학재단 소득구간이 있어야 합니다.", "국가장학금을 꼭 신청하세요."]), true);
  assert.equal(ownByCode("우양 장학생 모집", ["재단법인 우양은", "우양장학재단 홈페이지에서 신청"]), false);
});

test("쪽마다 걸린 배너의 기간을 공지의 기간으로 읽지 않는다", () => {
  const banner = "국가장학금 신청기간: 2026.11.24 화 9:00~2027.1.7 목 18:00";
  const pages = [1, 2, 3, 4, 5].map((at) => [banner, `공지 ${at}`, at === 1 ? "신청기간: 2026.12.1.(화) ~ 12.9.(수)" : "자세한 것은 붙임을 보세요"]);
  const common = commonLines(pages);
  assert.match(periodText(pages[0]!.filter((line) => !common.has(line))) ?? "", /12\.9\./);
  assert.equal(periodText(pages[1]!.filter((line) => !common.has(line))), null);
});

test("대학원, 유학생, 채용 글과 갈래 이름만 장학인 글은 교내장학금으로 보지 않는다", () => {
  for (const title of ["[대학원]2026학년도 2학기 대학원 교내장학금 신청 안내", "[국제학생] 2026학년도 2학기 외국인 유학생 성적 장학금 신청", "스포츠센터 자체근로장학생 채용 공고 안내", "[장학] 인천공항 대학생 교육봉사자 모집", "동계방학기간 근로장학금 주당근로시간 적용기준일 안내"]) assert.equal(maybeInnerScholarship(title), false, title);
  for (const title of ["[교내장학금] 2026학년도 2학기 대회입상 장학금 신청 안내", "[등록/장학] 2027학년도 1학기 화도 및 동해장학금 1차 신청 안내"]) assert.equal(maybeInnerScholarship(title), true, title);
});

test("AI를 못 부를 때는 교내장학금에 흔한 이름으로 고른다", async () => {
  const rows = ["성적우수장학금 신청 안내", "봉사장학금 신청", "2027학년도 1학기 화도장학금 1차 신청 안내", "익산사랑 장학생 선발", "세종시 인재장학금 신청"].map((title) => ({ title, date: "2026-12-01", url: null }));
  assert.deepEqual((await innerScholarships(() => Promise.resolve(null), rows)).map((row) => row.title), ["성적우수장학금 신청 안내", "봉사장학금 신청", "2027학년도 1학기 화도장학금 1차 신청 안내"]);
});

test("AI는 켜지 않으면 부르지 않고, 이번 몫이나 하루 한도를 넘게 되면 보내기 전에 멈춘다", async () => {
  const real = globalThis.fetch;
  const folder = mkdtempSync(join(tmpdir(), "decision-"));
  let calls = 0;
  let status = 200;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    assert.equal(String(url), "https://generativelanguage.googleapis.com/v1beta/decisions");
    assert.deepEqual(Object.keys(JSON.parse(String(init?.body))), ["model", "input", "questions"]);
    if (status !== 200) return new Response(null, { status });
    return Response.json({ answers: { q: { type: "noul", noul: 1 } }, usage: { total_input_tokens: 30 } });
  }) as typeof fetch;
  try {
    const q = { q: { type: "noul" as const, instructions: "?" } };
    const size = guessDecisionTokens({ model: "", state: "글", questions: q });
    const ask = async (key: string | null, max: number, meter: DecisionMeter, times: number) => {
      calls = 0;
      const ai = createDecision(key, max, { meter, restMs: 0 });
      // 한꺼번에 불러도 넘지 않아야 한다
      await Promise.all(Array.from({ length: times }, () => ai.ask("글", q)));
      return ai.stats;
    };
    const wide = createFileMeter(1_000_000, join(folder, "wide"));
    assert.equal((await ask(null, 0, wide, 3)).calls, 0);
    const mine = await ask("k", 120 + size, wide, 9);
    assert.ok(mine.tokens <= 120 + size && mine.calls >= 1 && mine.calls < 9, JSON.stringify(mine));
    assert.match(mine.off ?? "", /이번에 쓰기로 한/);

    // 하루 한도는 프로그램을 다시 켜도 이어서 센다
    const day = join(folder, "day");
    const first = await ask("k", 1_000_000, createFileMeter(3 * size, day), 40);
    assert.match(first.off ?? "", /하루 한도/);
    assert.ok(createFileMeter(3 * size, day).used() <= 3 * size);
    for (let at = 0; at < 20; at += 1) await ask("k", 1_000_000, createFileMeter(3 * size, day), 5);
    assert.ok(createFileMeter(3 * size, day).used() <= 3 * size);
    assert.equal((await ask("k", 1_000_000, createFileMeter(3 * size, day), 5)).calls, 0);
    // 셀 수 없으면 보내지 않는다
    writeFileSync(join(day, readdirSync(day)[0] ?? ""), "깨짐");
    assert.equal((await ask("k", 1_000_000, createFileMeter(3 * size, day), 2)).calls, 0);

    // 거절이 이어지면 나머지 질문은 보내지 않는다. 거절당한 것은 쓴 것으로 세지 않는다
    status = 429;
    const busy = createFileMeter(1_000_000, join(folder, "busy"));
    const refused = await ask("k", 1_000_000, busy, 20);
    assert.ok(refused.calls <= 8, String(refused.calls));
    assert.deepEqual([refused.tokens, busy.used()], [0, 0]);
  } finally {
    globalThis.fetch = real;
    rmSync(folder, { recursive: true, force: true });
  }
});

test("AI가 답하지 않으면 비었다고 하지 않고 모른다고 한다", async () => {
  const lines = ["재수강은 C+ 이하 과목만 할 수 있다. 재수강 취득 상한은 A0이다. 자세한 것은 학사팀에 묻는다."];
  assert.equal(await judge(() => Promise.resolve(null), infoItem("retake"), { title: "재수강", lines }), null);
});

test("긴 글에서는 낱말이 몰린 곳을 잘라 묻는다", () => {
  const lines = [...Array.from({ length: 200 }, () => "다른 이야기를 길게 적은 줄입니다. 아주 길게 적습니다."), "재수강은 C+ 이하 과목만 할 수 있다.", "재수강 취득 상한은 A0이다."];
  const parts = excerptsOf(infoItem("retake"), lines);
  assert.ok(parts.some((part) => part.includes("C+ 이하")));
  assert.ok(parts.every((part) => part.length <= 2000));
});

test("답이 있어도 모두에게 해당하지 않으면 찬 것으로 보지 않는다", async () => {
  const body = { url: "u", title: "교환학생 규정", lines: ["교환학생은 수강신청을 국제교류팀에 한다. 최대 18학점까지 신청한다. 자세한 것은 안내를 본다."] };
  const p = await judge(() => Promise.resolve({ q0: { noul: 0.9 }, q1: { noul: 0.8 }, scope: { noul: 0.1 } }), infoItem("register"), body);
  assert.equal(p, 0.1);
  assert.deepEqual(likelyBodies(infoItem("retake"), [body], 3), []);
});

test("읽은 쪽 안의 새 메뉴가 앞에 오고, 공지 제목에서 명단은 뺀다", () => {
  const isOwn = (url: string): boolean => url.includes("a.ac.kr");
  const read = pageFrom(page(`<a href="/new">휴학 세부안내</a><a href="/old">학사안내</a><a href="https://b.com/x">바깥 안내</a><a href="/f.pdf">양식</a>`), "https://a.ac.kr/p", "https://a.ac.kr/p", "fetch", "");
  const menu = [{ text: "학사안내", url: "https://a.ac.kr/old", site: "" }, { text: "휴학", url: "https://a.ac.kr/p", site: "" }];
  assert.deepEqual(insideLinks([read], menu, isOwn).map((link) => `${link.text} ${link.from} ${link.fresh}`), ["휴학 세부안내 휴학 true", "학사안내 휴학 false"]);
  const titles = noticeTitles([{ text: "2027학년도 전과 신청 안내", url: "https://a.ac.kr/n1" }, { text: "전과 합격자 명단 안내", url: "https://a.ac.kr/n2" }], new Set(), isOwn);
  assert.deepEqual(titles.map((link) => link.url), ["https://a.ac.kr/n1"]);
  assert.deepEqual(worthReading([[{ text: "", url: "a", p: 0.03 }, { text: "", url: "b", p: 0.02 }]], 2, 0.08), ["a"]);
});

test("메뉴: 날짜가 든 글과 다른 학교 주소를 뺀다", () => {
  const link = (text: string, url: string) => ({ text, url, site: "" });
  const menu = menuFrom([link("· 휴학안내 바로가기", "https://a.ac.kr/1"), link("Medical Services", "https://a.ac.kr/en"), link("2027학년도 모집", "https://a.ac.kr/2"), link("휴학", "https://a.ac.kr/1"), link("교육부", "https://moe.go.kr")], (url) => url.includes("a.ac.kr"));
  assert.deepEqual(menu, [{ text: "휴학안내", url: "https://a.ac.kr/1", site: "" }]);
});

test("지도: 첫 화면이 문처럼 생겼으면 한 단계 들어가 메뉴를 모으고, 막은 안쪽 사이트는 막았다고 적는다", async () => {
  const menu = Array.from({ length: 70 }, (_one, at) => `<a href="/kor/${at}.do">안내 메뉴 ${"가나다라마바사"[at % 7]}${at}</a>`).join("");
  const { net } = netOf({
    "https://www.a.ac.kr/": page(`<a href="/kor/index.do">대표 홈페이지</a>`),
    "https://www.a.ac.kr/kor/index.do": page(`${menu}<a href="https://dorm.a.ac.kr/">기숙사</a><a href="https://lib.a.ac.kr/">도서관</a>`),
    "https://dorm.a.ac.kr/robots.txt": "User-agent: *\nDisallow: /",
    "https://lib.a.ac.kr/": page(Array.from({ length: 9 }, (_one, at) => `<a href="/${at}">이용 안내 ${"가나다라마바사아자"[at]}</a>`).join("")),
    "https://rule.a.ac.kr/lmxsrv/law/lawTree.do": `[{"id":1,"hseq":5,"name":"학칙"}]`,
  });
  const map = await makeMap({ name: "시험대학교", home: "https://www.a.ac.kr/" }, net, null, "2027-01-02T00:00:00.000Z");
  assert.ok(map.menu.length >= 70);
  assert.deepEqual(map.sites.map((site) => `${site.label} ${site.access}`), ["대표 open", "기숙사 blocked", "도서관 open"]);
  assert.equal(map.lmx, "https://rule.a.ac.kr");
});

test("지도: 빈 껍데기만 오는 사이트는 안쪽 쪽까지 브라우저로 그려 메뉴를 모은다", async () => {
  // 어느 주소를 열어도 같은 메뉴 세 개만 온다
  const shell = page(Array.from({ length: 3 }, (_one, at) => `<a class="b" menu-id="${at}">학사안내 ${at}</a>`).join(""));
  const full = page(Array.from({ length: 90 }, (_one, at) => `<div class="b" menu-id="${at}">안내 메뉴 ${at}</div>`).join(""));
  const transport: Transport = ({ url }) => Promise.resolve({ status: url.endsWith("robots.txt") || url.includes("lmxsrv") ? 404 : 200, headers: new Headers({ "content-type": "text/html" }), body: new TextEncoder().encode(shell) });
  const browser = { get: (url: string) => Promise.resolve({ status: 200, url, html: url.includes("menu_id") ? full : shell, why: null }), walk: () => Promise.resolve(), follow: () => Promise.reject(new Error("안 씀")), close: () => Promise.resolve() };
  const map = await makeMap({ name: "시험대학교", home: "https://a.ac.kr/?m1=home" }, createNet(transport, 0), browser, "2027-01-02T00:00:00.000Z");
  assert.ok(map.menu.length >= 90);
  assert.equal(map.sites[0]?.reader, "browser");
});

test("학교 이름은 줄여 적어도 찾는다", () => {
  assert.equal(findSchool("광운대")?.name, "광운대학교");
  assert.equal(findSchool("숙명여대")?.name, "숙명여자대학교");
  assert.equal(findSchool("없는대학교"), null);
});
