import { prefersReducedMotion } from "./page-motion";
import { clamp, mouthGap, mouthShape, pullOpens, SMALL_WIDTH, zipRails, type MouthShape } from "./zipper";

/**
 * 첫 화면의 움직임.
 * 좁은 화면(mountFlow): 스크롤에는 손대지 않는다. 가방이 열리는 그림은 CSS가 한 번만 보여 준다.
 * 넓은 화면(mountStage): 지퍼가 달린 천 두 장을 스크롤에 맞춰 연다.
 * - 첫 천(hero): 손잡이를 당기거나 누르거나 화면을 내리면 열리며 예시 결과가 나온다.
 * - 끝 천(gate): 같은 방법으로 열리며 질문으로 이어진다. "세팅하기"를 누르면 곧장 여기로 온다.
 * React가 그린 DOM을 매 프레임 직접 움직인다(리렌더 없이). 움직임 줄이기 설정이면 바로 결과를 보여 준다.
 */

/** 손잡이 자리(화면 비율) */
const OPEN = 0.86;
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

const easeOut = (t: number): number => 1 - (1 - t) ** 3;

function must<T extends Element>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`첫 화면에 ${selector}가 없습니다.`);
  return found;
}

class Fabric {
  swing = 0;
  progress = -1;
  /** 화면 위 끝에서 이 천까지(px) */
  top = 0;
  frame = 0;
  /** 화면 크기가 바뀌어 꼭 다시 그려야 한다 */
  stale = true;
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
    this.top = this.box.getBoundingClientRect().top;
    const scrolled = clamp(-this.top / (height * 0.84), 0, 1);
    const progress = prefersReducedMotion() ? (scrolled > 0.3 ? 1 : 0) : scrolled;
    this.progress = progress;
    const shape = this.shape(width, height, progress);
    this.stage.style.visibility = progress === 1 ? "hidden" : "";
    if (progress === 1) return shape;
    // 아직 화면 아래에 있으면 그리지 않는다(휴대폰에서 스크롤이 무거워진다)
    if (this.top > height * 1.1 && !this.stale) return shape;
    this.stale = false;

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

function mountStage(root: HTMLElement): ZipStage {
  const hero = new Fabric(must<HTMLElement>(root, '[data-zip="hero"]'), SHUT);
  const gate = new Fabric(must<HTMLElement>(root, '[data-zip="gate"]'), SHUT);
  const example = must<HTMLElement>(root, ".z-me");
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
  let intro = true;
  let held = false;
  const abort = new AbortController();
  const { signal } = abort;
  /** 손을 떼면 돌아갈 손잡이 자리 */
  const home = (fabric: Fabric): number => (fabric === hero ? OPEN : SHUT);

  const draw = (): void => {
    const { ease } = hero.draw(width, height);
    gate.draw(width, height);
    if (!held && !intro) for (const fabric of [hero, gate]) if (fabric.progress === 1) fabric.slider = home(fabric);
    root.classList.toggle("z-flying", hero.progress < 1);
    hero.stage.classList.toggle("z-moving", hero.progress > 0.06);
    // 손잡이가 안내 글자 위로 지나가면 글자를 감춘다
    gate.stage.classList.toggle("z-tugged", gate.slider > home(gate) + 0.1);
    if (hero.progress === 1) return;
    for (const { element, image, target, rest } of stickers) {
      if (!rest) continue;
      const box = target.getBoundingClientRect();
      const scale = Math.min(box.width / rest.width, box.height / rest.height);
      // 결과 그림은 칸의 왼쪽 아래에 붙어 있다(object-position: left bottom)
      const x = box.left + (rest.width * scale) / 2 - rest.width / 2;
      const y = box.bottom - (rest.height * scale) / 2 - rest.height / 2;
      element.style.transform = `translate(${rest.x + (x - rest.x) * ease}px,${rest.y + (y - rest.y) * ease}px) scale(${1 + (scale - 1) * ease})`;
      image.style.transform = `rotate(${rest.tilt * (1 - ease)}deg)`;
    }
  };

  const size = (): void => {
    width = hero.stage.clientWidth;
    height = hero.stage.clientHeight;
    hero.stale = true;
    gate.stale = true;
    const kept = intro ? SHUT : OPEN;
    hero.slider = home(hero);
    gate.slider = home(gate);
    const shape = hero.shape(width, height, 0);
    const zoom = clamp(Math.min(width / 1440, height / 900), 0.56, 1.25);
    for (const sticker of stickers) {
      const place = WIDE[sticker.key];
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
    hero.slider = kept;
    draw();
  };

  const settle = (fabric: Fabric): void => {
    let speed = 0;
    cancelAnimationFrame(fabric.frame);
    const step = (): void => {
      speed = (speed - fabric.swing * 0.06) * 0.9;
      fabric.swing += speed;
      if (Math.abs(fabric.swing) + Math.abs(speed) < 0.1) fabric.swing = 0;
      draw();
      if (fabric.swing) fabric.frame = requestAnimationFrame(step);
    };
    step();
  };

  const slide = (fabric: Fabric, to: number, duration: number, then?: () => void): void => {
    cancelAnimationFrame(fabric.frame);
    if (prefersReducedMotion()) {
      fabric.slider = to;
      fabric.swing = 0;
      if (fabric === hero) intro = false;
      draw();
      then?.();
      return;
    }
    const from = fabric.slider;
    const started = performance.now();
    const step = (now: number): void => {
      const t = clamp((now - started) / duration, 0, 1);
      const before = fabric.slider;
      fabric.slider = from + (to - from) * easeOut(t);
      fabric.swing += (clamp((fabric.slider - before) * 1400, -34, 34) - fabric.swing) * 0.25;
      draw();
      if (t < 1) {
        fabric.frame = requestAnimationFrame(step);
        return;
      }
      if (fabric === hero) intro = false;
      if (then) {
        fabric.swing = 0;
        then();
      } else {
        settle(fabric);
      }
    };
    step(started);
  };

  // ── 화면 넘기기 ──
  let ride = 0;
  let riding = false;
  const jump = (top: number): void => window.scrollTo({ top, behavior: "instant" });
  const topOf = (element: Element): number => element.getBoundingClientRect().top + window.scrollY;
  const halt = (): void => {
    cancelAnimationFrame(ride);
    riding = false;
  };
  /** flung: 손으로 당긴 힘이 이어지듯 처음부터 빠르게 간다 */
  const glide = (to: number, duration: number, then?: () => void, flung = false): void => {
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
      const eased = flung ? easeOut(t) : t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      jump(from + (to - from) * eased);
      if (t < 1) {
        ride = requestAnimationFrame(step);
        return;
      }
      riding = false;
      then?.();
    };
    ride = requestAnimationFrame(step);
  };
  const focusQuestion = (): void => ask.querySelector<HTMLElement>("[data-question]")?.focus({ preventScroll: true });

  // ── 손잡이: 오른쪽으로 당기거나 누르면 지퍼가 열리고 다음 화면이 나온다 ──
  const attach = (fabric: Fabric, open: () => void): void => {
    const { puller } = fabric;
    let drag: { x: number; slider: number; moved: boolean; lastX: number; lastAt: number; speed: number } | null = null;
    let swallow = false;
    puller.addEventListener(
      "pointerdown",
      (event) => {
        if (event.button !== 0) return;
        drag = { x: event.clientX, slider: fabric.slider, moved: false, lastX: event.clientX, lastAt: event.timeStamp, speed: 0 };
        held = true;
        swallow = false;
        puller.setPointerCapture(event.pointerId);
        cancelAnimationFrame(fabric.frame);
        halt();
        intro = false;
      },
      { signal },
    );
    puller.addEventListener(
      "pointermove",
      (event) => {
        if (!drag) return;
        const dx = event.clientX - drag.x;
        if (Math.abs(dx) > 5) drag.moved = true;
        const passed = event.timeStamp - drag.lastAt;
        if (passed > 0) drag.speed += ((event.clientX - drag.lastX) / passed - drag.speed) * 0.5;
        drag.lastX = event.clientX;
        drag.lastAt = event.timeStamp;
        const before = fabric.slider;
        // 열리는 쪽으로는 손가락을 그대로 따라가고, 반대쪽은 뻑뻑하게 버틴다
        fabric.slider = clamp(drag.slider + (dx > 0 ? dx : dx * 0.3) / width, 0.06, 0.98);
        fabric.swing += (clamp((fabric.slider - before) * 1600, -38, 38) - fabric.swing) * 0.3;
        draw();
      },
      { signal },
    );
    const back = (): void => slide(fabric, home(fabric), 420);
    puller.addEventListener(
      "pointerup",
      () => {
        if (!drag) return;
        const { moved, speed, lastX, x } = drag;
        drag = null;
        held = false;
        swallow = moved;
        if (!moved) return; // 그냥 눌렀으면 click이 이어받는다
        if (pullOpens(lastX - x, speed, width)) open();
        else back();
      },
      { signal },
    );
    // 위아래로 민 것이면 브라우저가 화면을 넘긴다
    puller.addEventListener(
      "pointercancel",
      () => {
        if (!drag) return;
        drag = null;
        held = false;
        back();
      },
      { signal },
    );
    puller.addEventListener(
      "click",
      () => {
        if (swallow) {
          swallow = false;
          return;
        }
        open();
      },
      { signal },
    );
  };
  const unzip = (fabric: Fabric, to: Element, then?: () => void): void => {
    cancelAnimationFrame(fabric.frame);
    intro = false;
    fabric.swing = 0;
    if (typeof navigator.vibrate === "function") navigator.vibrate(12);
    glide(topOf(to), 1000, then, true);
  };
  attach(hero, () => unzip(hero, example));
  attach(gate, () => unzip(gate, ask, focusQuestion));

  // ── 질문으로 이어지기 ──
  const begin = (): void => {
    const enter = (): void => {
      gate.slider = home(gate);
      nudged = true;
      jump(topOf(gate.box));
      draw();
      glide(topOf(ask), 1000, focusQuestion);
    };
    if (hero.progress < 0.05 && !prefersReducedMotion()) {
      slide(hero, home(gate), 380, () => {
        enter();
        hero.slider = home(hero);
      });
    } else {
      enter();
    }
  };

  for (const type of ["wheel", "touchstart", "keydown"] as const) {
    window.addEventListener(type, halt, { passive: true, signal });
  }
  let nudged = false;
  let queued = false;
  let idle: ReturnType<typeof setTimeout> | undefined;
  /** 끝 지퍼가 보이면 당길 수 있다고 한 번 들썩인다. 화면은 움직이지 않는다 */
  const nudge = (): void => {
    if (held || riding || nudged || gate.progress >= 0.1 || gate.top > height * 0.3 || prefersReducedMotion()) return;
    nudged = true;
    slide(gate, home(gate) + 0.09, 320, () => slide(gate, home(gate), 480));
  };
  window.addEventListener(
    "scroll",
    () => {
      if (!queued) {
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          if (!signal.aborted) draw();
        });
      }
      clearTimeout(idle);
      if (!nudged) idle = setTimeout(nudge, 130);
    },
    { passive: true, signal },
  );
  window.addEventListener(
    "resize",
    () => {
      // 휴대폰은 주소창이 접힐 때마다 resize가 온다. 천 크기가 그대로면 움직임을 끊지 않는다
      if (hero.stage.clientWidth === width && hero.stage.clientHeight === height) return;
      intro = false;
      for (const fabric of [hero, gate]) {
        cancelAnimationFrame(fabric.frame);
        fabric.swing = 0;
      }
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
    slide(hero, home(hero), 1300);
  }
  void document.fonts?.ready.then(() => {
    if (!signal.aborted && !intro && !held) size();
  });

  return {
    begin,
    destroy: () => {
      abort.abort();
      // 좁은 화면으로 바뀌면 여기서 준 자리값이 남지 않게 지운다
      root.classList.remove("z-flying");
      for (const element of root.querySelectorAll<HTMLElement>(".z-stage, .z-obj, .z-obj img, .z-lid, .z-sole, .z-pull")) {
        element.removeAttribute("style");
      }
      cancelAnimationFrame(hero.frame);
      cancelAnimationFrame(gate.frame);
      halt();
      clearTimeout(idle);
    },
  };
}

/** 좁은 화면: 스크롤은 브라우저에 맡기고, 떠 있는 "세팅하기" 단추만 켜고 끈다 */
function mountFlow(root: HTMLElement): ZipStage {
  const ask = must<HTMLElement>(root, '[data-zip="ask"]');
  const start = must<HTMLElement>(root, ".z-start");
  const seen = new Map<Element, boolean>();
  root.classList.remove("z-flying");
  const watch = new IntersectionObserver((entries) => {
    for (const entry of entries) seen.set(entry.target, entry.isIntersecting);
    root.classList.toggle("z-docked", seen.get(start) === false && seen.get(ask) === false);
  });
  watch.observe(start);
  watch.observe(ask);
  const topOf = (element: Element): number => element.getBoundingClientRect().top + window.scrollY;
  if (window.location.hash === "#ask") window.scrollTo({ top: topOf(ask), behavior: "instant" });
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    begin: () => {
      const calm = prefersReducedMotion();
      // 긴 내용을 휙 지나치지 않게 질문 바로 앞까지 옮긴 뒤 부드럽게 들어간다
      if (!calm) window.scrollTo({ top: Math.max(window.scrollY, topOf(ask) - window.innerHeight * 0.7), behavior: "instant" });
      window.scrollTo({ top: topOf(ask), behavior: calm ? "instant" : "smooth" });
      clearTimeout(timer);
      timer = setTimeout(
        () => ask.querySelector<HTMLElement>("[data-question]")?.focus({ preventScroll: true }),
        calm ? 0 : 700,
      );
    },
    destroy: () => {
      clearTimeout(timer);
      watch.disconnect();
      root.classList.remove("z-docked");
    },
  };
}

/** 화면 너비에 맞는 쪽을 붙인다. 창 크기나 방향이 바뀌면 갈아 끼운다 */
export function mountZip(root: HTMLElement): ZipStage {
  const narrow = window.matchMedia(`(max-width: ${SMALL_WIDTH}px)`);
  const mount = (): ZipStage => (narrow.matches ? mountFlow(root) : mountStage(root));
  let current = mount();
  const swap = (): void => {
    current.destroy();
    current = mount();
  };
  narrow.addEventListener("change", swap);
  return {
    begin: () => current.begin(),
    destroy: () => {
      narrow.removeEventListener("change", swap);
      current.destroy();
    },
  };
}
