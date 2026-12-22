/**
 * 첫 화면의 "데모 학생으로 바로 보기"를 코드가 다 오기 전에 눌러도 놓치지 않게 한다.
 *
 * 정적 HTML은 먼저 보이지만, React가 붙기 전에는 단추가 눌리지 않는다(느린 휴대폰에서 10초 안팎).
 * 그 사이 누른 것은 HTML에 함께 실려 오는 짧은 스크립트가 <html data-demo-tap="early">로 적어 두고,
 * 화면은 그 표시만 보고 "불러오는 중…"을 띄운다(theme/zip-css.ts). React가 붙으면 takeDemoTap()이 넘겨받는다.
 *
 * 단추의 글자를 스크립트가 직접 바꾸지 않는 이유: 미리 그린 HTML과 달라지면 React가 화면을 처음부터 다시 그린다.
 */
const TAP_ATTRIBUTE = "data-demo-tap";

/**
 * +html.tsx가 <head>에 넣는 인라인 스크립트. data-demo-open이 붙은 단추만 본다.
 * 고치면 public/_headers의 CSP 해시도 함께 바꾼다(tests/demo-tap.test.mts와 웹 빌드가 확인한다).
 */
export const DEMO_TAP_SCRIPT = `(function(d){var r=d.documentElement;d.addEventListener("click",function(e){var t=e.target;if(!r.hasAttribute("${TAP_ATTRIBUTE}")&&t&&t.closest&&t.closest("[data-demo-open]"))r.setAttribute("${TAP_ATTRIBUTE}","early")},true)})(document);`;

type Root = {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
};

/** 첫 화면이 붙었을 때 한 번 부른다. 그 전에 데모 단추를 눌렀으면 true. 이후로 스크립트는 쉬고 onClick만 쓴다. */
export function takeDemoTap(root: Root): boolean {
  const early = root.getAttribute(TAP_ATTRIBUTE) === "early";
  root.setAttribute(TAP_ATTRIBUTE, "live");
  return early;
}

/**
 * 데모 단추를 누른 뒤 할 일: wait 저장된 정보를 아직 읽는 중, load 데모를 불러와 /my로, open 지금 있는 정보 그대로 /my로.
 * 미리 그린 화면에는 누구에게나 단추가 보여서, 내 정보를 넣어 둔 사람이 일찍 누를 수도 있다. 그때 데모로 덮어쓰지 않는다.
 */
export function demoTapStep(now: {
  readonly ready: boolean;
  readonly signedIn: boolean;
  readonly hasUserData: boolean;
}): "wait" | "load" | "open" {
  if (!now.ready) return "wait";
  return now.signedIn || now.hasUserData ? "open" : "load";
}
