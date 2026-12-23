import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { colors, layout, touchTarget } from "../src/theme/tokens.ts";

function channel(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.03928
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const value = hex.replace("#", "");
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
}

function contrast(foreground: string, background: string): number {
  const light = Math.max(luminance(foreground), luminance(background));
  const dark = Math.min(luminance(foreground), luminance(background));
  return (light + 0.05) / (dark + 0.05);
}

const TEXT_PAIRS: ReadonlyArray<readonly [string, string, string]> = [
  ["ink", "paper", "제목·본문"],
  ["ink", "surface", "카드 제목"],
  ["ink", "surfaceMuted", "단계 제목"],
  ["ink", "primarySoft", "보조 버튼 hover"],
  ["inkSoft", "paper", "화면 설명"],
  ["inkSoft", "surface", "카드 본문"],
  ["inkSoft", "surfaceMuted", "링크 설명"],
  ["inkSoft", "primarySoft", "공식 링크 hover 설명"],
  ["muted", "paper", "보조 문구"],
  ["muted", "surface", "카드 보조 문구"],
  ["inverse", "primary", "건너뛰기 링크·브랜드 K"],
  ["inverse", "primaryPressed", "pressed 버튼"],
  ["inverse", "ink", "활성 내비"],
  ["accent", "ink", "활성 내비 단계 번호"],
  ["accentInk", "accentSoft", "빈 화면 배지"],
  ["primary", "primarySoft", "단계·공식 사이트 배지"],
  ["primary", "surface", "분류 배지"],
  ["primary", "surfaceMuted", "사이트 열기"],
];

function pickColor(name: string): string {
  const value = colors[name as keyof typeof colors];
  assert.ok(value, `colors에 ${name} 토큰이 없습니다.`);
  return value;
}

test("모든 텍스트 색 조합이 WCAG AA(4.5:1) 이상이다", () => {
  for (const [foreground, background, usage] of TEXT_PAIRS) {
    const ratio = contrast(pickColor(foreground), pickColor(background));
    assert.ok(
      ratio >= 4.5,
      `${usage}: ${foreground} on ${background} = ${ratio.toFixed(2)}:1`,
    );
  }
});

test("주요 본문 색은 WCAG AAA(7:1)를 넘는다", () => {
  assert.ok(contrast(colors.ink, colors.paper) >= 7);
  assert.ok(contrast(colors.ink, colors.surface) >= 7);
  assert.ok(contrast(colors.inkSoft, colors.surface) >= 7);
  assert.ok(contrast(colors.inkSoft, colors.surfaceMuted) >= 7);
});

test("터치 목표와 레이아웃 토큰이 기준을 지킨다", () => {
  assert.ok(touchTarget >= 44);
  assert.ok(layout.compactBreakpoint > 0);
  assert.ok(layout.maxWidth >= 880);
  assert.ok(layout.desktopPadding > layout.mobilePadding);
});

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...sourceFiles(fullPath));
    } else if (/\.tsx$|-css\.ts$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

test("화면 코드의 모든 글자 크기는 13px 이상이다", () => {
  const srcDir = join(import.meta.dirname, "../src");
  const tooSmall: string[] = [];
  for (const file of sourceFiles(srcDir)) {
    const text = readFileSync(file, "utf8");
    // tsx의 fontSize와 theme/*.ts 안의 CSS font-size를 모두 본다
    for (const match of text.matchAll(/(?:fontSize:\s*(\d+(?:\.\d+)?)|font-size:\s*(\d+(?:\.\d+)?)px)/g)) {
      const size = Number(match[1] ?? match[2]);
      if (size < 13) {
        tooSmall.push(`${file.slice(srcDir.length + 1)}: ${size}px`);
      }
    }
  }
  assert.deepEqual(tooSmall, [], `13px 미만 글자 크기: ${tooSmall.join(", ")}`);
});

test("화면에 쓰는 날짜는 \"D-7\"이 아니라 \"7일 남음\"처럼 적는다", () => {
  const srcDir = join(import.meta.dirname, "../src");
  const found: string[] = [];
  for (const file of sourceFiles(srcDir)) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, index) => {
        if (/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line)) return;
        if (/\bD-(?:\d|\$\{)/.test(line)) found.push(`${file.slice(srcDir.length + 1)}:${index + 1}`);
      });
  }
  assert.deepEqual(found, [], `D-숫자로 적은 곳: ${found.join(", ")}`);
});
