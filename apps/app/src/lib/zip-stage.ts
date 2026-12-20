import { prefersReducedMotion } from "./page-motion";
import { clamp, mouthGap, mouthShape, SMALL_WIDTH, zipRails, type MouthShape } from "./zipper";

/**
 * 첫 화면의 움직임: 지퍼가 달린 천 두 장.
 * - 첫 천(hero): 스크롤하면 열리며 예시 결과가 나온다. 손잡이를 끌거나 눌러 여닫을 수 있다.
 * - 끝 천(gate): 끝까지 내려오면 열리며 질문으로 이어진다. "세팅하기"를 누르면 곧장 여기로 온다.
 * React가 그린 DOM을 매 프레임 직접 움직인다(리렌더 없이). 움직임 줄이기 설정이면 바로 결과를 보여 준다.
 */

const OPEN = 0.9;
const SHUT = 0.1;

/** 그림마다 [가로 자리(화면 비율), 너비, 기울기, 아래 천에 숨는 비율] */
type Rest = readonly [number, number, number, number];
const WIDE: Readonly<Record<string, Rest>> = {
  credits: [0.085, 166, 4, 0.16],
  books: [0.25, 190, -3, 0.12],
  coins: [0.425, 186, 3, 0.14],
  career: [0.59, 152, -4, 0.16],
  calendar: [0.73, 140, 4, 0.2],
};
const SLIM: Readonly<Record<string, Rest>> = {
  credits: [0.15, 84, 4, 0.14],
  books: [0.43, 104, -3, 0.12],
  coins: [0.7, 92, 3, 0.16],
};

const easeOut = (t: number): number => 1 - (1 - t) ** 3;

function must<T extends Element>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`첫 화면에 ${selector}가 없습니다.`);
  return found;
}

class Fabric {
  swing = 0;
  progress = -1;
  readonly stage: HTMLElement;
  readonly box: HTMLElement;
  slider: number;
  private readonly parts: ReadonlyMap<string, SVGElement>;
  readonly puller: HTMLElement;
  private readonly tab: SVGElement;
  private readonly lids: readonly HTMLElement[];
  private readonly soles: readonly HTMLElement[];

  constructor(box: HTMLElement, slider: number) {
    this.box = box;
    this.slider = slider;
    this.stage = must<HTMLElement>(box, ".z-stage");
    this.puller = must<HTMLElement>(this.stage, ".z-pull");
    this.tab = must<SVGElement>(this.stage, ".z-tab");
    this.parts = new Map(
      ["zip", "shade", "up", "dn", "tu", "td", "su", "sd", "eu", "ed"].map((name) => [
        name,
        must<SVGElement>(this.stage, `.z-${name}`),
      ]),
    );
    this.lids = [...this.stage.querySelectorAll<HTMLElement>(".z-lid")];
    this.soles = [...this.stage.querySelectorAll<HTMLElement>(".z-sole")];
  }

  shape(width: number, height: number, progress: number): MouthShape {
    return mouthShape(width, height, this.slider, progress);
  }

  draw(width: number, height: number): MouthShape {
    const scrolled = clamp(-this.box.getBoundingClientRect().top / (height * 0.84), 0, 1);
    const progress = prefersReducedMotion() ? (scrolled > 0.3 ? 1 : 0) : scrolled;
    this.progress = progress;
    const shape = this.shape(width, height, progress);
    this.stage.style.visibility = progress === 1 ? "hidden" : "";
    if (progress === 1) return shape;

    const base = this.shape(width, height, 0);
    const scale = clamp(shape.puller / width / 0.8, 0, 1);
    const gape = (x: number): readonly [number, number] => {
      const gap = mouthGap(shape, x) * scale;
      return [shape.up * gap, shape.down * gap];
    };
    const rails = (offset: number) => zipRails(width, shape.y, gape, offset, shape.puller < width ? [shape.puller] : []);
    const set = (name: string, path: string): void => this.parts.get(name)?.setAttribute("d", path);
    const [upper, lower] = rails(0);
    const [tapeUp, tapeDown] = rails(17);
    const [seamUp, seamDown] = rails(42);
    this.parts.get("zip")?.setAttribute("viewBox", `0 0 ${width} ${height}`);
    set("up", `${upper}L${width + 20} -300L-20 -300Z`);
    set("dn", `${lower}L${width + 20} ${height + 300}L-20 ${height + 300}Z`);
    set("tu", tapeUp);
    set("td", tapeDown);
    set("su", seamUp);
    set("sd", seamDown);
    set("eu", upper);
    set("ed", lower);
    set("shade", rails(-18)[0]);
    // 글자는 천에 붙어 있다: 천이 물러난 만큼 함께 움직인다
    for (const lid of this.lids) lid.style.transform = `translateY(${(base.up - shape.up) * 1.05}px)`;
    for (const sole of this.soles) sole.style.transform = `translateY(${(shape.down - base.down) * 1.05}px)`;
    this.puller.style.transform = `translate(${shape.puller}px,${shape.y}px)`;
    this.tab.style.transform = `rotate(${this.swing}deg)`;
    return shape;
  }
}

export type ZipStage = {
  /** 첫 화면 지퍼를 잠그고, 똑같이 생긴 마지막 지퍼를 열며 질문으로 간다 */
  readonly begin: () => void;
  readonly destroy: () => void;
};

export function mountZipStage(root: HTMLElement): ZipStage {
  const hero = new Fabric(must<HTMLElement>(root, '[data-zip="hero"]'), SHUT);
  const gate = new Fabric(must<HTMLElement>(root, '[data-zip="gate"]'), SHUT);
  const ask = must<HTMLElement>(root, '[data-zip="ask"]');
  const stickers = [...hero.stage.querySelectorAll<HTMLElement>("[data-topic]")].map((element) => ({
    element,
    key: element.dataset["topic"] ?? "",
    image: must<HTMLImageElement>(element, "img"),
    target: must<HTMLElement>(root, `[data-board] [data-topic="${element.dataset["topic"]}"] img`),
    rest: null as null | { x: number; y: number; width: number; height: number; tilt: number },
  }));
  let width = 0;
  let height = 0;
  let frame = 0;
  let intro = true;
  const abort = new AbortController();
  const { signal } = abort;

  const draw = (): void => {
    const { ease } = hero.draw(width, height);
    gate.draw(width, height);
    root.classList.toggle("z-flying", hero.progress < 1);
    hero.stage.classList.toggle("z-moving", hero.progress > 0.06);
    if (hero.progress === 1) return;
    for (const { element, image, target, rest } of stickers) {
      if (!rest) continue;
      let x = rest.x;
      let y = rest.y + height; // 좁은 화면에서는 아래 천과 함께 내려간다
      let scale = 1;
      if (width > SMALL_WIDTH) {
        const box = target.getBoundingClientRect();
        scale = Math.min(box.width / rest.width, box.height / rest.height);
        // 결과 그림은 칸의 왼쪽 아래에 붙어 있다(object-position: left bottom)
        x = box.left + (rest.width * scale) / 2 - rest.width / 2;
        y = box.bottom - (rest.height * scale) / 2 - rest.height / 2;
      }
      element.style.transform = `translate(${rest.x + (x - rest.x) * ease}px,${rest.y + (y - rest.y) * ease}px) scale(${1 + (scale - 1) * ease})`;
      image.style.transform = `rotate(${rest.tilt * (1 - ease)}deg)`;
    }
  };

  const size = (): void => {
    width = hero.stage.clientWidth;
    height = hero.stage.clientHeight;
    const small = width <= SMALL_WIDTH;
    const kept = hero.slider;
    hero.slider = OPEN;
    const shape = hero.shape(width, height, 0);
    const zoom = small
      ? clamp(Math.min(width / 390, height / 800), 0.74, 1.6)
      : clamp(Math.min(width / 1440, height / 900), 0.56, 1.25);
    for (const sticker of stickers) {
      const place = (small ? SLIM : WIDE)[sticker.key];
      sticker.element.style.display = place ? "" : "none";
      sticker.rest = null;
      if (!place) continue;
      const [at, base, tilt, hidden] = place;
      const w = base * zoom;
      const h = (w * sticker.image.height) / sticker.image.width || w;
      const ratio = Number(sticker.image.getAttribute("height")) / Number(sticker.image.getAttribute("width"));
      const tall = Number.isFinite(ratio) ? w * ratio : h;
      const x = at * width - w / 2;
      sticker.element.style.width = `${w}px`;
      sticker.rest = {
        x,
        y: shape.y + shape.down * mouthGap(shape, x + w / 2) - tall * (1 - hidden),
        width: w,
        height: tall,
        tilt,
      };
    }
    hero.slider = intro ? kept : OPEN;
    draw();
  };

  const settle = (): void => {
    let speed = 0;
    cancelAnimationFrame(frame);
    const step = (): void => {
      speed = (speed - hero.swing * 0.06) * 0.9;
      hero.swing += speed;
      if (Math.abs(hero.swing) + Math.abs(speed) < 0.1) hero.swing = 0;
      draw();
      if (hero.swing) frame = requestAnimationFrame(step);
    };
    step();
  };

  const slide = (to: number, duration: number, then?: () => void): void => {
    cancelAnimationFrame(frame);
    if (prefersReducedMotion()) {
      hero.slider = to;
      hero.swing = 0;
      intro = false;
      draw();
      then?.();
      return;
    }
    const from = hero.slider;
    const started = performance.now();
    const step = (now: number): void => {
      const t = clamp((now - started) / duration, 0, 1);
      const before = hero.slider;
      hero.slider = from + (to - from) * easeOut(t);
      hero.swing += (clamp((hero.slider - before) * 1400, -34, 34) - hero.swing) * 0.25;
      draw();
      if (t < 1) {
        frame = requestAnimationFrame(step);
        return;
      }
      intro = false;
      if (then) {
        hero.swing = 0;
        then();
      } else {
        settle();
      }
    };
    step(started);
  };

  // ── 손잡이 ──
  const { puller } = hero;
  const label = (open: boolean): void => puller.setAttribute("aria-label", open ? "지퍼 닫기" : "지퍼 열기");
  let drag: { x: number; slider: number; moved: boolean } | null = null;
  let dragged = false;
  puller.addEventListener(
    "pointerdown",
    (event) => {
      drag = { x: event.clientX, slider: hero.slider, moved: false };
      puller.setPointerCapture(event.pointerId);
      cancelAnimationFrame(frame);
      intro = false;
    },
    { signal },
  );
  puller.addEventListener(
    "pointermove",
    (event) => {
      if (!drag) return;
      const dx = event.clientX - drag.x;
      const before = hero.slider;
      if (Math.abs(dx) > 5) drag.moved = true;
      hero.slider = clamp(drag.slider + dx / width, 0.08, 0.95);
      hero.swing += (clamp((hero.slider - before) * 1600, -38, 38) - hero.swing) * 0.3;
      draw();
    },
    { signal },
  );
  const drop = (): void => {
    if (!drag) return;
    dragged = drag.moved;
    drag = null;
    if (prefersReducedMotion()) {
      hero.swing = 0;
      draw();
    } else {
      settle();
    }
    label(hero.slider > 0.45);
  };
  puller.addEventListener("pointerup", drop, { signal });
  puller.addEventListener("pointercancel", drop, { signal });
  puller.addEventListener(
    "click",
    () => {
      if (dragged) {
        dragged = false;
        return;
      }
      const open = hero.slider > 0.45;
      intro = false;
      slide(open ? SHUT : OPEN, 700);
      label(!open);
    },
    { signal },
  );

  // ── 질문으로 이어지기 ──
  let ride = 0;
  let riding = false;
  const jump = (top: number): void => window.scrollTo({ top, behavior: "instant" });
  const topOf = (element: Element): number => element.getBoundingClientRect().top + window.scrollY;
  const halt = (): void => {
    cancelAnimationFrame(ride);
    riding = false;
  };
  const glide = (to: number, duration: number, then?: () => void): void => {
    halt();
    if (prefersReducedMotion()) {
      jump(to);
      then?.();
      return;
    }
    const from = window.scrollY;
    const started = performance.now();
    riding = true;
    const step = (now: number): void => {
      const t = clamp((now - started) / duration, 0, 1);
      jump(from + (to - from) * (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2));
      if (t < 1) {
        ride = requestAnimationFrame(step);
        return;
      }
      riding = false;
      then?.();
    };
    ride = requestAnimationFrame(step);
  };
  const begin = (): void => {
    const enter = (): void => {
      jump(topOf(gate.box));
      draw();
      glide(topOf(ask), 1100, () => ask.querySelector<HTMLElement>("[data-question]")?.focus({ preventScroll: true }));
    };
    if (hero.progress < 0.05 && !prefersReducedMotion()) {
      slide(SHUT, 420, () => {
        enter();
        hero.slider = OPEN;
      });
    } else {
      enter();
    }
  };

  for (const type of ["wheel", "touchstart", "keydown"] as const) {
    window.addEventListener(type, halt, { passive: true, signal });
  }
  let lastY = window.scrollY;
  let touching = false;
  let idle: ReturnType<typeof setTimeout> | undefined;
  window.addEventListener("touchstart", () => (touching = true), { passive: true, signal });
  window.addEventListener("touchend", () => (touching = false), { passive: true, signal });
  window.addEventListener(
    "scroll",
    () => {
      requestAnimationFrame(draw);
      const down = window.scrollY > lastY;
      lastY = window.scrollY;
      clearTimeout(idle);
      // 끝까지 내려오다 지퍼가 반쯤 열린 채 멈추면 마저 열어 준다
      if (!riding && down) {
        idle = setTimeout(() => {
          if (!touching && gate.progress > 0.22 && gate.progress < 1) glide(topOf(ask), 650);
        }, 130);
      }
    },
    { passive: true, signal },
  );
  window.addEventListener(
    "resize",
    () => {
      intro = false;
      cancelAnimationFrame(frame);
      hero.swing = 0;
      size();
    },
    { signal },
  );

  if (window.location.hash === "#ask") {
    intro = false;
    size();
    jump(topOf(ask));
    draw();
  } else if (prefersReducedMotion() || window.scrollY > 10) {
    intro = false;
    size();
  } else {
    size();
    slide(OPEN, 1300);
  }
  void document.fonts?.ready.then(() => {
    if (!signal.aborted) size();
  });

  return {
    begin,
    destroy: () => {
      abort.abort();
      cancelAnimationFrame(frame);
      halt();
      clearTimeout(idle);
    },
  };
}
