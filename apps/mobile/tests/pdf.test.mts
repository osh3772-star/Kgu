import assert from "node:assert/strict";
import { test } from "node:test";

import "./setup.mts";
import type { Box } from "../src/lib/mask.ts";

const { PDFDocument, PDFName, PDFRawStream } = await import("pdf-lib");
const { pagesToPdf } = await import("../src/lib/pdf.ts");

/** 가장 작은 흰 JPEG(1x1). 조각이 몇 개 들어갔는지만 본다 */
const DOT = Uint8Array.from(
  Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=", "base64"),
);
const load = async () => import("pdf-lib");
const photo = (width: number, height: number) => ({ uri: `photo:${width}x${height}`, width, height });

async function make(pages: Parameters<typeof pagesToPdf>[0]) {
  const asked: Box[] = [];
  const bytes = await pagesToPdf(pages, async (_photo, piece) => (asked.push(piece), DOT), load);
  const pdf = await PDFDocument.load(bytes);
  const images = pdf.context.enumerateIndirectObjects().filter(([, item]) => item instanceof PDFRawStream && item.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"));
  return { asked, sizes: pdf.getPages().map((page) => [Math.round(page.getWidth()), Math.round(page.getHeight())]), images: images.length };
}

test("찍은 장마다 A4 한 쪽이고, 눕혀 찍은 장은 눕힌 쪽이다", async () => {
  const { sizes, images } = await make([{ photo: photo(1654, 2339), hidden: [] }, { photo: photo(2339, 1654), hidden: [] }]);
  assert.deepEqual(sizes, [[595, 842], [842, 595]]);
  assert.equal(images, 2);
});

test("가린 장은 가린 곳을 뺀 조각만 파일에 들어간다", async () => {
  const hidden = [{ x: 0.5, y: 0.25, w: 0.25, h: 0.05 }];
  const { asked, images } = await make([{ photo: photo(1000, 1400), hidden }]);
  // 위, 왼쪽, 오른쪽, 아래
  assert.deepEqual(asked, [{ x: 0, y: 0, w: 1000, h: 350 }, { x: 0, y: 350, w: 500, h: 70 }, { x: 750, y: 350, w: 250, h: 70 }, { x: 0, y: 420, w: 1000, h: 980 }]);
  assert.equal(images, 4);
});
