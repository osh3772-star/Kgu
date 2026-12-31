import assert from "node:assert/strict";
import { test } from "node:test";

import "./setup.mts";

const { allowedPath, targetOf } = await import("../src/lib/web-routes.ts");

test("웹의 주소는 앱의 자리로 간다", () => {
  const cases: readonly (readonly [string, string, Record<string, string>?])[] = [
    ["/", "/"],
    ["/my", "/"],
    ["/my?welcome=1", "/"],
    ["/my#plan", "/me", { screen: "my", tab: "plan" }],
    ["#credits", "/me", { screen: "my", tab: "credits" }],
    ["#money", "/me", { screen: "info", tab: "family", field: "bracket" }],
    ["#days", "/calendar"],
    ["/info?tab=grades&field=gpa", "/me", { screen: "info", tab: "grades", field: "gpa" }],
    ["/jobs", "/me", { screen: "jobs" }],
    ["/me?screen=more", "/me", { screen: "more" }],
    ["/calendar#alerts", "/alerts"],
    ["/calendar", "/calendar"],
    ["/recommend?open=mj1", "/scholarship/[id]", { id: "mj1" }],
    ["/recommend", "/scholarships"],
    ["/prepare", "/files"],
    ["/vault", "/files"],
    ["/login?next=/jobs", "/login"],
    ["https://kgu-calendar.pages.dev/timetable", "/me", { screen: "timetable" }],
  ];
  for (const [href, path, params = {}] of cases) assert.deepEqual(targetOf(href), { path, params }, href);
});

test("앱에 없는 화면과 바깥 주소는 그대로 연다", () => {
  assert.deepEqual(targetOf("/making"), { url: "https://kgu-calendar.pages.dev/making" });
  for (const url of ["https://www.kosaf.go.kr/ko/main.do", "mailto:help@example.com", "tel:0312490000"]) assert.deepEqual(targetOf(url), { url });
  // 이름만 비슷한 사이트를 우리 것으로 보면 안 된다
  assert.deepEqual(targetOf("https://kgu-calendar.pages.dev.example.com/info"), { url: "https://kgu-calendar.pages.dev.example.com/info" });
});

test("웹 화면은 정해 둔 우리 API만 부를 수 있다", () => {
  assert.equal(allowedPath("GET", "/api/jobs?page=2"), "/api/jobs");
  assert.equal(allowedPath("POST", "/api/timetable/read"), "/api/timetable/read");
  for (const [method, path] of [["POST", "/api/jobs"], ["DELETE", "/api/me"], ["GET", "/api/me"], ["GET", "/api/admin/drafts"], ["GET", "/api/jobs/../me"], ["GET", "//evil.example/api/jobs"], ["GET", "toString"]] as const) {
    assert.equal(allowedPath(method, path), null, `${method} ${path}`);
  }
});
