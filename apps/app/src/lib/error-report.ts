import type { ClientError } from "@kgu/shared";

/**
 * 화면이 멈춘 오류를 운영자에게 알린다. 누구에게 생겼는지는 보내지 않고, 주소의 ?와 # 뒤도 뗀다.
 * 우리 코드에서 난 오류만 보낸다. 브라우저 확장 프로그램의 오류까지 받으면 정작 볼 것이 묻힌다.
 */

/** 보낼 내용. 우리 코드에서 난 오류가 아니면 null */
export function errorReport(error: unknown, pathname: string, where: ClientError["where"]): ClientError | null {
  if (!(error instanceof Error)) return null;
  const at = /\/_expo\/[^\s)]+:\d+:\d+/.exec(error.stack ?? "")?.[0];
  if (!at && where === "window") return null;
  return {
    message: `${error.name}: ${error.message}`.slice(0, 500),
    path: /^\/[A-Za-z0-9/_-]{0,99}$/.test(pathname) ? pathname : "/",
    where,
    ...(at ? { at: at.slice(0, 200) } : {}),
  };
}
