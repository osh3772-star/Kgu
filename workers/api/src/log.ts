/**
 * 운영 로그는 이 파일로만 남긴다(Cloudflare > Workers > kgu-api > Logs).
 * 본문·이름·토큰을 적지 않는다. 섞여 들어올 수 있는 메일 주소와 긴 숫자(학번·전화번호)는 여기서 한 번 더 가린다.
 */

export function mask(text: string): string {
  return text.replace(/[^\s@"]+@[^\s@"]+/g, "(메일)").replace(/\d[\d-]{4,}/g, "(숫자)").slice(0, 300);
}

/** 오류의 이름과 글만. 스택은 남기지 않는다 */
export function reasonOf(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : "unknown";
}

/** 매일 도는 일의 결과처럼 잘된 것 */
export function logInfo(event: string, detail: Readonly<Record<string, unknown>>): void {
  console.log(event, JSON.stringify(detail).slice(0, 500));
}

/** 사람이 봐야 하는 것 */
export function logError(event: string, detail: Readonly<Record<string, string>>): void {
  console.error(event, JSON.stringify(Object.fromEntries(Object.entries(detail).map(([key, value]) => [key, mask(value)]))));
}
