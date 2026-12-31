import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * 앱 아이콘과 첫 그림을 웹의 아이콘(apps/app/assets/brand/icon.svg)과 같은 그림으로 만든다. 그림을 바꿨을 때만 다시 돌린다.
 * 쓰는 법: node scripts/make-icons.mts (크롬으로 그려 PNG로 찍는다)
 */
const CHROME = [process.env["CHROME_PATH"], "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((path) => path !== undefined && existsSync(path));
if (!CHROME) throw new Error("크롬을 찾지 못했어요. CHROME_PATH에 실행 파일 위치를 적어 주세요.");

const [NAVY, ORANGE, CREAM, TAN] = ["#193C61", "#F2A136", "#FBF4E4", "#E2C68F"];
const BACK = "M214 800 V436 q0-28 28-28 H352 l44 46 H782 q28 0 28 28 V800 Z";
const FRONT = "M276 516 H838 q32 0 25 31 L808 832 q-6 30 -36 30 H232 q-32 0 -26 -31 L250 540 q5-24 26-24 Z";
const HEAD = "M336 380 H688 V548 Q600 552 512 690 Q424 552 336 548 Z";
const CAP = "M512 166 L836 316 L512 466 L188 316 Z";
const STRING = "M512 312 L734 366 V560";
const TASSEL = "M712 556 H756 L774 676 H694 Z";
const PULL = "M484 610 h56 l14 118 q0 24 -24 24 h-36 q-24 0 -24-24 Z";
const TEETH = [742, 762, 782, 802, 822, 842].map((y, at) => `<rect x="${at % 2 ? 512 : 490}" y="${y}" width="22" height="20"/>`).join("");
const round = `stroke-linejoin="round" stroke-linecap="round"`;

const COLOR = `
  <g stroke="${NAVY}" stroke-width="26" ${round}><path fill="${TAN}" d="${BACK}"/><path fill="${CREAM}" d="${FRONT}"/></g>
  <path fill="${NAVY}" d="${HEAD}"/><path fill="${NAVY}" stroke="${CREAM}" stroke-width="12" ${round} d="${CAP}"/>
  <g fill="${NAVY}">${TEETH}</g>
  <g stroke="${NAVY}" stroke-width="14" ${round}><path fill="${ORANGE}" d="${PULL}"/><rect x="497" y="690" width="30" height="36" rx="8" fill="${CREAM}"/></g>
  <g fill="none" ${round}><path stroke="${NAVY}" stroke-width="44" d="${STRING}"/><path stroke="${ORANGE}" stroke-width="20" d="${STRING}"/></g>
  <path fill="${ORANGE}" stroke="${NAVY}" stroke-width="12" ${round} d="${TASSEL}"/><ellipse cx="512" cy="312" rx="32" ry="17" fill="${ORANGE}"/>`;

/** 한 가지 색으로만 그릴 때: 흰 곳은 보이고 검은 곳은 뚫린다. 휴대폰이 배경에 맞춰 색을 입힌다 */
const cut = (shapes: string): string => `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="1060" height="1040">${shapes}</mask><rect width="1060" height="1040" fill="#FFFFFF" mask="url(#m)"/>`;
const CAP_ONLY = `
  <path fill="#fff" stroke="#000" stroke-width="30" ${round} d="${CAP}"/>
  <path fill="none" stroke="#000" stroke-width="60" ${round} d="${STRING}"/><path fill="none" stroke="#fff" stroke-width="24" ${round} d="M512 312 L734 366 V560"/>
  <path fill="#fff" stroke="#000" stroke-width="22" ${round} d="${TASSEL}"/>`;
const MONO = cut(`
  <g stroke="#fff" fill="#000" stroke-width="30" ${round}><path d="${BACK}"/><path d="${FRONT}"/></g>
  <path fill="#fff" d="${HEAD}"/><g fill="#fff">${TEETH}</g><path fill="#fff" stroke="#000" stroke-width="16" ${round} d="${PULL}"/><rect x="497" y="690" width="30" height="36" rx="8" fill="#000"/>${CAP_ONLY}`);
/** 알림 줄에서는 손톱만 해서 학사모만 남긴다 */
const TINY = cut(`<path fill="#fff" d="M336 380 H688 V600 Q600 660 512 660 Q424 660 336 600 Z"/>${CAP_ONLY}`);

type Art = { readonly name: string; readonly size: number; readonly draw: string; readonly scale: number; readonly center: readonly [number, number]; readonly back?: string };
const ARTS: readonly Art[] = [
  { name: "icon", size: 1024, draw: COLOR, scale: 0.94, center: [530, 520], back: ORANGE },
  // 안드로이드는 가운데 지름 66/108 안만 늘 보인다고 약속한다. 그림의 가장 먼 끝까지 그 안에 넣는다
  { name: "adaptive-front", size: 1024, draw: COLOR, scale: 0.65, center: [530, 520] },
  { name: "adaptive-mono", size: 1024, draw: MONO, scale: 0.65, center: [530, 520] },
  { name: "notification", size: 96, draw: TINY, scale: 1.3, center: [512, 421] },
  { name: "splash", size: 1024, draw: COLOR, scale: 1, center: [530, 520] },
];

const work = mkdtempSync(join(tmpdir(), "kgu-icons-"));
for (const { name, size, draw, scale, center: [x, y], back } of ARTS) {
  const page = join(work, `${name}.html`);
  writeFileSync(page, `<!doctype html><style>*{margin:0}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${back ? `<rect width="1024" height="1024" fill="${back}"/>` : ""}<g transform="translate(512 512) scale(${scale}) translate(${-x} ${-y})">${draw}</g></svg>`);
  const out = join(import.meta.dirname, "../assets", `${name}.png`);
  const { status } = spawnSync(CHROME, ["--headless=new", "--no-sandbox", "--hide-scrollbars", "--force-device-scale-factor=1", "--default-background-color=00000000", `--user-data-dir=${join(work, "profile")}`, `--window-size=${size},${size}`, `--screenshot=${out}`, pathToFileURL(page).href], { stdio: "ignore", timeout: 30_000 });
  if (status !== 0) throw new Error(`${name} 그림을 만들지 못했어요`);
}
rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
