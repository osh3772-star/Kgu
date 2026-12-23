import assert from "node:assert/strict";
import { test } from "node:test";

import { cleanReferrer, trackPageView, type AnalyticsWindow } from "../src/lib/analytics.ts";

const ORIGIN = "https://kgu-calendar.pages.dev";

function fakePage(origin: string, referrer = "") {
  const scripts: { async: boolean; src: string }[] = [];
  const win: AnalyticsWindow & { location: { search: string; hash: string } } = {
    location: { origin, search: "?code=secret", hash: "#access_token=secret" },
  };
  const doc = {
    referrer,
    head: { appendChild: (node: never) => scripts.push(node) },
    createElement: () => ({ async: false, src: "" }),
  };
  const commands = () => (win.dataLayer ?? []).map((args) => Array.from(args as ArrayLike<unknown>));
  return { win, doc, scripts, commands };
}

test("배포 주소가 아니면 태그를 불러오지 않는다", () => {
  const page = fakePage("http://localhost:4173");
  trackPageView(page.win, page.doc, ORIGIN, "/calendar");
  assert.equal(page.scripts.length, 0);
  assert.equal(page.win.dataLayer, undefined);
});

test("태그는 한 번만 불러오고, 화면마다 조회를 보낸다", () => {
  const page = fakePage(ORIGIN);
  trackPageView(page.win, page.doc, ORIGIN, "/");
  trackPageView(page.win, page.doc, ORIGIN, "/calendar");

  assert.equal(page.scripts.length, 1);
  const views = page.commands().filter(([name, event]) => name === "event" && event === "page_view");
  assert.deepEqual(
    views.map(([, , params]) => params),
    [{ page_location: `${ORIGIN}/` }, { page_location: `${ORIGIN}/calendar` }],
  );
});

test("주소의 ? 와 # 뒤는 어디에도 실리지 않는다", () => {
  const page = fakePage(ORIGIN, "https://accounts.example.com/cb?code=secret");
  trackPageView(page.win, page.doc, ORIGIN, "/calendar");
  assert.ok(!JSON.stringify(page.commands()).includes("secret"));
});

test("유입 주소는 남의 사이트면 도메인만 남긴다", () => {
  assert.equal(cleanReferrer("https://search.example.com/q?w=a", ORIGIN), "https://search.example.com/");
  assert.equal(cleanReferrer(`${ORIGIN}/my?x=1#y`, ORIGIN), `${ORIGIN}/my`);
  assert.equal(cleanReferrer("", ORIGIN), "");
});
