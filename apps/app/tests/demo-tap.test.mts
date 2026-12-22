import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

import { DEMO_TAP_SCRIPT, demoTapStep, takeDemoTap } from "../src/lib/demo-tap.ts";

/** 인라인 스크립트가 쓰는 만큼만 흉내 낸 문서 */
function openPage() {
  const attributes = new Map<string, string>();
  const root = {
    hasAttribute: (name: string) => attributes.has(name),
    getAttribute: (name: string) => attributes.get(name) ?? null,
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
  };
  const listeners: ((event: { target: unknown }) => void)[] = [];
  const document = {
    documentElement: root,
    addEventListener: (type: string, listener: (event: { target: unknown }) => void, capture: boolean) => {
      assert.equal(type, "click");
      assert.equal(capture, true, "단추가 이벤트를 막아도 들리게 먼저 듣는다");
      listeners.push(listener);
    },
  };
  runInNewContext(DEMO_TAP_SCRIPT, { document });
  const click = (target: unknown) => listeners.forEach((listener) => listener({ target }));
  return {
    root,
    clickDemo: () => click({ closest: (selector: string) => (selector === "[data-demo-open]" ? {} : null) }),
    clickElsewhere: () => {
      click({ closest: () => null });
      click(null);
      click({});
    },
  };
}

test("화면이 붙기 전에 누른 데모 단추를 기억했다가 한 번만 넘겨준다", () => {
  const page = openPage();
  page.clickDemo();
  assert.equal(page.root.getAttribute("data-demo-tap"), "early");
  assert.equal(takeDemoTap(page.root), true);
  assert.equal(takeDemoTap(page.root), false, "넘겨받은 뒤에는 다시 열지 않는다");
});

test("다른 곳을 누르거나 아무것도 누르지 않으면 데모를 열지 않는다", () => {
  const page = openPage();
  page.clickElsewhere();
  assert.equal(page.root.getAttribute("data-demo-tap"), null);
  assert.equal(takeDemoTap(page.root), false);
});

test("화면이 붙은 뒤에는 스크립트가 클릭을 따로 적지 않는다", () => {
  const page = openPage();
  assert.equal(takeDemoTap(page.root), false);
  page.clickDemo();
  assert.equal(page.root.getAttribute("data-demo-tap"), "live");
  assert.equal(takeDemoTap(page.root), false, "첫 화면으로 돌아왔을 때 저절로 데모가 열리면 안 된다");
});

test("데모는 빈 브라우저에서만 불러오고, 넣어 둔 정보는 덮어쓰지 않는다", () => {
  const fresh = { ready: true, signedIn: false, hasUserData: false };
  assert.equal(demoTapStep(fresh), "load");
  assert.equal(demoTapStep({ ...fresh, hasUserData: true }), "open");
  assert.equal(demoTapStep({ ...fresh, signedIn: true }), "open");
  // 저장된 정보를 다 읽기 전에는 비어 보이므로 아무것도 정하지 않는다
  assert.equal(demoTapStep({ ...fresh, ready: false }), "wait");
  assert.equal(demoTapStep({ ...fresh, ready: false, hasUserData: true }), "wait");
});

test("CSP가 이 스크립트를 허용한다", () => {
  const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
  const hash = createHash("sha256").update(DEMO_TAP_SCRIPT, "utf8").digest("base64");
  assert.ok(headers.includes(`'sha256-${hash}'`), `public/_headers의 script-src에 'sha256-${hash}'가 있어야 합니다.`);
});
