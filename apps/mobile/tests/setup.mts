import { registerHooks } from "node:module";

/**
 * 앱은 웹의 계산을 "@/"로, 자기 것을 "~/"로 부른다. 묶을 때는 tsconfig가 자리를 알려 주고, 시험에서는 이 파일이 알려 준다.
 * 휴대폰의 저장소는 시험용 메모리로 바꾼다. 시험 파일은 앱 코드를 부르기 전에 이 파일을 먼저 부른다.
 */
export const saved = new Map<string, string>();

const memory = `data:text/javascript,${encodeURIComponent(`
  const saved = globalThis.testStorage;
  export const readText = (key) => saved.get(key) ?? null;
  export const writeText = (key, value) => void saved.set(key, value);
`)}`;
(globalThis as { testStorage?: Map<string, string> }).testStorage = saved;

const withType = (path: string): string => (/\.\w+$/.test(path) ? path : `${path}.ts`);

registerHooks({
  resolve: (name, context, next) => {
    // 알림과 캘린더는 PC 미리보기용(적어만 두는 것)을 쓴다
    if (name === "~/lib/notify") return next(new URL("../src/lib/notify.web.ts", import.meta.url).href, context);
    if (name === "~/lib/calendar-port") return next(new URL("../src/lib/calendar-port.web.ts", import.meta.url).href, context);
    if (name === "~/lib/storage") return { url: memory, format: "module", shortCircuit: true };
    if (name.startsWith("@/")) return next(new URL(`../../app/src/${withType(name.slice(2))}`, import.meta.url).href, context);
    if (name.startsWith("~/")) return next(new URL(`../src/${withType(name.slice(2))}`, import.meta.url).href, context);
    return next(name, context);
  },
});
