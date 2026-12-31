import { isReturn } from "~/lib/sign-in";

/** 바깥에서 앱을 연 주소를 화면으로 바꾼다. 로그인하고 돌아온 주소는 화면이 아니라 lib/account가 받는다 */
export function redirectSystemPath({ path, initial }: { readonly path: string; readonly initial: boolean }): string | null {
  return isReturn(path) ? (initial ? "/" : null) : path;
}
