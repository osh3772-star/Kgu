import { TIMETABLE_IMAGE_MAX } from "@kgu/shared";

import type { PreparedImage } from "./timetable-client.ts";
import { findTimetable, type Box, type FoundTimetable } from "./timetable-vision.ts";

/**
 * 고른 시간표 캡처를 이 브라우저 안에서 다듬어 AI에 보낼 그림 두 장으로 만든다.
 * - table: 시간표 표만 잘라 낸 그림. 옆에 찍힌 이름·메뉴는 빠지고, 다시 그리면서 사진 정보(EXIF·위치)도 없어진다.
 * - sheet: 수업 칸의 글자 부분만 크게 오려 번호를 붙인 그림. 작은 글씨를 한 번 더 읽는 데 쓴다.
 * 칸을 못 찾으면 whole만 만든다. 이때는 그림 전체가 나가므로 화면이 먼저 물어본다.
 */

/** 이미지 모델은 총 1300×1300px로 줄여 읽는다(DeepSeek Vision 문서). 더 크게 보내도 용량만 는다. */
const MODEL_PIXELS = 1300 * 1300;
const ANALYZE_SIDE = 1600;
const MAX_ZOOM = 2.5;
/** 한 시간이 이보다 낮으면 글씨가 6px 안팎이라 AI가 없는 강의명을 지어낸다(시험 결과, docs/timetable.md) */
export const MIN_HOUR_PX = 34;

function canvasOf(width: number, height: number): readonly [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("canvas");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return [canvas, context];
}

/** 화면을 카메라로 찍은 사진처럼 복잡한 그림은 화질을 낮춰서라도 보낼 수 있는 크기로 맞춘다. */
function toJpeg(canvas: HTMLCanvasElement): string {
  let url = canvas.toDataURL("image/jpeg", 0.92);
  for (const quality of [0.8, 0.65, 0.5]) {
    if (url.length <= TIMETABLE_IMAGE_MAX) break;
    url = canvas.toDataURL("image/jpeg", quality);
  }
  return url;
}

/** 원본의 한 부분을 모델이 읽는 크기에 맞춰 그린다. 작은 캡처는 키우고 큰 캡처는 줄인다. */
function cropToJpeg(source: ImageBitmap, box: Box): string {
  const width = box.x1 - box.x0;
  const height = box.y1 - box.y0;
  const zoom = Math.min(MAX_ZOOM, Math.sqrt(MODEL_PIXELS / (width * height)));
  const [canvas, context] = canvasOf(width * zoom, height * zoom);
  context.drawImage(source, box.x0, box.y0, width, height, 0, 0, canvas.width, canvas.height);
  return toJpeg(canvas);
}

type Part = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** 원본에서 수업 칸의 글자가 있는 부분만 */
function textParts(found: FoundTimetable, scale: number): readonly Part[] {
  return found.blocks.map((block) => ({
    x: block.x0 / scale,
    y: block.y0 / scale,
    width: (block.x1 - block.x0) / scale,
    height: (Math.min(block.y1, block.textEnd + 2) - block.y0) / scale,
  }));
}

/** 수업 칸의 글자 부분을 크게 오려 "1", "2"… 번호와 함께 늘어놓는다. */
function drawSheet(source: ImageBitmap, parts: readonly Part[]): string {
  const label = 34;
  const gap = 14;
  const columns = parts.length <= 4 ? 2 : parts.length <= 12 ? 3 : 4;
  const cellWidth = Math.floor((1300 - gap * (columns + 1)) / columns);
  const cells = parts.map((part) => ({ ...part, zoom: Math.min(cellWidth / part.width, MAX_ZOOM * 1.6) }));
  const rows: { readonly top: number; readonly height: number }[] = [];
  let top = gap;
  for (let index = 0; index < cells.length; index += columns) {
    const height = label + Math.max(...cells.slice(index, index + columns).map((cell) => cell.height * cell.zoom));
    rows.push({ top, height });
    top += height + gap;
  }
  const [canvas, context] = canvasOf(1300, top);
  context.fillStyle = "#111";
  context.font = "bold 26px sans-serif";
  context.textBaseline = "top";
  cells.forEach((cell, index) => {
    const x = gap + (index % columns) * (cellWidth + gap);
    const y = rows[Math.floor(index / columns)]?.top ?? gap;
    context.fillText(`${index + 1}번`, x, y);
    context.drawImage(source, cell.x, cell.y, cell.width, cell.height, x, y + label, cell.width * cell.zoom, cell.height * cell.zoom);
  });
  return toJpeg(canvas);
}

/** 화면에 띄울 칸 그림. 또렷한 화면에서도 흐리지 않을 만큼만 키운다 */
function drawCell(source: ImageBitmap, { x, y, width, height }: Part): string {
  const zoom = Math.min(MAX_ZOOM, 300 / width);
  const [canvas, context] = canvasOf(width * zoom, height * zoom);
  context.drawImage(source, x, y, width, height, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.88);
}

/** 이미지를 열 수 없으면(HEIC를 못 여는 브라우저 등) 예외를 던진다. */
export async function prepareTimetableImage(file: Blob): Promise<PreparedImage> {
  const source = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, ANALYZE_SIDE / Math.max(source.width, source.height));
    const [canvas, context] = canvasOf(source.width * scale, source.height * scale);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const found = findTimetable(context.getImageData(0, 0, canvas.width, canvas.height));
    if (!found) {
      return { kind: "whole", table: cropToJpeg(source, { x0: 0, y0: 0, x1: source.width, y1: source.height }) };
    }
    // 표 바로 위 "2026년 2학기" 글자까지 담아 학기도 함께 읽는다. 둘레에는 표 선이 잘리지 않을 만큼만 남긴다
    const title = found.lineGap * 1.3;
    const margin = found.lineGap * 0.08;
    const parts = textParts(found, scale);
    return {
      kind: "table",
      table: cropToJpeg(source, {
        x0: Math.max(0, found.table.x0 - margin) / scale,
        y0: Math.max(0, found.table.y0 - title) / scale,
        x1: Math.min(canvas.width, found.table.x1 + margin) / scale,
        y1: Math.min(canvas.height, found.table.y1 + margin) / scale,
      }),
      sheet: drawSheet(source, parts),
      blocks: found.blocks.map(({ col, from, to }) => ({ col, from, to })),
      cells: parts.map((part) => drawCell(source, part)),
      lineGap: found.lineGap,
      tooSmall: found.lineGap / scale < MIN_HOUR_PX,
    };
  } finally {
    source.close();
  }
}
