import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  OFFICIAL_SOURCES,
  OFFICIAL_SOURCES_CHECKED_AT,
} from "../src/content/official-sources.ts";
import { SCREEN_ORDER, SCREENS } from "../src/content/screens.ts";

const appRoutesDir = resolve(dirname(fileURLToPath(import.meta.url)), "../src/app");

test("화면 경로마다 라우트 파일이 있다", () => {
  for (const key of SCREEN_ORDER) {
    const routeFile = join(appRoutesDir, `${SCREENS[key].path.slice(1)}.tsx`);
    assert.ok(existsSync(routeFile), `${key} 라우트 파일이 없습니다: ${routeFile}`);
  }
  assert.ok(existsSync(join(appRoutesDir, "index.tsx")));
  assert.ok(existsSync(join(appRoutesDir, "+not-found.tsx")));
  assert.ok(existsSync(join(appRoutesDir, "+html.tsx")));
  assert.equal(existsSync(join(appRoutesDir, "profile.tsx")), false, "프로필 화면은 내 정보로 합쳤습니다.");
});

test("모든 화면 라우트가 오류 경계를 내보낸다", () => {
  const files = ["_layout.tsx", "index.tsx", "+not-found.tsx", ...SCREEN_ORDER.map((key) => `${key}.tsx`)];
  for (const file of files) {
    const source = readFileSync(join(appRoutesDir, file), "utf8");
    assert.match(
      source,
      /export \{ AppErrorBoundary as ErrorBoundary \}/,
      `${file}에 오류 경계 export가 없습니다.`,
    );
  }
});

test("화면 키·경로·단계가 서로 맞는다", () => {
  assert.deepEqual(SCREEN_ORDER, ["info", "recommend", "prepare", "vault", "calendar", "login"]);
  assert.deepEqual(Object.keys(SCREENS).sort(), [...SCREEN_ORDER].sort());

  const paths = SCREEN_ORDER.map((key) => SCREENS[key].path);
  assert.equal(new Set(paths).size, SCREEN_ORDER.length);

  // 1·2·3 단계는 내 정보 → 장학금 추천 → 신청 준비함 순서다.
  assert.deepEqual(
    SCREEN_ORDER.filter((key) => SCREENS[key].step !== null).map((key) => [key, SCREENS[key].step]),
    [["info", 1], ["recommend", 2], ["prepare", 3]],
  );

  for (const key of SCREEN_ORDER) {
    const screen = SCREENS[key];
    assert.equal(screen.key, key);
    assert.equal(screen.path, `/${key}`);
    assert.ok(screen.navLabel.trim().length > 0);
    assert.ok(screen.title.trim().length > 0);
    assert.ok(screen.lead.trim().length > 0);
    assert.ok(screen.description.trim().length > 0);
    assert.ok(screen.description.length <= 120, `${key} 설명이 너무 깁니다.`);
  }
});

test("공식 사이트 링크 8개가 서로 겹치지 않는다", () => {
  assert.equal(OFFICIAL_SOURCES.length, 8);
  assert.equal(new Set(OFFICIAL_SOURCES.map((source) => source.id)).size, 8);
  assert.equal(new Set(OFFICIAL_SOURCES.map((source) => source.url)).size, 8);
});

test("공식 사이트 링크는 https 주소와 알맞은 분류를 쓴다", () => {
  const labels = { school: "학교", national: "국가", tax: "세금" };

  for (const source of OFFICIAL_SOURCES) {
    assert.match(source.url, /^https:\/\/[^\s]+$/, source.id);
    assert.equal(source.groupLabel, labels[source.group], source.id);
    assert.ok(source.title.trim().length > 0, source.id);
    assert.ok(source.detail.trim().length > 0, source.id);
    assert.equal(source.url, source.url.trim(), source.id);
  }
});

test("공식 사이트 확인일은 YYYY-MM-DD 형식이다", () => {
  assert.match(OFFICIAL_SOURCES_CHECKED_AT, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(!Number.isNaN(Date.parse(`${OFFICIAL_SOURCES_CHECKED_AT}T00:00:00+09:00`)));
});
