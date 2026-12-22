/**
 * 시간표 캡처에서 색칠된 수업 칸과 시각 줄을 픽셀로 찾는 순수 함수(canvas의 ImageData를 받는다).
 *
 * 왜 필요한가: 이미지 AI는 글자는 잘 읽지만 75분 수업 같은 시각은 거의 못 맞힌다(시험 0/9, docs/timetable.md).
 * 그래서 요일·시각은 여기서 잰 칸 위치로 정하고, AI에는 글자만 맡긴다.
 * 칸을 못 찾으면 null을 돌려주고, 부르는 쪽이 AI가 읽은 시각을 "확인 필요"로 보여 준다.
 */

export type Pixels = {
  /** RGBA */
  readonly data: Uint8ClampedArray | Uint8Array;
  readonly width: number;
  readonly height: number;
};

export type Box = { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };

export type FoundBlock = Box & {
  /** 가장 왼쪽 수업 칸의 열을 0으로 센 열 번호(월요일이 0이라는 뜻은 아니다) */
  readonly col: number;
  /** 첫 시각 줄에서 몇 줄 아래인지(소수). 줄 간격이 1이다 */
  readonly from: number;
  readonly to: number;
  /** 칸 안에서 글자가 끝나는 y */
  readonly textEnd: number;
  /** 칸 색. 같은 강의는 보통 같은 색이다 */
  readonly color: readonly [number, number, number];
};

export type FoundTimetable = {
  readonly blocks: readonly FoundBlock[];
  /** 시각 줄 간격(px) */
  readonly lineGap: number;
  /** 요일 머리글과 시각 눈금까지 담은 표 범위 */
  readonly table: Box;
};

type Rgb = readonly [number, number, number];
type Region = { x0: number; y0: number; x1: number; y1: number; count: number; r: number; g: number; b: number };

/** 바탕과 이만큼 안쪽이면 바탕으로 본다. 옅은 파스텔 칸(차이 16)과 줄(차이 13~20)은 넘고, 머리글 음영(차이 7)은 못 넘는다 */
const BG_TOLERANCE = 8;
const FILL_TOLERANCE = 10;
/** 한 행의 평균 색이 이만큼 다르면 줄로 본다. 가장 옅은 줄(흰 바탕에 #F2F2F2)이 13이다 */
const LINE_SHIFT = 2.5;
const WIDTH_CANDIDATES = 6;
const MIN_WIDTH = 18;
const MIN_HEIGHT = 9;
const MIN_FILL = 0.35;

function diffAt(data: Pixels["data"], index: number, color: Rgb): number {
  return Math.max(
    Math.abs((data[index] ?? 0) - color[0]),
    Math.abs((data[index + 1] ?? 0) - color[1]),
    Math.abs((data[index + 2] ?? 0) - color[2]),
  );
}

/** 범위 안에서 가장 넓게 깔린 색(바탕) */
function commonColor({ data, width }: Pixels, box: Box): Rgb {
  const bins = new Map<number, [count: number, r: number, g: number, b: number]>();
  for (let y = box.y0; y < box.y1; y += 2) {
    for (let x = box.x0; x < box.x1; x += 2) {
      const i = (y * width + x) * 4;
      const [r, g, b] = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
      const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
      const bin = bins.get(key);
      if (bin) {
        bin[0] += 1;
        bin[1] += r;
        bin[2] += g;
        bin[3] += b;
      } else {
        bins.set(key, [1, r, g, b]);
      }
    }
  }
  const [count, r, g, b] = [...bins.values()].reduce((most, bin) => (bin[0] > most[0] ? bin : most), [0, 0, 0, 0]);
  return count === 0 ? [255, 255, 255] : [r / count, g / count, b / count];
}

/** 바탕이 아닌 색이 이어진 덩어리를 모두 찾는다(글자 때문에 난 구멍은 그대로 둔다). */
function findRegions(image: Pixels, bg: Rgb): Region[] {
  const { data, width, height } = image;
  const seen = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const regions: Region[] = [];
  // 바탕은 먼저 막아 둔다. 안 그러면 글자 가장자리의 옅은 픽셀에서 시작해 바탕 전체로 번진다.
  for (let at = 0; at < seen.length; at += 1) {
    if (diffAt(data, at * 4, bg) <= BG_TOLERANCE) seen[at] = 1;
  }
  for (let start = 0; start < seen.length; start += 1) {
    if (seen[start]) continue;
    seen[start] = 1;
    const seed: Rgb = [data[start * 4] ?? 0, data[start * 4 + 1] ?? 0, data[start * 4 + 2] ?? 0];
    const region: Region = { x0: width, y0: height, x1: 0, y1: 0, count: 0, r: 0, g: 0, b: 0 };
    let top = 0;
    stack[top++] = start;
    while (top > 0) {
      const at = stack[--top] ?? 0;
      const x = at % width;
      const y = (at - x) / width;
      region.count += 1;
      region.r += data[at * 4] ?? 0;
      region.g += data[at * 4 + 1] ?? 0;
      region.b += data[at * 4 + 2] ?? 0;
      if (x < region.x0) region.x0 = x;
      if (x >= region.x1) region.x1 = x + 1;
      if (y < region.y0) region.y0 = y;
      if (y >= region.y1) region.y1 = y + 1;
      for (const next of [x > 0 ? at - 1 : -1, x + 1 < width ? at + 1 : -1, y > 0 ? at - width : -1, y + 1 < height ? at + width : -1]) {
        if (next < 0 || seen[next] || diffAt(data, next * 4, seed) > FILL_TOLERANCE) continue;
        seen[next] = 1;
        stack[top++] = next;
      }
    }
    const w = region.x1 - region.x0;
    const h = region.y1 - region.y0;
    if (w < MIN_WIDTH || h < 5 || region.count < w * h * MIN_FILL) continue;
    region.r /= region.count;
    region.g /= region.count;
    region.b /= region.count;
    regions.push(region);
  }
  return regions;
}

const widthOf = (box: Box): number => box.x1 - box.x0;
const areaOf = (box: Box): number => (box.x1 - box.x0) * (box.y1 - box.y0);

type Columns = { readonly members: Region[]; readonly pitch: number; readonly left: number };

const tallEnough = (region: Region): boolean => region.y1 - region.y0 >= MIN_HEIGHT * 2;

/** 요일 열의 폭으로 볼 만한 값들. 폭이 비슷한 덩어리끼리 묶어 넓은 묶음부터 준다(옆 메뉴나 배너가 더 넓을 수도 있다). */
function columnWidths(regions: readonly Region[]): number[] {
  const groups: { width: number; area: number }[] = [];
  for (const region of regions.filter(tallEnough)) {
    const width = widthOf(region);
    const group = groups.find((item) => Math.abs(item.width - width) <= Math.max(2, width * 0.05));
    if (group) group.area += areaOf(region);
    else groups.push({ width, area: areaOf(region) });
  }
  return groups
    .sort((x, y) => y.area - x.area)
    .slice(0, WIDTH_CANDIDATES)
    .map((group) => group.width);
}

/** 그 폭으로 일정한 간격에 놓인 덩어리만 요일 열로 남긴다. */
function pickColumns(regions: readonly Region[], width: number): Columns | null {
  const solid = regions.filter(tallEnough);
  const same = solid.filter((region) => Math.abs(widthOf(region) - width) <= Math.max(2, width * 0.05));
  const left = Math.min(...same.map((region) => region.x0));
  // 열 간격: 왼쪽 끝 차이를 열 수로 나눈 값의 평균(칸 사이 줄 두께까지 들어간다)
  const steps = same
    .map((region) => region.x0 - left)
    .filter((gap) => gap > width / 2)
    .map((gap) => ({ gap, n: Math.round(gap / (width + 1)) }));
  const pitch = steps.length > 0 ? steps.reduce((sum, item) => sum + item.gap, 0) / steps.reduce((sum, item) => sum + item.n, 0) : width + 1;
  const slack = Math.max(3, width * 0.15);
  const members: Region[] = [];
  for (const region of regions) {
    const col = Math.round((region.x0 - left) / pitch);
    // 옆 요일의 같은 색 칸과 붙어 하나로 잡혔으면 열마다 나눈다. 압축 때문에 조금 좁아진 조각은 열 폭에 맞춘다.
    const spans = Math.max(1, Math.round(widthOf(region) / pitch));
    const from = left + col * pitch;
    const to = from + (spans - 1) * pitch + width;
    if (spans > 6 || Math.abs(region.x0 - from) > slack || Math.abs(region.x1 - to) > slack) continue;
    for (let k = 0; k < spans; k += 1) {
      const x0 = Math.round(from + k * pitch);
      members.push({ ...region, x0, x1: x0 + width });
    }
  }
  return members.length > 0 ? { members, pitch, left } : null;
}

const colorGap = (a: Region, b: Region): number => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));

/**
 * 칸의 위아래 끝을 색으로 다시 잰다. 시간표 한 시간이 46px이면 3px이 4분이라 번진 픽셀 몇 줄이 시각을 바꾼다.
 * 한 줄에 칸 색이 충분히 있으면 칸이고, 세 줄 이어 없으면 끝이다. 색이 다른 이웃 칸은 넘지 않는다.
 * 압축 잡음이나 글자 때문에 위아래로 쪼개진 조각은 서로 만나므로 하나로 합친다.
 */
function settleBlocks({ data, width, height }: Pixels, members: readonly Region[], bg: Rgb): Region[] {
  const settled = members.map((region) => {
    const color: Rgb = [region.r, region.g, region.b];
    const contrast = Math.max(Math.abs(color[0] - bg[0]), Math.abs(color[1] - bg[1]), Math.abs(color[2] - bg[2]));
    const reach = Math.min(40, Math.max(7, contrast * 0.5));
    const rivals = members.filter((other) => other !== region && other.x0 === region.x0 && colorGap(other, region) > FILL_TOLERANCE);
    const ceiling = Math.max(0, ...rivals.filter((other) => other.y1 <= region.y0 + 2).map((other) => other.y1));
    const floor = Math.min(height, ...rivals.filter((other) => other.y0 >= region.y1 - 2).map((other) => other.y0));
    const share = (y: number, from: number, to: number): number => {
      let mine = 0;
      for (let x = from; x < to; x += 1) {
        if (diffAt(data, (y * width + x) * 4, color) <= reach) mine += 1;
      }
      return mine / Math.max(1, to - from);
    };
    const inner = [region.x0 + 3, region.x1 - 3] as const;
    const margin = Math.max(6, Math.round((region.x1 - region.x0) * 0.18));
    // 글자가 빽빽한 줄도 글자 사이로 칸 색이 4분의 1은 남는다. 칸 밖(바탕)에는 거의 없다.
    const belongs = (y: number): boolean =>
      y >= ceiling && y < floor && (share(y, inner[0], inner[1]) >= 0.25 || share(y, inner[1] - margin, inner[1]) >= 0.7);
    let { y0, y1 } = region;
    while (y1 - y0 > 4 && !belongs(y0)) y0 += 1;
    while (y1 - y0 > 4 && !belongs(y1 - 1)) y1 -= 1;
    while (belongs(y0 - 1) || belongs(y0 - 2) || belongs(y0 - 3)) y0 -= 1;
    while (belongs(y1) || belongs(y1 + 1) || belongs(y1 + 2)) y1 += 1;
    return { ...region, y0, y1 };
  });
  const out: Region[] = [];
  for (const region of settled.sort((a, b) => a.x0 - b.x0 || a.y0 - b.y0)) {
    const last = out[out.length - 1];
    const touching = last?.x0 === region.x0 && region.y0 <= last.y1 + 1;
    // 같은 자리를 두 번 잡은 조각은 색이 달라도 한 칸이다. 한 요일의 두 수업은 절반 넘게 겹치지 않는다
    const twice = last !== undefined && last.y1 - region.y0 > Math.min(last.y1 - last.y0, region.y1 - region.y0) / 2;
    if (last && touching && (twice || colorGap(last, region) <= FILL_TOLERANCE * 1.5)) {
      last.y1 = Math.max(last.y1, region.y1);
    } else {
      out.push(region);
    }
  }
  return out.filter((region) => region.y1 - region.y0 >= MIN_HEIGHT);
}

type Lines = {
  readonly first: number;
  readonly gap: number;
  readonly last: number;
  /** 간격에 맞은 줄 수 */
  readonly count: number;
  /** 간격에 맞지 않은 줄(요일 머리글 위쪽 선 등)까지 모두 */
  readonly all: readonly number[];
};

const median = (values: readonly number[]): number => [...values].sort((x, y) => x - y)[Math.floor(values.length / 2)] ?? 0;

/**
 * 가로줄을 찾고, 같은 간격으로 이어지는 줄만 시각 줄로 본다.
 * 점 하나씩 보면 압축 잡음과 옅은 줄을 가를 수 없어서, 수업 칸이 가리지 않은 곳의 평균 색이 위아래와 다른 행을 줄로 본다.
 */
function findLines(image: Pixels, bg: Rgb, blocks: readonly Box[], x0: number, x1: number): Lines | null {
  const { data, width, height } = image;
  const shift = Array.from({ length: height }, (_, y) => {
    const covering = blocks.filter((block) => y >= block.y0 - 1 && y <= block.y1);
    const sum = [0, 0, 0];
    let open = 0;
    for (let x = x0; x < x1; x += 1) {
      if (covering.some((block) => x >= block.x0 - 1 && x <= block.x1)) continue;
      open += 1;
      for (let c = 0; c < 3; c += 1) sum[c] = (sum[c] ?? 0) + (data[(y * width + x) * 4 + c] ?? 0);
    }
    if (open < (x1 - x0) * 0.15) return Number.NaN;
    return Math.max(...sum.map((value, c) => Math.abs(value / open - (bg[c] ?? 0))));
  });
  // 세로줄이 모든 행의 평균을 조금씩 옮기므로 그만큼 뺀다
  const calm = median(shift.filter((value) => !Number.isNaN(value)));
  const rows: { readonly y: number; readonly strength: number }[] = [];
  let run: { y: number; strength: number }[] = [];
  for (let y = 3; y < height - 3; y += 1) {
    const here = (shift[y] ?? Number.NaN) - calm;
    const beside = Math.min((shift[y - 3] ?? 0) - calm, (shift[y + 3] ?? 0) - calm);
    if (here >= LINE_SHIFT && !(beside > here / 2)) {
      run.push({ y, strength: here });
    } else if (run.length > 0) {
      if (run.length <= 5) rows.push({ y: run.reduce((sum, item) => sum + item.y, 0) / run.length, strength: Math.max(...run.map((item) => item.strength)) });
      run = [];
    }
  }

  // 시각 줄은 진하기가 비슷하다. 진한 줄만으로 빈자리 없이 이어지면 그것을 쓰고, 안 되면 옅은 줄까지 본다
  const top = Math.min(...blocks.map((block) => block.y0));
  const bottom = Math.max(...blocks.map((block) => block.y1));
  const typical = median(
    rows
      .filter((row) => row.y >= top - 3 && row.y <= bottom + 3)
      .map((row) => row.strength)
      .sort((x, y) => y - x)
      .slice(0, 8),
  );
  let best: Lines | null = null;
  for (const share of [0.6, 0.3, 0]) {
    const lines = spaceLines(rows.filter((row) => row.strength >= typical * share).map((row) => row.y));
    if (lines && (!best || lineScore(lines) > lineScore(best))) best = lines;
    if (lines && lines.count >= 5 && lines.count >= lineSlots(lines) * 0.8) {
      best = lines;
      break;
    }
  }
  if (!best) return null;
  // 모든 요일에 수업이 있는 시간은 줄이 다 가려진다. 가려진 줄은 같은 간격으로 위로 이어 센다
  let { first } = best;
  while (first - best.gap > 0 && Number.isNaN(shift[Math.round(first - best.gap)])) first -= best.gap;
  return { ...best, first };
}

/** 줄들 가운데 같은 간격으로 가장 잘 이어지는 묶음 */
function spaceLines(rows: readonly number[]): Lines | null {
  let best: Lines | null = null;
  for (let i = 1; i < rows.length; i += 1) {
    const anchor = rows[i - 1] ?? 0;
    const gap = (rows[i] ?? 0) - anchor;
    if (gap < 12) continue;
    const fitted = fitLines(rows, anchor, gap);
    if (fitted && (!best || lineScore(fitted) > lineScore(best))) best = fitted;
  }
  return best;
}

/** 첫 줄부터 마지막 줄까지 있어야 할 줄 수 */
const lineSlots = ({ first, last, gap }: Lines): number => Math.round((last - first) / gap) + 1;

/** 맞은 줄이 많고 빈자리가 적을수록 높다. 엉뚱한 줄 하나 때문에 간격을 절반으로 잡는 일을 막는다. */
const lineScore = (lines: Lines): number => (lines.count * lines.count) / lineSlots(lines);

/** 같은 간격에 놓인 줄만 남기며 간격과 첫 줄을 최소제곱으로 다듬는다. 줄 하나로 재면 1px 오차가 몇 분이 된다. */
function fitLines(rows: readonly number[], anchor: number, start: number): Lines | null {
  let gap = start;
  let first = anchor;
  let at: number[] = [];
  for (const slack of [Math.max(1.6, start * 0.03), 1.3, 1]) {
    at = rows.filter((y) => Math.abs((y - first) / gap - Math.round((y - first) / gap)) * gap <= slack);
    const points = at.map((y) => ({ n: Math.round((y - first) / gap), y }));
    const meanN = points.reduce((sum, p) => sum + p.n, 0) / points.length;
    const meanY = points.reduce((sum, p) => sum + p.y, 0) / points.length;
    const spread = points.reduce((sum, p) => sum + (p.n - meanN) ** 2, 0);
    if (points.length < 3 || spread === 0) return null;
    gap = points.reduce((sum, p) => sum + (p.n - meanN) * (p.y - meanY), 0) / spread;
    first = meanY - meanN * gap;
  }
  const slot = (y: number): number => Math.round((y - first) / gap);
  const slots = at.map(slot);
  return {
    gap,
    first: first + Math.min(...slots) * gap,
    last: first + Math.max(...slots) * gap,
    count: new Set(slots).size,
    all: rows,
  };
}

/**
 * 시각 줄이 끊기지 않고 이어지는 데까지가 표의 왼쪽·오른쪽 끝이다. 줄 여러 개를 평균해 잡음을 지운다.
 * 시각 눈금 칸에는 줄이 없는 앱도 있다. 첫 수업 칸 왼쪽으로 줄이 안 이어지면 눈금이 들어갈 만큼 더 남긴다.
 */
function tableEdges(
  { data, width, height }: Pixels,
  bg: Rgb,
  lines: Lines,
  blocks: readonly Box[],
  pitch: number,
): { readonly left: number; readonly right: number } {
  const x0 = Math.min(...blocks.map((item) => item.x0));
  const x1 = Math.max(...blocks.map((item) => item.x1));
  const onLine = lines.all.filter((y) => y >= lines.first - 1 && y <= lines.last + 1).map(Math.round);
  /** 그 x에서 줄들이 바탕과 얼마나 다른지. 수업 칸이 덮은 줄은 빼고 잰다 */
  const strength = (x: number, rows: readonly number[]): number => {
    const open = rows.filter((y) => !blocks.some((item) => x >= item.x0 - 1 && x <= item.x1 && y >= item.y0 - 2 && y <= item.y1 + 1));
    const seen = open.map((y) => Math.max(...[-1, 0, 1].map((dy) => diffAt(data, (Math.min(height - 1, Math.max(0, y + dy)) * width + x) * 4, bg))));
    return seen.reduce((sum, value) => sum + value, 0) / Math.max(1, seen.length);
  };
  // 줄 위와 줄 사이의 차이로 본다. 표 바깥은 바탕색이 달라도 위아래가 같으니 차이가 없다.
  // 줄 사이에는 시각 숫자나 글자가 있을 수 있어, 세 높이 가운데 가장 조용한 곳과 견준다
  const between = [0.3, 0.55, 0.8].map((part) => onLine.map((y) => Math.round(y + lines.gap * part)).filter((y) => y < height - 1));
  const drawn = (x: number): number => strength(x, onLine) - Math.min(...between.map((rows) => strength(x, rows)));
  const cut = median(Array.from({ length: Math.ceil((x1 - x0) / 4) }, (_, index) => drawn(x0 + index * 4))) / 2;
  const walk = (from: number, step: -1 | 1): number => {
    let edge = from;
    for (let x = from, miss = 0; x >= 0 && x < width && miss <= 5; x += step) {
      miss = drawn(x) >= cut ? 0 : miss + 1;
      if (miss === 0) edge = x;
    }
    return edge;
  };
  const left = walk(x0, -1);
  return { left: left > x0 - 8 ? x0 - pitch * 0.55 : left, right: walk(x1 - 1, 1) + 1 };
}

/** 칸 안에서 글자가 마지막으로 나오는 줄 아래. 글자가 없으면 칸 끝 */
function textBottom({ data, width }: Pixels, region: Region): number {
  const color: Rgb = [region.r, region.g, region.b];
  for (let y = region.y1 - 3; y > region.y0 + 2; y -= 1) {
    let ink = 0;
    for (let x = region.x0 + 2; x < region.x1 - 2; x += 1) {
      if (diffAt(data, (y * width + x) * 4, color) > 40) ink += 1;
    }
    if (ink >= 2) return Math.min(region.y1, y + 3);
  }
  return region.y1;
}

/** 요일 머리글에 색이 칠해져 있으면 수업 칸처럼 잡힌다. 맨 윗줄에 같은 높이·같은 색 칸이 다섯 요일 넘게 있으면 머리글로 보고 뺀다. */
function withoutHeader(blocks: readonly Region[]): Region[] {
  const top = Math.min(...blocks.map((block) => block.y0));
  const row = blocks.filter((block) => block.y0 - top <= 3);
  const [first] = row;
  const header = first && row.length >= 5 && row.every((block) => Math.abs(block.y1 - first.y1) <= 3 && colorGap(block, first) <= FILL_TOLERANCE);
  return blocks.filter((block) => !header || !row.includes(block));
}

/** 한 가지 바탕색과 열 폭으로 표를 읽어 본다. 시각 줄이 안 맞으면 null */
function readTable(image: Pixels, bg: Rgb, regions: readonly Region[], width: number): FoundTimetable | null {
  const columns = pickColumns(regions, width);
  if (!columns) return null;
  const { pitch, left } = columns;
  const settled = settleBlocks(image, columns.members, bg);
  if (settled.length === 0) return null;
  const seen = findLines(image, bg, settled, Math.min(...settled.map((item) => item.x0)), Math.max(...settled.map((item) => item.x1)));
  if (!seen) return null;
  // 수업이 몰린 요일에서는 칸이 줄을 가린다. 표의 양 끝을 알았으니 빈 요일까지 넣어 한 번 더 찾는다.
  // 시각 숫자(9, 10, 11…)도 같은 간격으로 놓여 줄처럼 보이므로 눈금 칸은 빼고, 간격이 달라지면 처음 값을 쓴다
  const edges = tableEdges(image, bg, seen, settled, pitch);
  const firstDay = left + Math.ceil((edges.left + 5 - left) / pitch) * pitch;
  const wide = findLines(image, bg, settled, Math.max(0, Math.round(firstDay)), Math.min(image.width, Math.round(edges.right)));
  const lines = wide && Math.abs(wide.gap - seen.gap) < seen.gap * 0.03 ? wide : seen;
  // 요일 열은 월~금 5개부터 월~일 7개까지다. 폭을 절반이나 두 배로 잘못 본 후보는 여기서 떨어진다
  const days = (edges.right - firstDay) / pitch;
  if (days < 4.6 || days > 7.4 || Math.abs(days - Math.round(days)) > 0.25) return null;

  // 표의 줄과 동떨어진 덩어리(위쪽 배너 등)는 뺀다
  const inTable = withoutHeader(
    settled.filter((item) => item.y1 > lines.first && item.y0 < lines.last + lines.gap && item.y1 - item.y0 >= lines.gap * 0.35),
  );
  if (inTable.length === 0) return null;
  // 요일 머리글: 첫 칸·첫 줄 바로 위에 있는 줄까지. 그 줄이 안 보이면 줄 간격의 4분의 3만큼 위
  const bodyTop = Math.min(lines.first, ...inTable.map((item) => item.y0));
  const header = [...lines.all].reverse().find((y) => y < bodyTop - 6 && bodyTop - y < lines.gap * 1.3);

  return {
    lineGap: lines.gap,
    table: {
      x0: Math.max(0, Math.round(edges.left)),
      y0: Math.max(0, Math.round(header ?? bodyTop - lines.gap * 0.75) - 1),
      x1: Math.min(image.width, Math.round(edges.right)),
      y1: Math.min(image.height, Math.round(Math.max(lines.last, ...inTable.map((item) => item.y1))) + 2),
    },
    blocks: inTable
      .map((item) => ({
        x0: item.x0,
        y0: item.y0,
        x1: item.x1,
        y1: item.y1,
        col: Math.round((item.x0 - left) / pitch),
        // 줄은 픽셀 가운데, 칸은 픽셀 가장자리로 재서 반 픽셀을 맞춘다
        from: (item.y0 - lines.first - 0.5) / lines.gap,
        to: (item.y1 - lines.first - 0.5) / lines.gap,
        textEnd: textBottom(image, item),
        color: [Math.round(item.r), Math.round(item.g), Math.round(item.b)] as const,
      }))
      .sort((a, b) => a.col - b.col || a.y0 - b.y0),
  };
}

/** 시간표 표를 찾는다. 색칠된 칸이나 시각 줄을 못 찾으면 null */
export function findTimetable(image: Pixels): FoundTimetable | null {
  const attempt = (bg: Rgb): FoundTimetable | null => {
    const regions = findRegions(image, bg);
    const tables = columnWidths(regions).flatMap((width) => readTable(image, bg, regions, width) ?? []);
    return tables.reduce<FoundTimetable | null>((best, item) => (!best || item.blocks.length > best.blocks.length ? item : best), null);
  };
  const screen = commonColor(image, { x0: 0, y0: 0, x1: image.width, y1: image.height });
  const first = attempt(screen);
  // 화면 바탕과 표 바탕의 색이 다르면 빈칸까지 칸으로 잡힌다. 표가 있을 자리에서 가장 흔한 색으로 한 번 더 찾는다.
  const inside = commonColor(
    image,
    first?.table ?? {
      x0: Math.round(image.width * 0.2),
      y0: Math.round(image.height * 0.2),
      x1: Math.round(image.width * 0.8),
      y1: Math.round(image.height * 0.8),
    },
  );
  const differs = Math.max(...inside.map((value, index) => Math.abs(value - (screen[index] ?? 0)))) > BG_TOLERANCE;
  return (differs ? attempt(inside) : null) ?? first;
}
