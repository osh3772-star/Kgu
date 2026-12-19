/**
 * 받은 디자인(장학금_AI_매니저.html)의 화면 전환을 옮긴 것.
 * - 시작 화면의 "시작하기"·"서류함" 버튼이 다음 화면의 첫 카드로 늘어나며 바뀐다(morphTo).
 * - 로고를 누르면 카드가 다시 버튼으로 줄어들며 시작 화면으로 돌아간다(backHome).
 * - 탭을 옮기면 글자가 다음 단계면 옆에서, 아니면 아래에서 차례로 나타난다(textAnim).
 * 움직임 줄이기 설정이면 전부 건너뛰고 바로 결과를 보여 준다.
 *
 * 화면이 바뀌어도 살아 있도록 겉 상자(.morph)는 React 밖 document.body에 붙인다.
 */

export type HomeButton = "start" | "vault";

type Pending =
  | { readonly kind: "in"; readonly overlay: HTMLDivElement }
  | { readonly kind: "out"; readonly overlay: HTMLDivElement; readonly button: HomeButton };

let pending: Pending | null = null;
let lastScreen: string | null = null;

const MORPH_MS = 1100;
/** 화면 순서(앞으로 가면 옆에서 들어온다) */
const STEP: Record<string, number> = { info: 1, recommend: 2, prepare: 3 };

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : true;
}

function place(el: HTMLElement, rect: DOMRect): void {
  el.style.left = `${rect.left}px`;
  el.style.top = `${rect.top}px`;
  el.style.width = `${rect.width}px`;
  el.style.height = `${rect.height}px`;
}

function makeOverlay(label: string, rect: DOMRect, expanded: boolean): HTMLDivElement {
  const overlay = document.createElement("div");
  overlay.className = expanded ? "morph go" : "morph";
  overlay.setAttribute("aria-hidden", "true");
  const span = document.createElement("span");
  span.textContent = label;
  overlay.append(span);
  place(overlay, rect);
  document.body.append(overlay);
  return overlay;
}

function setPending(next: Pending): void {
  pending?.overlay.remove();
  pending = next;
  // 다음 화면이 끝내 못 받으면 겉 상자만 치운다.
  window.setTimeout(() => {
    if (pending === next) {
      next.overlay.remove();
      pending = null;
    }
  }, 2500);
}

/** 겉 상자가 크기 바꾸기를 마치면(또는 시간이 지나면) 한 번만 done을 부른다. */
function onMorphEnd(overlay: HTMLDivElement, done: () => void): void {
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    done();
  };
  overlay.addEventListener("transitionend", (event) => {
    if (event.propertyName === "height") finish();
  });
  window.setTimeout(finish, MORPH_MS);
}

/** 시작 화면 버튼을 눌렀을 때. 움직임을 시작했으면 true(그다음 화면 이동은 부르는 쪽이 한다). */
export function morphFromButton(button: HTMLElement, label: string): boolean {
  if (prefersReducedMotion()) return false;
  const overlay = makeOverlay(label, button.getBoundingClientRect(), false);
  button.style.visibility = "hidden";
  setPending({ kind: "in", overlay });
  return true;
}

/** 새 화면이 뜬 뒤 부른다. 시작 화면에서 넘어온 중이면 첫 카드로 늘리고 true. */
export function finishMorphIntoPage(main: HTMLElement): boolean {
  if (!pending || pending.kind !== "in") return false;
  const { overlay } = pending;
  pending = null;
  const card = main.querySelector<HTMLElement>(".card, .stat, .sch, .empty, .note");
  main.closest(".site")?.classList.add("arrive");
  if (!card) {
    overlay.remove();
    return true;
  }
  card.classList.add("pre");
  requestAnimationFrame(() => {
    const target = card.getBoundingClientRect();
    requestAnimationFrame(() => {
      overlay.classList.add("go");
      place(overlay, target);
      onMorphEnd(overlay, () => {
        card.classList.remove("pre");
        card.classList.add("reveal");
        overlay.remove();
        void card.offsetWidth;
        card.classList.remove("reveal");
      });
    });
  });
  return true;
}

/** 로고를 눌렀을 때. 지금 화면의 첫 카드를 겉 상자로 덮는다. 움직임을 시작했으면 true. */
export function morphToHome(main: HTMLElement | null, button: HomeButton, label: string): boolean {
  if (prefersReducedMotion() || !main) return false;
  const card = main.querySelector<HTMLElement>(".card, .stat, .sch, .empty") ?? main;
  const overlay = makeOverlay(label, card.getBoundingClientRect(), true);
  setPending({ kind: "out", overlay, button });
  return true;
}

/** 시작 화면이 뜬 뒤 부른다. 카드에서 돌아오는 중이면 겉 상자를 버튼 자리로 줄인다. */
export function finishMorphIntoHome(home: HTMLElement): void {
  lastScreen = "home";
  if (!pending || pending.kind !== "out") return;
  const { overlay, button } = pending;
  pending = null;
  const target = home.querySelector<HTMLElement>(`[data-morph="${button}"]`);
  if (!target) {
    overlay.remove();
    return;
  }
  target.style.visibility = "hidden";
  home.classList.add("leaving");
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      home.classList.remove("leaving");
      overlay.classList.remove("go");
      place(overlay, target.getBoundingClientRect());
      onMorphEnd(overlay, () => {
        target.style.visibility = "";
        overlay.remove();
      });
    }),
  );
}

/** 탭을 옮겼을 때 본문 글자를 차례로 보여 준다. 시작 화면에서 늘어나며 들어온 때는 건너뛴다. */
export function animateScreenText(main: HTMLElement, screen: string, morphed: boolean): void {
  const previous = lastScreen;
  lastScreen = screen;
  if (morphed || previous === null || previous === screen || prefersReducedMotion()) return;
  if (typeof main.animate !== "function") return;
  const targets = main.querySelectorAll<HTMLElement>(
    ".page-head > *, .card > *, .stat, .filters, .sch > *, .note, .warnbar, .empty, .files > li, .prep > *",
  );
  const forward = STEP[previous] !== undefined && STEP[screen] !== undefined && (STEP[screen] ?? 0) > (STEP[previous] ?? 0);
  Array.from(targets)
    .slice(0, 40)
    .forEach((el, index) => {
      el.animate(
        forward
          ? [
              { transform: "translateX(64px)", opacity: 0 },
              { transform: "translateX(0)", opacity: 1 },
            ]
          : [
              { transform: "translateY(10px)", opacity: 0 },
              { transform: "translateY(0)", opacity: 1 },
            ],
        {
          duration: forward ? 700 : 800,
          delay: Math.min(index * (forward ? 45 : 60), forward ? 550 : 500),
          easing: "cubic-bezier(.22,.8,.22,1)",
          fill: "backwards",
        },
      );
    });
}
