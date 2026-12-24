import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { checkNotice } from "@kgu/shared/notice-assist";

import { DEMO_EXPLAIN_AI } from "../src/content/demo-explain-ai.ts";
import { demoNotice } from "../src/content/demo-notice.ts";
import { AI_JOBS, BUILD_LOG, COMPARE, CORE_FEATURES, ETHICS, MEASURED } from "../src/content/making.ts";
import { DEMO_NOTE, HOW_EXAMPLE, TIME_AFTER, TIME_BEFORE, TIME_ROWS, USUAL_PLACES } from "../src/content/zip.ts";

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string) => readFileSync(join(here, "../../..", path), "utf8");

test("전후 시간은 줄마다 잰 값을 더한 것이고, 근거 문서와 같다", () => {
  assert.deepEqual([TIME_BEFORE, TIME_AFTER], [64, 13]);
  const notes = read("docs/making.md");
  for (const row of TIME_ROWS) {
    assert.ok(row.after < row.before, row.task);
    assert.ok(notes.includes(`| ${row.task} | ${row.before}분 | ${row.after}분 |`), row.task);
  }
});

test("첫 화면의 실제 예는 데모 학생이 보는 판정·AI 글과 같다", () => {
  const stored = DEMO_EXPLAIN_AI.find((item) => item.key === HOW_EXAMPLE.key);
  assert.ok(stored);
  const { request, explanation } = stored;
  assert.deepEqual([request.scholarship.name, request.fit, request.scholarship.sourceUrl], [HOW_EXAMPLE.name, HOW_EXAMPLE.fit, HOW_EXAMPLE.sourceUrl]);
  assert.ok(request.checks.some((check) => check.tone === "pass" && check.text === HOW_EXAMPLE.rule));
  assert.ok(request.gaps.some((gap) => gap.text.includes("교수 추천")));
  assert.ok(explanation.steps.includes(HOW_EXAMPLE.ai));
});

test("비교 표의 '8곳'은 첫 화면에 적은 곳의 수와 같다", () => {
  assert.ok(COMPARE.some((row) => row.before.includes(`${USUAL_PLACES.length}곳`)));
});

test("빌드로그는 12월 18일부터 하루도 빠지지 않고, 막힌 것마다 푼 방법이 있다", () => {
  assert.deepEqual(BUILD_LOG.map((row) => row.date), [18, 19, 20, 21, 22, 23, 24].map((day) => `12월 ${day}일`));
  for (const row of BUILD_LOG) {
    assert.ok([row.asked, row.made, row.stuck, row.fixed].every((text) => text.trim() !== ""), row.date);
  }
});

test("잰 값은 근거 문서에 같은 숫자로 적혀 있다", () => {
  const notes = read("docs/making.md") + read("docs/timetable.md");
  for (const number of ["84개", "28초, 31초, 92초", "122과목", "29건"]) {
    assert.ok(MEASURED.some((item) => `${item.result} ${item.what}`.includes(number)), number);
    assert.ok(notes.includes(number), number);
  }
});

test("핵심 기능은 세 개이고, AI마다 틀렸을 때 어떻게 하는지 적는다", () => {
  assert.equal(CORE_FEATURES.length, 3);
  assert.ok(AI_JOBS.every((row) => row.fail.trim() !== ""));
});

test("가상 데이터와 AI로 만든 그림을 밝힌다", () => {
  assert.match(DEMO_NOTE, /가상 데이터/);
  assert.ok(ETHICS.some((item) => item.text.includes("AI로 생성됨") && item.text.includes("그림")));
  for (const path of ["apps/app/src/components/zip/landing-view.tsx", "apps/app/src/components/site/site-frame.tsx"]) {
    assert.match(read(path), /그림은 AI로 생성됨/, path);
  }
});

test("첫 화면의 장학팀 칸은 가상 공지에서 실제로 빠진 것을 센다", () => {
  const items = checkNotice(demoNotice(new Set()));
  assert.equal(items.length, 10);
  assert.equal(items.filter((item) => item.state !== "ok").length, 5);
});
